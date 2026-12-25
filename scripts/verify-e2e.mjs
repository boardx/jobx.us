// Standalone local gate. No installed dependencies, existing D1, account or dev server required.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { cp, lstat, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const { values } = parseArgs({ options: { offline: { type: 'boolean' } } })
const root = fileURLToPath(new URL('../', import.meta.url))
const out = join(root, '.local', 'verify-e2e')
await mkdir(out, { recursive: true })
const temp = await mkdtemp(join(out, 'run-'))
const cwd = join(temp, 'snapshot')
const state = join(temp, 'd1')
const runId = randomUUID()
const artifacts = join(out, runId)
const report = {
  runId,
  started: new Date().toISOString(),
  node: process.version,
  offlineInstall: !!values.offline,
  passed: false,
  steps: [],
}
const env = {
  JOBX_VERIFY_ID: runId,
  PATH: process.env.PATH,
  HOME: join(temp, 'home'),
  TMPDIR: process.env.TMPDIR || '/tmp',
  CI: '1',
  NO_COLOR: '1',
  WRANGLER_WRITE_LOGS: 'false',
  WRANGLER_LOG_PATH: join(temp, 'wrangler.log'),
  WRANGLER_SEND_METRICS: 'false',
  WRANGLER_NO_SKILLS_UPDATE_PROMPTS: 'true',
  CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: 'false',
  npm_config_cache: process.env.npm_config_cache || join(homedir(), '.npm'),
  npm_config_update_notifier: 'false',
  npm_config_logs_max: '0',
}

const children = new Set()
let interrupted
function stop(child, signal = 'SIGTERM') {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return
  try {
    if (process.platform === 'win32') child.kill(signal)
    else process.kill(-child.pid, signal)
  } catch (e) {
    if (e.code !== 'ESRCH') throw e
  }
}

for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, () => {
    interrupted = signal
    for (const child of children) stop(child)
  })

function start(cmd, args, ipc = false) {
  if (interrupted) throw Error('Interrupted by ' + interrupted)
  const child = spawn(cmd, args, {
    cwd,
    env,
    detached: process.platform !== 'win32',
    stdio: ipc ? ['ignore', 'pipe', 'pipe', 'ipc'] : ['ignore', 'pipe', 'pipe'],
  })
  children.add(child)
  child.once('close', () => children.delete(child))
  return child
}
async function run(cmd, args, timeout = 90000) {
  const child = start(cmd, args)
  let stdout = '',
    stderr = ''
  child.stdout.on('data', (chunk) => (stdout += chunk))
  child.stderr.on('data', (chunk) => (stderr += chunk))
  const timer = setTimeout(() => stop(child, 'SIGKILL'), timeout)
  try {
    const [code, signal] = await once(child, 'close')
    if (code !== 0) {
      const summary = [cmd, args[0], signal ?? code, stdout.slice(-2300), stderr.slice(-1800)].join(' ')
      throw Error(summary.replace(/[0-9a-f]{40,}/gi, '[redacted]'))
    }
    return stdout
  } finally {
    clearTimeout(timer)
  }
}
const node = (...args) => run(process.execPath, args)
const wrangler = 'node_modules/wrangler/bin/wrangler.js'
const local = ['--local', '--persist-to', state]
const ops = async (...args) => {
  const output = JSON.parse(await node('scripts/ops.mjs', ...args, ...local))
  assert.equal(output.database, 'local')
  return output.result
}
async function step(name, work) {
  const begin = Date.now()
  report.current = name
  console.log('→', name)
  const detail = await work()
  report.steps.push({ name, ms: Date.now() - begin, detail })
  delete report.current
}

async function snapshot() {
  await Promise.all([mkdir(cwd), mkdir(env.HOME), mkdir(artifacts)])
  const hash = createHash('sha256')
  async function copy(name) {
    const source = join(root, name)
    const stat = await lstat(source)
    assert(!stat.isSymbolicLink(), 'No links allowed in the source snapshot')
    if (stat.isDirectory()) {
      await mkdir(join(cwd, name))
      for (const entry of (await readdir(source)).sort()) {
        if (entry.startsWith('.')) continue
        // Unit-test imports only. Omit the observer's separate Wrangler settings.
        if (name === 'observer' && !entry.endsWith('.ts')) continue
        await copy(join(name, entry))
      }
    } else {
      assert(stat.isFile())
      const data = await readFile(source)
      hash.update(name).update('\0').update(data).update('\0')
      await writeFile(join(cwd, name), data)
    }
  }
  for (const name of [
    'src',
    'web',
    'scripts',
    'test',
    'migrations',
    'public',
    'package.json',
    'package-lock.json',
    'tsconfig.json',
    'tsconfig.web.json',
    'worker-configuration.d.ts',
  ])
    await copy(name)
  let date = '2026-12-23'
  const d1 = [{ binding: 'DB', database_name: 'jobx-e2e', database_id: runId }]
  if ((await readdir(root)).includes('observer')) {
    await copy('observer')
    // observer.test.ts compares the two manifests. Check their real relationship
    // here, then expose only the tested public flags and a replacement local ID.
    async function manifest(name) {
      const source = join(root, name)
      assert((await lstat(source)).isFile())
      const data = await readFile(source)
      hash.update(name).update('\0').update(data).update('\0')
      return JSON.parse(data.toString('utf8'))
    }
    const primary = await manifest('wrangler.jsonc')
    const observer = await manifest('observer/wrangler.jsonc')
    const db = primary.d1_databases[0].database_id
    assert(db && observer.d1_databases[0].database_id === db, 'Observer D1 mismatch')
    assert.match(primary.compatibility_date, /^\d{4}-\d\d-\d\d$/)
    date = primary.compatibility_date
    for (const key of ['routes', 'route', 'vars', 'services', 'secrets_store_secrets'])
      assert(!(key in observer), 'Unexpected observer setting ' + key)
    const { name, workers_dev, preview_urls, compatibility_date } = observer
    await writeFile(
      join(cwd, 'observer', 'wrangler.jsonc'),
      JSON.stringify({ name, workers_dev, preview_urls, compatibility_date, d1_databases: d1 }),
    )
  }
  report.sourceSHA256 = hash.digest('hex')
  // No production config, credentials, routes, AI binding, cron, or remote resources.
  await writeFile(
    join(cwd, 'wrangler.jsonc'),
    JSON.stringify({
      name: 'jobx-e2e',
      main: 'src/index.ts',
      compatibility_date: date,
      compatibility_flags: ['nodejs_compat'],
      workers_dev: false,
      assets: { directory: './dist', binding: 'ASSETS' },
      d1_databases: d1,
      vars: { KIT_SIMULATOR: 'local-only' },
    }),
  )
  // One neutral placeholder for each fictional company. No network image dependencies.
  const pixel = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  )
  for (const slug of ['alpha', 'beta', 'gamma'])
    await writeFile(join(cwd, 'public', 'marks', 'fixture' + slug + '.png'), pixel)
}

async function localServer() {
  const child = start(
    process.execPath,
    [
      wrangler,
      'dev',
      ...local,
      '--ip',
      '127.0.0.1',
      '--port',
      '0',
      '--inspector-port',
      '0',
      '--no-show-interactive-dev-session',
    ],
    true,
  )
  let logs = ''
  for (const stream of [child.stdout, child.stderr])
    stream.on('data', (chunk) => (logs = (logs + chunk).slice(-2200)))
  // Read Wrangler's own ready event. Never probe a port owned by an existing dev session.
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Wrangler startup timed out ' + logs)), 40000)
    child.on('error', reject)
    child.once('close', (code) => {
      clearTimeout(timer)
      reject(Error('Wrangler stopped (' + code + ') ' + logs))
    })
    child.on('message', (message) => {
      const result = typeof message === 'string' ? JSON.parse(message) : message
      if (result.event !== 'DEV_SERVER_READY') return
      clearTimeout(timer)
      if (result.ip !== '127.0.0.1' || !Number.isInteger(result.port) || result.port <= 0)
        return reject(Error('Expected a loopback address and ephemeral port'))
      resolve('http://127.0.0.1:' + result.port)
    })
  })
}

let origin
const get = (path) => fetch(origin + path, { redirect: 'manual', signal: AbortSignal.timeout(8000) })
async function listingLifecycle() {
  const queue = await ops('queue')
  assert.equal(queue.length, 1)
  const { id, company } = queue[0]
  assert.equal(company, 'Local Example')
  assert.match(id, /^direct-[a-f\d-]+$/)
  assert.equal((await get('/api/jobs/' + id)).status, 404)
  const approved = await ops('approve', id, '--verified')
  assert.equal(approved.status, 'approved')
  const listing = await (await get('/api/jobs/' + id)).json()
  assert.equal(listing.id, id)
  assert.equal(listing.email, undefined)
  assert.equal(listing.plan, undefined)
  const live = await (await get('/api/jobs?ids=' + id)).json()
  assert.equal(live.total, 1)
  const redirect = await get('/out/' + id)
  assert.equal(redirect.status, 302)
  assert.match(redirect.headers.get('location'), /^https:\/\/example\.org\/job\/\d+$/)
  assert.equal((await ops('close', id)).status, 'closed')
  for (const prefix of ['/api/jobs/', '/jobs/', '/out/']) assert.equal((await get(prefix + id)).status, 404)
  assert.equal((await (await get('/api/jobs?ids=' + id)).json()).total, 0)
  return 'pending → approved → closed, contact private, redirects not followed'
}

async function kitLedger() {
  // Cross-check what the UI displayed against the private local database.
  // Only aggregate counts, never contacts, access links or processor IDs, enter the evidence file.
  const query = `SELECT count(*) AS total,
    sum(provider != 'demo') AS otherProviders, sum(state='checkout') AS waiting,
    sum(state='ready') AS ready, sum(state='accepted') AS accepted,
    sum(state='refunded') AS refunded,
    sum(qualified) AS qualified,
    sum(previous_id IS NOT NULL) AS repeats, sum(help_at IS NOT NULL) AS help,
    sum(attempts>1 AND state='ready') AS recovered,
    sum(markdown IS NOT NULL AND state NOT IN ('ready','accepted')) AS exposed,
    (SELECT count(*) FROM kit_payments WHERE amount=49900 AND provider='demo') AS payments,
    (SELECT count(*) FROM kit_reversals WHERE kind='refunded' AND amount=49900) AS reversals,
    (SELECT count(*) FROM kit_events WHERE kind='accepted') AS acceptances
    FROM kit_orders`
  const result = await node(wrangler, 'd1', 'execute', 'DB', ...local, '--json', '--command', query)
  const [row] = JSON.parse(result)[0].results
  assert.deepEqual(row, {
    total: 8,
    otherProviders: 0,
    waiting: 4,
    ready: 2,
    accepted: 1,
    refunded: 1,
    qualified: 0,
    repeats: 1,
    help: 1,
    recovered: 1,
    exposed: 0,
    payments: 4,
    reversals: 1,
    acceptances: 1,
  })
  return row
}

try {
  await step('Clean snapshot', snapshot)
  await step('Locked dependencies', async () => {
    await run(
      'npm',
      [
        'ci',
        '--ignore-scripts',
        '--no-audit',
        '--no-fund',
        values.offline ? '--offline' : '--prefer-offline',
      ],
      180000,
    )
    return (await node(wrangler, '--version')).trim()
  })
  await step('Type checks, unit tests and asset build', async () => {
    await run('npm', ['run', 'check'])
    const tests = await run('npm', ['test'])
    assert.match(tests, /# pass [1-9]\d*/)
    assert.match(tests, /# fail 0/)
    await run('npm', ['run', 'build'])
    return tests.match(/# pass \d+/)[0]
  })
  await step('Fresh D1 migrations and synthetic fixtures', async () => {
    await node(wrangler, 'd1', 'migrations', 'apply', 'DB', ...local, '--force')
    await node(wrangler, 'd1', 'execute', 'DB', ...local, '--file=test/fixtures/e2e.sql', '--yes')
  })
  await step('Loopback Worker', async () => {
    origin = await localServer()
    const page = await (await get('/api/jobs')).json()
    assert.equal(page.total, 24)
    assert.equal(page.companies, 3)
    assert.equal(page.facets.Remote, 16)
    return origin
  })
  await step('Job search, career paths, saved jobs, bilingual agent, post and mobile', async () => {
    const log = await node('scripts/smoke.mjs', origin)
    assert.match(log, /Rule-based matching/i)
    assert.match(log, /All browser checks passed/)
    return 'rule-based matching, no AI binding'
  })
  await step('Employer moderation with isolated ops CLI', listingLifecycle)
  await step('Project persistence, export and pilot requests', async () => {
    await node('scripts/pilot-smoke.mjs', origin)
    const pilots = await ops('pilots')
    assert.equal(pilots.length, 1)
    assert.equal(pilots[0].organization, 'Fictional Pilot')
    assert.equal(pilots[0].email, undefined)
    await cp(join(cwd, '.local', 'local'), join(artifacts, 'screens'), { recursive: true })
  })
  await step('Private kit checkout, receipt, export and payment edge cases', async () => {
    const result = await node('scripts/kit-smoke.mjs', origin)
    const kit = JSON.parse(result)
    assert.ok(kit.checks.length >= 8)
    assert.deepEqual(
      kit.prints.map((doc) => doc.view),
      ['candidate', 'interviewer'],
    )
    for (const doc of kit.prints) {
      const file = join(cwd, '.local', 'kit', 'print', doc.view + '.pdf')
      assert(doc.pages > 0 && doc.caseRows === 12 && (await lstat(file)).size === doc.bytes)
    }
    await cp(join(cwd, '.local', 'kit'), join(artifacts, 'screens', 'kit'), { recursive: true })
    return kit
  })
  await step('Reconcile demo orders, simulated payments, recoveries and refunds', kitLedger)
  report.passed = true
} finally {
  // All mutable data is inside this invocation's private directory.
  for (const child of children) stop(child)
  for (let n = 0; children.size && n < 50; n++) await pause(100)
  for (const child of children) stop(child, 'SIGKILL')
  for (let n = 0; children.size && n < 20; n++) await pause(100)
  await rm(temp, { recursive: true, force: true, maxRetries: 3 })
  report.finished = new Date().toISOString()
  report.cleaned = children.size === 0
  if (!report.cleaned || interrupted) report.passed = false
  await writeFile(join(artifacts, 'report.json'), JSON.stringify(report, null, 2) + '\n')
  console.log('Evidence', join(artifacts, 'report.json'))
}
assert(report.passed, interrupted || 'Local test processes did not finish cleaning up')
console.log('JobX local E2E passed. Only demo orders were created.')
