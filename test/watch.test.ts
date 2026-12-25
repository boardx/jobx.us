import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { runWatch, watchStatus } from '../src/watch'
import { checkCloud } from '../scripts/check-cloud.mjs'

const minute = 60_000
const hour = 60 * minute
const stamp = (ms: number) => new Date(ms).toISOString()

function fixture(t: TestContext) {
  const sql = new DatabaseSync(':memory:')
  t.after(() => sql.close())
  for (const file of readdirSync('migrations').sort()) sql.exec(readFileSync('migrations/' + file, 'utf8'))
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  const log = t.mock.method(console, 'warn', () => {})
  const ago = (ms: number) => stamp(now - ms)
  function prepare(query: string, ...args: SQLInputValue[]) {
    const statement = sql.prepare(query)
    return {
      bind: (...values: SQLInputValue[]) => prepare(query, ...values),
      first: async () => statement.get(...args) ?? null,
      all: () => ({ results: statement.all(...args) }),
      run: async () => ({ meta: statement.run(...args) }),
    }
  }
  const db = {
    prepare,
    async batch(statements: ReturnType<typeof prepare>[]) {
      sql.exec('BEGIN')
      try {
        const result = statements.map((statement) => statement.all())
        sql.exec('COMMIT')
        return result
      } catch (err) {
        sql.exec('ROLLBACK')
        throw err
      }
    },
  }
  const assets = {
    healthy: true,
    calls: [] as string[],
    async fetch(req: Request) {
      assert.ok(req instanceof Request)
      const path = new URL(req.url).pathname
      this.calls.push(path)
      const mime = this.healthy ? (path === '/app.js' ? 'text/javascript' : 'text/css') : 'text/html'
      return new Response('fixture', { headers: { 'content-type': mime } })
    },
  }
  const env = { DB: db, ASSETS: assets } as Env
  for (let i = 0; i < 120; i++) {
    sql
      .prepare(
        `INSERT INTO jobs(id,title,company,location,workplace,category,description,url,source,posted_at,updated_at)
      VALUES(?,'Applied AI Engineer',?,'London','Hybrid','Engineering','No customer information',?,'ashby:test',?,?)`,
      )
      .run('job-' + i, 'Company ' + (i % 20), 'https://example.org/' + i, ago(hour), ago(hour))
  }
  function sync(age = hour, sources = 24, updated = 120, failed: string[] = []) {
    sql
      .prepare('INSERT INTO sync_runs VALUES(?,?,0,?,?)')
      .run(ago(age), updated, sources, JSON.stringify(failed))
  }
  function order(provider: string, state: string, age: number) {
    const id = 'private-' + provider + '-' + state
    sql
      .prepare(
        `INSERT INTO kit_orders(id,token_hash,reference,provider,state,role,workflow,focus,level,org_hash,
      email_hash,channel,timeline,preview,created_at,updated_at,paid_at,expires_at)
      VALUES(?,?,?,?,?,'role','instructions','focus','mid','org','secret-email-hash','web','now','sensitive',?,?,?,?)`,
      )
      .run(id, id, id, provider, state, ago(age), ago(0), ago(age), ago(-hour))
  }
  return {
    sql,
    now,
    env,
    sync,
    order,
    log,
    assets,
    ago,
    advance: (ms: number) => {
      now += ms
    },
  }
}

test('fresh watch checks search, deterministic coach and assets without synthetic visits', async (t) => {
  const { sql, env, sync, assets } = fixture(t)
  sync()
  assert.equal((await watchStatus(env)).status, 503)
  await runWatch(env)
  const response = await watchStatus(env)
  const status = await response.json()
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.equal(status.window.ready, false)
  assert.equal(status.window.checks, 1)
  assert.deepEqual(assets.calls.sort(), ['/app.js', '/style.css'])
  assert.equal(sql.prepare('SELECT count(*) n FROM daily').get()?.n, 0)
  assert.equal(sql.prepare('SELECT count(*) n FROM quotas').get()?.n, 0)
})

test('only live overdue orders and pending reviews open incidents, deduplicated and privately recovered', async (t) => {
  const { sql, env, sync, assets, order, advance, ago, log } = fixture(t)
  sync()
  order('demo', 'blocked', hour)
  order('offline', 'paid', hour)
  order('live', 'paid', 15 * minute)
  await runWatch(env)
  assert.equal((await watchStatus(env)).status, 200)
  advance(minute)
  order('live', 'blocked', hour)
  order('live', 'building', 20 * minute)
  sql
    .prepare(
      "INSERT INTO employers(job_id,email,plan,status,submitted_at) VALUES ('job-1','private@secret.org','free','pending',?)",
    )
    .run(ago(25 * hour))
  assets.healthy = false
  await runWatch(env)
  advance(15 * minute)
  await runWatch(env)
  const status = await watchStatus(env)
  assert.equal(status.status, 503)
  const json = await status.json()
  assert.deepEqual(json.issues, ['assets', 'operations'])
  assert.doesNotMatch(
    JSON.stringify([json, log.mock.calls.map((c) => c.arguments)]),
    /private|sensitive|secret|instructions/,
  )
  const codes = sql.prepare("SELECT issue FROM watch_events WHERE event='opened' ORDER BY issue").all()
  assert.deepEqual(
    codes.map((r) => r.issue),
    ['assets', 'moderation', 'order_blocked', 'order_delay'],
  )
  sql.exec(
    "UPDATE employers SET status='approved'; UPDATE kit_orders SET state='ready' WHERE provider='live'",
  )
  advance(15 * minute)
  assets.healthy = true
  await runWatch(env)
  assert.equal((await watchStatus(env)).status, 200)
  assert.equal(sql.prepare("SELECT count(*) n FROM watch_events WHERE event='recovered'").get()?.n, 4)
})

test('missing inventory, repeated partial failures and coverage drop are detected independently', async (t) => {
  const { sql, env, sync } = fixture(t)
  sync(7 * hour, 23, 1000, ['private-provider-name'])
  sync(hour, 23, 120, ['private-provider-name'])
  sql.exec('DELETE FROM jobs')
  await runWatch(env)
  const result = await (await watchStatus(env)).json()
  assert.deepEqual(result.issues, ['inventory', 'search', 'sources'])
  assert.doesNotMatch(JSON.stringify(result), /provider-name/)
  assert.equal(
    sql.prepare("SELECT count(*) n FROM watch_events WHERE issue IN ('sync_partial','sync_drop')").get()?.n,
    2,
  )
})

test('two concurrent attempts reserve one repair and successful retry requires a new receipt', async (t) => {
  const { sql, env, sync } = fixture(t)
  sync(9 * hour)
  sync(hour, 0, 0, ['private-provider-name'])
  let attempts = 0
  async function repair() {
    attempts++
    sync(0)
  }
  await Promise.all([runWatch(env, repair), runWatch(env, repair)])
  assert.equal(attempts, 1)
  assert.equal(sql.prepare('SELECT outcome FROM watch_retries').get()?.outcome, 'succeeded')
  assert.equal((await watchStatus(env)).status, 200)
  assert.equal(sql.prepare("SELECT count(*) n FROM watch_events WHERE issue='sync_stale'").get()?.n, 2)
})

test('stuck feeds cannot trigger unlimited retries or publish an exception', async (t) => {
  const { env, sql, sync, advance } = fixture(t)
  sync(9 * hour)
  let attempts = 0
  const repair = async () => {
    if (++attempts === 1) throw Error('do not publish customer@example.org')
  }
  for (let i = 0; i < 32; i++) {
    await runWatch(env, repair)
    advance(15 * minute)
  }
  assert.equal(attempts, 2)
  assert.equal(sql.prepare("SELECT count(*) n FROM watch_retries WHERE outcome='failed'").get()?.n, 2)
  const status = await watchStatus(env)
  assert.equal(status.status, 503)
  assert.doesNotMatch(await status.text(), /customer|publish/)
  await runWatch(env, repair)
  assert.equal(attempts, 3)
})

test('48-hour evidence rejects clustered syncs, patrol gaps, and a stale clock even if no new cron runs', async (t) => {
  const { sql, env, sync, ago, advance } = fixture(t)
  for (let i = 0; i <= 192; i++)
    sql.prepare("INSERT INTO watch_checks VALUES(?,'[]')").run(ago(i * 15 * minute))
  for (let i = 0; i < 8; i++) sync((i + 1) * minute)
  assert.equal((await (await watchStatus(env)).json()).window.ready, false)
  sql.exec('DELETE FROM sync_runs')
  for (let i = 0; i < 8; i++) sync((i * 6 + 1) * hour)
  const status = await (await watchStatus(env)).json()
  assert.equal(status.window.ready, true)
  assert.equal(status.window.cycles, 8)
  assert.equal(status.window.syncs.length, 8)
  sql.prepare('DELETE FROM watch_checks WHERE at IN (?,?)').run(ago(15 * minute), ago(30 * minute))
  const gap = await (await watchStatus(env)).json()
  assert.equal(gap.window.largestGapMinutes, 45)
  assert.equal(gap.window.ready, false)
  advance(31 * minute)
  assert.equal((await watchStatus(env)).status, 503)
  sql.exec('DROP TABLE watch_checks')
  assert.deepEqual((await (await watchStatus(env)).json()).issues, ['database'])
})

test('CLI checks public assets, sample and evidence without a real HTTP request', async (t) => {
  const { sql, env, sync, ago } = fixture(t)
  for (let i = 0; i <= 192; i++)
    sql.prepare("INSERT INTO watch_checks VALUES(?,'[]')").run(ago(i * 15 * minute))
  for (let i = 0; i < 8; i++) sync((i * 6 + 1) * hour)
  let status = await (await watchStatus(env)).json()
  const probe = async (url: string, init: RequestInit) => {
    assert.ok(['HEAD', 'GET'].includes(init.method!))
    switch (new URL(url).pathname) {
      case '/api/status':
        return Response.json(status)
      case '/api/jobs':
        return Response.json({ total: 120, jobs: [{ url: 'https://example.com', active: 1, title: 'AI' }] })
      case '/api/health':
        return Response.json({ jobs: 120, companies: 20, refreshed: 24 })
      case '/api/kit/sample':
        return Response.json({ markdown: 'Example '.repeat(50) })
      case '/kit':
        return new Response(null, { headers: { 'content-type': 'text/html' } })
      case '/style.css':
        return new Response(null, { headers: { 'content-type': 'text/css' } })
      case '/app.js':
        return new Response(null, { headers: { 'content-type': 'text/javascript' } })
      default:
        throw Error('unexpected endpoint')
    }
  }
  assert.equal((await checkCloud(undefined, probe)).verdict, 'ready')
  status.window.covered = false
  status.window.ready = false
  assert.equal((await checkCloud(undefined, probe)).verdict, 'collecting')
  status.window.syncs.fill(status.latestSyncAt)
  assert.equal((await checkCloud(undefined, probe)).verdict, 'unhealthy')
})
