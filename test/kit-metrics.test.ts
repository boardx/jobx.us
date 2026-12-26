import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import test, { type TestContext } from 'node:test'
import { kitMetricsQueries, kitMetricsReport, options } from '../scripts/kit-metrics.mjs'

const now = Date.parse('2027-01-25T00:00:00.000Z')
const iso = (ms: number) => new Date(ms).toISOString()
function fixture(t: TestContext) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  for (const name of readdirSync('migrations')
    .filter((n) => n.endsWith('.sql'))
    .sort())
    db.exec(readFileSync('migrations/' + name, 'utf8'))
  function add(
    id: string,
    {
      at = now - 3600000,
      provider = 'live',
      processor = provider,
      org = 'PRIVATE_ORG',
      channel = 'guide',
      state = 'accepted',
      previous = '',
      delay = 3000,
      reversal = -1,
    } = {},
  ) {
    const delivered = state === 'ready' || state === 'accepted'
    db.prepare(
      `INSERT INTO kit_orders(id,token_hash,reference,provider,state,role,workflow,level,focus,
      org_hash,email_hash,channel,timeline,qualified,previous_id,preview,created_at,updated_at,expires_at,
      paid_at,delivered_at,accepted_at,mode)
      VALUES (?,?,?,?,?,'PRIVATE_ROLE','PRIVATE_WORK','level','focus',?,'PRIVATE_EMAIL',?,'now',1,?,
      'PRIVATE_PREVIEW',?,?,?,?,?,?,'guided')`,
    ).run(
      id,
      'token' + id,
      'ref' + id,
      provider,
      state,
      org,
      channel,
      previous || null,
      iso(at - 1),
      iso(at),
      iso(now + 1),
      iso(at),
      delivered ? iso(at + delay) : null,
      state === 'accepted' ? iso(at + delay + 1) : null,
    )
    if (processor)
      db.prepare('INSERT INTO kit_payments VALUES (?,?,?,?,?,49900,?,?)').run(
        'session' + id,
        'intent' + id,
        'PRIVATE_PAYER',
        id,
        processor,
        iso(at),
        'event' + id,
      )
    if (reversal >= 0)
      db.prepare('INSERT INTO kit_reversals VALUES (?,?,?,?)').run(
        'intent' + id,
        reversal === 49900 ? 'refunded' : 'blocked',
        reversal,
        iso(now - 1),
      )
  }
  function report() {
    db.exec('PRAGMA query_only=ON')
    const rows = kitMetricsQueries(now).map((sql: string) => db.prepare(sql).all())
    const result = kitMetricsReport(now, rows)
    assert.doesNotMatch(JSON.stringify([rows, result]), /PRIVATE|@|token_hash|order_id|session_hash|event_id/)
    return result
  }
  return { db, add, report }
}

test('local default, no mixed targets, read-only empty database and unknown outcomes', (t) => {
  assert.equal(options([]).remote, undefined)
  assert.equal(options(['--remote']).remote, true)
  assert.throws(() => options(['--remote', '--persist-to', 'x']))
  assert.throws(() => options(['--remote', '--local']))
  assert.throws(() => options(['--command', 'anything']))
  const r = fixture(t).report()
  assert.equal(r.periods.rolling30.paid, 0)
  assert.equal(r.periods.year2027.avg_delivery_seconds, null)
  assert.equal(r.first_30_day_target.verified, 'unknown')
  for (const k of ['costs', 'bank_settlement', 'reconciliation', 'recognized_revenue', 'human_interventions'])
    assert.ok(r.unknown.includes(k))
})

test('exclude simulated payments, unverified state changes, disputes and refunds', (t) => {
  const { db, add, report } = fixture(t)
  add('PRIVATE_ONE')
  add('demo', { provider: 'demo' })
  add('fake', { processor: '' })
  add('wrong', { processor: 'demo' })
  add('invalid')
  db.exec("UPDATE kit_payments SET event_id='' WHERE order_id='invalid'")
  add('refunded', { reversal: 49900, state: 'refunded' })
  add('partial', { reversal: 900, state: 'blocked' })
  add('disputed', { reversal: 0 })
  db.prepare(
    "INSERT INTO kit_payments VALUES('PRIVATE_SESSION','PRIVATE_INTENT','PRIVATE_PAYER',NULL,'live',49900,?,'PRIVATE_EVENT')",
  ).run(iso(now))
  const {
    periods: { rolling30: r },
    queue_now: q,
  } = report()
  assert.equal(r.notifications.notifications, 5)
  assert.equal(r.notifications.notified_cents, 249500)
  assert.equal(r.notifications.unmatched, 1)
  assert.equal(r.notifications.reversed_or_held, 3)
  assert.equal(r.notifications.excluded_cents, 149700)
  assert.equal(r.notifications.refunds_reported_cents, 50800)
  assert.equal(r.paid, 1)
  assert.equal(r.matched_unreversed_notice_cents, 49900)
  assert.equal(r.accepted_face_value_cents, 49900)
  assert.equal(q.unmatched_open, 1)
  assert.equal(q.unverified_payment_state, 4)
})

test('repeat requires earlier accepted linked purchase by same organization, count once', (t) => {
  const { add, report } = fixture(t)
  add('first', { at: now - 35 * 86400000 })
  add('second', { previous: 'first' })
  add('third', { previous: 'first', channel: 'referral' })
  add('fourth', { previous: 'first', org: 'PRIVATE_OTHER' })
  add('fifth', { previous: 'fourth', org: 'PRIVATE_OTHER' })
  const r = report().periods.rolling30
  assert.equal(r.paid, 4)
  assert.equal(r.paid_orgs, 2)
  assert.equal(r.first_paid_orgs, 1)
  assert.equal(r.repeat_paid_orgs, 1)
  assert.equal(r.repeat_accepted_orgs, 1)
  assert.equal(r.self_qualified_accepted_orgs, 2)
  assert.equal(r.channels.length, 2)
})

test('Shanghai year and D+30 end boundaries, separate notification and delivery dates', (t) => {
  const { add, report } = fixture(t)
  add('old', { at: Date.parse('2026-12-31T15:59:59.000Z') })
  add('new', { at: Date.parse('2027-01-24T16:00:00.000Z') })
  const { year2027, firstSale } = report().periods
  assert.equal(year2027.paid, 1)
  assert.equal(year2027.accepted, 2)
  assert.equal(firstSale.paid, 1)
  assert.equal(firstSale.accepted, 1)
})

test('aggregate delivery latency, backlog, support actions and allowlisted sources only', (t) => {
  const { add, db, report } = fixture(t)
  add('waiting', { state: 'building' })
  add('late', { state: 'ready', delay: 901000, channel: 'PRIVATE@invalid.example' })
  db.exec(`UPDATE kit_orders SET help_at=paid_at,refund_requested_at=paid_at,attempts=2 WHERE id='late';
    INSERT INTO daily VALUES ('2027-01-25','guide_PRIVATE@invalid.example',42),
    ('2027-01-25','guide_ai-operations',3),('2027-01-25','kit_entry_guide',2)`)
  const {
    periods: { rolling30: r },
    queue_now: q,
    unverified_traffic_last_30_utc_dates: traffic,
  } = report()
  assert.equal(r.delivered_over_15m, 1)
  assert.equal(r.avg_delivery_seconds, 901)
  assert.equal(r.guided_ready, 1)
  assert.equal(r.retried_paid_orders, 1)
  assert.equal(r.orders_with_latest_help, 1)
  assert.equal(r.refund_requests, 1)
  assert.equal(q.requests_without_full_refund, 1)
  assert.equal(q.awaiting_delivery, 1)
  assert.equal(q.overdue_15m, 1)
  assert.equal(q.awaiting_acceptance, 1)
  assert.equal(traffic.length, 2)
  assert.equal(r.channels[1].channel, 'other')
})

test('count the first checkout start per live order even after it leaves checkout', (t) => {
  const { db, add, report } = fixture(t)
  add('paid')
  add('demo', { provider: 'demo' })
  const start = db.prepare("INSERT INTO kit_events(order_id, kind, at) VALUES(?, 'checkout', ?)")
  for (const id of ['paid', 'paid', 'demo']) start.run(id, iso(now - 3600001))
  const r = report().periods.rolling30
  assert.equal(r.checkout_starts, 1)
  assert.equal(r.channels[0].checkout_starts, 1)
})
