# backend/app/routers/health.py
import torch
from fastapi import APIRouter

router = APIRouter(tags=["Health"])


@router.get("/api/health")
def health():
    return {
        "status": "ok",
        "service": "ear-biometric-backend",
        "device": "cuda" if torch.cuda.is_available() else "cpu"
    }
