// Offline, deterministic candidate search. Do not use this proxy to rank applicants.
import { DatabaseSync } from 'node:sqlite'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { baseline, orderBy, recommended } from '../src/ranking'
import { inCollection } from '../src/collections'
const db = new DatabaseSync(':memory:', { allowExtension: false })
const seed = readFileSync('.local/seed.sql', 'utf8')
if (
  createHash('sha256').update(seed).digest('hex') !==
  '38e27857d2d0f2c3c41239d89b3a6a599653c63dd6005601bd501634e6e7a2d4'
)
  throw Error('Requires the 25 Dec launch fixture')
db.exec(readFileSync('migrations/0001_initial.sql', 'utf8'))
db.exec(seed)
const data = db.prepare('SELECT * FROM jobs ORDER BY id').all()
const split = (j) => Array.from(j.id).reduce((n, c) => n + c.charCodeAt(0), 0) % 3 === 0
const groups = {
  board: (j) => true,
  remote: (j) => j.workplace === 'Remote',
  bay: (j) => /san francisco/i.test(j.location),
  ny: (j) => /new york/i.test(j.location),
  london: (j) => /london/i.test(j.location),
  delivery: (j) => inCollection(j, 'delivery'),
  pm: (j) => inCollection(j, 'product'),
  ...Object.fromEntries([...new Set(data.map((j) => j.category))].map((c) => [c, (j) => j.category === c])),
}
const featured = (j) =>
  /\b(?:senior|principal|staff|director|head|lead|chief|vp|sr|distinguished)\b/i.test(j.title)
const metrics = {
  unmarked: (j) => !featured(j),
  recent: (j) => Date.parse(j.updated_at) - Date.parse(j.posted_at) <= 30 * 86400000,
  model: (j) => j.workplace !== 'Unspecified',
  skills: (j) => j.skills.split(',').filter(Boolean).length >= 2,
  pay: (j) => !!j.salary,
}
const evaluate = (weights, holdout = false) => {
  const details = []
  for (const [segment, select] of Object.entries(groups)) {
    const ids = data.filter((j) => split(j) === holdout && select(j)).map((j) => j.id)
    if (ids.length < 6) continue
    const top = db
      .prepare(
        'SELECT * FROM jobs WHERE id IN (SELECT value FROM json_each(?)) ORDER BY ' +
          orderBy(weights) +
          ' LIMIT 5',
      )
      .all(JSON.stringify(ids))
    const g = { segment }
    for (const [key, metric] of Object.entries(metrics)) g[key] = top.filter(metric).length / 5
    g.diversity = new Set(top.map((j) => j.company)).size / 5
    g.score =
      100 *
      (0.3 * g.unmarked + 0.2 * g.recent + 0.15 * g.model + 0.15 * g.skills + 0.1 * g.pay + 0.1 * g.diversity)
    details.push(g)
  }
  const avg = { groups: details.length }
  for (const k of [...Object.keys(metrics), 'diversity', 'score'])
    avg[k] = Number((details.reduce((n, v) => n + v[k], 0) / details.length).toFixed(4))
  return { avg, details }
}
const history = []
let best = [...baseline],
  initial = evaluate(best),
  bestRun = initial
const bounds = [
  [0, 12],
  [0, 12],
  [0, 5],
  [0, 12],
  [0, 8],
  [-20, 0],
  [0, 7],
  [0, 14],
  [0.15, 1],
  [-30, 0],
  [0, 12],
  [0, 10],
]
let x = 20261225
const random = () => (x = (1664525 * x + 1013904223) >>> 0) / 2 ** 32
const used = new Set([best.join(',')])
for (let id = 1; id <= 100; id++) {
  const trial = best.slice()
  do {
    const index = Math.floor(random() * bounds.length)
    const [a, b] = bounds[index]
    trial[index] = Number((a + (b - a) * random()).toFixed(index === 8 ? 2 : 1))
  } while (used.has(trial.join(',')))
  used.add(trial.join(','))
  const r = evaluate(trial)
  const keep =
    r.avg.score > bestRun.avg.score &&
    r.avg.recent >= initial.avg.recent - 0.04 &&
    r.avg.diversity >= initial.avg.diversity &&
    r.avg.unmarked >= initial.avg.unmarked
  history.push({ id, weights: trial, incumbent: bestRun.avg.score, ...r.avg, keep })
  if (keep) {
    best = trial
    bestRun = r
  }
}
const before = evaluate(baseline, true),
  after = evaluate(best, true)
const promote =
  after.avg.score > before.avg.score + 1 &&
  after.avg.unmarked >= before.avg.unmarked &&
  after.avg.recent >= before.avg.recent - 0.04 &&
  after.avg.diversity >= before.avg.diversity
const summary = {
  size: data.length,
  heldOut: data.filter(split).length,
  rounds: history.length,
  accepted: history.filter((d) => d.keep).length,
  best,
  promote,
  trainBefore: initial.avg,
  trainAfter: bestRun.avg,
  testBefore: before.avg,
  testAfter: after.avg,
}
console.log(summary)
if (process.argv.includes('--check')) {
  if (JSON.stringify(recommended) !== JSON.stringify(promote ? best : baseline))
    throw Error('Production weights differ from the selected policy')
} else {
  writeFileSync(
    'docs/lab/ranking-100.json',
    JSON.stringify({ summary, before: before.details, after: after.details, history }, null, 2) + '\n',
  )
}
db.close()
