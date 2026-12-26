import { kitPage, setupKit } from './kit'
import { projectPage, setupProject, hirePage, setupHire } from './pilots'
import { categories, employment, workplaces, type Job, type JobPage } from '../src/types'
import { get, app, modal, e, icon, num, ago, date, mark, empty, request, showDialog, flash } from './ui'
import { agentPage, setupAgent, careerPage, pathInfo, postPage, setupPost, privacyPage } from './sections'

const initial: { page: JobPage; job: Job | null; focus: Job | null } = JSON.parse(
  get('#initial').textContent!,
)
const route = location.pathname
const board = route === '/' || route.startsWith('/jobs/')
const savedOnly = route === '/saved'
let result = initial.page
let params = new URLSearchParams(board && !initial.job ? location.search : '')
params.delete('ids')
let layout = 'list'
let saved: string[] = []
try {
  const ids: unknown = JSON.parse(localStorage.getItem('jobx:saved') || '[]')
  if (Array.isArray(ids)) saved = ids.filter((x) => typeof x === 'string' && /^[\w-]+$/.test(x)).slice(0, 100)
  if (localStorage.getItem('jobx:view') === 'grid') layout = 'grid'
} catch {}
const jobs = new Map<string, Job>()
const cacheJob = (job: Job) => jobs.set(job.id, job)
let controller: AbortController | undefined
const logo = `<a class="brand" aria-label="JobX home" href="/"><img src="/jobx.svg" width="35" height="35" alt="">JobX</a>`
const links = `<a href="/" ${board ? 'aria-current="page"' : ''}>Find jobs</a>
  <a href="/paths" ${route === '/paths' ? 'aria-current="page"' : ''}>Career paths</a>
  <a href="/projects" ${route === '/projects' ? 'aria-current="page"' : ''}>Projects</a>
  <a href="/agent" ${route === '/agent' ? 'aria-current="page"' : ''}>${icon('Sparkles', 17)} AI career agent</a>`
function shell(content: string) {
  app.innerHTML = `<header><div class="wrap top">${logo}<nav>${links}</nav><div class="right">
    <a class="saved-link ${savedOnly ? 'selected' : ''}" href="/saved" aria-label="Saved jobs">${icon('Bookmark', 19)}<span>Saved</span><small id="saved-count">${saved.length || ''}</small></a>
    <a class="btn dark" href="/post">${icon('Plus', 17)} Post a job</a><button class="icon-btn mobile" data-menu aria-label="Open navigation">${icon('Menu', 23)}</button>
  </div></div></header><main class="wrap">${content}</main><footer><div class="wrap">${logo}<span>Global AI careers</span><a href="/paths">Career paths</a><a href="/hire">For employers</a><a href="/interview-guides">Interview guides</a><a href="/kit?via=footer">Interview kit</a><a href="/privacy">Privacy & sources</a></div></footer>`
}
function search() {
  return `<form id="search" role="search">
    <label class="keyword">${icon('Search', 21)}<input type="search" aria-label="Job title, skill or company" name="q" maxlength="120" value="${e(params.get('q') || '')}" placeholder="Job title, skill, or company"></label>
    <label class="location">${icon('MapPin', 20)}<input name="location" maxlength="90" aria-label="Location" value="${e(params.get('location') || '')}" placeholder="Anywhere" list="places" autocomplete="off"></label>
    <datalist id="places">${['Remote', 'San Francisco', 'New York', 'London', 'Paris', 'Singapore', 'Tokyo', 'Toronto', 'Berlin', 'Shanghai', 'Sydney', 'Bengaluru', 'Seoul', 'Dubai'].map((x) => `<option value="${x}"></option>`).join('')}</datalist>
    <button class="btn" type="submit">Search jobs</button>
  </form>`
}
function hero() {
  return `<section class="hero"><h1>Find your next <span>AI job</span></h1>
    <p>Match your experience to open roles and build a work sample.</p>${search()}
    <div class="hint">${icon('Sparkles', 16)} Not sure where to start? <a href="/agent">Get AI matches ${icon('ArrowRight', 15)}</a></div>
  </section>`
}
function active(k: string) {
  return (params.get(k) || '').split(',').filter(Boolean)
}
const collapsed = new Set<string>()
function filters() {
  const group = (label: string, key: string, items: readonly string[]) =>
    `<details data-section="${key}" ${collapsed.has(key) ? '' : 'open'}><summary>${label}${icon('ChevronDown', 16)}</summary>
    ${items.map((v) => `<label><input type="checkbox" data-filter="${key}" value="${v}" ${active(key).includes(v) ? 'checked' : ''}><span>${v === 'Unspecified' ? 'Not specified' : v}</span><small>${num(result.facets[v] || 0)}</small></label>`).join('')}</details>`
  return `<div class="filter-title"><h2>${icon('SlidersHorizontal', 18)} Filters</h2><button class="link" data-clear>Clear all</button></div>
    ${group('Work model', 'workplace', workplaces.slice(0, 3))}
    ${group('Job category', 'category', categories)}
    ${group('Job type', 'type', employment)}
    <details open><summary>Compensation ${icon('ChevronDown', 16)}</summary><label><input type="checkbox" data-filter="salary" value="yes" ${params.has('salary') ? 'checked' : ''}>Salary listed</label></details><a href="/kit?via=board" class="employer-cta">Hiring an AI team?<strong>Preview an interview plan ${icon('ArrowRight', 14)}</strong></a>`
}
function saveButton(id: string) {
  const on = saved.includes(id)
  const action = on ? 'Remove from saved' : 'Save job'
  return `<button class="icon-btn save" title="${action}" aria-label="${action}" aria-pressed="${on}" data-save="${id}">${icon('Bookmark', 21)}</button>`
}
function tags(job: Job) {
  const items = [job.workplace !== 'Unspecified' ? job.workplace : '', job.type, job.category].filter(Boolean)
  return `<div class="tags">${items.map((t) => `<span>${e(t)}</span>`).join('')}${job.salary ? `<span class="salary">${e(job.salary)}</span>` : ''}</div>`
}
function card(job: Job) {
  const places = job.location.split(/ · |; /)
  const locale = places.length > 1 ? places[0] + ' +' + (places.length - 1) : job.location
  return `<article class="job" data-id="${job.id}">
   ${mark(job)}<div class="job-info">
     <h3><a data-job="${job.id}" href="/jobs/${job.id}">${e(job.title)}</a></h3>
     <div class="company"><strong>${e(job.company)}</strong><i></i>${icon('MapPin', 15)}<span title="${e(job.location)}">${e(locale)}</span></div>
     ${tags(job)}
   </div><div class="job-side">${saveButton(job.id)}<time title="${date(job.posted_at)}">${ago(job.posted_at)}</time></div>
  </article>`
}
function paging() {
  if (result.pages < 2) return ''
  const nums = new Set([1, result.pages])
  for (let i = Math.max(1, result.page - 1); i <= Math.min(result.pages, result.page + 1); i++) nums.add(i)
  const items = [...nums].sort((a, b) => a - b)
  return `<div class="paging"><button aria-label="Previous page" data-page="${result.page - 1}" ${result.page === 1 ? 'disabled' : ''}>${icon('ChevronLeft')}</button>
    ${items.map((n, i) => `${i && n - items[i - 1] > 1 ? '<span>…</span>' : ''}<button data-page="${n}" ${result.page === n ? 'aria-current="page"' : ''}>${n}</button>`).join('')}
    <button aria-label="Next page" data-page="${result.page + 1}" ${result.page >= result.pages ? 'disabled' : ''}>${icon('ChevronRight')}</button></div>`
}
function renderResults() {
  result.jobs.forEach(cacheJob)
  if (!savedOnly) get('#filters').innerHTML = filters()
  const count = ['type', 'category', 'workplace', 'salary'].reduce((n, k) => n + active(k).length, 0)
  const noResults = savedOnly
    ? empty(
        'No open roles saved',
        'Save jobs using the bookmark on a listing. Your collection stays on this device.',
        '<a href="/" class="btn">Browse jobs</a>',
      )
    : empty(
        'No jobs found',
        'Try a broader job title or another location.',
        '<button class="btn" data-clear>Clear filters</button>',
      )
  const cohort = params.get('collection')
  const banner =
    cohort === 'delivery' || cohort === 'product'
      ? `<div class="collection"><div><strong>${cohort === 'delivery' ? 'Applied AI & customer deployment' : 'AI product management'} · Bay Area & New York</strong><small>Filtered by job title and office location. Check each employer’s experience and travel requirements.</small></div><a class="link" href="/projects?track=${cohort === 'delivery' ? 'Engineering' : 'Product'}">Try a project ${icon('ArrowRight', 15)}</a><button class="icon-btn" data-clear aria-label="Clear collection">${icon('X')}</button></div>`
      : ''
  const order = params.get('sort') === 'newest'
  get('#results').innerHTML = `<div class="tools">
    <div class="result-count"><h2>${num(result.total)} ${savedOnly ? 'saved ' : ''}${result.total === 1 ? 'job' : 'jobs'}</h2>
    ${!savedOnly && result.checked ? `<span class="fresh" title="Last source check · ${e(new Date(result.checked).toLocaleString())}"><i></i>Updated ${ago(result.checked)}</span>` : ''}</div>
    <div class="controls">
      ${!savedOnly ? `<button class="mobile filter-launch" data-filters>${icon('SlidersHorizontal', 16)} Filters${count ? ' (' + count + ')' : ''}</button>` : ''}
      <label class="sort"><span>Sort by</span><select id="order" aria-label="Sort jobs"><option value="" ${order ? '' : 'selected'}>Recommended</option><option value="newest" ${order ? 'selected' : ''}>Newest</option></select>${icon('ChevronDown', 16)}</label>
      <div class="views">${['list', 'grid'].map((t) => `<button class="icon-btn" aria-label="${t} view" data-layout="${t}" aria-pressed="${t === layout}">${icon(t === 'grid' ? 'LayoutGrid' : 'List', 18)}</button>`).join('')}</div>
    </div>
   </div>
   ${banner}<div class="listings ${layout}">${result.jobs.length ? result.jobs.map(card).join('') : noResults}</div>${paging()}`
  get('#results').setAttribute('aria-busy', 'false')
}
async function reload(scroll = false) {
  controller?.abort()
  controller = new AbortController()
  const args = new URLSearchParams(params)
  if (savedOnly) args.set('ids', saved.join(','))
  else history.replaceState(null, '', params.size ? '/?' + params : '/')
  get('#results').setAttribute('aria-busy', 'true')
  try {
    result = await request<JobPage>('/api/jobs?' + args, undefined, controller.signal)
    if (!result.jobs.length && result.page > 1) {
      params.delete('page')
      return void reload(scroll)
    }
    renderResults()
    if (scroll) get('#browse').scrollIntoView({ behavior: 'smooth', block: 'start' })
  } catch (error) {
    if ((error as Error).name === 'AbortError') return
    get('#results').setAttribute('aria-busy', 'false')
    get('#results').innerHTML = empty(
      'Couldn’t load jobs',
      'Check your connection and try again.',
      '<button class="btn" data-retry>Try again</button>',
    )
  }
}
function setupBoard() {
  shell(
    (savedOnly
      ? `<div class="intro"><p class="kicker">${icon('Bookmark')} Saved jobs</p><h1>Your shortlist</h1><p>Stored in this browser. Only open listings appear here.</p></div>`
      : hero()) +
      `<section id="browse" class="${savedOnly ? 'saved-board' : ''}">${savedOnly ? '' : '<aside id="filters"></aside>'}<div id="results" aria-live="polite"></div></section>`,
  )
  if (savedOnly) {
    void reload()
    return
  }
  renderResults()
  get<HTMLFormElement>('#search').onsubmit = (ev) => {
    ev.preventDefault()
    const fields = new FormData(ev.currentTarget as HTMLFormElement)
    for (const key of ['q', 'location']) {
      const value = String(fields.get(key) || '').trim()
      if (value) params.set(key, value)
      else params.delete(key)
    }
    params.delete('page')
    void reload(true)
  }
}
function toggleSaved(id: string) {
  const on = saved.includes(id)
  if (on) saved = saved.filter((x) => x !== id)
  else if (saved.length >= 100) {
    flash('This browser can save 100 jobs. Remove one to continue.')
    return
  } else saved.unshift(id)
  try {
    localStorage.setItem('jobx:saved', JSON.stringify(saved))
  } catch {
    flash('Browser storage is disabled.')
    return
  }
  get('#saved-count').textContent = saved.length ? String(saved.length) : ''
  document.querySelectorAll('[data-save="' + id + '"]').forEach((el) => (el.outerHTML = saveButton(id)))
  if (savedOnly) void reload()
  if (!modal.open) flash(on ? 'Removed from saved' : 'Job saved')
}
function openJob(job: Job) {
  cacheJob(job)
  const source = job.source.split(':')[0]
  showDialog(
    `<div class="job-heading">${mark(job)}<div><strong>${e(job.company)}</strong><small>${job.posted_at ? 'Posted ' + date(job.posted_at) : 'Listed on employer site'}</small></div></div>
    <h2>${e(job.title)}</h2><p class="place">${icon('MapPin', 17)}${e(job.location)}</p>${tags(job)}
    <div class="actions"><a class="btn" rel="noopener nofollow" target="_blank" href="/out/${job.id}">Apply on company site ${icon('ArrowUpRight')}</a>${saveButton(job.id)}<button class="icon-btn" data-share="${job.id}" title="Copy link" aria-label="Copy link">${icon('Copy', 19)}</button></div>
    <h3>About the role</h3><p>${e(job.description)}</p>
    ${
      job.skills
        ? `<h3>Skills & topics</h3><div class="tags">${job.skills
            .split(',')
            .map((s) => `<span>${e(s.trim())}</span>`)
            .join('')}</div>`
        : ''
    }
    <a class="path-link" href="/agent?job=${job.id}">${icon('Sparkles')} Check my fit for this job with the AI agent ${icon('ArrowRight')}</a>
    <div class="source-row"><small>${source === 'direct' ? 'Employer submission' : 'Via ' + e(source.charAt(0).toUpperCase() + source.slice(1)) + ' · Checked ' + ago(job.updated_at)}</small>
    <button data-report="${job.id}">${icon('Flag', 14)} Report job</button></div>
    <div id="report"></div>`,
    'job-detail',
  )
}
if (board || savedOnly) setupBoard()
else if (route === '/agent') {
  shell(agentPage(initial.focus))
  setupAgent(cacheJob, initial.focus)
} else if (route === '/paths') shell(careerPage(result))
else if (route === '/kit') {
  shell(kitPage())
  setupKit()
} else if (route === '/hire') {
  shell(hirePage())
  setupHire()
} else if (route === '/projects') {
  shell(projectPage())
  setupProject()
} else if (route === '/post') {
  shell(postPage())
  setupPost()
} else shell(privacyPage())

function closeJob() {
  if (history.state?.job) history.back()
  else if (location.pathname.startsWith('/jobs/')) history.replaceState(null, '', '/')
}
if (initial.job) openJob(initial.job)
modal.addEventListener('close', () => {
  if (modal.classList.contains('job-detail') && location.pathname.startsWith('/jobs/')) closeJob()
})
window.onpopstate = () => {
  if (location.pathname.startsWith('/jobs/')) {
    const job = jobs.get(location.pathname.slice(6))
    if (job) openJob(job)
  } else if (modal.open) modal.close()
}
document.addEventListener(
  'toggle',
  (ev) => {
    const el = ev.target
    if (el instanceof HTMLDetailsElement && el.dataset.section) {
      if (el.open) collapsed.delete(el.dataset.section)
      else collapsed.add(el.dataset.section)
    }
  },
  true,
)
document.addEventListener('change', (ev) => {
  const el = ev.target as HTMLInputElement
  if (el.id === 'order') {
    if (el.value) params.set('sort', el.value)
    else params.delete('sort')
    params.delete('page')
    void reload()
  }
  const key = el.dataset.filter
  if (key) {
    const values = new Set(active(key))
    if (el.checked) values.add(el.value)
    else values.delete(el.value)
    if (values.size) params.set(key, [...values].join(','))
    else params.delete(key)
    params.delete('page')
    void reload()
  }
})
document.addEventListener('click', async (ev) => {
  const target = ev.target as HTMLElement
  if (target === modal) {
    const rect = modal.getBoundingClientRect()
    if (
      ev.clientX < rect.left ||
      ev.clientX > rect.right ||
      ev.clientY < rect.top ||
      ev.clientY > rect.bottom
    )
      modal.close()
    return
  }
  const button = target.closest<HTMLElement>('a,button')
  if (!button || ev.metaKey || ev.ctrlKey || ev.shiftKey) return
  const d = button.dataset
  if (d.close !== undefined) modal.close()
  if (d.menu !== undefined)
    showDialog(
      `<nav class="mobile-links">${links}<a href="/saved">Saved jobs</a><a href="/hire">Hiring pilots</a><a href="/post">Post a job</a></nav>`,
      'nav-menu',
    )
  if (d.save) toggleSaved(d.save)
  if (d.job) {
    ev.preventDefault()
    const job = jobs.get(d.job)
    if (job) {
      history.pushState({ job: d.job }, '', '/jobs/' + d.job)
      openJob(job)
    }
  }
  if (d.share) {
    try {
      await navigator.clipboard.writeText(location.origin + '/jobs/' + d.share)
      button.innerHTML = icon('CheckCheck')
      button.title = 'Copied'
    } catch {
      button.outerHTML =
        '<input readonly aria-label="Share link" value="' + e(location.origin) + '/jobs/' + d.share + '">'
    }
  }
  if (d.report)
    get('#report').innerHTML =
      `<p>What’s wrong with this listing?</p><div class="tags">${['Closed', 'Misleading', 'Unsafe', 'Other'].map((r) => `<button class="link" data-issue="${d.report}" data-reason="${r}">${r}</button>`).join('')}</div>`
  if (d.issue) {
    try {
      await request('/api/report', { id: d.issue, reason: d.reason })
      get('#report').textContent = 'Thanks. This job has been flagged for review.'
    } catch (err) {
      get('#report').textContent = (err as Error).message
    }
  }
  if (d.path !== undefined) void pathInfo(Number(d.path))
  if (d.layout) {
    layout = d.layout
    try {
      localStorage.setItem('jobx:view', layout)
    } catch {}
    renderResults()
  }
  if (d.page) {
    params.set('page', d.page)
    void reload(true)
  }
  if (d.filters !== undefined)
    showDialog(filters() + '<button class="btn" data-close>Show jobs</button>', 'mobile-filters')
  if (d.retry !== undefined) void reload()
  if (d.clear !== undefined) {
    params = new URLSearchParams()
    get<HTMLInputElement>('#search [name=q]').value = ''
    get<HTMLInputElement>('#search [name=location]').value = ''
    if (modal.open) modal.close()
    void reload()
  }
})
