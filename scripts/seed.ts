// Bootstraps a fresh database. Recurring sync (including removal) runs in the Worker.
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fetchJobs } from '../src/feeds'
const jobs = await fetchJobs()
if (jobs.length < 30) throw Error('Too few listings for a launch import. Inspect feed failures.')
const quote = (s: string | number) =>
  typeof s === 'number' ? s : "'" + s.replaceAll("'", "''").replaceAll('\n', ' ') + "'"
const keys = Object.keys(jobs[0]) as (keyof (typeof jobs)[number])[]
const lines = jobs.map(
  (row) =>
    'INSERT OR IGNORE INTO jobs (' +
    keys.join(',') +
    ') VALUES (' +
    keys.map((k) => quote(row[k])).join(',') +
    ');',
)
mkdirSync('.local', { recursive: true })
writeFileSync('.local/import.sql', lines.join('\n'))
console.log({ jobs: jobs.length, companies: new Set(jobs.map((x) => x.company)).size })
execFileSync(
  process.execPath,
  [
    'node_modules/wrangler/bin/wrangler.js',
    'd1',
    'execute',
    'DB',
    process.argv.includes('--remote') ? '--remote' : '--local',
    '--file=.local/import.sql',
    '--yes',
  ],
  { stdio: ['ignore', 'ignore', 'inherit'] },
)
