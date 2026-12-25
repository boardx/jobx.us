// Separate from migrations so no commercial material enters Git or the Worker bundle.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { link } from '../src/kit-payments'
import type { KitCatalogue } from '../src/kit-catalogue'

const { values } = parseArgs({
  options: {
    remote: { type: 'boolean' },
    import: { type: 'boolean' },
    'persist-to': { type: 'string' },
  },
})
const target = values.remote ? '--remote' : '--local'
const dir = values['persist-to']
if (dir && values.remote) throw Error('Local state is incompatible with --remote')
const pin = JSON.parse(readFileSync('wrangler.jsonc', 'utf8')).vars.JOBX_KIT_SHA256
const sku = link.sku
if (!/^[a-z0-9_]+$/.test(sku) || !/^[a-f0-9]{64}$/.test(pin)) throw Error('Invalid SKU or digest')

function checked(content: unknown): KitCatalogue {
  if (typeof content !== 'string' || createHash('sha256').update(content).digest('hex') !== pin)
    throw Error('Missing catalogue or unexpected content digest')
  let catalogue: KitCatalogue
  try {
    catalogue = JSON.parse(content)
    if (!/^https:\/\/buy\.stripe\.com\/[a-zA-Z0-9_]+$/.test(catalogue.checkoutUrl ?? '')) throw Error()
    for (const domain of ['orders', 'billing', 'knowledge', 'calendar', 'sync', 'triage'] as const) {
      const s = catalogue.scenarios[domain]
      if ([s.rows, s.key, s.prior, s.reasons].some((items) => items.length !== 12)) throw Error()
    }
  } catch {
    throw Error('Invalid catalogue structure')
  }
  return catalogue
}

function execute(...args: string[]) {
  const result = spawnSync(
    process.execPath,
    [
      'node_modules/wrangler/bin/wrangler.js',
      'd1',
      'execute',
      'DB',
      target,
      ...(dir ? ['--persist-to', dir] : []),
      '--json',
      ...args,
    ],
    {
      env: {
        ...process.env,
        WRANGLER_SEND_METRICS: 'false',
        WRANGLER_WRITE_LOGS: 'false',
        WRANGLER_HIDE_BANNER: 'true',
      },
      encoding: 'utf8',
      timeout: 120000,
    },
  )
  // Wrangler diagnostics may include the input query. Never forward its output.
  if (result.status !== 0) throw Error('D1 operation failed. Check the binding, migrations and login.')
  // Remote file imports can include progress messages. Verify via SELECT below.
  if (args.includes('--file')) return
  try {
    return JSON.parse(result.stdout)
  } catch {
    throw Error('Unexpected D1 response')
  }
}

if (values.import) {
  const content = readFileSync('.local/kit-private/catalogue.json', 'utf8')
  checked(content)
  mkdirSync('.local', { recursive: true })
  const temp = mkdtempSync('.local/kit-import-')
  try {
    const file = join(temp, 'catalogue.sql')
    const escaped = content.replaceAll("'", "''")
    writeFileSync(
      file,
      `INSERT INTO kit_catalogues(version,content) VALUES('${sku}','${escaped}') ON CONFLICT(version) DO NOTHING;\n`,
      { mode: 0o600 },
    )
    execute('--file', file, '--yes')
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}

const result = execute('--command', `SELECT content FROM kit_catalogues WHERE version='${sku}'`)
const catalogue = checked(result[0]?.results?.[0]?.content)
console.log({ target, sku, scenarios: Object.keys(catalogue.scenarios).length, verified: true })
