# backend/app/database.py
import os, numpy as np
from sqlalchemy import create_engine, Column, Integer, Text, LargeBinary, Float, Boolean, DateTime
from sqlalchemy.orm import declarative_base, sessionmaker, Session
from sqlalchemy.sql import func
from passlib.context import CryptContext
from datetime import datetime

DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./database/ear_embeddings.db")

engine = create_engine(DATABASE_URL, pool_pre_ping=True)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()
pwd_ctx = CryptContext(schemes=["bcrypt"], deprecated="auto")


# ──────────────────────────────────────────────
# ORM MODELS
# ──────────────────────────────────────────────
class Embedding(Base):
    __tablename__ = "embeddings"
    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(Text, nullable=False)
    vector = Column(LargeBinary, nullable=False)
    enrolled_by = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow)


class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True, autoincrement=True)
    username = Column(Text, unique=True, nullable=False)
    password_hash = Column(Text, nullable=False)
    role = Column(Text, default="viewer")
    created_at = Column(DateTime, default=datetime.utcnow)


class RecognitionEvent(Base):
    __tablename__ = "recognition_events"
    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(Text, nullable=False)
    score = Column(Float, nullable=False)
    recognized = Column(Boolean, nullable=False)
    timestamp = Column(DateTime, default=datetime.utcnow)


class AuditLog(Base):
    __tablename__ = "audit_logs"
    id = Column(Integer, primary_key=True, autoincrement=True)
    actor = Column(Text, nullable=False)
    action = Column(Text, nullable=False)
    detail = Column(Text)
    timestamp = Column(DateTime, default=datetime.utcnow)


Base.metadata.create_all(bind=engine)


# ──────────────────────────────────────────────
# DEPENDENCY
# ──────────────────────────────────────────────
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# ──────────────────────────────────────────────
# CRUD FUNCTIONS
# ──────────────────────────────────────────────
def save_embedding(db: Session, name: str, embedding: np.ndarray, enrolled_by: str = None):
    row = Embedding(name=name, vector=embedding.tobytes(), enrolled_by=enrolled_by)
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def get_all_embeddings(db: Session):
    rows = db.query(Embedding).all()
    return [(row.name, np.frombuffer(row.vector, dtype=np.float32)) for row in rows]


def log_event(db: Session, name: str, score: float, recognized: bool):
    event = RecognitionEvent(name=name, score=score, recognized=recognized)
    db.add(event)
    db.commit()


def verify_user(db: Session, username: str, password: str):
    user = db.query(User).filter(User.username == username).first()
    if not user:
        return None
    if not pwd_ctx.verify(password, user.password_hash):
        return None
    return user


def create_user(db: Session, username: str, password: str, role: str = "viewer"):
    hashed = pwd_ctx.hash(password)
    user = User(username=username, password_hash=hashed, role=role)
    db.add(user)
    db.commit()
    return user
