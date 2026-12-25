import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { test } from 'node:test'
import { fetchJobs, refreshJobs } from '../src/feeds'

// Run the actual migration, json_each upsert, and transactional retirement SQL offline.
function fixtureDb() {
  const sql = new DatabaseSync(':memory:')
  sql.exec(readFileSync(new URL('../migrations/0001_initial.sql', import.meta.url), 'utf8'))
  const db = {
    prepare(query: string) {
      const statement = sql.prepare(query)
      return {
        bind: (...args: SQLInputValue[]) => ({
          run: async () => ({ meta: { changes: Number(statement.run(...args).changes) } }),
        }),
      }
    },
    async batch(statements: { run(): Promise<{ meta: { changes: number } }> }[]) {
      sql.exec('BEGIN')
      try {
        const result = []
        for (const statement of statements) result.push(await statement.run())
        sql.exec('COMMIT')
        return result
      } catch (error) {
        sql.exec('ROLLBACK')
        throw error
      }
    },
  }
  return { sql, db }
}

function ashby(id: string, title = 'Machine Learning Engineer') {
  return {
    id,
    title,
    location: 'Paris',
    isListed: true,
    workplaceType: 'Hybrid',
    isRemote: true,
    address: { postalAddress: { addressCountry: 'France' } },
    jobUrl: 'https://jobs.ashbyhq.com/openai/' + id + '?utm_source=test',
    publishedAt: '2025-01-01T00:00:00-05:00',
    employmentType: 'FullTime',
    descriptionPlain: 'Python SQL Figma Rust PyTorch LLMs design NLP marketing',
    shouldDisplayCompensationOnJobPostings: true,
    compensation: {
      summaryComponents: [
        {
          compensationType: 'Salary',
          minValue: 100000,
          maxValue: 150000,
          currencyCode: 'USD',
          interval: '1 YEAR',
        },
      ],
    },
  }
}

const feed = (openai: unknown[] | number, anthropic?: unknown[]) => async (url: string) => {
  if (url.includes('/openai?')) {
    if (typeof openai === 'number') return new Response(null, { status: openai })
    return Response.json({ jobs: openai })
  }
  if (url.includes('/anthropic/') && anthropic)
    return Response.json({ jobs: anthropic, meta: { total: anthropic.length } })
  if (url.includes('api.lever.co'))
    return Response.json([
      {
        id: 'test',
        text: 'AI Product Manager',
        workplaceType: 'hybrid',
        createdAt: 1735707600000,
        categories: { allLocations: ['Cairo', 'Lagos'], commitment: 'Contractor' },
        hostedUrl: 'https://jobs.lever.co/Yassir/test',
      },
    ])
  return new Response(null, { status: 503 })
}

test('index only listed AI roles, collapse duplicates and keep regional restrictions and pay units', async (t) => {
  t.mock.method(console, 'warn', () => {})
  const jobs = await fetchJobs(
    feed(
      [
        { ...ashby('old'), publishedAt: '2024-12-31T09:00:00Z' },
        ashby('new'),
        ashby('new'),
        ashby('other', 'Senior Accountant'),
        { ...ashby('private', 'AI Specialist'), isListed: false },
        { ...ashby('design', 'AI Product Designer'), shouldDisplayCompensationOnJobPostings: false },
        ashby('full', 'AI Agent Engineer Python SQL PyTorch ML RAG LLMs'),
      ],
      [
        {
          id: 12,
          title: 'AI Policy Manager',
          location: { name: 'Toronto' },
          absolute_url: 'https://job-boards.greenhouse.io/anthropic/jobs/12',
          first_published: '2025-01-03T00:00:00Z',
          updated_at: '2025-01-05T00:00:00Z',
        },
        { id: 13, title: 'AI Assistant', internal_job_id: null },
        { id: 14, title: 'ML Intern', application_deadline: '2020-01-01T00:00:00Z' },
        { id: 15, title: 'Software Engineer' },
      ],
    ),
  )
  assert.deepEqual(
    jobs.map((job) => job.id),
    [
      'ashby-openai-new',
      'ashby-openai-design',
      'ashby-openai-full',
      'greenhouse-anthropic-12',
      'lever-yassir-test',
    ],
  )
  assert.equal(jobs[0].location, 'Paris, France')
  assert.equal(jobs[0].workplace, 'Hybrid')
  assert.equal(jobs[0].url, 'https://jobs.ashbyhq.com/openai/new')
  assert.equal(jobs[0].type, 'Full-time')
  assert.equal(jobs[0].salary, '$100K – $150K/yr')
  assert.equal(jobs[0].posted_at, '2025-01-01T05:00:00.000Z')
  assert.equal(jobs[1].salary, '')
  assert.equal(jobs[1].category, 'Design')
  assert.equal(jobs[2].skills.split(', ').length, 6)
  assert.equal(jobs[3].posted_at, '2025-01-03T00:00:00.000Z')
  assert.equal(jobs[3].category, 'Operations')
  assert.equal(jobs[4].location, 'Cairo · Lagos')
  assert.equal(jobs[4].type, 'Contract')
  assert.equal(jobs[4].posted_at, '')
})

test('refuse lookalike domains, cross-board URLs, credentials and non-HTTPS links', async (t) => {
  t.mock.method(console, 'warn', () => {})
  for (const jobUrl of [
    'https://jobs.ashbyhq.com.evil.example/openai/one',
    'https://jobs.ashbyhq.com/other/one',
    'https://bad@jobs.ashbyhq.com/openai/one',
    'http://jobs.ashbyhq.com/openai/one',
    'javascript:alert(1)',
    'https://jobs.ashbyhq.com/openai/other',
  ]) {
    const jobs = await fetchJobs(feed([{ ...ashby('one'), jobUrl }]))
    assert.deepEqual(
      jobs.map((job) => job.company),
      ['Yassir'],
    )
  }
  await assert.rejects(
    fetchJobs(async () => Response.json({ jobs: [] })),
    /No job boards available/,
  )
})

test('do not misclassify engineering jobs that mention design or management', async (t) => {
  t.mock.method(console, 'warn', () => {})
  const jobs = await fetchJobs(
    feed([
      ashby('chip', 'Analog Design Engineer, AI for Chip Design'),
      ashby('life', 'Applied AI Engineering Manager, Molecular Design'),
      ashby('product', 'Product Manager, AI Trust'),
      ashby('ux', 'Product Designer, AI Trust'),
    ]),
  )
  assert.deepEqual(
    jobs.slice(0, 4).map((job) => job.category),
    ['Engineering', 'Engineering', 'Product', 'Design'],
  )
})

test('a failed second SQL chunk rolls back the entire board while other boards continue', async (t) => {
  t.mock.method(console, 'warn', () => {})
  const { sql, db } = fixtureDb()
  t.after(() => sql.close())
  sql.exec(`CREATE TRIGGER fixture_reject BEFORE INSERT ON jobs WHEN NEW.id='ashby-openai-51'
    BEGIN SELECT RAISE(ABORT, 'test failure'); END;`)
  const batch = Array.from({ length: 52 }, (_, i) => ashby(String(i), 'AI Engineer ' + i))
  const result = await refreshJobs(db, feed(batch))
  assert.ok(result.failed.includes('ashby:openai'))
  assert.equal(result.updated, 1)
  assert.equal(sql.prepare("SELECT COUNT(*) n FROM jobs WHERE source='ashby:openai'").get()?.n, 0)
  assert.equal(sql.prepare("SELECT COUNT(*) n FROM jobs WHERE source='lever:yassir'").get()?.n, 1)
})

test('atomic refresh updates and retires only matching sources, tolerates outages and ages out stale records', async (t) => {
  t.mock.method(console, 'warn', () => {})
  const { sql, db } = fixtureDb()
  t.after(() => sql.close())
  const run = (rows: unknown[] | number) => refreshJobs(db, feed(rows))
  const count = (source: string) =>
    sql.prepare('SELECT COUNT(*) n FROM jobs WHERE active=1 AND source=?').get(source)?.n
  const batch = Array.from({ length: 102 }, (_, i) => ashby(String(i), 'AI Engineer ' + i))
  const initial = await run(batch)
  assert.equal(initial.updated, 103)
  assert.equal(initial.sources, 2)
  assert.equal(count('ashby:openai'), 102)
  sql.exec(`INSERT INTO jobs(id,title,company,location,workplace,category,description,url,source,updated_at)
    VALUES ('manual','AI','Org','Paris','Hybrid','Product','Demo','https://example.org','direct','2001-01-01');
    UPDATE jobs SET updated_at=datetime('now','-1 day') WHERE source='ashby:openai';`)
  assert.ok((await run(429)).failed.includes('ashby:openai'))
  assert.ok((await run([])).failed.includes('ashby:openai'))
  assert.equal(count('ashby:openai'), 102)
  const next = await run([ashby('0', 'Senior AI Engineer')])
  assert.equal(next.expired, 101)
  assert.equal(count('ashby:openai'), 1)
  assert.equal(
    sql.prepare("SELECT title FROM jobs WHERE id='ashby-openai-0'").get()?.title,
    'Senior AI Engineer',
  )
  sql.exec("UPDATE jobs SET updated_at='2001-01-01' WHERE source='ashby:openai'")
  assert.equal((await run(503)).expired, 1)
  assert.equal(count('ashby:openai'), 0)
  assert.equal(count('direct'), 1)
  assert.equal(count('lever:yassir'), 1)
})
