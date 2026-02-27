# backend/app/main.py
import base64
import numpy as np
import cv2
from fastapi import FastAPI, WebSocket, WebSocketDisconnect, Depends, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session

from app.database import get_db, get_all_embeddings, log_event, verify_user, create_user, User, SessionLocal
from app.auth import create_token, require_auth
from app.models import get_detector, get_embedder, extract_embedding
from app.recognition import recognize
from app.schemas import LoginRequest
from app.routers import enroll, recognize as rec_router, health

import uvicorn

app = FastAPI(
    title="Ear Biometric Recognition API",
    version="1.0.0",
    description="Production API for real-time ear detection and recognition"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://localhost", "*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(enroll.router)
app.include_router(rec_router.router)
app.include_router(health.router)


# ── STARTUP: Seed admin user using Python (avoids bad hardcoded SQL hash) ─────
@app.on_event("startup")
def seed_admin():
    """Create default admin user if none exists. Hash generated at runtime."""
    db = SessionLocal()
    try:
        exists = db.query(User).filter(User.username == "admin").first()
        if not exists:
            create_user(db, username="admin", password="admin123", role="admin")
            print("[startup] Default admin user created (admin / admin123)")
        else:
            print("[startup] Admin user already exists")
    except Exception as e:
        print(f"[startup] Could not seed admin: {e}")
    finally:
        db.close()


# ── AUTH ──────────────────────────────────────────────────────────────────────
@app.post("/api/auth/login")
def login(req: LoginRequest, db: Session = Depends(get_db)):
    user = verify_user(db, req.username, req.password)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid credentials"
        )
    token = create_token({"sub": user.username, "role": user.role})
    return {"access_token": token, "token_type": "bearer", "role": user.role}


# ── WEBSOCKET — Real-time streaming ──────────────────────────────────────────
@app.websocket("/ws/stream")
async def websocket_stream(websocket: WebSocket, db: Session = Depends(get_db)):
    await websocket.accept()
    detector = get_detector()
    embedder = get_embedder()

    try:
        while True:
            data = await websocket.receive_json()
            frame_b64 = data.get("frame", "")
            if not frame_b64:
                continue

            try:
                img_data = base64.b64decode(frame_b64)
                nparr = np.frombuffer(img_data, np.uint8)
                frame = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
                if frame is None:
                    continue
            except Exception:
                continue

            results = detector(frame, verbose=False)
            detections = []

            if results and results[0].boxes is not None:
                embeddings_db = get_all_embeddings(db)
                for box in results[0].boxes:
                    x1, y1, x2, y2 = map(int, box.xyxy[0])
                    ear = frame[y1:y2, x1:x2]
                    if ear.size == 0:
                        continue
                    embedding = extract_embedding(ear, embedder)
                    name, score = recognize(embedding, embeddings_db)
                    log_event(db, name=name, score=float(score), recognized=(name != "Unknown"))
                    detections.append({
                        "name": name,
                        "score": round(float(score), 4),
                        "bbox": [x1, y1, x2, y2]
                    })

            await websocket.send_json({"detections": detections})

    except WebSocketDisconnect:
        pass


if __name__ == "__main__":
    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, reload=False)