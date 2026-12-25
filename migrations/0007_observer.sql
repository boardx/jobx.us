-- Separate from the monitored Worker's internal heartbeat. No HTTP bodies or identifiers.
CREATE TABLE observer_checks (
  at TEXT PRIMARY KEY,
  errors TEXT NOT NULL CHECK(json_valid(errors) AND json_type(errors)='array'),
  sync_at TEXT
);
