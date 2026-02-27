-- database/init.sql
-- Schema only — admin user is seeded by the backend on startup
-- (avoids hardcoded bcrypt hash mismatches)

CREATE TABLE IF NOT EXISTS users (
    id            SERIAL PRIMARY KEY,
    username      TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role          TEXT DEFAULT 'viewer' CHECK (role IN ('admin', 'operator', 'viewer')),
    is_active     BOOLEAN DEFAULT TRUE,
    created_at    TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS embeddings (
    id           SERIAL PRIMARY KEY,
    name         TEXT NOT NULL,
    vector       BYTEA NOT NULL,
    enrolled_by  TEXT,
    created_at   TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_embeddings_name ON embeddings(name);

CREATE TABLE IF NOT EXISTS recognition_events (
    id          SERIAL PRIMARY KEY,
    name        TEXT NOT NULL,
    score       FLOAT NOT NULL,
    recognized  BOOLEAN NOT NULL,
    timestamp   TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_events_timestamp ON recognition_events(timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_events_name      ON recognition_events(name);

CREATE TABLE IF NOT EXISTS audit_logs (
    id        SERIAL PRIMARY KEY,
    actor     TEXT NOT NULL,
    action    TEXT NOT NULL,
    detail    TEXT,
    timestamp TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON audit_logs(timestamp DESC);