-- Never store checkout URLs with a reference, card details, secret access links or raw processor events.
CREATE TABLE kit_orders (
 id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, recovery_hash TEXT UNIQUE,
 reference TEXT NOT NULL UNIQUE, provider TEXT NOT NULL CHECK(provider IN ('offline','demo','live')),
 state TEXT NOT NULL CHECK(state IN ('quoted','checkout','paid','building','ready','accepted','blocked','refunded','expired')),
 role TEXT NOT NULL, workflow TEXT NOT NULL, focus TEXT NOT NULL, level TEXT NOT NULL,
 org_hash TEXT NOT NULL, email_hash TEXT NOT NULL, channel TEXT NOT NULL, timeline TEXT NOT NULL,
 qualified INTEGER NOT NULL DEFAULT 0, previous_id TEXT,
 version TEXT NOT NULL DEFAULT 'interview_kit_499_v1', price INTEGER NOT NULL DEFAULT 49900 CHECK(price=49900),
 preview TEXT NOT NULL, markdown TEXT, mode TEXT, attempts INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL, expires_at TEXT NOT NULL, paid_at TEXT, delivered_at TEXT, accepted_at TEXT,
 help_at TEXT, refund_requested_at TEXT
);
CREATE INDEX kit_state ON kit_orders(provider,state,updated_at);
CREATE INDEX kit_timing ON kit_orders(created_at);
CREATE TABLE kit_payments (
 session_hash TEXT PRIMARY KEY, intent TEXT NOT NULL UNIQUE, payer_hash TEXT NOT NULL,
 order_id TEXT UNIQUE REFERENCES kit_orders(id), provider TEXT NOT NULL,
 amount INTEGER NOT NULL CHECK(amount=49900), paid_at TEXT NOT NULL, event_id TEXT NOT NULL UNIQUE
);
CREATE TABLE kit_reversals (
 intent TEXT PRIMARY KEY, kind TEXT NOT NULL, amount INTEGER NOT NULL, reported_at TEXT NOT NULL
);
CREATE TABLE kit_events (
 id INTEGER PRIMARY KEY, order_id TEXT NOT NULL REFERENCES kit_orders(id), kind TEXT NOT NULL,
 at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX kit_event_timing ON kit_events(at);
CREATE TRIGGER kit_start AFTER INSERT ON kit_orders BEGIN
 INSERT INTO kit_events(order_id,kind) VALUES(NEW.id,NEW.state);
END;
CREATE TRIGGER kit_change AFTER UPDATE OF state ON kit_orders WHEN OLD.state!=NEW.state BEGIN
 INSERT INTO kit_events(order_id,kind) VALUES(NEW.id,NEW.state);
END;
