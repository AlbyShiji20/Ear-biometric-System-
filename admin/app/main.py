
"""
Admin Module — Internal FastAPI service (port 8001).
Only accessible through Nginx at /api/admin/ with admin JWT role.
"""
import os
from fastapi import FastAPI, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker
from datetime import datetime

DATABASE_URL = os.getenv("DATABASE_URL")
engine = create_engine(DATABASE_URL)
SessionLocal = sessionmaker(bind=engine)

app = FastAPI(title="Ear Biometric Admin API", version="1.0.0")

# Add route prefix so all routes are under /api/admin
from fastapi.routing import APIRouter
router = APIRouter(prefix="/api/admin")

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# ── USERS ────────────────────────────────────────
@router.get("/users")
def list_users(db: Session = Depends(get_db)):
    rows = db.execute(text("SELECT id, username, role, created_at FROM users ORDER BY created_at DESC")).fetchall()
    return [{"id": r.id, "username": r.username, "role": r.role, "created_at": str(r.created_at)} for r in rows]


@router.post("/users")
def create_user(username: str, password: str, role: str = "viewer", db: Session = Depends(get_db)):
    from passlib.context import CryptContext
    ctx = CryptContext(schemes=["bcrypt"])
    hashed = ctx.hash(password)
    db.execute(text("INSERT INTO users (username, password_hash, role) VALUES (:u, :p, :r)"),
               {"u": username, "p": hashed, "r": role})
    db.commit()
    _audit(db, actor="admin", action="CREATE_USER", detail=f"username={username}, role={role}")
    return {"message": f"User '{username}' created"}


@router.delete("/users/{user_id}")
def delete_user(user_id: int, db: Session = Depends(get_db)):
    db.execute(text("DELETE FROM users WHERE id = :id"), {"id": user_id})
    db.commit()
    _audit(db, actor="admin", action="DELETE_USER", detail=f"id={user_id}")
    return {"message": "User deleted"}


# ── EMBEDDINGS ───────────────────────────────────
@router.get("/embeddings")
def list_embeddings(db: Session = Depends(get_db)):
    rows = db.execute(text("SELECT id, name, enrolled_by, created_at FROM embeddings ORDER BY created_at DESC")).fetchall()
    return [{"id": r.id, "name": r.name, "enrolled_by": r.enrolled_by, "created_at": str(r.created_at)} for r in rows]


@router.delete("/embeddings/{embedding_id}")
def delete_embedding(embedding_id: int, db: Session = Depends(get_db)):
    db.execute(text("DELETE FROM embeddings WHERE id = :id"), {"id": embedding_id})
    db.commit()
    _audit(db, actor="admin", action="DELETE_EMBEDDING", detail=f"id={embedding_id}")
    return {"message": "Embedding deleted"}


@router.delete("/embeddings/person/{name}")
def delete_person(name: str, db: Session = Depends(get_db)):
    result = db.execute(text("DELETE FROM embeddings WHERE name = :name"), {"name": name})
    db.commit()
    _audit(db, actor="admin", action="DELETE_PERSON", detail=f"name={name}, count={result.rowcount}")
    return {"message": f"Deleted all embeddings for {name}", "count": result.rowcount}


# ── ANALYTICS ────────────────────────────────────
@router.get("/analytics")
def analytics(db: Session = Depends(get_db)):
    total = db.execute(text("SELECT COUNT(*) FROM recognition_events")).scalar()
    recognized = db.execute(text("SELECT COUNT(*) FROM recognition_events WHERE recognized = true")).scalar()
    avg_score = db.execute(text("SELECT AVG(score) FROM recognition_events WHERE recognized = true")).scalar()
    top_names = db.execute(text(
        "SELECT name, COUNT(*) as cnt FROM recognition_events WHERE recognized = true GROUP BY name ORDER BY cnt DESC LIMIT 10"
    )).fetchall()
    return {
        "total_events": total,
        "recognized_count": recognized,
        "unknown_count": total - recognized,
        "avg_confidence": round(float(avg_score or 0), 4),
        "top_recognized": [{"name": r.name, "count": r.cnt} for r in top_names]
    }


# ── SYSTEM CONFIG ─────────────────────────────────
@router.get("/config")
def get_config():
    return {
        "CONF_THRESHOLD": float(os.getenv("CONF_THRESHOLD", "0.82")),
        "ENROLL_SAMPLES": int(os.getenv("ENROLL_SAMPLES", "20")),
    }

@router.patch("/config")
def update_config(conf_threshold: float = None, enroll_samples: int = None, db: Session = Depends(get_db)):
    # In production: persist to Redis or a config table; here we log the intent
    updates = {}
    if conf_threshold is not None:
        updates["CONF_THRESHOLD"] = conf_threshold
    if enroll_samples is not None:
        updates["ENROLL_SAMPLES"] = enroll_samples
    _audit(db, actor="admin", action="UPDATE_CONFIG", detail=str(updates))
    return {"message": "Config update logged (restart backend container to apply)", "updates": updates}


# ── AUDIT LOGS ────────────────────────────────────
@router.get("/audit")
def audit_logs(limit: int = 100, db: Session = Depends(get_db)):
    rows = db.execute(text("SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT :l"), {"l": limit}).fetchall()
    return [{"id": r.id, "actor": r.actor, "action": r.action, "detail": r.detail, "timestamp": str(r.timestamp)} for r in rows]


# ── BACKUP ────────────────────────────────────────
@router.post("/backup")
def trigger_backup(db: Session = Depends(get_db)):
    backup_path = os.getenv("BACKUP_PATH", "/backups")
    filename = f"ear_db_backup_{datetime.utcnow().strftime('%Y%m%d_%H%M%S')}.sql"
    full_path = f"{backup_path}/{filename}"
    db_url = os.getenv("DATABASE_URL", "")

    # Pure-Python backup: dumps all tables to a JSON file (no pg_dump/apt needed)
    try:
        import json
        tables = ["users", "embeddings", "recognition_events", "audit_logs"]
        backup_data = {}
        for table in tables:
            rows = db.execute(text(f"SELECT * FROM {table}")).fetchall()
            # Convert rows to list of dicts, skip binary vector blobs
            backup_data[table] = [
                {k: (str(v) if isinstance(v, (bytes, memoryview)) else v)
                 for k, v in dict(r._mapping).items()}
                for r in rows
            ]
        json_path = full_path.replace(".sql", ".json")
        with open(json_path, "w") as f:
            json.dump(backup_data, f, default=str, indent=2)
        filename = filename.replace(".sql", ".json")
        _audit(db, actor="admin", action="BACKUP", detail=filename)
        return {"message": "Backup created", "file": filename}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Backup failed: {str(e)}")


# ── HEALTH ────────────────────────────────────────
@router.get("/health")
def health():
    return {"status": "ok", "service": "ear-biometric-admin"}


# Include router with prefix
app.include_router(router)


def _audit(db, actor: str, action: str, detail: str = None):
    db.execute(text("INSERT INTO audit_logs (actor, action, detail) VALUES (:a, :ac, :d)"),
               {"a": actor, "ac": action, "d": detail})
    db.commit()