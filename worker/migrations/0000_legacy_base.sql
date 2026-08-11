CREATE TABLE IF NOT EXISTS review_sessions (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL UNIQUE,
  token_hash TEXT NOT NULL UNIQUE,
  reviewer_code TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS experience_runs (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  experience TEXT NOT NULL,
  version TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'in_progress',
  started_at TEXT NOT NULL,
  completed_at TEXT,
  last_context TEXT,
  FOREIGN KEY (session_id) REFERENCES review_sessions(id)
);

CREATE INDEX IF NOT EXISTS idx_runs_session ON experience_runs(session_id);
CREATE INDEX IF NOT EXISTS idx_runs_experience_status ON experience_runs(experience, status);

CREATE TABLE IF NOT EXISTS annotations (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  reviewer_code TEXT NOT NULL,
  experience TEXT NOT NULL,
  version TEXT NOT NULL,
  category TEXT NOT NULL,
  priority TEXT NOT NULL,
  text TEXT NOT NULL,
  context TEXT NOT NULL,
  draft_state TEXT NOT NULL DEFAULT 'draft',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  FOREIGN KEY (run_id) REFERENCES experience_runs(id),
  FOREIGN KEY (session_id) REFERENCES review_sessions(id)
);

CREATE INDEX IF NOT EXISTS idx_annotations_run ON annotations(run_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_annotations_reveal ON annotations(experience, draft_state, deleted_at);

CREATE TABLE IF NOT EXISTS interaction_events (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  experience TEXT NOT NULL,
  event_type TEXT NOT NULL,
  context TEXT,
  payload TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (run_id) REFERENCES experience_runs(id),
  FOREIGN KEY (session_id) REFERENCES review_sessions(id)
);

CREATE INDEX IF NOT EXISTS idx_events_run ON interaction_events(run_id, created_at);

CREATE TABLE IF NOT EXISTS exit_reviews (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL UNIQUE,
  session_id TEXT NOT NULL,
  reviewer_code TEXT NOT NULL,
  experience TEXT NOT NULL,
  authenticity INTEGER NOT NULL,
  role_accuracy INTEGER NOT NULL,
  dignity_consent INTEGER NOT NULL,
  feasibility INTEGER NOT NULL,
  readiness TEXT NOT NULL,
  keep_text TEXT,
  change_text TEXT,
  add_text TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (run_id) REFERENCES experience_runs(id),
  FOREIGN KEY (session_id) REFERENCES review_sessions(id)
);

CREATE TABLE IF NOT EXISTS sheet_outbox (
  id TEXT PRIMARY KEY,
  record_type TEXT NOT NULL,
  record_id TEXT NOT NULL,
  payload TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_outbox_idempotent ON sheet_outbox(record_type, record_id);
CREATE INDEX IF NOT EXISTS idx_outbox_pending ON sheet_outbox(status, next_attempt_at);
