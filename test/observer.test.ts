import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import observer, { observe } from '../observer/worker'
import { assessObserver, observerSQL } from '../scripts/check-observer.mjs'

const minute = 60000,
  hour = 60 * minute
const stamp = (ms: number) => new Date(ms).toISOString()
const now = Date.parse('2026-12-25T10:11:00Z')

function fixture() {
  const sql = new DatabaseSync(':memory:')
  sql.exec(readFileSync('migrations/0007_observer.sql', 'utf8'))
  const db = {
    prepare(query: string) {
      assert.match(query, /^(INSERT OR IGNORE INTO|DELETE FROM) observer_checks/)
      return {
        bind:
          (...args: SQLInputValue[]) =>
          () =>
            sql.prepare(query).run(...args),
      }
    },
    async batch(queries: (() => void)[]) {
      queries.forEach((q) => q())
    },
  }
  const report = () => {
    const [first, rows] = observerSQL(now).split(';')
    assert.ok([first, rows].every((q: string) => q.startsWith('SELECT ')))
    return assessObserver(sql.prepare(first).get()?.first_at, sql.prepare(rows).all(), now)
  }
  return { sql, db, report }
}

test('observer has no HTTP handler, credentials, routes, service bindings or private API requests', async (t) => {
  const { sql, db, report } = fixture()
  t.after(() => sql.close())
  t.mock.method(Date, 'now', () => now)
  const config = JSON.parse(readFileSync('observer/wrangler.jsonc', 'utf8'))
  const master = JSON.parse(readFileSync('wrangler.jsonc', 'utf8'))
  assert.deepEqual(Object.keys(observer), ['scheduled'])
  assert.equal(config.name, 'jobx-us-observer')
  assert.equal(config.workers_dev, false)
  assert.equal(config.preview_urls, false)
  assert.equal(config.compatibility_date, master.compatibility_date)
  assert.equal(config.d1_databases[0].database_id, master.d1_databases[0].database_id)
  for (const key of ['routes', 'route', 'vars', 'services', 'secrets_store_secrets'])
    assert.equal(config[key], undefined)
  const calls: string[] = []
  await observe(db, async (url, options) => {
    const address = new URL(url)
    assert.equal(address.origin, 'https://jobx.us')
    assert.equal(options.redirect, 'error')
    assert.equal(options.headers, undefined)
    calls.push(options.method + ' ' + address.pathname)
    switch (address.pathname) {
      case '/api/kit/offer':
        return Response.json({ price: 49900, checkout: 'live', currency: 'usd' })
      case '/api/health':
        return Response.json({ jobs: 1200, companies: 24, refreshed: 24 })
      case '/api/status':
        return Response.json({
          ok: true,
          issues: [],
          checkedAt: stamp(now - 4 * minute),
          latestSyncAt: stamp(now - hour),
        })
      case '/api/kit/sample':
        return Response.json({ markdown: 'nonpublic_text'.repeat(12) })
      default:
        return new Response(null, { headers: { 'content-type': 'text/html; charset=utf-8' } })
    }
  })
  assert.deepEqual(calls.sort(), [
    'GET /api/health',
    'GET /api/kit/offer',
    'GET /api/kit/sample',
    'GET /api/status',
    'HEAD /interview-guides',
    'HEAD /kit',
  ])
  assert.equal(report().verdict, 'collecting')
  assert.equal(report().failures, 0)
  assert.doesNotMatch(JSON.stringify(sql.prepare('SELECT * FROM observer_checks').all()), /nonpublic_text/)
})

test('demo checkout, stale heartbeat, truncated sample, redirects and failures do not leak responses', async (t) => {
  const { sql, db, report } = fixture()
  t.after(() => sql.close())
  t.mock.method(Date, 'now', () => now)
  await observe(db, async (url) => {
    if (url.endsWith('/offer')) return Response.json({ checkout: 'demo', currency: 'usd', price: 49900 })
    if (url.endsWith('/sample')) return Response.json({ markdown: 'private' })
    if (url.endsWith('/status'))
      return Response.json({
        ok: true,
        issues: [],
        checkedAt: stamp(now - hour),
        latestSyncAt: stamp(now - hour),
      })
    if (url.endsWith('/health')) return new Response('private', { status: 503 })
    if (url.endsWith('/kit')) return new Response(null, { status: 302 })
    throw Error('private@example.org')
  })
  const result = report()
  assert.equal(result.verdict, 'unhealthy')
  assert.equal(result.failures, 1)
  assert.deepEqual(result.latestError.errors.sort(), [
    'guides_unavailable',
    'health_http_503',
    'kit_http_302',
    'offer_content',
    'sample_content',
    'status_content',
  ])
  assert.doesNotMatch(JSON.stringify(sql.prepare('SELECT * FROM observer_checks').all()), /private|example/)
})

test('independent rolling report requires 48 hours, eight witnessed cycles, no failures or long gaps', (t) => {
  const { sql, report } = fixture()
  t.after(() => sql.close())
  const insert = sql.prepare("INSERT INTO observer_checks VALUES(?,'[]',?)")
  for (let i = 0; i <= 192; i++) {
    const at = now - i * 15 * minute
    insert.run(stamp(at), stamp(Math.floor(at / (6 * hour)) * 6 * hour))
  }
  assert.equal(report().cycles, 8)
  assert.equal(report().verdict, 'ready')
  sql.prepare('UPDATE observer_checks SET errors=? WHERE at=?').run('["offer_content"]', stamp(now - hour))
  assert.equal(report().verdict, 'collecting')
  assert.deepEqual(report().latestError.errors, ['offer_content'])
  sql
    .prepare('DELETE FROM observer_checks WHERE at IN (?,?)')
    .run(stamp(now - hour), stamp(now - hour - 15 * minute))
  assert.equal(report().largestGapMinutes, 45)
  assert.equal(report().verdict, 'collecting')
  sql.prepare('DELETE FROM observer_checks WHERE at>?').run(stamp(now - hour))
  assert.equal(report().verdict, 'unhealthy')
})
