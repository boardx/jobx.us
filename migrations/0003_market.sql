-- Compare only sources present on both days. Do not retain user searches or applicant information.
CREATE TABLE market_samples (
  day TEXT NOT NULL, source TEXT NOT NULL, category TEXT NOT NULL, openings INTEGER NOT NULL,
  PRIMARY KEY(day,source,category)
);
CREATE VIEW current_market AS
  SELECT date('now') AS day, source, category, count(*) AS openings
  FROM published_jobs WHERE source!='direct' GROUP BY source,category;
INSERT INTO market_samples SELECT * FROM current_market;
