-- Replace :cutoff_iso with an approved ISO-8601 cutoff before running.
-- Example: 2026-08-01T00:00:00.000Z
-- Run inside a transaction using the commands documented in DATA_RETENTION.md.

DELETE FROM journey_responses
WHERE session_id IN (SELECT id FROM review_sessions WHERE created_at < :cutoff_iso);

DELETE FROM journey_events
WHERE session_id IN (SELECT id FROM review_sessions WHERE created_at < :cutoff_iso);

DELETE FROM journey_completions
WHERE session_id IN (SELECT id FROM review_sessions WHERE created_at < :cutoff_iso);

DELETE FROM annotations
WHERE session_id IN (SELECT id FROM review_sessions WHERE created_at < :cutoff_iso);

DELETE FROM interaction_events
WHERE session_id IN (SELECT id FROM review_sessions WHERE created_at < :cutoff_iso);

DELETE FROM exit_reviews
WHERE session_id IN (SELECT id FROM review_sessions WHERE created_at < :cutoff_iso);

DELETE FROM experience_runs
WHERE session_id IN (SELECT id FROM review_sessions WHERE created_at < :cutoff_iso);

DELETE FROM review_sessions WHERE created_at < :cutoff_iso;

PRAGMA optimize;
