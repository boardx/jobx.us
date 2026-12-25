-- Synthetic openings, employers and reserved .example URLs, never imported from or sent to any board.
-- 8 categories x 3 employers = 24 listings, including 16 explicitly remote positions (two pages).
WITH roles(category,title,skills) AS (
  VALUES ('Engineering','Forward Deployed Engineer','Python, RAG, Evaluation'),
    ('Research','AI Research Scientist','PyTorch, Statistics'),
    ('Design','AI Product Designer','Figma, UX research'),
    ('Product','AI Product Manager','Product management, Analytics'),
    ('Data','AI Data Analyst','SQL, Python'),
    ('Business','AI Solutions Architect','APIs, Customer success'),
    ('Operations','AI Education Operations','Teaching, Evaluation'),
    ('Marketing','AI Marketing Specialist','Writing, Marketing')
), employers(slug,company,city,workplace) AS (
  VALUES ('alpha','Fixture Alpha','New York, United States','Remote'),
    ('beta','Fixture Beta','London, United Kingdom','Remote'),
    ('gamma','Fixture Gamma','San Francisco, United States','Hybrid')
)
INSERT INTO jobs (id,title,company,location,workplace,category,type,salary,description,skills,url,source,posted_at,updated_at,active)
SELECT 'fixture-' || slug || '-' || lower(category),title,company,city,workplace,category,'Full-time',
  'USD 100,000','Example input for an automated local test only. This is a fictional role.',skills,
  'https://jobs.example/' || slug || '/' || lower(category),'fixture:' || slug,
  strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 day'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),1
FROM roles CROSS JOIN employers;

INSERT INTO sync_runs (at,updated,expired,sources,failed)
VALUES (strftime('%Y-%m-%dT%H:%M:%fZ','now'),24,0,3,'[]');
