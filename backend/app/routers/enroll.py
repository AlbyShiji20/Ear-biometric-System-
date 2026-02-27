# backend/app/routers/enroll.py
import base64
import numpy as np
import cv2
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.auth import require_auth, AuthUser
from app.database import get_db, save_embedding
from app.models import get_detector, get_embedder, extract_embedding
from app.schemas import EnrollRequest, EnrollResponse

router = APIRouter(prefix="/api", tags=["Enrollment"])


@router.post("/enroll", response_model=EnrollResponse)
async def enroll(
    req: EnrollRequest,
    db: Session = Depends(get_db),
    user: AuthUser = Depends(require_auth)
):
    """
    Accepts a list of base64-encoded JPEG frames and enrolls an ear identity.
    Replaces the original keyboard-triggered enroll_person() cv2 loop.
    """
    detector = get_detector()
    embedder = get_embedder()
    saved = 0

    for frame_b64 in req.frames:
        try:
            img_data = base64.b64decode(frame_b64)
            nparr = np.frombuffer(img_data, np.uint8)
            frame = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
            if frame is None:
                continue
        except Exception:
            continue

        results = detector(frame, verbose=False)
        if not (results and results[0].boxes is not None and len(results[0].boxes) > 0):
            continue

        box = results[0].boxes[0]
        x1, y1, x2, y2 = map(int, box.xyxy[0])
        ear = frame[y1:y2, x1:x2]
        if ear.size == 0:
            continue

        embedding = extract_embedding(ear, embedder)
        save_embedding(db, req.name, embedding, enrolled_by=user.username)
        saved += 1

    if saved == 0:
        raise HTTPException(status_code=400, detail="No ears detected in any submitted frames")

    return EnrollResponse(enrolled=saved, name=req.name, enrolled_by=user.username)
