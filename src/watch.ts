import { coach } from './coach'
import { sampleKit } from './kit-content'
import { getJob, listJobs } from './search'

const minute = 60_000
const hour = 60 * minute
const iso = (ms: number) => new Date(ms).toISOString()
const parseTime = (value: string) => {
  const time = Date.parse(value)
  return Number.isFinite(time) && iso(time) === value ? time : NaN
}

// Private incident codes never include the object that caused the incident.
const publicCodes = {
  sync_stale: 'sync',
  sync_failed: 'sync',
  sync_partial: 'sources',
  sync_drop: 'sources',
  inventory: 'inventory',
  search: 'search',
  coach: 'coach',
  sample: 'sample',
  assets: 'assets',
  moderation: 'operations',
  order_delay: 'operations',
  order_blocked: 'operations',
  database: 'database',
} as const
type Issue = keyof typeof publicCodes
type Sync = { at: string; sources: number; updated: number; failed: string }

function failures(row?: Sync): string[] {
  if (!row) return []
  const parsed: unknown = JSON.parse(row.failed)
  if (!Array.isArray(parsed) || parsed.some((v) => typeof v !== 'string')) throw Error('Invalid sync report')
  return parsed
}

async function checkQueues(db: D1Database, now: number, alerts: Set<Issue>) {
  // Only booleans cross the D1 binding. Demo and offline exercises do not page production.
  const queues = await db
    .prepare(
      `SELECT
    EXISTS (SELECT 1 FROM employers WHERE status='pending' AND submitted_at<?1) AS pending,
    EXISTS (SELECT 1 FROM kit_orders WHERE provider='live' AND state IN ('paid','building')
      AND coalesce(nullif(paid_at,''),updated_at,created_at)<?2) AS late,
    EXISTS (SELECT 1 FROM kit_orders WHERE provider='live' AND state='blocked') AS blocked`,
    )
    .bind(iso(now - 24 * hour), iso(now - 15 * minute))
    .first<{ pending: number; late: number; blocked: number }>()
  if (!queues) throw Error('Missing queue result')
  if (queues.pending) alerts.add('moderation')
  if (queues.late) alerts.add('order_delay')
  if (queues.blocked) alerts.add('order_blocked')
}

async function checkSync(db: D1Database, now: number, alerts: Set<Issue>) {
  const { results } = await db
    .prepare('SELECT at,sources,updated,failed FROM sync_runs WHERE at<=? ORDER BY at DESC LIMIT 2')
    .bind(iso(now))
    .all<Sync>()
  const success = await db
    .prepare('SELECT at FROM sync_runs WHERE sources>0 AND updated>0 AND at<=? ORDER BY at DESC LIMIT 1')
    .bind(iso(now))
    .first<{ at: string }>()
  if (!success || !(parseTime(success.at) >= now - 8 * hour)) alerts.add('sync_stale')
  const [current, previous] = results
  if (!current || current.sources < 1 || current.updated < 1) {
    alerts.add('sync_failed')
    return
  }
  const missing = failures(current)
  const previousMissing = new Set(failures(previous))
  if (missing.length >= 3 || missing.some((name) => previousMissing.has(name))) alerts.add('sync_partial')
  if (
    current.sources < 12 ||
    current.updated < 100 ||
    (previous && current.updated < previous.updated * 0.6)
  ) {
    alerts.add('sync_drop')
  }
}

async function checkCatalogue(db: D1Database, alerts: Set<Issue>) {
  const page = await listJobs(db, new URLSearchParams())
  if (page.total < 100 || page.companies < 12) alerts.add('inventory')
  const first = page.jobs[0]
  const detail = first && (await getJob(db, first.id))
  if (!detail?.active || detail.id !== first.id || !detail.url.startsWith('https://')) {
    alerts.add('search')
    return
  }
  // Exercise ranking and fallback without consuming an AI call or writing synthetic visits.
  try {
    const plan = await coach(['Which project would help me prepare?'], [detail], undefined, detail)
    if (!plan.answer || plan.plan.length < 1 || !plan.matches.some((m) => m.id === detail.id))
      alerts.add('coach')
  } catch {
    alerts.add('coach')
  }
}

async function checkAsset(env: Env, path: string, mime: RegExp) {
  const asset = await env.ASSETS.fetch(
    new Request('https://jobx.us/' + path, {
      signal: AbortSignal.timeout(5000),
      redirect: 'error',
    }),
  )
  const reader = asset.body?.getReader()
  if (!reader) throw Error('Missing asset')
  try {
    const chunk = await reader.read()
    if (asset.status !== 200 || !mime.test(asset.headers.get('content-type') ?? '') || !chunk.value?.length) {
      throw Error('Invalid asset')
    }
  } finally {
    await reader.cancel()
  }
}

async function inspect(env: Env, now: number) {
  const alerts = new Set<Issue>()
  await Promise.all([
    checkSync(env.DB, now, alerts).catch(() => alerts.add('database')),
    checkQueues(env.DB, now, alerts).catch(() => alerts.add('database')),
    checkCatalogue(env.DB, alerts).catch(() => alerts.add('search')),
    checkAsset(env, 'app.js', /^(text|application)\/javascript\b/i).catch(() => alerts.add('assets')),
    checkAsset(env, 'style.css', /^text\/css\b/i).catch(() => alerts.add('assets')),
  ])
  try {
    if (sampleKit().trim().length < 100) alerts.add('sample')
  } catch {
    alerts.add('sample')
  }
  return alerts
}

async function persist(db: D1Database, now: number, alerts: Set<Issue>) {
  const at = iso(now)
  const issues = JSON.stringify([...alerts].sort())
  const cutoff = iso(now - 90 * 24 * hour)
  // Compare and record inside one D1 transaction so repeated scans don't duplicate incidents.
  const [changes] = await db.batch([
    db
      .prepare(
        `WITH previous AS (
      SELECT value FROM json_each(coalesce((SELECT issues FROM watch_checks ORDER BY at DESC LIMIT 1),'[]'))
    ), current AS (SELECT value FROM json_each(?2))
    INSERT OR IGNORE INTO watch_events(at,issue,event)
      SELECT ?1,value,'opened' FROM current WHERE value NOT IN previous
      UNION ALL
      SELECT ?1,value,'recovered' FROM previous WHERE value NOT IN current
    RETURNING issue,event`,
      )
      .bind(at, issues),
    db
      .prepare(
        `INSERT INTO watch_checks(at,issues) VALUES(?,?)
      ON CONFLICT(at) DO UPDATE SET issues=excluded.issues`,
      )
      .bind(at, issues),
    db.prepare('DELETE FROM watch_checks WHERE at<?').bind(cutoff),
    db.prepare('DELETE FROM watch_events WHERE at<?').bind(cutoff),
    db.prepare('DELETE FROM watch_retries WHERE at<?').bind(cutoff),
  ])
  if (changes.results.length) console.warn({ event: 'watch_transition', at, issues: [...alerts].sort() })
}

export async function runWatch(env: Env, retrySync?: () => Promise<unknown>): Promise<void> {
  const now = Date.now()
  const alerts = await inspect(env, now)
  await persist(env.DB, now, alerts)
  if (!retrySync || !alerts.has('sync_stale') || alerts.has('database')) return

  // Atomically reserve before making any ATS request. Interrupted attempts still count.
  const lease = await env.DB.prepare(
    `INSERT OR IGNORE INTO watch_retries(at,outcome)
    SELECT ?1,'started'
    WHERE NOT EXISTS(SELECT 1 FROM watch_retries WHERE at>?2)
      AND (SELECT count(*) FROM watch_retries WHERE at>?3)<2
      AND NOT EXISTS(SELECT 1 FROM sync_runs WHERE sources>0 AND updated>0 AND at>=?3)
    RETURNING at`,
  )
    .bind(iso(now), iso(now - 2 * hour), iso(now - 8 * hour))
    .first()
  if (!lease) return
  let success = false
  try {
    await retrySync()
    const receipt = await env.DB.prepare(
      'SELECT at FROM sync_runs WHERE sources>0 AND updated>0 AND at>=? AND at<=? LIMIT 1',
    )
      .bind(iso(now), iso(Date.now()))
      .first()
    success = !!receipt
  } catch {
    // Never log raw provider errors, private order details or credentials.
  }
  await env.DB.prepare('UPDATE watch_retries SET outcome=? WHERE at=?')
    .bind(success ? 'succeeded' : 'failed', iso(now))
    .run()
  if (success) {
    const after = Date.now()
    await persist(env.DB, after, await inspect(env, after))
  }
}

function safeStatus(payload: object, status: number) {
  return Response.json(payload, { status, headers: { 'Cache-Control': 'no-store' } })
}

export async function watchStatus(env: Env): Promise<Response> {
  const now = Date.now()
  const start = now - 48 * hour
  try {
    const [history, checks, syncs] = await env.DB.batch<{ at: string; issues: string }>([
      env.DB.prepare('SELECT min(at) AS at FROM watch_checks'),
      env.DB.prepare('SELECT at,issues FROM watch_checks WHERE at>=? AND at<=? ORDER BY at').bind(
        iso(start),
        iso(now),
      ),
      env.DB.prepare(
        'SELECT at FROM sync_runs WHERE at>=? AND at<=? AND sources>0 AND updated>0 ORDER BY at',
      ).bind(iso(start), iso(now)),
    ])
    const rows = checks.results.filter((row) => Number.isFinite(parseTime(row.at)))
    const last = rows.at(-1)
    const active: unknown = JSON.parse(last?.issues ?? '[]')
    if (!Array.isArray(active)) throw Error('Invalid check')
    const issues = new Set<string>()
    for (const code of active) {
      issues.add(
        typeof code === 'string' && Object.hasOwn(publicCodes, code)
          ? publicCodes[code as Issue]
          : 'operations',
      )
    }
    if (!last || now - parseTime(last.at) > 30 * minute) issues.add('watch_stale')
    const clocks = syncs.results.map((row) => row.at).filter((at) => Number.isFinite(parseTime(at)))
    const latest = clocks.at(-1)
    if (!latest || now - parseTime(latest) > 8 * hour) issues.add('sync')
    const ok = issues.size === 0
    const slots = new Set<number>()
    const degraded = new Set<number>()
    let prev = start
    let gap = 0
    for (const row of rows) {
      const ms = parseTime(row.at)
      const bucket = Math.floor(ms / (15 * minute))
      slots.add(bucket)
      if (row.issues !== '[]') degraded.add(bucket)
      gap = Math.max(gap, ms - prev)
      prev = ms
    }
    const largestGapMinutes = Math.ceil(Math.max(gap, now - prev) / minute)
    const cycles = new Set(clocks.map((at) => Math.floor(parseTime(at) / (6 * hour))))
    const boundaries = [start, ...clocks.map(parseTime), now]
    const largestSyncGapMinutes = Math.ceil(
      boundaries.slice(1).reduce((max, time, i) => Math.max(max, time - boundaries[i]), 0) / minute,
    )
    const started = history.results[0]?.at
    const covered = !!started && parseTime(started) <= start
    const ready =
      ok &&
      covered &&
      slots.size >= 190 &&
      largestGapMinutes <= 31 &&
      cycles.size >= 8 &&
      largestSyncGapMinutes <= 480
    return safeStatus(
      {
        ok,
        checkedAt: last?.at ?? null,
        latestSyncAt: latest ?? null,
        issues: [...issues].sort(),
        window: {
          hours: 48,
          checks: slots.size,
          degradedChecks: degraded.size,
          covered,
          largestGapMinutes,
          largestSyncGapMinutes,
          syncs: clocks,
          cycles: cycles.size,
          ready,
        },
      },
      ok ? 200 : 503,
    )
  } catch {
    return safeStatus(
      {
        ok: false,
        issues: ['database'],
        checkedAt: null,
        latestSyncAt: null,
        window: {
          hours: 48,
          checks: 0,
          degradedChecks: null,
          covered: false,
          largestGapMinutes: null,
          largestSyncGapMinutes: null,
          syncs: [],
          cycles: 0,
          ready: false,
        },
      },
      503,
    )
  }
}
