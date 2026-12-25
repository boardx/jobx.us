CREATE TABLE jobs (
 id TEXT PRIMARY KEY, title TEXT NOT NULL, company TEXT NOT NULL, location TEXT NOT NULL,
 workplace TEXT NOT NULL, category TEXT NOT NULL, type TEXT NOT NULL DEFAULT '',
 salary TEXT NOT NULL DEFAULT '', description TEXT NOT NULL, skills TEXT NOT NULL DEFAULT '',
 url TEXT NOT NULL, source TEXT NOT NULL, posted_at TEXT NOT NULL DEFAULT '',
 updated_at TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1))
);
CREATE INDEX jobs_live ON jobs(active, posted_at DESC);
CREATE INDEX jobs_sources ON jobs(source, updated_at);
CREATE UNIQUE INDEX direct_url ON jobs(url) WHERE source='direct' AND (active=1 OR posted_at='');
CREATE TABLE employers (
 job_id TEXT PRIMARY KEY REFERENCES jobs(id) ON DELETE CASCADE,
 email TEXT NOT NULL, plan TEXT NOT NULL CHECK(plan IN ('free','featured','team')),
 status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected','closed')),
 submitted_at TEXT NOT NULL, reviewed_at TEXT NOT NULL DEFAULT ''
);
CREATE INDEX review_status ON employers(status,submitted_at);
CREATE TABLE daily (day TEXT NOT NULL,metric TEXT NOT NULL,total INTEGER DEFAULT 0,PRIMARY KEY(day,metric));
CREATE TABLE reports(job_id TEXT NOT NULL,reason TEXT NOT NULL,created_at TEXT NOT NULL);
CREATE TABLE sync_runs(at TEXT PRIMARY KEY,updated INTEGER,expired INTEGER,sources INTEGER,failed TEXT);
CREATE TABLE quotas(key TEXT PRIMARY KEY, expires INTEGER NOT NULL, hits INTEGER NOT NULL);
