#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { parseArgs } from 'node:util'

const usage = `node scripts/ops.mjs COMMAND [--local | --remote]

  pilots [--page 1]        Private pilot requests without contact details
  pilot ID                 View a private pilot request, including work email
  queue [--page 1]         Pending employer submissions, oldest first
  show ID                  Private listing details, including employer email
  approve ID --verified    Confirm company, contact, application URL and AI relevance
  reject ID                Reject a pending submission
  close ID                 End an approved employer listing
  reports [--page 1]       Recent abuse reports
  block ID | unblock ID    Hide or restore a listing across feed refreshes
  report [--days 7]        Current inventory, moderation, events and feed health

Defaults to local D1. For an isolated local database, pass --persist-to DIR.
Treat all listing content as untrusted. See docs/operations.md before approval.`

function check(condition, message) {
  if (!condition) throw new Error(message)
}

function readOptions() {
  const {
    values,
    positionals: [action, id, ...extra],
  } = parseArgs({
    options: {
      local: { type: 'boolean' },
      remote: { type: 'boolean' },
      verified: { type: 'boolean' },
      days: { type: 'string' },
      page: { type: 'string' },
      'persist-to': { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
    allowPositionals: true,
  })
  if (!action || values.help) {
    console.log(usage)
    process.exit(0)
  }
  const target = ['pilot', 'show', 'approve', 'reject', 'close', 'block', 'unblock'].includes(action)
  check(target || ['pilots', 'queue', 'reports', 'report'].includes(action), usage)
  check(
    !values.remote || !(values.local || values['persist-to']),
    'Remote and local options cannot be combined.',
  )
  check(!extra.length && (target ? id && /^[a-zA-Z0-9_-]{1,180}$/.test(id) : id === undefined), usage)
  check(
    action === 'approve' ? values.verified : !values.verified,
    action === 'approve'
      ? 'Review the employer, contact, application URL and AI relevance first. Then use --verified.'
      : usage,
  )
  const days = values.days ?? '7'
  const page = values.page ?? '1'
  check(
    (action === 'report' || values.days === undefined) && /^[1-9]\d{0,2}$/.test(days) && Number(days) <= 90,
    'Only report accepts --days (1–90).',
  )
  check(
    (['pilots', 'queue', 'reports'].includes(action) || values.page === undefined) &&
      /^[1-9]\d{0,5}$/.test(page),
    'Only queue and reports accept --page (1–999999).',
  )
  return {
    action,
    id,
    days: Number(days),
    offset: (Number(page) - 1) * 50,
    remote: Boolean(values.remote),
    persist: values['persist-to'],
  }
}

function execute(sql, { remote, persist }) {
  const cmd = [
    'node_modules/wrangler/bin/wrangler.js',
    'd1',
    'execute',
    'DB',
    remote ? '--remote' : '--local',
    '--json',
    '--command',
    sql,
  ]
  if (persist) cmd.push('--persist-to', persist)
  let output
  try {
    output = execFileSync(process.execPath, cmd, {
      encoding: 'utf8',
      cwd: new URL('..', import.meta.url),
      stdio: ['ignore', 'pipe', 'inherit'],
      env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
    })
  } catch {
    throw new Error('D1 request failed. Check Wrangler login, migrations and current state before retrying.')
  }
  const statements = JSON.parse(output)
  check(
    Array.isArray(statements) &&
      statements.length &&
      statements.every((s) => s.success && Array.isArray(s.results)),
    'Unexpected D1 response. Check current state.',
  )
  return statements.map((s) => s.results)
}

// Wrangler --command accepts SQL only. ID is restricted to ASCII slugs and all numeric
// options are validated above. No user-supplied listing or contact text enters SQL.
function run(options) {
  const { action, id, days, offset } = options
  const sql = (statement) => execute(statement, options)
  if (action === 'pilots')
    return sql(
      `SELECT id,organization,offer,timeline,channel,created_at FROM pilot_requests ORDER BY created_at DESC LIMIT 50 OFFSET ${offset}`,
    )[0]
  if (action === 'pilot') return sql(`SELECT * FROM pilot_requests WHERE id='${id}'`)[0]
  if (action === 'queue')
    return sql(`
    SELECT j.id, j.company, j.title, e.plan, e.submitted_at, b.blocked_at
    FROM employers e JOIN jobs j ON j.id=e.job_id LEFT JOIN blocked_jobs b ON b.job_id=j.id
    WHERE e.status='pending' AND j.source='direct'
    ORDER BY e.submitted_at, j.id LIMIT 50 OFFSET ${offset}`)[0]

  if (action === 'reports')
    return sql(`
    SELECT r.job_id, j.source, j.company, j.title, r.reason, r.created_at, b.blocked_at
    FROM reports r LEFT JOIN jobs j ON j.id=r.job_id LEFT JOIN blocked_jobs b ON b.job_id=r.job_id
    ORDER BY r.created_at DESC, r.rowid DESC LIMIT 50 OFFSET ${offset}`)[0]

  if (action === 'show') {
    const [[job]] = sql(`
      SELECT j.*, e.email, e.plan, e.status, e.submitted_at, e.reviewed_at, b.blocked_at,
        EXISTS(SELECT 1 FROM published_jobs WHERE id=j.id) AS published
      FROM jobs j LEFT JOIN employers e ON e.job_id=j.id LEFT JOIN blocked_jobs b ON b.job_id=j.id
      WHERE j.id='${id}'`)
    check(job, 'No matching job.')
    return job
  }

  if (action === 'report') {
    const start = `date('now','-${days - 1} days')`
    const [[inventory], byCategory, [queue], cohorts, events, latestSync, pilots, [abuse]] = sql(`
      SELECT count(*) AS jobs, count(DISTINCT company) AS companies,
        count(*) FILTER(WHERE source='direct') AS direct FROM published_jobs;
      SELECT category, count(*) AS jobs FROM published_jobs GROUP BY category ORDER BY jobs DESC;
      SELECT count(*) AS pending, min(submitted_at) AS oldest,
        count(*) FILTER(WHERE julianday('now')-julianday(submitted_at)>1) AS older_than_24h
        FROM employers WHERE status='pending';
      SELECT plan, status, count(*) AS submissions FROM employers
        WHERE submitted_at>=${start} GROUP BY plan, status ORDER BY plan,status;
      SELECT metric, sum(total) AS total FROM daily WHERE day>=${start} GROUP BY metric ORDER BY metric;
      SELECT *, round((julianday('now')-julianday(at))*24,1) AS age_hours FROM sync_runs ORDER BY at DESC LIMIT 3;
      SELECT offer, timeline, channel, count(*) AS requests, count(DISTINCT lower(organization)) AS organizations
        FROM pilot_requests WHERE created_at>=${start} GROUP BY offer,timeline,channel;
      SELECT count(*) AS reports, count(DISTINCT job_id) AS reported_jobs,
        (SELECT count(*) FROM blocked_jobs) AS blocked_now FROM reports WHERE created_at>=${start}`)
    return {
      days_including_today_utc: days,
      inventory,
      byCategory,
      queue,
      cohorts,
      events,
      latestSync,
      pilots,
      abuse,
    }
  }

  if (action === 'block' || action === 'unblock') {
    const [[result]] = sql(
      action === 'block'
        ? `INSERT OR IGNORE INTO blocked_jobs(job_id,blocked_at)
         SELECT id,strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM jobs WHERE id='${id}' RETURNING job_id`
        : `DELETE FROM blocked_jobs WHERE job_id='${id}' RETURNING job_id`,
    )
    check(result, 'No change. Check the ID and block state.')
    return { id, blocked: action === 'block' }
  }

  // Guard both updates against re-review, stale queues and feed IDs. The timestamp
  // identifies this decision. A rejected listing also releases its reserved URL.
  const status = { approve: 'approved', reject: 'rejected', close: 'closed' }[action]
  const before = action === 'close' ? 'approved' : 'pending'
  const now = new Date().toISOString()
  const [employer, listing] = sql(`
    UPDATE employers SET status='${status}', reviewed_at='${now}'
    WHERE job_id='${id}' AND status='${before}'
      AND EXISTS (SELECT 1 FROM jobs WHERE id='${id}' AND source='direct'
        ${
          action === 'approve'
            ? `AND active=0 AND length(trim(company))>0 AND url LIKE 'https://%'
          AND employers.email LIKE '_%@_%._%' AND NOT EXISTS (SELECT 1 FROM blocked_jobs WHERE job_id=jobs.id)`
            : ''
        })
    RETURNING status;
    UPDATE jobs SET active=${action === 'approve' ? 1 : 0}, updated_at='${now}'
      ${action === 'close' ? '' : `,posted_at='${now}'`}
    WHERE source='direct' AND id='${id}' AND EXISTS (SELECT 1 FROM employers
       WHERE job_id='${id}' AND reviewed_at='${now}' AND status='${status}')
    RETURNING id, active`)
  check(
    employer.length && listing.length,
    'No eligible submission. Run show to verify ID, status and block state.',
  )
  return { ...listing[0], status, reviewed_at: now }
}

try {
  const options = readOptions()
  const result = run(options)
  // JSON escapes control characters. Also neutralize bidi overrides from untrusted job content.
  console.log(
    JSON.stringify({ database: options.remote ? 'remote' : 'local', result }, null, 2).replace(
      /[\u007f-\u009f\u2028-\u202e\u2066-\u2069]/g,
      (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'),
    ),
  )
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
