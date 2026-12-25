// This deployment has no routes, fetch handler, service binding or payment credentials.
// The target must remain the production Custom Domain, not a route on this worker.
const endpoints = {
  health: '/api/health',
  status: '/api/status',
  offer: '/api/kit/offer',
  sample: '/api/kit/sample',
  kit: '/kit',
  guides: '/interview-guides',
} as const
type Check = keyof typeof endpoints
type Requester = (url: string, options: RequestInit) => Promise<Response>
const minute = 60000

function fresh(value: unknown, now: number, age: number): value is string {
  if (typeof value !== 'string') return false
  const ms = Date.parse(value)
  return ms >= now - age && ms <= now + minute && new Date(ms).toISOString() === value
}

async function probe(name: Check, request: Requester, now: number) {
  const head = name === 'kit' || name === 'guides'
  try {
    const response = await request('https://jobx.us' + endpoints[name], {
      method: head ? 'HEAD' : 'GET',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
    })
    const mime = response.headers.get('content-type') ?? ''
    if (response.status !== 200 || head || !/^application\/json\b/i.test(mime)) {
      await response.body?.cancel()
      if (response.status !== 200) return { error: name + '_http_' + response.status }
      return head && /^text\/html\b/i.test(mime) ? {} : { error: name + '_content' }
    }
    if (!response.body) return { error: name + '_content' }
    let bytes = 0
    const stream = response.body.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          bytes += chunk.length
          if (bytes > 128 * 1024) throw Error('oversize')
          controller.enqueue(chunk)
        },
      }),
    )
    const data = await new Response(stream).json<Record<string, unknown>>()
    if (
      name === 'health' &&
      typeof data.jobs === 'number' &&
      data.jobs >= 100 &&
      typeof data.companies === 'number' &&
      data.companies >= 12 &&
      typeof data.refreshed === 'number' &&
      data.refreshed > 0
    )
      return {}
    if (name === 'offer' && data.checkout === 'live' && data.price === 49900 && data.currency === 'usd')
      return {}
    if (name === 'sample' && typeof data.markdown === 'string' && data.markdown.trim().length >= 100)
      return {}
    if (
      name === 'status' &&
      data.ok === true &&
      Array.isArray(data.issues) &&
      !data.issues.length &&
      fresh(data.checkedAt, now, 30 * minute) &&
      fresh(data.latestSyncAt, now, 480 * minute)
    ) {
      return { syncAt: data.latestSyncAt }
    }
    return { error: name + '_content' }
  } catch {
    return { error: name + '_unavailable' }
  }
}

export async function observe(db: D1Database, request: Requester = fetch) {
  const now = Date.now()
  const results = await Promise.all(
    (Object.keys(endpoints) as Check[]).map((name) => probe(name, request, now)),
  )
  const errors = results.flatMap((item) => (item.error ? [item.error] : []))
  const syncAt = results.find((item) => item.syncAt)?.syncAt ?? null
  await db.batch([
    db
      .prepare('INSERT OR IGNORE INTO observer_checks(at,errors,sync_at) VALUES(?,?,?)')
      .bind(new Date(now).toISOString(), JSON.stringify(errors), syncAt),
    db.prepare('DELETE FROM observer_checks WHERE at<?').bind(new Date(now - 90 * 86400000).toISOString()),
  ])
}

export default {
  async scheduled(_controller, env) {
    await observe(env.DB)
  },
} satisfies ExportedHandler<{ DB: D1Database }>
