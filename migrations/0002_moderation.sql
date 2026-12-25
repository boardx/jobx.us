CREATE TABLE blocked_jobs(job_id TEXT PRIMARY KEY, blocked_at TEXT NOT NULL);
CREATE VIEW published_jobs AS SELECT * FROM jobs WHERE active=1
  AND id NOT IN (SELECT job_id FROM blocked_jobs)
  AND ((source='direct' AND posted_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-30 days'))
    OR (source!='direct' AND updated_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-7 days')));
