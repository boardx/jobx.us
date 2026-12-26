#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

const channels = [
  'guide',
  'hire',
  'post',
  'board',
  'footer',
  'community',
  'referral',
  'partner',
  'content',
  'workshop',
  'employer',
  'projects',
  'search',
  'agent',
  'direct',
]
const guides = [
  'index',
  'forward-deployed-engineer',
  'solutions-engineer',
  'ai-product-manager',
  'ai-operations',
  'ai-evaluation-analyst',
  'ai-implementation-specialist',
]
const actions = ['sample', 'plan', 'edit', 'approval', 'budget', 'details', 'mismatch', 'export', 'repeat']
const steps = actions.flatMap((action) => channels.map((channel) => 'kit_step_' + action + '_' + channel))
const literalList = (values) => values.map((v) => "'" + v + "'").join(',')
const iso = (ms) => new Date(ms).toISOString()
const day = 86400000
const windows = (now) => ({
  rolling30: [iso(now - 30 * day), iso(now + 1)],
  firstSale: ['2026-12-24T16:00:00.000Z', '2027-01-24T16:00:00.000Z'],
  year2027: ['2026-12-31T16:00:00.000Z', '2027-12-31T16:00:00.000Z'],
})

// Only fixed enums, aggregate numbers and locally generated timestamps leave D1.
export function kitMetricsQueries(now = Date.now()) {
  const at = iso(now)
  const periods = Object.entries(windows(now))
    .map(([k, [a, b]]) => "('" + k + "','" + a + "','" + b + "')")
    .join(',')
  const base = `WITH periods(period,lo,hi) AS (VALUES ${periods}),
    payments AS (
      SELECT p.order_id,p.intent,p.paid_at,p.amount,r.kind reversal,r.reported_at,
        min(p.amount,max(0,coalesce(r.amount,0))) reported_cents
      FROM kit_payments p LEFT JOIN kit_reversals r ON r.intent=p.intent
      WHERE p.provider='live' AND p.amount=49900 AND p.paid_at<='${at}' AND julianday(p.paid_at) IS NOT NULL
        AND p.event_id!='' AND p.session_hash!='' AND p.intent!=''
    ), starts AS (
      SELECT order_id,min(at) started_at FROM kit_events
      WHERE kind='checkout' AND at<='${at}' GROUP BY order_id
    ), orders AS (
      SELECT o.id,o.previous_id,nullif(o.org_hash,'') org,o.created_at,o.state,o.qualified,
        CASE WHEN o.channel IN (${literalList(channels)}) THEN o.channel ELSE 'other' END channel,
        s.started_at,o.help_at,o.refund_requested_at,o.attempts,o.mode,o.updated_at,
        p.amount,
        CASE WHEN p.reversal IS NULL AND o.state IN ('paid','building','blocked','ready','accepted')
          AND o.paid_at=p.paid_at THEN p.paid_at END paid,
        o.delivered_at,o.accepted_at
      FROM kit_orders o LEFT JOIN starts s ON s.order_id=o.id LEFT JOIN payments p ON p.order_id=o.id
      WHERE o.provider='live' AND o.version='interview_kit_499_v1' AND o.price=49900 AND o.created_at<='${at}'
    ), valid AS (
      SELECT *,CASE WHEN state IN ('ready','accepted') AND delivered_at>=paid AND delivered_at<='${at}'
        AND julianday(delivered_at) IS NOT NULL THEN delivered_at END ready,
        CASE WHEN state='accepted' AND accepted_at>=delivered_at AND delivered_at>=paid
        AND accepted_at<='${at}' AND julianday(delivered_at) IS NOT NULL AND julianday(accepted_at) IS NOT NULL THEN accepted_at END accepted,
        min(paid) OVER(PARTITION BY org) first_paid
      FROM orders
    ), activity AS (
      SELECT v.*,prior.id IS NOT NULL repeat_candidate,
        round((julianday(v.ready)-julianday(v.paid))*86400,3) seconds
      FROM valid v LEFT JOIN valid prior ON v.previous_id=prior.id AND v.org=prior.org
        AND prior.accepted<v.paid
    )`
  const during = (field) => `(${field}>=lo AND ${field}<hi AND ${field}<='${at}')`
  const count = (condition, name, expr = '*') => `count(${expr}) FILTER(WHERE ${condition}) AS ${name}`
  const amount = (condition, name, expr = 'amount') =>
    `coalesce(sum(${expr}) FILTER(WHERE ${condition}),0) AS ${name}`
  const flow = [
    count(during('created_at'), 'quotes'),
    count(during('started_at'), 'checkout_starts'),
    count(during('created_at') + ' AND qualified=1', 'self_qualified_orgs', 'DISTINCT org'),
    ...['paid', 'ready', 'accepted'].flatMap((k) => [
      count(during(k), k),
      count(during(k), k + '_orgs', 'DISTINCT org'),
    ]),
    count(during('paid') + ' AND first_paid=paid', 'first_paid_orgs', 'DISTINCT org'),
    count(during('paid') + ' AND repeat_candidate', 'repeat_paid_orgs', 'DISTINCT org'),
    count(during('accepted') + ' AND repeat_candidate', 'repeat_accepted_orgs', 'DISTINCT org'),
  ].join(',')
  return [
    `${base} SELECT period,${flow},
      ${amount(during('paid'), 'matched_unreversed_notice_cents')},
      ${amount(during('accepted'), 'accepted_face_value_cents')},
      ${count(during('accepted') + ' AND qualified=1', 'self_qualified_accepted_orgs', 'DISTINCT org')},
      ${count(during('ready') + " AND mode='ai'", 'ai_ready')},
      ${count(during('ready') + " AND mode='guided'", 'guided_ready')},
      ${count(during('ready') + ' AND seconds>900', 'delivered_over_15m')},
      round(avg(seconds) FILTER(WHERE ${during('ready')}),2) AS avg_delivery_seconds,
      max(seconds) FILTER(WHERE ${during('ready')}) AS max_delivery_seconds,
      ${count(during('help_at'), 'orders_with_latest_help')},
      ${count(during('refund_requested_at'), 'refund_requests')},
      ${count(during('paid') + ' AND attempts>1', 'retried_paid_orders')},
      ${count(during('paid') + " AND state='blocked'", 'blocked_without_reversal')}
      FROM periods LEFT JOIN activity ON 1 GROUP BY period`,
    `${base} SELECT period,channel,${flow} FROM periods JOIN activity
       ON ${['created_at', 'started_at', 'paid', 'ready', 'accepted'].map(during).join(' OR ')}
       GROUP BY period,channel ORDER BY period,channel`,
    `${base} SELECT period,
      ${count(during('p.paid_at'), 'notifications')},
      ${amount(during('p.paid_at'), 'notified_cents', 'p.amount')},
      ${count(during('p.paid_at') + ' AND o.id IS NULL', 'unmatched')},
      ${count(during('p.paid_at') + ' AND p.reversal IS NOT NULL', 'reversed_or_held')},
      ${amount(during('p.paid_at') + ' AND p.reversal IS NOT NULL', 'excluded_cents', 'p.amount')},
      ${count(during('p.reported_at') + " AND p.reversal='refunded'", 'full_refunds_reported')},
      ${count(during('p.reported_at') + " AND p.reversal!='refunded'", 'disputes_or_partial_reported')},
      ${amount(during('p.reported_at'), 'refunds_reported_cents', 'p.reported_cents')}
      FROM periods LEFT JOIN payments p ON 1 LEFT JOIN orders o ON p.order_id=o.id GROUP BY period`,
    `${base} SELECT
      count(*) FILTER(WHERE paid IS NOT NULL AND state IN ('paid','building')) AS awaiting_delivery,
      count(*) FILTER(WHERE state IN ('paid','building') AND paid<'${iso(now - 900000)}') AS overdue_15m,
      count(*) FILTER(WHERE state='blocked') AS blocked,
      count(*) FILTER(WHERE ready IS NOT NULL AND accepted IS NULL) AS awaiting_acceptance,
      count(*) FILTER(WHERE state IN ('paid','building','ready','accepted') AND paid IS NULL) AS unverified_payment_state,
      count(*) FILTER(WHERE refund_requested_at IS NOT NULL AND state!='refunded') AS requests_without_full_refund,
      (SELECT count(*) FROM payments p LEFT JOIN orders o ON o.id=p.order_id WHERE o.id IS NULL AND p.reversal IS NULL) AS unmatched_open
      FROM activity`,
    `SELECT metric,sum(total) requests FROM daily WHERE day BETWEEN '${iso(now - 29 * day).slice(0, 10)}' AND '${at.slice(0, 10)}'
      AND metric IN (${literalList([...channels.map((c) => 'kit_entry_' + c), ...guides.map((g) => 'guide_' + g), ...steps])}) GROUP BY metric ORDER BY metric`,
  ]
}

export function kitMetricsReport(now, results) {
  const [totals, channelsByPeriod, notifications, queue, traffic] = results
  if (results.length !== 5 || queue.length !== 1) throw Error('Incomplete metrics')
  const periods = {}
  for (const [key, [from, until]] of Object.entries(windows(now))) {
    const pick = (rows) => {
      const row = rows.find((r) => r.period === key)
      if (!row) throw Error('Missing period')
      const { period, ...fields } = row
      return fields
    }
    periods[key] = {
      from,
      until_exclusive: until,
      started: iso(now) >= from,
      ...pick(totals),
      notifications: pick(notifications),
      channels: channelsByPeriod.filter((r) => r.period === key).map(({ period, ...row }) => row),
    }
  }
  return {
    observed_at: iso(now),
    currency: 'USD',
    scope: 'live notices only, unverified organizations. Not bank settlement or recognized revenue.',
    first_30_day_target: {
      deadline_shanghai: '2027-01-24',
      independent_external_buyers: 1,
      settled_orders: 1,
      autonomous_accepted_deliveries: 1,
      verified: 'unknown',
    },
    target_2027_service_revenue_usd: 1000000,
    unknown: [
      'external_customer_identity',
      'independent_repurchase',
      'actual_download',
      'bank_settlement',
      'reconciliation',
      'recognized_revenue',
      'costs',
      'contribution',
      'human_interventions',
      'autonomous_days',
      'support_topics',
    ],
    periods,
    queue_now: queue[0],
    unverified_traffic_last_30_utc_dates: traffic,
  }
}

export function options(args) {
  const { values } = parseArgs({
    args,
    options: {
      local: { type: 'boolean' },
      remote: { type: 'boolean' },
      'persist-to': { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  })
  if (values.remote && (values.local || values['persist-to'] !== undefined)) throw Error('Invalid target')
  if (values['persist-to']?.startsWith('-')) throw Error('Invalid local path')
  return values
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const opts = options(process.argv.slice(2))
    if (opts.help)
      console.log(
        'node scripts/kit-metrics.mjs [--local [--persist-to DIR] | --remote]  (read-only, default local)',
      )
    else {
      const now = Date.now()
      const args = [
        'node_modules/wrangler/bin/wrangler.js',
        'd1',
        'execute',
        'DB',
        opts.remote ? '--remote' : '--local',
        '--json',
        '--command',
        kitMetricsQueries(now).join(';'),
      ]
      if (opts['persist-to']) args.push('--persist-to', opts['persist-to'])
      const rows = JSON.parse(
        execFileSync(process.execPath, args, {
          cwd: new URL('..', import.meta.url),
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore'],
          env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
        }),
      )
      if (!Array.isArray(rows) || rows.some((s) => !s.success || !Array.isArray(s.results)))
        throw Error('Query failed')
      console.log(
        JSON.stringify(
          {
            database: opts.remote ? 'remote' : 'local',
            ...kitMetricsReport(
              now,
              rows.map((s) => s.results),
            ),
          },
          null,
          2,
        ),
      )
    }
  } catch {
    console.error('Kit metrics unavailable. Check flags, Wrangler and D1 migrations. No order data printed.')
    process.exitCode = 1
  }
}
