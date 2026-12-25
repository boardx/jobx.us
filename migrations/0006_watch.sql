-- No request bodies, contact information, provider errors or business identifiers.
CREATE TABLE watch_checks (
  at TEXT PRIMARY KEY,
  issues TEXT NOT NULL CHECK(json_valid(issues) AND json_type(issues) = 'array')
);
CREATE TABLE watch_events (
  at TEXT NOT NULL,
  issue TEXT NOT NULL,
  event TEXT NOT NULL CHECK(event IN ('opened','recovered')),
  PRIMARY KEY(at,issue,event)
);
CREATE TABLE watch_retries (
  at TEXT PRIMARY KEY,
  outcome TEXT NOT NULL CHECK(outcome IN ('started','succeeded','failed'))
);
