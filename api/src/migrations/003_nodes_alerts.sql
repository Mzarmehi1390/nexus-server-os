CREATE TABLE IF NOT EXISTS nodes (
  node_id TEXT PRIMARY KEY,
  hostname TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'worker',
  arch TEXT,
  last_seen TIMESTAMPTZ NOT NULL DEFAULT now(),
  metrics JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS alert_history (
  id SERIAL PRIMARY KEY,
  ts TIMESTAMPTZ NOT NULL DEFAULT now(),
  level TEXT NOT NULL DEFAULT 'warning',
  message TEXT NOT NULL,
  delivered BOOLEAN NOT NULL DEFAULT false,
  channel TEXT
);