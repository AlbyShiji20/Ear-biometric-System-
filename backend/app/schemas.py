# backend/app/schemas.py
from pydantic import BaseModel
from typing import List, Optional


class LoginRequest(BaseModel):
    username: str
    password: str


class EnrollRequest(BaseModel):
    name: str
    frames: List[str]  # list of base64-encoded JPEG frames


class EnrollResponse(BaseModel):
    enrolled: int
    name: str
    enrolled_by: str


class Detection(BaseModel):
    name: str
    score: float
    bbox: List[int]  # [x1, y1, x2, y2]


class RecognizeResponse(BaseModel):
    detections: List[Detection]
