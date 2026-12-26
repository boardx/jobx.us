import { planner, setupPlanner, countPlan } from './kit-plan'
import { openPaper } from './kit-reader'
import { e, icon, get, request, flash } from './ui'
const input = new URLSearchParams(location.search)
const hash = new URLSearchParams(location.hash.slice(1))
const sid = hash.get('session') || ''
const from = input.get('via') || 'direct'
const key = 'jobx:order'
let token = hash.get('access') || '',
  previousToken = '',
  needsBrief = false
let email = ''
try {
  if (!token && input.has('paid')) token = localStorage.getItem(key) || ''
} catch {}
type Kit = {
  id: string
  role: string
  state: string
  preview: string
  price: number
  token: string
  checkout: string
  expiresAt: string
  markdown?: string
  mode?: string
  note?: string
}
const action = <T>(path: string, body: object = { token }) => request<T>('/api/kit/' + path, body)
const fmt = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
const glyph = (iconName: Parameters<typeof icon>[0]) => icon(iconName, 19)
const faq = `<section class="jkfaq"><h2>Before you buy</h2>
<details><summary>What will the interviewer get?</summary>A role brief, a private answer key, a scoring rubric, follow-up prompts and a runnable Node.js replay. Your candidate receives a separate handout. Keep the answer key private.</details>
<details><summary>How is my kit made?</summary>JobX maps your brief to an exercise in its scenario library. AI helps choose the variations. A guided template is used if AI is unavailable. Check that the free preview fits before paying. Your team makes the hiring decisions.</details>
<details><summary>How do delivery and support work?</summary>Keep your private order link. After payment confirmation, download both files here for 90 days. Reopen the same link for support or a refund review. For payment disputes, use the seller contact on your Stripe receipt.</details>
</section>`
export function kitPage() {
  return `<article class="jk"><div class="jktrail"><a href="/interview-guides">Hiring guides</a>  /  Interview kit</div><div id="jkMain"></div><div id="jkNotice" role="alert"></div>${faq}</article>`
}
function remember(t: string) {
  token = t
  try {
    localStorage.setItem(key, t)
  } catch {}
  history.replaceState(null, '', '/kit#access=' + t)
}
function act(sel: string, fn: () => Promise<unknown>) {
  const b = get<HTMLButtonElement>(sel)
  b.onclick = async () => {
    if (b.disabled) return
    b.disabled = true
    try {
      await fn()
    } catch (err) {
      flash((err as Error).message)
    } finally {
      b.disabled = false
    }
  }
}
function form() {
  const node = get('#jkMain')
  const old = (() => {
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  })()
  node.innerHTML = `<div class="jkgrid">
 <div class="jkcopy"><p class="jklabel">${glyph('Layers')} FOR HIRING TEAMS</p>
 <h1>Plan a 45-minute<br> <span>AI interview.</span></h1>
 <p class="jklead">Start with a free agenda for your role. For $499, get the candidate handout, 12 practice cases and a private guide for your panel.</p>
 <div class="jkexample"><div class="jkmini">FREE EXERCISE <span>SUPPORT AI</span></div><h2>“Can I get a refund for A17?”</h2>
 <p>The record says the package shipped. The agent promises a refund. What should it have done?</p>
 <button class="link" id="jkSample">Read the free exercise ${glyph('ArrowUpRight')}</button></div>
 <div class="jkincludes"><h3>In the $499 kit · one-time purchase</h3>
 ${['A ready-to-share candidate handout', '12 synthetic cases with a runnable replay', 'A private answer key, rubric and follow-ups'].map((s) => '<div>' + glyph('Check') + s + '</div>').join('')}</div></div>
 <form id="jkForm" class="jkbox">
 ${planner(input)}
 <fieldset id="jkBuyer" disabled hidden>
 <legend class="jklabel">${needsBrief ? 'Payment recovery' : '03 &nbsp; / &nbsp; Formal quote'}</legend>
 <div class="jkrow"><h2 tabindex="-1">${needsBrief ? 'Link your purchase' : 'Review your kit'}</h2><strong>$499 <small>USD</small></strong></div>
 <p id="jkReview"></p>
 ${needsBrief ? 'Your payment is already recorded. You will not be charged again.' : '<button type="button" class="link" id="jkBack">Back to free plan</button><p>Check the exact exercise before you pay. The quote lasts seven days.</p>'}
 <div class="jkpair"><label>Organization<input name="organization" required minlength="2" maxlength="90" autocomplete="organization"></label><label>Hiring timeline<select name="timeline"><option value="now">Within 30 days</option><option value="quarter">1–3 months</option><option value="research">Exploring</option></select></label></div>
 <label>Work email<input name="email" type="email" required maxlength="180" autocomplete="email" value="${e(email)}"></label>
 <label class="jkcheck"><input type="checkbox" name="authority" required> I can approve a $499 purchase for this team.</label>
 <label class="jkcheck"><input type="checkbox" name="consent" required><span>I agree to the <a class="link" href="/privacy#kit" target="_blank">purchase and privacy terms</a> and will save my private access link.</span></label>
 <button type="submit" class="btn">${needsBrief ? 'Link my payment' : 'Get my quote'} ${glyph('ArrowRight')}</button>
 </fieldset>
 <div role="alert" id="jkError"></div>
 ${old ? '<button type="button" id="jkRecent" class="link">Reopen last order on this device</button>' : ''}
 </form></div>`
  if (old)
    act('#jkRecent', async () => {
      remember(old)
      await refresh()
    })
  act('#jkSample', async () => {
    const r = await request<{ markdown: string }>('/api/kit/sample')
    countPlan('sample', from)
    const { showDialog } = await import('./ui')
    showDialog('<div class="jksample"><h2>Free exercise</h2><pre>' + e(r.markdown) + '</pre></div>')
  })
  const f = get<HTMLFormElement>('#jkForm')
  const ready = setupPlanner(f, input.get('via') || 'direct', needsBrief, file)
  f.onsubmit = async (ev) => {
    ev.preventDefault()
    if (!ready()) return
    const b = get<HTMLButtonElement>('#jkBuyer button[type=submit]')
    if (b.disabled) return
    b.disabled = true
    const data = Object.fromEntries(new FormData(f))
    if (!data.role) data.role = data.customRole
    delete data.customRole
    email = String(data.email)
    try {
      const o = await action<Kit>('quote', {
        ...data,
        authority: data.authority === 'on',
        consent: data.consent === 'on',
        via: from,
        previousToken,
      })
      if (needsBrief) {
        const recovery = await action<{ token: string }>('recover', { token: o.token, sessionId: sid, email })
        remember(recovery.token)
        needsBrief = false
        await refresh()
      } else {
        remember(o.token)
        render(o)
      }
      window.scrollTo(0, 0)
    } catch (err) {
      get('#jkError').textContent = (err as Error).message
    } finally {
      b.disabled = false
    }
  }
}
function file(name: string, body: string) {
  const a = document.createElement('a'),
    u = URL.createObjectURL(new Blob([body], { type: 'text/markdown' }))
  a.href = u
  a.download = 'jobx-' + name + '.md'
  a.click()
  setTimeout(() => URL.revokeObjectURL(u), 5000)
}
let attempts = 0
function render(o: Kit) {
  const buy = ['quoted', 'checkout'].includes(o.state)
  const waiting = ['building', 'paid'].includes(o.state) || (o.state === 'checkout' && input.has('paid'))
  const content = o.markdown?.split('\n## Interviewer guide\n')
  const title = content
    ? 'Your kit is ready'
    : waiting
      ? 'Confirming your order'
      : buy
        ? 'Review your exercise'
        : 'Order ' + o.state
  get('#jkMain').innerHTML =
    `<section class="jkbox jkorder"><p class="jklabel">${e(o.state.toUpperCase())} · ${e(o.id.slice(-10))}</p>
 <h1>${e(title)}</h1><div class="jkrow"><h2>${e(o.role)}</h2><strong>$499 <small>USD</small></strong></div>
 <p class="jklead">${e(o.preview)}</p>
 <p>${e(o.note || '')}${waiting ? 'Delivery starts automatically when Stripe confirms payment. Please do not pay again.' : ''}</p>
 <div class="jksecure"><b>Keep this private link</b><p>Save it before leaving. Anyone with the link can view this order.</p><input aria-label="Your private link" readonly value="${e(location.href)}"><button class="link" id="jkCopy">Copy private link ${glyph('Copy')}</button></div>
 ${buy && !waiting ? `<p>One payment to boardx.us · Quote valid through ${fmt(o.expiresAt)} · Downloads available for 90 days after delivery.</p><button id="kit-checkout" class="btn" ${o.checkout === 'offline' ? 'disabled' : ''}>${o.checkout === 'demo' ? 'Local demo checkout' : o.checkout === 'offline' ? 'Checkout unavailable' : 'Pay $499 with Stripe'} ${glyph('ArrowUpRight')}</button>` : ''}
 ${
   content
     ? `<p>Available through ${fmt(o.expiresAt)} · ${o.mode === 'ai' ? 'AI-assisted' : 'Guided'} exercise</p><div class="jkpair"><button id="kit-handout" class="btn">Candidate handout ↓</button><button id="kit-guide" class="btn dark">Interviewer guide ↓</button></div>
 <div class="jk-reader"><button class="link" id="kit-read-candidate">Read or print candidate copy ↗</button><button class="link" id="kit-read-interviewer">Read or print private guide ↗</button></div><p>Share only the handout with your candidate. Keep the guide and its runnable test private.</p><button class="link" id="kit-accept" ${o.state === 'accepted' ? 'disabled' : ''}>${o.state === 'accepted' ? 'Receipt confirmed' : 'Confirm I received both files'}</button>`
     : ''
 }
 <div class="jksupport"><h3>Order support</h3>${['Payment', 'Delivery', 'Usage', 'Refund'].map((v) => '<button class="link" id="jk' + v + '">' + (v === 'Refund' ? 'Request refund review' : v) + '</button>').join('')}<p role="status" id="jkAnswer"></p></div>
 <button class="link" id="jkRefresh">Refresh status</button> · <button id="jkAnother" class="link">${content ? 'Build another kit' : 'New quote'}</button></section>`
  act('#jkCopy', async () => {
    await navigator.clipboard.writeText(location.href)
    flash('Copied')
  })
  if (buy && !waiting)
    act('#kit-checkout', async () => {
      const { url } = await action<{ url: string }>('checkout')
      location.assign(url)
    })
  if (content) {
    act('#kit-read-candidate', async () => openPaper(content[0], false))
    act('#kit-read-interviewer', async () => openPaper('## Interviewer guide\n' + content[1], true))
    act('#kit-handout', async () => file('candidate', content[0]))
    act('#kit-guide', async () => file('private', '## Interviewer guide\n' + content[1]))
    act('#kit-accept', async () => {
      await action('accept')
      await refresh()
    })
  }
  for (const v of ['Payment', 'Delivery', 'Usage', 'Refund'])
    act('#jk' + v, async () => {
      if (v === 'Refund' && !confirm('Record a refund review request? This does not issue a refund.')) return
      const { answer } = await action<{ answer: string }>('help', { token, topic: v.toLowerCase() })
      get('#jkAnswer').textContent = answer
    })
  act('#jkRefresh', async () => {
    attempts = 0
    await refresh()
  })
  act('#jkAnother', async () => {
    if (content) countPlan('repeat', from)
    previousToken = token
    token = ''
    history.replaceState(null, '', '/kit')
    form()
    window.scrollTo(0, 0)
  })
  if (waiting && attempts++ < 14) {
    const t = token
    setTimeout(() => {
      if (t === token) void refresh()
    }, 3500)
  }
}
async function refresh() {
  try {
    render(await action<Kit>('status'))
  } catch (err) {
    get('#jkMain').innerHTML =
      '<p class="jkbox">' + e((err as Error).message) + ' <a class="link" href="/kit">Start again</a></p>'
  }
}
function recovery() {
  get('#jkMain').innerHTML =
    '<form class="jkbox jkorder"><h2>Recover your purchase</h2><p>Use your checkout email once Stripe confirms payment. Do not pay again.</p><label>Checkout email<input name="email" type="email" required></label><button class="btn">Retrieve order</button><div role="alert" id="jkError"></div></form>'
  get<HTMLFormElement>('.jkorder').onsubmit = async (ev) => {
    ev.preventDefault()
    email = get<HTMLInputElement>('.jkorder input').value
    try {
      const r = await action<{ token: string; needsBrief?: boolean }>('recover', { sessionId: sid, email })
      if (r.needsBrief) {
        needsBrief = true
        form()
        return
      }
      remember(r.token)
      await refresh()
    } catch (err) {
      get('#jkError').textContent = (err as Error).message
    }
  }
}
export async function setupKit() {
  if (sid) {
    if (!token) {
      recovery()
      return
    }
    for (let n = 0; n < 5; n++) {
      try {
        await action('return', { sessionId: sid, token })
        remember(token)
        await refresh()
        return
      } catch {
        get('#jkMain').innerHTML = '<p class="jkbox">Waiting for Stripe to confirm payment…</p>'
        await new Promise((r) => setTimeout(r, 2000))
      }
    }
    recovery()
    return
  }
  if (token) {
    remember(token)
    await refresh()
    return
  }
  form()
}
