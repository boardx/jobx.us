-- Private requests for a conversation, independent from a job listing or payment.
CREATE TABLE pilot_requests (
 id TEXT PRIMARY KEY, organization TEXT NOT NULL, email TEXT NOT NULL, need TEXT NOT NULL,
 offer TEXT NOT NULL CHECK(offer IN ('launch','plus','cohort')),
 timeline TEXT NOT NULL CHECK(timeline IN ('now','quarter','research')),
 channel TEXT NOT NULL, created_at TEXT NOT NULL,
 UNIQUE(email,offer,need)
);
CREATE INDEX pilot_dates ON pilot_requests(created_at);
