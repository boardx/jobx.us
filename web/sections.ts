import {
  categories,
  employment,
  workplaces,
  type Advice,
  type Job,
  type JobPage,
  type Market,
} from '../src/types'
import { paths } from '../src/paths'
import { app, get, e, icon, type Icon, mark, num, request, flash, showDialog } from './ui'

const pathIcons: Record<string, Icon> = {
  Engineering: 'CodeXml',
  Data: 'ChartNoAxesCombined',
  Research: 'FlaskConical',
  Product: 'Layers',
  Operations: 'Headphones',
  Design: 'PenTool',
  Business: 'Handshake',
  Marketing: 'Megaphone',
}
export function careerPage(page: JobPage) {
  return `<section class="intro"><p class="kicker">${icon('Compass')} Career paths</p><h1>Where can your skills take you?</h1>
    <p>Explore eight routes into AI. Each guide pairs a job outlook with a project you can show employers.</p></section>
    <div class="paths">${paths
      .map(
        (p, i) => `<button class="path-card" data-path="${i}">
      <span class="halo">${icon(pathIcons[p.category], 23)}</span>
      <strong>${e(p.title)}</strong><span>From ${e(p.from.charAt(0).toLowerCase() + p.from.slice(1))}</span><p>${e(p.overview)}</p>
      <span class="path-foot">Explore path ${icon('ArrowRight', 16)} <small>${num(page.facets[p.category] || 0)} roles in ${p.category}</small></span>
    </button>`,
      )
      .join('')}</div>`
}
export async function pathInfo(i: number) {
  const p = paths[i]
  showDialog(`<p class="kicker">${icon('GraduationCap')} ${p.category}</p><h2>${e(p.title)}</h2>
    <p>${e(p.overview)}</p><h3>Job outlook</h3><p>${e(p.outlook)}</p>
    <a class="link source" href="${e(p.source.url)}" target="_blank" rel="noopener">${e(p.source.label)} ${icon('ExternalLink', 14)}</a>
    <section id="market-${i}" class="market"><span>Checking open roles…</span></section>
    <h3>Skills to practice</h3><div class="tags">${p.skills.map((s) => `<span>${e(s)}</span>`).join('')}</div>
    <h3>Your first portfolio project</h3><p>${e(p.project)}</p><ol>${p.steps.map((s) => `<li>${e(s)}</li>`).join('')}</ol>
    <div class="actions"><a href="/?category=${p.category}" class="btn">Browse ${p.category.toLowerCase()} jobs ${icon('ArrowRight')}</a><a class="btn secondary" href="/projects?track=${p.category}">Start a 7-day project</a></div>`)
  try {
    const data = (await request<Market>('/api/market'))[p.category]
    const panel = get('#market-' + i)
    if (!panel || !data) return
    const c = data.comparison
    panel.innerHTML = `<strong>${p.category} jobs on JobX</strong>
      <p>${num(data.roles)} open roles at ${data.employers} employers. ${data.remote} explicitly allow remote work and ${data.paid} list pay.</p>
      ${data.topics.map(([s, n]) => `<a class="topic" href="/?category=${p.category}&amp;q=${encodeURIComponent(s)}">${e(s)} <span>${n} jobs ${icon('ArrowUpRight', 14)}</span></a>`).join('')}
      ${c ? `<p>At the same ${c.sources} companies, this category has ${num(c.now)} open roles today and had ${num(c.earlier)} a week ago.</p>` : ''}
      <small>Counts cover public feeds in this category. Topics are extracted from postings. This sample may include senior roles.</small>`
  } catch {
    get('#market-' + i)?.remove()
  }
}
const starters = [
  'I build customer integrations in Python. How do I move into AI deployment in New York?',
  "I'm a product designer looking for remote AI jobs.",
  '我是数据分析师，想转型做 AI 产品，怎么准备作品集？',
]
export function agentPage(focus: Job | null) {
  return `<section class="agent"><div class="intro">
     <p class="kicker">${icon('Sparkles')} AI career agent</p><h1>Plan your move into AI</h1>
     <p>Tell me about your experience, skills and ideal location. I’ll find open roles and suggest a project to get you started.</p></div>
     ${
       focus
         ? `<div class="target"><div class="match">${mark(focus)}<span><strong>${e(focus.title)}</strong><span>${e(focus.company)} · ${e(focus.location)}</span></span><a href="/agent" title="Remove target role" aria-label="Remove target role">${icon('X')}</a></div>
    <p>Tell me what you’ve done so far. I’ll compare your experience with this role and suggest how to prepare.</p></div>`
         : ''
     }
     <div id="examples" ${focus ? 'hidden' : ''}>${starters.map((s, i) => `<button data-example="${i}">${e(s)} ${icon('ArrowUpRight', 17)}</button>`).join('')}</div>
     <div id="conversation" aria-live="polite"></div>
     <div class="compose"><form id="chat"><textarea rows="3" name="message" maxlength="800" placeholder="What do you do now, and what would you like to do next?" aria-label="Ask the career agent" required></textarea>
     <div><span>English or 中文</span><button class="btn" type="submit">Send ${icon('Send', 16)}</button></div></form>
     <p>Leave out personal details. Up to five messages may be processed by Cloudflare Workers AI. <a href="/privacy">Privacy</a></p></div>
     <button class="link" id="restart" hidden>${icon('RotateCcw', 16)} Start over</button></section>`
}
export function setupAgent(onMatch: (job: Job) => void, focus: Job | null) {
  const text = get<HTMLTextAreaElement>('#chat textarea')
  const form = get<HTMLFormElement>('#chat')
  const send = get<HTMLButtonElement>('#chat button')
  const messages: string[] = []
  const log = get('#conversation')
  const restart = get<HTMLButtonElement>('#restart')
  restart.onclick = () => {
    log.replaceChildren()
    messages.splice(0)
    restart.hidden = true
    get('#examples').hidden = !!focus
    text.placeholder = 'What would you like to do next?'
    text.focus()
  }
  text.onkeydown = (ev) => {
    if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) {
      ev.preventDefault()
      if (!send.disabled) form.requestSubmit()
    }
  }
  app.querySelectorAll<HTMLButtonElement>('[data-example]').forEach(
    (b) =>
      (b.onclick = () => {
        text.value = starters[Number(b.dataset.example)]
        text.focus()
      }),
  )
  form.onsubmit = async (ev) => {
    ev.preventDefault()
    const input = text.value.trim()
    if (!input || send.disabled) return
    text.disabled = send.disabled = restart.disabled = true
    get('#examples').hidden = true
    const group = document.createElement('article')
    group.innerHTML = `<div class="user-text">${e(input)}</div><div class="waiting">${icon('LoaderCircle')} Looking through open roles…</div>`
    log.append(group)
    group.scrollIntoView({ block: 'start' })
    try {
      const result = await request<Advice>('/api/coach', {
        messages: [...messages, input].slice(-5),
        focus: focus?.id,
      })
      result.matches.forEach((m) => onMatch(m.job))
      const cn = /[\u4e00-\u9fff]/.test(result.answer)
      messages.push(input)
      group.querySelector('.waiting')?.remove()
      group.insertAdjacentHTML(
        'beforeend',
        `<div class="response">
        <small class="kicker">${icon('Sparkles', 16)} ${result.mode === 'ai' ? 'Workers AI · JobX' : 'JobX · Rule-based matching'}</small>
        <p>${e(result.answer)}</p>
        ${result.matches.map(({ job, reason }) => `<button data-job="${job.id}" class="match">${mark(job)}<span><strong>${e(job.title)}</strong><span>${e(job.company)} · ${e(job.location)}</span><small>${e(reason)}</small></span>${icon('ChevronRight')}</button>`).join('')}
        ${result.gaps.length ? `<h3>${cn ? '建议核对的技能' : 'Skills to check'}</h3><div class="tags">${result.gaps.map((x) => `<span>${e(x)}</span>`).join('')}</div>` : ''}
        <h3>${cn ? '作品集计划' : 'Your portfolio plan'}</h3><ol>${result.plan.map((s) => `<li>${e(s)}</li>`).join('')}</ol><a class="link" href="/projects?track=${result.matches[0]?.job.category ?? 'Engineering'}">${cn ? '开始七天作品练习' : 'Start a seven-day project'} ${icon('ArrowRight', 16)}</a></div>`,
      )
      text.value = ''
      text.placeholder = cn ? '补充地点、目标岗位或技能…' : 'Refine by location, job type or skill…'
      restart.hidden = false
      group.scrollIntoView({ block: 'start', behavior: 'smooth' })
    } catch (err) {
      group.remove()
      get('#examples').hidden = !!focus || !!messages.length
      flash((err as Error).message)
    } finally {
      text.disabled = send.disabled = restart.disabled = false
    }
  }
}
function select(name: string, label: string, values: readonly string[]) {
  return `<label>${label}<select name="${name}" required>${values.map((v) => `<option>${v}</option>`).join('')}</select></label>`
}
export function postPage() {
  return `<section class="posting"><div class="intro"><p class="kicker">${icon('Building2')} For employers</p>
    <h1>Post an AI job</h1><p>Reach people moving into AI. A standard listing is free for 30 days after review.</p><div class="employer-bar">Preparing interviews? <a href="/kit?via=post" class="link">See the $499 interview kit →</a></div><a class="link" href="/hire?via=employer">Explore hiring pilots with work samples ${icon('ArrowRight', 16)}</a></div>
    <form id="posting" class="box">
      <h2>Role details</h2>
      <label>Job title<input name="title" placeholder="AI Product Designer" minlength="3" maxlength="130" required></label>
      <div class="pair"><label>Company or organization<input name="company" minlength="2" maxlength="90" required></label>
      <label>Work email <small>Private</small><input name="email" type="email" maxlength="200" required></label></div>
      <div class="pair">${select('category', 'Job category', categories)}${select('type', 'Job type', employment)}</div>
      <div class="pair"><label>Location or eligible regions<input name="location" placeholder="London, UK" minlength="2" maxlength="140" required></label>${select('workplace', 'Work model', workplaces.slice(0, 3))}</div>
      <label>Compensation <small>Include currency and pay period where required</small><input name="salary" placeholder="USD 120,000 – 155,000 / year" maxlength="65"></label>
      <label>Skills<input name="skills" placeholder="Figma, Prototyping, UX research" minlength="2" maxlength="160" required></label>
      <label>Job description<textarea name="description" rows="5" minlength="60" maxlength="2500" placeholder="Explain how the role involves AI, responsibilities, qualifications and location requirements. At least 60 characters." required></textarea></label>
      <label>Application page<input name="url" type="url" placeholder="https://careers.company.com/jobs/…" pattern="https://.+" required maxlength="650"></label>
      <input hidden name="company_site" tabindex="-1" autocomplete="off">
      <h2>Listing options</h2>
      <p>Only free listings are available today. You can register interest in future promotion. No payment or commitment.</p>
      ${[
        ['free', 'Standard · Free', 'One reviewed listing for 30 days'],
        ['featured', 'Interested in Featured · $199', 'Proposed placement for one role for 30 days'],
        [
          'team',
          'Interested in Hiring Team · $499/month',
          'Proposed monthly plan with 10 promoted roles and source reporting',
        ],
      ]
        .map(
          ([id, title, copy], i) =>
            `<label class="plan"><input type="radio" name="plan" value="${id}" ${i ? '' : 'checked'}><span>${title}<small>${copy}</small></span></label>`,
        )
        .join('')}
      <label class="consent"><input type="checkbox" required name="permission" value="yes"><span>I’m authorized to publish this role. The information is accurate and I agree to the <a class="link" href="/privacy" target="_blank">data and listing terms</a>.</span></label>
      <p id="problem" role="alert"></p><button class="btn" type="submit">Submit for review ${icon('ArrowRight')}</button>
    </form></section>`
}
export function setupPost() {
  const form = get<HTMLFormElement>('#posting')
  form.onsubmit = async (ev) => {
    ev.preventDefault()
    const button = form.querySelector('button')!
    if (button.disabled) return
    button.disabled = true
    get('#problem').textContent = ''
    try {
      const result = await request<{ reference: string }>(
        '/api/submit',
        Object.fromEntries(new FormData(form)),
      )
      form.innerHTML = `<div class="empty"><div class="halo">${icon('CircleCheck', 26)}</div><h2>Submitted for review</h2><p>The role will appear publicly only after your company and application page are checked. No payment was taken.</p><p>Reference<br><code>${e(result.reference)}</code></p><a class="btn" href="/">Browse jobs</a></div>`
      window.scrollTo({ top: 0 })
    } catch (err) {
      get('#problem').textContent = (err as Error).message
      button.disabled = false
    }
  }
}
export function privacyPage() {
  return `<article class="prose"><h1>Privacy & sources</h1>
    <h2>Where jobs come from</h2><p>JobX indexes public employer listings from Ashby, Greenhouse and Lever, plus direct submissions reviewed for relevance. We check feeds every six hours. A source can change between checks. Each job links to its original application page. Company marks identify employers and imply no affiliation.</p>
    <p>Categories, topics and work models may be inferred from the listing. Check pay, dates, visa eligibility and location restrictions with the employer. A remote job may have geographic limits. Never pay to apply. Use “Report job” on a listing to flag a problem.</p>
    <h2>Search and career agent</h2><p>Saved job IDs stay in this browser. Remove them on the Saved page or clear site storage. Conversation history is held in the current tab until you navigate away or start over. Up to five recent messages are processed per request. JobX filters common contact details before sending messages to Cloudflare Workers AI. Avoid names, private documents and sensitive details. JobX does not store your conversations in its database.</p>
    <p>Suggestions use currently indexed roles, skills you mention and, where available, model interpretation. Verify AI suggestions, including skills and career forecasts. JobX does not make hiring decisions. Applications happen on external sites under their own policies.</p>
    <h2>Employer submissions</h2><p>Only send roles you are authorized to post. Do not collect application fees, share personal data publicly or post misleading or discriminatory requirements. Use your company’s own application page or recruiting platform. Include compensation and disclosures required for the role. We may decline, remove or close listings. Only the job fields are public. Contact email and plan interest are kept for review and follow-up. Listings run for up to 30 days. Inactive direct submissions are purged 90 days after submission.</p>
    <h2 id="kit">Interview kit purchases</h2><p>BoardX (boardx.us) sells a digital interview kit for one role for USD 499. Quotes last seven days. This is a one-time purchase. It includes a guided exercise and interviewer materials. It does not include candidate introductions, automated hiring decisions or placement. Review and adapt the material for the role before use. For internal team use only.</p><p>Free planning runs in this tab. We count actions such as opening a sample, building a plan and copying an approval note by source in daily totals. These counts do not include the text you enter. Your brief is submitted when you request a formal quote. Provide only a non-confidential workflow. Do not submit résumés or personal records. We store your role brief, quote and access-link digest to deliver the order. Organization and email are matched using one-way digests. Cloudflare Workers AI may select variations from a fixed catalogue using scenario labels only. An editorial template completes the kit if inference is unavailable.</p><p>Stripe handles checkout and stores billing information. JobX verifies processor notifications without storing card numbers. Save your private link. Anyone with that link can read the order. Browser storage can retain the link on a shared device. Unpaid briefs are purged after 14 days. Paid materials expire 90 days from delivery. Transaction, fraud-prevention and accounting records may be retained separately.</p><p>For an incomplete purchase or delivery issue, check the order page, use its support menu or contact the seller using the contact details on the Stripe receipt. Do not pay twice. Refund requests are reviewed individually. A refund revokes download access. Your applicable consumer rights are unaffected.</p>
    <h2>Projects and hiring pilots</h2><p>Project notes and checklist progress stay in your browser. Clear your draft or site data to remove them. We count project starts and exports by referral channel without receiving your written work. Pilot enquiries are private, used for service planning and requested follow-up. They are deleted after 90 days during the next scheduled refresh. Registering interest creates no purchase or contract.</p><h2>Operations and reporting</h2><p>Cloudflare hosts JobX. We count page requests, searches, AI matches and outbound clicks in daily totals. A temporary hash of the network address helps limit abuse. We remove expired rate limits during scheduled refreshes and keep reports for up to 90 days. Report a listing from its detail page for review, including a request to remove a posting. The report records a reason and job ID. An outbound click does not mean an application was submitted.</p><a class="link" href="/">Back to jobs ${icon('ArrowRight')}</a></article>`
}
