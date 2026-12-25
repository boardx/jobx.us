import { challenges } from '../src/challenges'
import { offers, sourceChannel } from '../src/types'
import { e, icon, get, request, flash } from './ui'
const params = new URLSearchParams(location.search)
const channel = sourceChannel(params.get('via'))

export function hirePage() {
  return `<div class="hire-page"><div class="intro"><p class="kicker">${icon('Handshake')} Employer & training pilots</p>
 <h1>See how candidates tackle real work</h1>
 <p>We’re testing a work sample review service for applied AI hiring. Start with one role, agree on a task and review evidence against the same criteria.</p>
 <a class="link" href="/projects?track=Engineering&via=employer">View a sample project ${icon('ArrowRight', 16)}</a></div>
 <div class="employer-bar"><span>Hiring now? Get a 45-minute exercise, 12 tests and a private scoring guide.</span><a href="/kit?via=hire" class="btn">Build an interview kit · $499</a></div><div class="offers">${offers.map((o) => `<a class="box offer" href="#request" data-offer="${o.id}"><h2>${o.name}</h2><strong>${o.price}</strong><small>${o.unit}</small><p>${o.text}</p><span class="link">Explore ${o.name} ${icon('ArrowRight', 16)}</span></a>`).join('')}</div>
 <div class="posting" id="request"><form id="posting" class="box">
 <h2>Request a pilot conversation</h2>
 <p>These are proposed prices in USD. There is no charge to register. No placement or introduction is guaranteed. Candidates choose whether to share their work. Hiring decisions stay with the employer.</p>
 <div class="pair"><label>Organization<input name="organization" required minlength="2" maxlength="90"></label><label>Work email<input type="email" required name="email" maxlength="180"></label></div>
 <div class="pair"><label>Pilot<select name="offer">${offers.map((o) => `<option value="${o.id}">${o.name} · ${o.price}</option>`).join('')}</select></label>
 <label>When would you start?<select name="timeline"><option value="now">Within 30 days</option><option value="quarter">In 1–3 months</option><option value="research">Just exploring</option></select></label></div>
 <label>What role or training outcome do you have in mind?<textarea placeholder="For example, two solutions engineers in New York who can take an AI integration from demo to production." rows="3" required minlength="6" maxlength="380" name="need"></textarea></label>
 <input hidden name="company_site" autocomplete="off">
 <label class="consent"><input type="checkbox" required name="consent" value="yes"><span>JobX may contact me about this pilot. I’ve read the <a href="/privacy" class="link" target="_blank">privacy notice</a>.</span></label>
 <p role="alert" id="problem"></p><button class="btn">Register interest ${icon('ArrowRight', 16)}</button>
 <a href="/post" class="link">Just need a free listing? Post a job ${icon('ArrowRight', 16)}</a>
 </form></div></div>`
}
export function setupHire() {
  const f = get<HTMLFormElement>('#posting')
  const choice = get<HTMLSelectElement>('[name="offer"]')
  document.querySelectorAll<HTMLAnchorElement>('[data-offer]').forEach(
    (a) =>
      (a.onclick = () => {
        choice.value = a.dataset.offer!
      }),
  )
  f.onsubmit = async (ev) => {
    ev.preventDefault()
    const b = f.querySelector('button')!
    if (b.disabled) return
    b.disabled = true
    try {
      await request('/api/pilot', { ...Object.fromEntries(new FormData(f)), channel })
      f.innerHTML = `<div class="empty"><div class="halo">${icon('CircleCheck', 28)}</div><h2>Interest registered</h2><p>Your request is private. No plan was purchased and no payment was taken.</p><a class="btn" href="/post">Post a free job</a></div>`
    } catch (error) {
      get('#problem').textContent = (error as Error).message
      b.disabled = false
    }
  }
}
const challenge = challenges.find((c) => c.category === params.get('track')) ?? challenges[0]
export function projectPage() {
  const c = challenge
  return `<section class="intro"><p class="kicker">${icon('Layers')} Portfolio projects</p><h1>Build a work sample in seven days</h1>
 <p>Pick a field, complete a project and save a case study to share with hiring teams.</p></section>
 <div class="project-tabs">${challenges.map((p) => `<a href="/projects?track=${p.category}&via=${channel}" ${p === c ? 'aria-current="page"' : ''}>${p.category}</a>`).join('')}</div>
 <div class="project-layout"><section class="project-brief box"><h2>${e(c.title)}</h2><p>${e(c.scenario)}</p><h3>What to deliver</h3><p>${e(c.deliverable)}</p>
 <h3>How to review your work</h3><ul>${c.rubric.map((x) => `<li>${e(x)}</li>`).join('')}</ul>
 <a class="link source" target="_blank" rel="noopener" href="${e(c.source.url)}">${e(c.source.label)} ${icon('ExternalLink', 14)}</a>
 <small>This independent exercise uses fictional data. The employer listing is a reference and may close. Verify role requirements before applying.</small>
 <a class="btn secondary" href="/?category=${c.category}">Browse ${c.category.toLowerCase()} roles ${icon('ArrowRight', 16)}</a>
 ${['Engineering', 'Business', 'Product'].includes(c.category) ? `<a class="link" href="/?collection=${c.category === 'Product' ? 'product' : 'delivery'}">See Bay Area & New York openings ${icon('ArrowRight', 16)}</a>` : ''}</section>
 <section class="project-plan box"><div class="progress-title"><h2>Project checklist</h2><strong id="done" aria-live="polite"></strong></div><progress max="7" value="0" aria-label="Steps complete"></progress>
 ${c.days.map((s, i) => `<label class="task"><input type="checkbox" value="${i}"><span><strong>Day ${i + 1}</strong>${e(s)}</span></label>`).join('')}
 <div class="case"><h2>Your case study</h2><p>Progress and notes stay in this browser. Use fictional or public information only.</p>
 ${['What did you build and why?', 'How did you test it? Include measured results.', 'What failed and what would you change?'].map((s, i) => `<label>${s}<textarea rows="3" id="note${i}" maxlength="2500"></textarea></label>`).join('')}
 <div class="actions"><button id="download" class="btn">Download case study ${icon('ArrowRight', 16)}</button><button class="link" id="reset-project">Clear draft</button></div></div>
 </section></div>`
}
export function setupProject() {
  const c = challenge
  const key = 'jobx:project:v1:' + c.category
  const checks = [...document.querySelectorAll<HTMLInputElement>('.task input')]
  const notes = [...document.querySelectorAll<HTMLTextAreaElement>('.case textarea')]
  const send = (action: string) => void request('/api/activity', { channel, action }).catch(() => {})
  let started = false
  try {
    const draft = JSON.parse(localStorage.getItem(key) || 'null')
    if (draft) {
      checks.forEach((el, i) => (el.checked = draft.days?.[i] === true))
      notes.forEach((el, i) => (el.value = typeof draft.notes?.[i] === 'string' ? draft.notes[i] : ''))
      started = true
    }
  } catch {}
  function refresh() {
    const n = checks.filter((x) => x.checked).length
    get('#done').textContent = n + ' of 7'
    get<HTMLProgressElement>('progress').value = n
  }
  function save() {
    refresh()
    if (!started) {
      send('project_start')
      started = true
    }
    try {
      localStorage.setItem(
        key,
        JSON.stringify({ days: checks.map((x) => x.checked), notes: notes.map((t) => t.value) }),
      )
    } catch {
      flash('Storage unavailable. Download your draft to keep a copy.')
    }
  }
  refresh()
  checks.forEach((x) => (x.onchange = save))
  notes.forEach((x) => (x.oninput = save))
  get('#reset-project').onclick = () => {
    if (!window.confirm('Delete your checklist and draft for this project from this browser?')) return
    checks.forEach((x) => (x.checked = false))
    notes.forEach((x) => (x.value = ''))
    try {
      localStorage.removeItem(key)
    } catch {}
    started = false
    refresh()
  }
  get('#download').onclick = () => {
    const body = [
      '# ' + c.title,
      'Independent practice project · ' + c.category,
      c.scenario,
      c.deliverable,
      ...notes.map((n) => '## ' + n.parentElement!.firstChild!.textContent + '\n\n' + (n.value || '—')),
      '## Steps',
      checks.map((x, i) => '- [' + (x.checked ? 'x' : ' ') + '] ' + c.days[i]).join('\n'),
      '## Review criteria',
      c.rubric.map((s) => '- ' + s).join('\n'),
      'Reference · ' + c.source.url,
    ].join('\n\n')
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([body], { type: 'text/markdown;charset=utf-8' }))
    link.download = 'JobX-' + c.category + '-project.md'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 2000)
    send('project_export')
  }
}
