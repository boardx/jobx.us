#!/usr/bin/env node
import { pathToFileURL } from 'node:url'

const minute = 60_000
const hour = 60 * minute
const validISO = (value) =>
  typeof value === 'string' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value

// Public, read-only probes. Never submit a form, consume an AI quota or start a payment.
export async function checkCloud(origin = 'https://jobx.us', fetcher = fetch, now = Date.now()) {
  const base = new URL(origin)
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)
  if (
    base.username ||
    base.password ||
    base.search ||
    base.hash ||
    base.pathname !== '/' ||
    !(base.protocol === 'https:' || (local && base.protocol === 'http:'))
  )
    throw Error('Invalid origin')
  const problems = []
  async function probe(path, check, method = 'GET') {
    try {
      const res = await fetcher(base.origin + path, {
        method,
        redirect: 'error',
        signal: AbortSignal.timeout(12000),
      })
      try {
        if (res.status === 200 && (await check(res))) return
      } finally {
        if (res.body && !res.bodyUsed) await res.body.cancel()
      }
    } catch {
      // Only return known paths; raw response and exception text can contain private data.
    }
    problems.push(path)
  }

  let evidence
  await Promise.all([
    probe('/api/status', async (res) => {
      const status = await res.json()
      const w = status.window
      const current = (value, limit) =>
        validISO(value) && now - Date.parse(value) >= -minute && now - Date.parse(value) <= limit
      if (
        status.ok !== true ||
        !Array.isArray(status.issues) ||
        status.issues.length ||
        !current(status.checkedAt, 30 * minute) ||
        !current(status.latestSyncAt, 8 * hour) ||
        w?.hours !== 48 ||
        !Number.isSafeInteger(w.checks) ||
        w.checks < 1 ||
        w.checks > 193 ||
        !Number.isSafeInteger(w.largestGapMinutes) ||
        w.largestGapMinutes < 0 ||
        !Number.isSafeInteger(w.largestSyncGapMinutes) ||
        w.largestSyncGapMinutes < 0 ||
        !Number.isSafeInteger(w.degradedChecks) ||
        w.degradedChecks < 0 ||
        w.degradedChecks > w.checks ||
        typeof w.covered !== 'boolean' ||
        !Array.isArray(w.syncs) ||
        !w.syncs.length ||
        !w.syncs.every(
          (stamp, index) => current(stamp, 48 * hour + minute) && (!index || stamp > w.syncs[index - 1]),
        ) ||
        w.syncs.at(-1) !== status.latestSyncAt
      )
        return false
      const cycles = new Set(w.syncs.map((stamp) => Math.floor(Date.parse(stamp) / (6 * hour)))).size
      const boundaries = [now - 48 * hour, ...w.syncs.map(Date.parse), now]
      const maxSyncGap = Math.ceil(
        boundaries.slice(1).reduce((max, stamp, i) => Math.max(max, stamp - boundaries[i]), 0) / minute,
      )
      if (Math.abs(maxSyncGap - w.largestSyncGapMinutes) > 1) return false
      const ready =
        w.covered &&
        w.checks >= 190 &&
        w.largestGapMinutes <= 31 &&
        cycles >= 8 &&
        w.largestSyncGapMinutes <= 480
      if (cycles !== w.cycles || ready !== w.ready) return false
      evidence = {
        checkedAt: status.checkedAt,
        latestSyncAt: status.latestSyncAt,
        checks: w.checks,
        largestGapMinutes: w.largestGapMinutes,
        largestSyncGapMinutes: w.largestSyncGapMinutes,
        degradedChecks: w.degradedChecks,
        hours: w.hours,
        covered: w.covered,
        syncs: w.syncs,
        cycles,
        ready,
      }
      return true
    }),
    probe('/api/health', async (res) => {
      const health = await res.json()
      return health.jobs >= 100 && health.companies >= 12 && health.refreshed > 0
    }),
    probe('/api/jobs', async (res) => {
      const page = await res.json()
      return (
        page.total >= 100 &&
        Array.isArray(page.jobs) &&
        page.jobs.length &&
        page.jobs.every((j) => j.active === 1 && j.url?.startsWith('https://') && j.title)
      )
    }),
    probe('/kit', (res) => /^text\/html\b/i.test(res.headers.get('content-type') || ''), 'HEAD'),
    probe('/api/kit/sample', async (res) => {
      const sample = await res.json()
      return typeof sample.markdown === 'string' && sample.markdown.trim().length >= 100
    }),
    probe(
      '/app.js',
      (res) => /^(text|application)\/javascript\b/i.test(res.headers.get('content-type') || ''),
      'HEAD',
    ),
    probe('/style.css', (res) => /^text\/css\b/i.test(res.headers.get('content-type') || ''), 'HEAD'),
  ])
  const verdict = problems.length ? 'unhealthy' : evidence?.ready ? 'ready' : 'collecting'
  return { verdict, problems: problems.sort(), evidence }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const result = await checkCloud(process.argv[2])
    console.log(JSON.stringify(result, null, 2))
    process.exitCode = result.verdict === 'ready' ? 0 : result.verdict === 'collecting' ? 2 : 1
  } catch {
    console.error('Usage: node scripts/check-cloud.mjs [https://jobx.us]')
    process.exitCode = 1
  }
}
