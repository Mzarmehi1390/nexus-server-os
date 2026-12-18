CREATE TABLE IF NOT EXISTS metrics (
  id SERIAL PRIMARY KEY,
  ts TIMESTAMPTZ NOT NULL DEFAULT now(),
  source TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS backups (
  id TEXT PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  kind TEXT NOT NULL DEFAULT 'json',
  path TEXT,
  size_bytes BIGINT,
  status TEXT NOT NULL DEFAULT 'ok',
  target TEXT
);

CREATE TABLE IF NOT EXISTS alert_config (
  id SERIAL PRIMARY KEY,
  webhook_url TEXT,
  email TEXT,
  thresholds JSONB NOT NULL DEFAULT '{}'::jsonb
);