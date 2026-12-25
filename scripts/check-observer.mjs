#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

const minute = 60000,
  hour = 60 * minute
const valid = (value) =>
  typeof value === 'string' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value

// SELECTs only. The observer cannot infer deployment or workstation state from the master Worker.
export function observerSQL(now) {
  const from = new Date(now - 48 * hour).toISOString()
  const to = new Date(now).toISOString()
  return [
    'SELECT min(at) first_at FROM observer_checks',
    "SELECT at,errors,sync_at FROM observer_checks WHERE at>='" +
      from +
      "' AND at<='" +
      to +
      "' ORDER BY at LIMIT 1000",
  ].join(';')
}

export function assessObserver(firstAt, rows, now = Date.now()) {
  const from = now - 48 * hour
  let previous = from,
    maxGap = 0,
    failures = 0,
    latestError = null
  const stamps = new Set(),
    slots = new Set()
  if (rows.length >= 1000) throw Error('Too many rows')
  for (const row of rows) {
    const ms = Date.parse(row.at)
    if (!valid(row.at) || ms < previous || ms > now) throw Error('Bad observation time')
    maxGap = Math.max(maxGap, ms - previous)
    previous = ms
    slots.add(Math.floor(ms / (15 * minute)))
    const errors = JSON.parse(row.errors)
    if (!Array.isArray(errors)) throw Error('Bad check data')
    if (errors.length) {
      failures++
      latestError = {
        at: row.at,
        errors: errors.map((code) =>
          typeof code === 'string' &&
          /^(?:health|status|kit|guides|offer|sample)_(?:content|unavailable|http_\d{3})$/.test(code)
            ? code
            : 'invalid',
        ),
      }
    }
    if (valid(row.sync_at) && Date.parse(row.sync_at) >= from && Date.parse(row.sync_at) <= ms + minute)
      stamps.add(row.sync_at)
  }
  const latest = rows.at(-1)?.at ?? null
  const largestGapMinutes = Math.ceil(Math.max(maxGap, now - previous) / minute)
  const syncs = [...stamps].sort()
  const cycles = new Set(syncs.map((t) => Math.floor(Date.parse(t) / (6 * hour)))).size
  const times = [from, ...syncs.map(Date.parse), now]
  const largestSyncGapMinutes = Math.ceil(
    times.slice(1).reduce((gap, time, i) => Math.max(gap, time - times[i]), 0) / minute,
  )
  const covered = valid(firstAt) && Date.parse(firstAt) <= from
  const healthy =
    !!latest &&
    now - previous <= 30 * minute &&
    latestError?.at !== latest &&
    !!syncs.length &&
    now - Date.parse(syncs.at(-1)) <= 8 * hour
  const complete =
    covered && slots.size >= 190 && largestGapMinutes <= 31 && cycles >= 8 && largestSyncGapMinutes <= 480
  const verdict = !healthy ? 'unhealthy' : complete && !failures ? 'ready' : 'collecting'
  return {
    verdict,
    hours: 48,
    covered,
    latest,
    checks: slots.size,
    failures,
    latestError,
    largestGapMinutes,
    cycles,
    syncs,
    largestSyncGapMinutes,
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const { values } = parseArgs({
      options: { remote: { type: 'boolean' }, local: { type: 'boolean' }, 'persist-to': { type: 'string' } },
    })
    if (values.remote && (values.local || values['persist-to'])) throw Error('Invalid target')
    const now = Date.now()
    const args = [
      'node_modules/wrangler/bin/wrangler.js',
      'd1',
      'execute',
      'DB',
      values.remote ? '--remote' : '--local',
      '--json',
      '--command',
      observerSQL(now),
    ]
    if (values['persist-to']) args.push('--persist-to', values['persist-to'])
    const results = JSON.parse(
      execFileSync(process.execPath, args, {
        cwd: new URL('..', import.meta.url),
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
      }),
    )
    if (results.length !== 2 || results.some((row) => !row.success)) throw Error('Query failed')
    const report = assessObserver(results[0].results[0].first_at, results[1].results, now)
    console.log(JSON.stringify({ database: values.remote ? 'remote' : 'local', ...report }, null, 2))
    process.exitCode = report.verdict === 'ready' ? 0 : report.verdict === 'collecting' ? 2 : 1
  } catch {
    console.error('Observer check failed. Check Wrangler, migration 0007, and --local or --remote.')
    process.exitCode = 1
  }
}
