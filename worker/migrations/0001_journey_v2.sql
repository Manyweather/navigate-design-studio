-- Navigate Design Studio v2.0 additions.
-- Apply after the existing Genesis/Before Day One schema.

ALTER TABLE review_sessions ADD COLUMN consent_notice_version TEXT;
ALTER TABLE review_sessions ADD COLUMN consented_at TEXT;

CREATE TABLE IF NOT EXISTS journey_events (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  run_id TEXT,
  event_type TEXT NOT NULL,
  context TEXT NOT NULL DEFAULT '{}',
  payload TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_journey_events_session_created
ON journey_events(session_id, created_at);

CREATE INDEX IF NOT EXISTS idx_journey_events_run
ON journey_events(run_id)
WHERE run_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS journey_responses (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  prompt_id TEXT NOT NULL,
  stage TEXT NOT NULL,
  response_status TEXT NOT NULL CHECK (response_status IN ('answered', 'skipped')),
  response_text TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_journey_responses_session_prompt
ON journey_responses(session_id, prompt_id);

CREATE INDEX IF NOT EXISTS idx_journey_responses_stage
ON journey_responses(stage);

CREATE TABLE IF NOT EXISTS journey_completions (
  session_id TEXT PRIMARY KEY,
  build_version TEXT NOT NULL,
  completed_at TEXT NOT NULL
);

PRAGMA optimize;
