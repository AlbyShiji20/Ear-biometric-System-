# backend/app/recognition.py
import numpy as np, os

CONF_THRESHOLD = float(os.getenv("CONF_THRESHOLD", "0.85"))


def cosine_similarity(a: np.ndarray, b: np.ndarray) -> float:
    return float(np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-10))


def recognize(embedding: np.ndarray, embeddings_db: list) -> tuple[str, float]:
    """
    Compare embedding against all DB entries.
    Returns (name, best_score). 'Unknown' if below threshold.
    Same logic as original script but DB rows passed in as list.
    """
    if not embeddings_db:
        return "Unknown", 0.0

    scores: dict[str, list] = {}
    for name, db_vec in embeddings_db:
        score = cosine_similarity(embedding, db_vec)
        scores.setdefault(name, []).append(score)

    best_name, best_score = "Unknown", 0.0
    for name, vals in scores.items():
        avg = sum(vals) / len(vals)
        if avg > best_score:
            best_score = avg
            best_name = name

    if best_score >= CONF_THRESHOLD:
        return best_name, best_score
    return "Unknown", best_score
