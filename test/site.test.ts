import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import worker from '../src/index'
import { market, snapshot } from '../src/market'
import { withinQuota } from '../src/forms'

function site() {
  const sql = new DatabaseSync(':memory:')
  sql.exec('PRAGMA foreign_keys=ON')
  for (const file of readdirSync('migrations').sort()) sql.exec(readFileSync('migrations/' + file, 'utf8'))
  function prepare(query: string, ...args: SQLInputValue[]) {
    const statement = sql.prepare(query)
    return {
      bind: (...values: SQLInputValue[]) => prepare(query, ...values),
      first: async () => statement.get(...args) ?? null,
      all: async () => ({ results: statement.all(...args) }),
      run: async () => ({ meta: statement.run(...args) }),
    }
  }
  const db = {
    prepare,
    async batch(statements: ReturnType<typeof prepare>[]) {
      sql.exec('BEGIN')
      try {
        const results = await Promise.all(statements.map((s) => s.all()))
        sql.exec('COMMIT')
        return results
      } catch (err) {
        sql.exec('ROLLBACK')
        throw err
      }
    },
  }
  const request = async (path: string, body?: object, origin = 'https://jobx.us') => {
    const req = new Request(
      'https://jobx.us' + path,
      body
        ? {
            method: 'POST',
            headers: { 'content-type': 'application/json', origin },
            body: JSON.stringify(body),
          }
        : undefined,
    )
    const tasks: Promise<unknown>[] = []
    const response = await worker.fetch(
      req,
      { DB: db } as Env,
      { waitUntil: (p) => tasks.push(p) } as ExecutionContext,
    )
    await Promise.all(tasks)
    return response
  }
  const seed = (id: string, source = 'ashby:one', age = 0) =>
    sql
      .prepare(
        `INSERT INTO jobs(id,title,company,location,workplace,category,type,salary,description,skills,url,source,posted_at,updated_at,active)
   VALUES(?, 'AI Designer','Example','Paris','Hybrid','Design','Full-time','EUR 90K','Candidate experience','Figma, Research',?, ?, ?, ?, 1)`,
      )
      .run(
        id,
        'https://example.org/' + id,
        source,
        new Date(Date.now() - age * 86400000).toISOString(),
        new Date(Date.now() - age * 86400000).toISOString(),
      )
  return { request, sql, db, seed }
}
const listing = {
  title: 'AI product manager',
  email: 'hiring@example.org',
  company: 'Example Org',
  plan: 'featured',
  category: 'Product',
  type: 'Full-time',
  location: 'Singapore',
  workplace: 'Hybrid',
  description:
    'Help launch new AI features, working with engineers, designers and a team of data scientists.',
  skills: 'Figma, Python',
  permission: 'yes',
  url: 'https://example.org/jobs/open',
}

test('public search, detail, redirects, sitemap and coach use the same current and moderated inventory', async () => {
  const { seed, sql, request } = site()
  seed('current')
  seed('blocked')
  seed('stale', 'ashby:one', 8)
  seed('expired', 'direct', 31)
  sql.exec("INSERT INTO blocked_jobs VALUES('blocked','2026-01-01')")
  const list = await (
    await request('/api/jobs?q=figma&location=paris&category=Design&workplace=Hybrid&salary=yes')
  ).json()
  assert.equal(list.total, 1)
  assert.equal(list.jobs[0].id, 'current')
  assert.equal(list.facets.Hybrid, 1)
  assert.equal((await request('/out/current')).headers.get('location'), 'https://example.org/current')
  const xml = await (await request('/sitemap.xml')).text()
  assert.match(xml, /jobs\/current/)
  for (const id of ['blocked', 'stale', 'expired']) {
    assert.doesNotMatch(xml, new RegExp(id))
    for (const path of ['/api/jobs/', '/jobs/', '/out/']) assert.equal((await request(path + id)).status, 404)
    assert.equal((await request('/api/coach', { messages: ['Designer'], focus: id })).status, 404)
  }
  const result = await (
    await request('/api/coach', { messages: ['I have Figma experience'], focus: 'current' })
  ).json()
  assert.equal(result.matches.length, 1)
  assert.equal(result.matches[0].job.id, 'current')
  assert.equal(result.mode, 'local')
  assert.equal((await request('/api/report', { id: 'current', reason: 'Closed' })).status, 200)
})

test('a submitted listing stays private and active job views never reveal review fields', async () => {
  const { request, sql } = site()
  const response = await request('/api/submit', listing)
  assert.equal(response.status, 201)
  const { reference } = await response.json()
  assert.equal((await request('/api/jobs/' + reference)).status, 404)
  assert.equal((await request('/api/submit', listing)).status, 409)
  assert.equal(sql.prepare('SELECT count(*) n FROM employers').get()!.n, 1)
  sql.prepare('UPDATE jobs SET active=1,posted_at=? WHERE id=?').run(new Date().toISOString(), reference)
  const item = await (await request('/api/jobs/' + reference)).json()
  assert.equal(item.title, listing.title)
  assert.equal(item.email, undefined)
  assert.equal(item.plan, undefined)
  assert.doesNotMatch(await (await request('/jobs/' + reference)).text(), /hiring@example.org/)
})

test('cross-origin and oversized forms, unsupported plans and non-HTTPS redirects are rejected', async () => {
  const { request } = site()
  assert.equal((await request('/api/submit', listing, 'https://outside.example')).status, 403)
  assert.equal((await request('/api/submit', { ...listing, description: 'Z'.repeat(22000) })).status, 413)
  for (const part of [
    { url: 'http://example.org' },
    { url: 'https://user:pass@example.org/' },
    { plan: 'vip' },
    { permission: '' },
  ]) {
    assert.equal((await request('/api/submit', { ...listing, ...part })).status, 400)
  }
})

test('forms respect a bounded counter and never record the raw IP', async () => {
  const { db, sql } = site()
  assert.equal(await withinQuota(db, '127.0.0.1', 1, 60), true)
  assert.equal(await withinQuota(db, '127.0.0.1', 1, 60), false)
  assert.equal(await withinQuota(db, '192.0.2.1', 1, 60), true)
  assert.doesNotMatch(JSON.stringify(sql.prepare('SELECT * FROM quotas').all()), /127\.0\.0\.1|192\.0\.2\.1/)
})

test('the seven-day comparison excludes new sources and hides small samples', async () => {
  const { db, sql, seed } = site()
  for (let i = 0; i < 31; i++) seed('a' + i, i % 2 ? 'ashby:one' : 'ashby:two')
  seed('new', 'ashby:three')
  seed('direct', 'direct')
  await snapshot(db)
  await snapshot(db)
  assert.equal((await market(db)).Design.comparison, null)
  sql.exec("UPDATE market_samples SET day=date('now','-7 days') WHERE source!='ashby:three'")
  const summary = await market(db)
  assert.deepEqual(summary.Design.comparison, { earlier: 31, now: 31, sources: 2 })
  assert.deepEqual(summary.Design.topics[0], ['Figma', 32])
  assert.equal(summary.Design.roles, 32)
})

test('saved IDs and search terms are literal and server-rendered data cannot break out of JSON', async () => {
  const { seed, sql, request } = site()
  seed('valid')
  sql.prepare('UPDATE jobs SET title=?').run('</script><script>alert(1)</script>')
  const response = await request('/')
  assert.equal(response.status, 200)
  assert.doesNotMatch(await response.text(), /<script>alert\(1\)/)
  for (const query of ['q=%25', 'ids=invalid', 'q=%27%20OR%201%3D1', 'ids=']) {
    assert.equal((await (await request('/api/jobs?' + query)).json()).total, 0)
  }
})

test('NYC and SF collections enforce geography and distinguish explicitly senior roles', async () => {
  const { request, sql, seed } = site()
  seed('core')
  seed('lead')
  seed('pm')
  sql.exec(
    "UPDATE jobs SET title='Forward Deployed Engineer',location='New York, NY' WHERE id='core'; UPDATE jobs SET title='Senior Solutions Architect',location='San Francisco' WHERE id='lead'; UPDATE jobs SET title='AI Product Manager',location='San Francisco, CA' WHERE id='pm'",
  )
  const ids = async (q: string) =>
    (await (await request('/api/jobs?' + q)).json()).jobs.map((j: { id: string }) => j.id)
  assert.deepEqual(await ids('collection=delivery&location=NYC'), ['core'])
  assert.deepEqual(await ids('collection=product&location=SF'), ['pm'])
  assert.deepEqual(await ids('collection=delivery&location=旧金山'), [])
})
test('pilot interest is private, deduplicated and requires consent, without creating a listing', async () => {
  const { request, sql } = site()
  const form = {
    organization: 'Research Group',
    offer: 'launch',
    timeline: 'now',
    consent: 'yes',
    email: 'test@example.org',
    need: 'AI implementation',
    channel: 'workshop',
  }
  for (const key of ['offer', 'timeline', 'consent'])
    assert.equal((await request('/api/pilot', { ...form, [key]: 'bad' })).status, 400)
  for (let i = 0; i < 2; i++) assert.equal((await request('/api/pilot', form)).status, 202)
  assert.equal(sql.prepare('SELECT count(*) n FROM pilot_requests').get()!.n, 1)
  assert.equal(sql.prepare('SELECT count(*) n FROM jobs').get()!.n, 0)
  assert.equal((await request('/api/pilot')).status, 404)
  assert.doesNotMatch(await (await request('/hire')).text(), /test@example.org/)
})
test('project analytics count known actions but never store notes or arbitrary channel strings', async () => {
  const { request, sql } = site()
  assert.equal(
    (await request('/api/activity', { action: 'project_export', notes: 'secret', channel: 'secret' })).status,
    200,
  )
  assert.equal((await request('/api/activity', { action: 'other' })).status, 400)
  assert.equal(sql.prepare('SELECT metric FROM daily').get()!.metric, 'project_export_direct')
})

test('Kit analytics enforce the origin, event schema and independent quota without storing brief text', async () => {
  const { request, sql } = site()
  const event = { action: 'plan', channel: 'guide' }
  const url = '/api/kit/activity'
  assert.equal((await request(url, event, 'https://outside.example')).status, 403)
  for (const invalid of [
    { ...event, workflow: 'PRIVATE' },
    { ...event, action: 'arbitrary' },
    { ...event, channel: 'PRIVATE' },
  ])
    assert.equal((await request(url, invalid)).status, 400)
  for (let i = 0; i < 60; i++) assert.equal((await request(url, event)).status, 200)
  assert.equal((await request(url, event)).status, 429)
  assert.deepEqual(
    sql
      .prepare('SELECT metric,total FROM daily')
      .all()
      .map((r) => [r.metric, r.total]),
    [['kit_step_plan_guide', 60]],
  )
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM kit_orders').get()?.n, 0)
  assert.equal((await request('/api/activity', { action: 'project_start', channel: 'direct' })).status, 200)
})

test('The guide index, sitemap and six free guides use only public example links', async () => {
  const { request } = site()
  const index = await (await request('/interview-guides')).text()
  const xml = await (await request('/sitemap.xml')).text()
  const slugs = new Set([...index.matchAll(/href="\/interview-guides\/([a-z-]+)"/g)].map((m) => m[1]))
  assert.equal(slugs.size, 6)
  for (const slug of slugs) {
    assert.ok(xml.includes('/interview-guides/' + slug + '<'))
    const detail = await (await request('/interview-guides/' + slug)).text()
    assert.equal(detail.match(/<strong>Follow-up/g)?.length, 3)
    assert.ok(detail.includes('href="/kit?via=guide&amp;track=' + slug + '"'))
    assert.doesNotMatch(detail, /checkoutUrl|#access=|buy\.stripe\.com|kit_catalogues/)
  }
})
