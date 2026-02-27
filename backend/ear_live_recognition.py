import cv2
import sqlite3
import time
import numpy as np
import torch
import torchvision.transforms as T
from torchvision import models
from ultralytics import YOLO
from datetime import datetime

# ================= SETTINGS =================

CONF_THRESHOLD = 0.82
DB_PATH = "database/ear_embeddings.db"
YOLO_MODEL_PATH = "model/yolo_detector.pt"
ENROLL_SAMPLES = 20

# ================= DEVICE =================

device = "cuda" if torch.cuda.is_available() else "cpu"
print(f"[INFO] Using device: {device}")

# ================= DATABASE =================

conn = sqlite3.connect(DB_PATH)
cursor = conn.cursor()

cursor.execute("""
CREATE TABLE IF NOT EXISTS embeddings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    vector BLOB NOT NULL,
    created_at TEXT NOT NULL
)
""")

conn.commit()

# ================= LOAD EMBEDDING MODEL =================

print("[INFO] Loading embedding model (ResNet50)...")

embed_model = models.resnet50(pretrained=True)
embed_model.fc = torch.nn.Identity()
embed_model.eval()
embed_model.to(device)

transform = T.Compose([
    T.ToPILImage(),
    T.Resize((224, 224)),
    T.ToTensor(),
    T.Normalize(
        mean=[0.485, 0.456, 0.406],
        std=[0.229, 0.224, 0.225]
    )
])

# ================= LOAD YOLO DETECTOR =================

print("[INFO] Loading YOLO detector...")

detector = YOLO(YOLO_MODEL_PATH)
detector.to(device)

# ================= EMBEDDING FUNCTION =================

def extract_embedding(img):

    # Convert BGR → RGB
    img = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)

    # Resize
    img = cv2.resize(img, (224, 224))

    # Reduce noise
    img = cv2.GaussianBlur(img, (3, 3), 0)

    img_tensor = transform(img).unsqueeze(0).to(device)

    with torch.no_grad():
        embedding = embed_model(img_tensor)

    embedding = embedding.cpu().numpy().flatten()

    # Normalize embedding (CRITICAL)
    embedding = embedding / np.linalg.norm(embedding)

    return embedding.astype(np.float32)

# ================= SIMILARITY =================

def cosine_similarity(a, b):
    return np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b))

# ================= SAVE EMBEDDING =================

def save_embedding(name, embedding):

    cursor.execute(
        "INSERT INTO embeddings (name, vector, created_at) VALUES (?, ?, ?)",
        (
            name,
            embedding.tobytes(),
            datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        )
    )

    conn.commit()

# ================= RECOGNITION =================

def recognize(embedding):

    cursor.execute("SELECT name, vector FROM embeddings")
    rows = cursor.fetchall()

    if len(rows) == 0:
        return "Unknown", 0.0

    scores = {}

    for name, blob in rows:

        db_vec = np.frombuffer(blob, dtype=np.float32)

        score = cosine_similarity(embedding, db_vec)

        if name not in scores:
            scores[name] = []

        scores[name].append(score)

    best_name = "Unknown"
    best_score = 0

    for name in scores:

        avg_score = sum(scores[name]) / len(scores[name])

        if avg_score > best_score:
            best_score = avg_score
            best_name = name

    if best_score >= CONF_THRESHOLD:
        return best_name, best_score

    return "Unknown", best_score

# ================= ENROLL FUNCTION =================

def enroll_person(cap):

    print("\n[INFO] Starting enrollment...")

    name = input("Enter person's name: ").strip()

    if name == "":
        print("[WARNING] Invalid name")
        return

    print(f"[INFO] Capturing {ENROLL_SAMPLES} samples...")

    count = 0

    while count < ENROLL_SAMPLES:

        ret, frame = cap.read()

        if not ret:
            continue

        results = detector(frame, verbose=False)

        if results and results[0].boxes is not None:

            box = results[0].boxes[0]

            x1, y1, x2, y2 = map(int, box.xyxy[0])

            ear = frame[y1:y2, x1:x2]

            if ear.size == 0:
                continue

            embedding = extract_embedding(ear)

            save_embedding(name, embedding)

            count += 1

            print(f"[INFO] Captured sample {count}/{ENROLL_SAMPLES}")

            cv2.waitKey(100)

    print(f"[SUCCESS] Enrollment complete for {name}\n")

# ================= CAMERA =================

cap = cv2.VideoCapture(0)

if not cap.isOpened():
    print("[ERROR] Cannot open camera")
    exit()

prev_time = time.time()

print("\n========== EAR BIOMETRIC SYSTEM ==========")
print("Press E → Enroll new person")
print("Press Q → Quit")
print("=========================================\n")

# ================= MAIN LOOP =================

while True:

    ret, frame = cap.read()

    if not ret:
        break

    display = frame.copy()

    # ---------- DETECT EARS ----------
    results = detector(frame, verbose=False)

    if results and results[0].boxes is not None:

        for box in results[0].boxes:

            x1, y1, x2, y2 = map(int, box.xyxy[0])

            ear = frame[y1:y2, x1:x2]

            if ear.size == 0:
                continue

            embedding = extract_embedding(ear)

            name, score = recognize(embedding)

            # Draw bounding box
            cv2.rectangle(
                display,
                (x1, y1),
                (x2, y2),
                (0, 255, 0),
                2
            )

            # Draw label
            cv2.putText(
                display,
                f"{name} ({score:.2f})",
                (x1, y1 - 10),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.7,
                (0, 0, 255),
                2
            )

    # ---------- FPS ----------
    curr_time = time.time()
    fps = 1 / max(curr_time - prev_time, 1e-6)
    prev_time = curr_time

    cv2.putText(
        display,
        f"FPS: {int(fps)}",
        (20, 40),
        cv2.FONT_HERSHEY_SIMPLEX,
        1,
        (0, 255, 0),
        2
    )

    cv2.imshow("Ear Biometric Recognition", display)

    key = cv2.waitKey(1) & 0xFF

    # ---------- ENROLL ----------
    if key == ord("e"):
        enroll_person(cap)

    # ---------- QUIT ----------
    if key == ord("q"):
        break

# ================= CLEANUP =================

cap.release()
cv2.destroyAllWindows()
conn.close()

print("[INFO] System closed")