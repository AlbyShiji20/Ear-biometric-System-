# backend/app/routers/recognize.py
import base64
import numpy as np
import cv2
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.auth import require_auth, AuthUser
from app.database import get_db, get_all_embeddings, log_event
from app.models import get_detector, get_embedder, extract_embedding
from app.recognition import recognize
from app.schemas import RecognizeResponse, Detection

router = APIRouter(prefix="/api", tags=["Recognition"])


@router.post("/recognize", response_model=RecognizeResponse)
async def recognize_image(
    frame_b64: str,
    db: Session = Depends(get_db),
    user: AuthUser = Depends(require_auth)
):
    """Single-image recognition endpoint."""
    img_data = base64.b64decode(frame_b64)
    nparr = np.frombuffer(img_data, np.uint8)
    frame = cv2.imdecode(nparr, cv2.IMREAD_COLOR)

    detector = get_detector()
    embedder = get_embedder()
    detections = []

    results = detector(frame, verbose=False)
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
            detections.append(Detection(
                name=name,
                score=round(float(score), 4),
                bbox=[x1, y1, x2, y2]
            ))

    return RecognizeResponse(detections=detections)


@router.get("/logs")
def get_logs(limit: int = 50, db: Session = Depends(get_db), user: AuthUser = Depends(require_auth)):
    """Return recent recognition events."""
    from sqlalchemy import text
    rows = db.execute(
        text("SELECT name, score, recognized, timestamp FROM recognition_events ORDER BY timestamp DESC LIMIT :l"),
        {"l": limit}
    ).fetchall()
    return [
        {"name": r.name, "score": r.score, "recognized": r.recognized, "timestamp": str(r.timestamp)}
        for r in rows
    ]
