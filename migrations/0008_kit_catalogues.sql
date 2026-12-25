-- Only a server-side, separately provisioned catalogue may fulfill a live order.
-- Keep paid material out of migrations and public assets.
CREATE TABLE kit_catalogues (
  version TEXT PRIMARY KEY NOT NULL,
  content TEXT NOT NULL CHECK (json_valid(content) AND json_type(content) = 'object'),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
