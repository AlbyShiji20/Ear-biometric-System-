# backend/app/models.py
"""
Singleton pattern for ML models — loaded once at startup,
reused across all requests (thread-safe for FastAPI).
"""
import os, torch, cv2, numpy as np
import torchvision.transforms as T
from torchvision import models
from ultralytics import YOLO
from functools import lru_cache

DEVICE = "cuda" if torch.cuda.is_available() else "cpu"
YOLO_MODEL_PATH = os.getenv("YOLO_MODEL_PATH", "model/yolo_detector.pt")

_detector = None
_embedder = None

_transform = T.Compose([
    T.ToPILImage(),
    T.Resize((224, 224)),
    T.ToTensor(),
    T.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225])
])


def get_detector():
    global _detector
    if _detector is None:
        print(f"[INFO] Loading YOLO detector from {YOLO_MODEL_PATH} on {DEVICE}...")
        _detector = YOLO(YOLO_MODEL_PATH)
        _detector.to(DEVICE)
    return _detector


def get_embedder():
    global _embedder
    if _embedder is None:
        print(f"[INFO] Loading ResNet50 embedder on {DEVICE}...")
        _embedder = models.resnet50(pretrained=True)
        _embedder.fc = torch.nn.Identity()
        _embedder.eval()
        _embedder.to(DEVICE)
    return _embedder


def extract_embedding(img: np.ndarray, embedder) -> np.ndarray:
    """Extract normalized 2048-dim embedding from an ear crop."""
    img = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
    img = cv2.resize(img, (224, 224))
    img = cv2.GaussianBlur(img, (3, 3), 0)

    tensor = _transform(img).unsqueeze(0).to(DEVICE)
    with torch.no_grad():
        embedding = embedder(tensor)

    embedding = embedding.cpu().numpy().flatten()
    embedding = embedding / np.linalg.norm(embedding)  # L2 normalize
    return embedding.astype(np.float32)
