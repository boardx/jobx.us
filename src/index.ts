import { kitActions, kitChannel, kitChannels } from './kit-events'
import { kitRoute } from './kit'
import { drainOrders, purgeKits } from './kit-payments'
import { runWatch, watchStatus } from './watch'
import { guidePage, guidePaths } from './kit-discovery'
import { coach } from './coach'
import { refreshJobs } from './feeds'
import { formData, Invalid, submit, withinQuota, registerInterest } from './forms'
import { getJob, listJobs } from './search'
import { escapeHtml as esc, sourceChannel, type Job, type JobPage } from './types'
import { paths } from './paths'
import { market, snapshot } from './market'

const headings: Record<string, string> = {
  '/': 'Find AI jobs worldwide',
  '/paths': 'AI career paths',
  '/agent': 'AI career agent',
  '/saved': 'Saved jobs',
  '/kit': 'AI interview kit for hiring teams · $499',
  '/hire': 'Hiring pilots for AI teams',
  '/projects': 'Seven-day AI portfolio projects',
  '/post': 'Post an AI job',
  '/privacy': 'Privacy & sources',
}
function html(path: string, page: JobPage, job: Job | null, focus: Job | null) {
  const title = job ? job.title + ' at ' + job.company : headings[path]
  const about =
    path === '/kit'
      ? 'Preview a 45-minute AI interview plan without an email. Get a ready-to-run kit for one role with 12 cases and a private guide for $499 once.'
      : job
        ? job.location + ' · ' + job.description
        : 'Explore global AI jobs, discover new careers and get a personal plan to move into AI with JobX.'
  const seo =
    path === '/kit'
      ? '<h1>AI interview kit for hiring teams</h1><p>Plan a 45-minute interview free without email. The full kit includes 12 cases, a handout and a private guide. $499 USD, once.</p><a href="/interview-guides">Browse sample questions</a>'
      : job
        ? `<h1>${esc(job.title)}</h1><p>${esc(job.company)} · ${esc(job.location)}</p><p>${esc(job.description)}</p><a href="${esc(job.url)}" rel="noopener nofollow">Apply on employer site</a>`
        : path === '/paths'
          ? paths.map((p) => `<h2>${p.title}</h2><p>${p.overview}</p>`).join('')
          : page.jobs
              .map(
                (j) =>
                  `<p><a href="/jobs/${j.id}">${esc(j.title)} · ${esc(j.company)} · ${esc(j.location)}</a></p>`,
              )
              .join('')
  return new Response(
    `<!doctype html><html lang="en"><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${esc(title)} · JobX</title><meta name="description" content="${esc(about.slice(0, 180))}">
    <meta property="og:image" content="https://jobx.us/flight.webp"><meta property="og:title" content="${esc(title)} · JobX">
    <link rel="canonical" href="https://jobx.us${esc(path)}"><link rel="icon" type="image/svg+xml" href="/jobx.svg">
    <link rel="preload" href="/inter.woff2" as="font" type="font/woff2" crossorigin>
    <link rel="stylesheet" href="/style.css"><script type="module" src="/app.js"></script>
    </head><body><div id="app"></div><noscript><a href="/">JobX</a> ${seo}</noscript>
    <script type="application/json" id="initial">${JSON.stringify({ page, job, focus }).replaceAll('<', '\\u003c')}</script>
    <dialog id="modal"></dialog><div role="status" id="toast"></div></body></html>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8' } },
  )
}

async function metric(db: D1Database, name: string) {
  await db
    .prepare(
      `INSERT INTO daily(day,metric,total) VALUES(date('now'),?,1)
    ON CONFLICT(day,metric) DO UPDATE SET total=total+1`,
    )
    .bind(name)
    .run()
}

async function router(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const db = env.DB
  const url = new URL(request.url)
  const path = url.pathname
  const count = (event: string) =>
    ctx.waitUntil(metric(db, event).catch(() => console.warn({ event: 'metric_failed' })))
  if (url.hostname === 'www.jobx.us') {
    url.hostname = 'jobx.us'
    return Response.redirect(url.href, 308)
  }
  if (path === '/api/kit/activity' && request.method === 'POST') {
    const data = await formData(request)
    const action = kitActions.find((a) => a === data.action)
    const channel = kitChannels.find((c) => c === data.channel)
    if (!action || !channel || Object.keys(data).length !== 2) throw new Invalid('Invalid activity.')
    const ip = request.headers.get('CF-Connecting-IP') ?? 'local'
    if (!(await withinQuota(db, 'plan:' + ip, 60, 3600))) throw new Invalid('Activity limit.', 429)
    count('kit_step_' + action + '_' + channel)
    return Response.json({ received: true })
  }
  if (path.startsWith('/api/kit/') || path.startsWith('/kit/demo')) return kitRoute(request, env, ctx, url)
  if (request.method === 'GET' || request.method === 'HEAD') {
    if (path === '/api/status') return watchStatus(env)
    if (guidePaths.includes(path)) {
      if (request.method === 'GET') count('guide_' + (path.split('/')[2] || 'index'))
      return guidePage(path, db)
    }
    if (path === '/kit' && request.method === 'GET') {
      count('kit_entry_' + kitChannel(url.searchParams.get('via')))
    }
    if (path === '/api/health') {
      const status = await db
        .prepare(
          `SELECT count(*) AS jobs,count(DISTINCT company) AS companies,
        max(CASE WHEN source!='direct' THEN updated_at END) AS lastChecked,
        (SELECT at FROM sync_runs ORDER BY at DESC LIMIT 1) AS lastRun,
        (SELECT sources FROM sync_runs ORDER BY at DESC LIMIT 1) AS refreshed
        FROM published_jobs`,
        )
        .first()
      return Response.json(status, { status: status?.jobs ? 200 : 503 })
    }
    if (path === '/api/market') return Response.json(await market(db))
    if (path === '/api/jobs') {
      if (request.method === 'GET' && (url.searchParams.has('q') || url.searchParams.has('location')))
        count('search_request')
      return Response.json(await listJobs(db, url.searchParams))
    }
    if (path === '/robots.txt')
      return new Response(
        'User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /out/\nSitemap: https://jobx.us/sitemap.xml\n',
      )
    if (path === '/sitemap.xml') {
      const data = await db.prepare('SELECT id FROM published_jobs LIMIT 45000').all<{ id: string }>()
      const pages = [
        '/',
        '/paths',
        '/post',
        '/agent',
        '/hire',
        '/kit',
        ...guidePaths,
        '/projects',
        ...data.results.map((j) => '/jobs/' + j.id),
      ]
      return new Response(
        '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
          pages.map((p) => '<url><loc>https://jobx.us' + esc(p) + '</loc></url>').join('') +
          '</urlset>',
        { headers: { 'Content-Type': 'application/xml' } },
      )
    }
    const match = path.match(/^\/(jobs|out|api\/jobs)\/([a-z0-9_-]{1,145})$/i)
    const job = match ? await getJob(db, match[2]) : null
    if (match) {
      if (!job) throw new Invalid('This job is no longer available.', 404)
      if (match[1] === 'api/jobs') return Response.json(job)
      if (match[1] === 'out') {
        if (request.method === 'GET') count('outbound')
        return Response.redirect(job.url, 302)
      }
    } else if (!Object.hasOwn(headings, path)) throw new Invalid('Page not found.', 404)
    const page = await listJobs(db, path === '/' ? url.searchParams : new URLSearchParams())
    const focusID = path === '/agent' ? url.searchParams.get('job') : null
    const focus = focusID ? await getJob(db, focusID.slice(0, 145)) : null
    if (
      request.method === 'GET' &&
      !job &&
      ['/', '/agent', '/post', '/paths', '/hire', '/projects'].includes(path)
    ) {
      if (path === '/hire' || path === '/projects')
        count('entry_' + path.slice(1) + '_' + sourceChannel(url.searchParams.get('via')))
      count(path === '/' ? 'board_visit' : path.substring(1) + '_visit')
    }
    return html(path, page, job, focus)
  }
  if (request.method !== 'POST') throw new Invalid('Method not allowed.', 405)
  if (!['/api/coach', '/api/submit', '/api/report', '/api/pilot', '/api/activity'].includes(path))
    throw new Invalid('Unknown request.', 404)
  const data = await formData(request)
  const ip = request.headers.get('CF-Connecting-IP') ?? 'local'
  if (!(await withinQuota(db, ip + path, path === '/api/coach' ? 15 : 5, 3600)))
    throw new Invalid('Hourly request limit reached. Please try again later.', 429)
  if (path === '/api/pilot') {
    const interest = await registerInterest(db, data)
    if (interest.created) count('pilot_' + interest.offer)
    return Response.json({ received: true }, { status: 202 })
  }
  if (path === '/api/activity') {
    if (data.action !== 'project_start' && data.action !== 'project_export')
      throw new Invalid('Unknown action.')
    count(data.action + '_' + sourceChannel(data.channel))
    return Response.json({ received: true })
  }
  if (path === '/api/submit') {
    const result = await submit(db, data)
    count('submit')
    return Response.json(result, { status: 201 })
  }
  if (path === '/api/report') {
    if (
      typeof data.id !== 'string' ||
      typeof data.reason !== 'string' ||
      !['Closed', 'Misleading', 'Unsafe', 'Other'].includes(data.reason) ||
      !(await getJob(db, data.id))
    )
      throw new Invalid('Invalid report.')
    await db
      .prepare('INSERT INTO reports(job_id,reason,created_at) VALUES(?,?,?)')
      .bind(data.id, data.reason, new Date().toISOString())
      .run()
    count('report')
    return Response.json({ ok: true })
  }
  const turns = data.messages
  if (
    !Array.isArray(turns) ||
    !turns.length ||
    turns.length > 5 ||
    turns.some((s) => typeof s !== 'string' || !s.trim() || s.length > 800)
  )
    throw new Invalid('Provide up to five messages of 800 characters each.')
  const focusID = typeof data.focus === 'string' ? data.focus.slice(0, 145) : ''
  const candidates = await db
    .prepare('SELECT * FROM published_jobs ORDER BY (id=?) DESC,posted_at DESC LIMIT 3000')
    .bind(focusID)
    .all<Job>()
  const focus = focusID ? candidates.results.find((j) => j.id === focusID) : undefined
  if (focusID && !focus)
    throw new Invalid('This job has closed. Start a new search in the career agent.', 404)
  const useAI = env.AI && (await withinQuota(db, 'inference', 150, 86400))
  const result = await coach(turns, candidates.results, useAI ? env.AI : undefined, focus)
  count('coach')
  if (result.mode === 'ai') count('coach_ai')
  return Response.json({
    ...result,
    matches: result.matches.map((m) => ({ ...m, job: candidates.results.find((j) => j.id === m.id) })),
  })
}

export default {
  async fetch(request, env, ctx) {
    let response: Response
    try {
      response = await router(request, env, ctx)
    } catch (err) {
      if (!(err instanceof Invalid))
        console.error({ event: 'request_failed', type: err instanceof Error ? err.name : 'unknown' })
      const status = err instanceof Invalid ? err.status : 500
      const message = err instanceof Invalid ? err.message : 'Service unavailable. Please try again.'
      response = new URL(request.url).pathname.startsWith('/api/')
        ? Response.json({ error: message }, { status })
        : new Response(
            `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/style.css"><main class="empty"><h1>${esc(message)}</h1><a class="btn" href="/">Find open jobs</a></main>`,
            { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
          )
    }
    const output = new Response(request.method === 'HEAD' ? null : response.body, response)
    output.headers.set('X-Content-Type-Options', 'nosniff')
    output.headers.set(
      'Referrer-Policy',
      new URL(request.url).pathname.startsWith('/kit') ? 'no-referrer' : 'strict-origin-when-cross-origin',
    )
    output.headers.set(
      'Content-Security-Policy',
      "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:",
    )
    output.headers.set('Cache-Control', 'no-store')
    return output
  },
  async scheduled(controller, env) {
    if (controller.cron === '7,22,37,52 * * * *') {
      await Promise.all([drainOrders(env), runWatch(env, () => sync(env))])
      return
    }
    await Promise.all([sync(env), purgeKits(env.DB)])
  },
} satisfies ExportedHandler<Env>

async function sync(env: Env) {
  const db = env.DB
  const started = new Date().toISOString()
  const before = (days: number) => new Date(Date.now() - days * 86400000).toISOString()
  await db.batch([
    db.prepare('DELETE FROM quotas WHERE expires<=unixepoch()'),
    db
      .prepare(
        "UPDATE employers SET status='closed', reviewed_at=? WHERE job_id IN (SELECT id FROM jobs WHERE source='direct' AND active=1 AND posted_at<?)",
      )
      .bind(started, before(30)),
    db
      .prepare("UPDATE jobs SET active=0 WHERE source='direct' AND posted_at<? AND active=1")
      .bind(before(30)),
    db
      .prepare(
        "DELETE FROM jobs WHERE active=0 AND source='direct' AND id IN (SELECT job_id FROM employers WHERE submitted_at<?)",
      )
      .bind(before(90)),
    db.prepare("DELETE FROM jobs WHERE active=0 AND source!='direct' AND updated_at<?").bind(before(90)),
    db.prepare('DELETE FROM pilot_requests WHERE created_at<?').bind(before(90)),
    db.prepare('DELETE FROM reports WHERE created_at<?').bind(before(90)),
    db.prepare('DELETE FROM sync_runs WHERE at<?').bind(before(90)),
  ])
  const sync = await refreshJobs(db)
  await db
    .prepare('INSERT INTO sync_runs(at,updated,expired,sources,failed) VALUES (?,?,?,?,?)')
    .bind(started, sync.updated, sync.expired, sync.sources, JSON.stringify(sync.failed))
    .run()
  console.log({ event: 'job_sync', ...sync })
  if (!sync.sources) throw Error('All feeds unavailable')
  await snapshot(db)
}
