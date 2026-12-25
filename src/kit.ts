import { formData, Invalid, withinQuota } from './forms'
import { previewKit, sampleKit } from './kit-content'
import {
  catalogueFor,
  demoPayment,
  digest,
  emailKey,
  generate,
  isDemo,
  link,
  now,
  provider,
  randomKey,
  webhook,
  type KitEnv,
  type Order,
} from './kit-payments'

type Input = Record<string, unknown>
function field(data: Input, name: string, min: number, max: number) {
  const raw = data[name]
  if (typeof raw !== 'string') throw new Invalid('Check ' + name + '.')
  const s = raw.trim().replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ')
  if (s.length < min || s.length > max) throw new Invalid('Check ' + name + '.')
  return s
}
function workEmail(data: Input) {
  const email = field(data, 'email', 5, 180).toLowerCase()
  if (!/^[a-z0-9._%+'-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(email))
    throw new Invalid('Use a valid work email.')
  return email
}
async function order(db: D1Database, token: unknown) {
  if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token))
    throw new Invalid('Invalid access link.', 404)
  const key = await digest(token)
  const o = await db
    .prepare('SELECT * FROM kit_orders WHERE token_hash=? OR recovery_hash=?')
    .bind(key, key)
    .first<Order>()
  if (!o) throw new Invalid('Order not found or link expired.', 404)
  return o
}
function validOrder(o: Order) {
  if (o.expires_at < now() && !['building', 'paid', 'blocked', 'refunded'].includes(o.state)) return 'expired'
  return o.state
}
function info(o: Order, mode: string) {
  const state = validOrder(o)
  return {
    state,
    id: o.id,
    role: o.role,
    preview: o.preview,
    price: o.price,
    currency: 'usd',
    checkout: mode,
    expiresAt: o.expires_at,
    ...(['ready', 'accepted'].includes(state) ? { markdown: o.markdown, mode: o.mode } : {}),
    ...(state === 'blocked' ? { note: 'Access is on hold. Use the support options below.' } : {}),
  }
}
async function quote(env: KitEnv, data: Input, mode: Order['provider']) {
  const db = env.DB
  const role = field(data, 'role', 2, 90),
    workflow = field(data, 'workflow', 12, 500),
    level = field(data, 'level', 2, 40),
    focus = field(data, 'focus', 2, 90)
  if (/https?:\/\/|[\w.-]+@[\w.-]+|\d{9,}/i.test([role, workflow, level, focus].join(' ')))
    throw new Invalid('Remove links, identifiers and contact details from the brief.')
  const org = field(data, 'organization', 2, 90).toLowerCase().replace(/\s+/g, ' ')
  const email = workEmail(data)
  const domain = email.split('@')[1]
  if (
    !data.consent ||
    !(data.consent === true || data.consent === 'yes') ||
    !(data.authority === true || data.authority === 'yes')
  )
    throw new Invalid('Confirm your authority and the privacy notice.')
  const timeline = field(data, 'timeline', 2, 16)
  if (!['now', 'quarter', 'research'].includes(timeline)) throw new Invalid('Choose a hiring timeline.')
  const qualified =
    timeline !== 'research' &&
    !/^(gmail|outlook|yahoo|hotmail|protonmail|icloud|qq|163|example)\./.test(domain) &&
    !/(?:^|\.)(?:example|test|invalid|localhost)$/.test(domain)
  const orgKey = await digest('org:' + domain + '|' + org)
  const buyer = await emailKey(email)
  const via = String(data.via)
  const channel = [
    'guide',
    'hire',
    'post',
    'board',
    'footer',
    'community',
    'referral',
    'partner',
    'content',
    'workshop',
    'employer',
    'projects',
    'search',
    'agent',
  ].includes(via)
    ? via
    : 'direct'
  const token = randomKey(),
    id = 'jx_' + crypto.randomUUID().replaceAll('-', ''),
    stamp = now()
  let previous: string | null = null
  if (data.previousToken) {
    const old = await order(db, data.previousToken)
    if (
      old.org_hash === orgKey &&
      old.email_hash === buyer &&
      ['ready', 'accepted'].includes(old.state) &&
      old.provider === mode
    )
      previous = old.id
  }
  const catalogue = await catalogueFor(env, mode, link.sku)
  const preview = previewKit({ role, workflow, level, focus }, catalogue)
  const o = await db
    .prepare(
      `INSERT INTO kit_orders(id,token_hash,reference,provider,state,role,workflow,level,focus,org_hash,email_hash,channel,timeline,qualified,previous_id,preview,created_at,updated_at,expires_at)
 VALUES(?,?,?,?,'quoted',?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING *`,
    )
    .bind(
      id,
      await digest(token),
      randomKey(),
      mode,
      role,
      workflow,
      level,
      focus,
      orgKey,
      buyer,
      channel,
      timeline,
      Number(qualified),
      previous,
      preview,
      stamp,
      stamp,
      now(7 * 86400000),
    )
    .first<Order>()
  if (!o) throw Error('Quote failed')
  return Response.json({ ...info(o, mode), token }, { status: 201 })
}
function demoPage(url: URL) {
  if (url.pathname === '/kit/demo.js')
    return new Response(
      `document.querySelector('#simulate-payment').onclick=async function(){
 this.disabled=true;const token=new URLSearchParams(location.hash.slice(1)).get('access');
 const r=await fetch('/api/kit/simulate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,scenario:'payment'})})
 if(r.ok)location.replace('/kit?paid=1#access='+token);else this.textContent='Simulation failed'
 }`,
      { headers: { 'Content-Type': 'application/javascript' } },
    )
  return new Response(
    '<!doctype html><html lang="en"><head><title>JobX · Local simulator</title><link rel="stylesheet" href="/style.css"></head><body><main class="wrap"><h1>Local checkout simulator</h1><p>USD 499.00 · No money will move. No cards accepted.</p><button class="btn" id="simulate-payment">Simulate payment</button></main><script src="/kit/demo.js"></script></body></html>',
    { headers: { 'Content-Type': 'text/html;charset=UTF-8' } },
  )
}
async function recover(env: KitEnv, ctx: ExecutionContext, data: Input, mode: string) {
  const db = env.DB
  const session = await digest(field(data, 'sessionId', 10, 255))
  const payer = await emailKey(workEmail(data))
  const payment = await db
    .prepare(
      `SELECT order_id FROM kit_payments p WHERE session_hash=? AND provider=? AND payer_hash=? AND NOT EXISTS (SELECT 1 FROM kit_reversals WHERE intent=p.intent)`,
    )
    .bind(session, mode, payer)
    .first<{ order_id: string | null }>()
  if (!payment)
    throw new Invalid('Payment not confirmed. Check the checkout email and try again in a minute.', 409)
  const token = randomKey()
  if (!payment.order_id) {
    if (!data.token) return Response.json({ needsBrief: true })
    const target = await order(db, data.token)
    if (target.email_hash !== payer || target.provider !== mode || validOrder(target) !== 'quoted')
      throw new Invalid('Create a new quote with the checkout email.')
    await db.batch([
      db
        .prepare(
          'UPDATE kit_payments SET order_id=? WHERE session_hash=? AND order_id IS NULL AND NOT EXISTS(SELECT 1 FROM kit_reversals WHERE intent=kit_payments.intent)',
        )
        .bind(target.id, session),
      db
        .prepare(
          "UPDATE kit_orders SET state='paid',updated_at=?,paid_at=(SELECT paid_at FROM kit_payments WHERE order_id=?) WHERE id=? AND state='quoted' AND EXISTS(SELECT 1 FROM kit_payments WHERE order_id=? AND session_hash=?)",
        )
        .bind(now(), target.id, target.id, target.id, session),
    ])
    const linked = await db
      .prepare('SELECT order_id FROM kit_payments WHERE session_hash=? AND order_id=?')
      .bind(session, target.id)
      .first()
    if (!linked) throw new Invalid('Order was already linked.', 409)
    ctx.waitUntil(generate(env, target.id))
    return Response.json({ token: data.token })
  }
  const saved = await db
    .prepare(
      "UPDATE kit_orders SET recovery_hash=? WHERE id=? AND state IN ('paid','building','ready','accepted') AND expires_at>? RETURNING id",
    )
    .bind(await digest(token), payment.order_id, now())
    .first()
  if (!saved) throw new Invalid('Order no longer available.', 410)
  return Response.json({ token })
}
export async function kitRoute(req: Request, env: KitEnv, ctx: ExecutionContext, url: URL) {
  const path = url.pathname,
    mode = provider(env, url),
    db = env.DB
  const demo = isDemo(env, url)
  if ((req.method === 'GET' || req.method === 'HEAD') && path === '/api/kit/offer')
    return Response.json({
      sku: link.sku,
      price: 49900,
      currency: 'usd',
      checkout: mode,
      accessDays: 90,
      quoteDays: 7,
    })
  if ((req.method === 'GET' || req.method === 'HEAD') && path === '/api/kit/sample')
    return Response.json({ markdown: sampleKit() })
  if ((path === '/kit/demo' || path === '/kit/demo.js') && demo && req.method === 'GET') return demoPage(url)
  if (req.method !== 'POST') throw new Invalid('Page not found.', 404)
  if (path === '/api/kit/stripe') return webhook(req, env, ctx, url)
  if (path === '/api/kit/simulate' && !demo) throw new Invalid('Not available.', 404)
  const data = await formData(req)
  const ip = req.headers.get('cf-connecting-ip') || 'local'
  const cap = path.endsWith('/quote') ? 12 : path.endsWith('/recover') ? 15 : 480
  if (!demo && !(await withinQuota(db, 'kit:' + ip + ':' + cap, cap, 3600)))
    throw new Invalid('Too many requests. Try again later.', 429)
  if (path === '/api/kit/quote') return quote(env, data, mode)
  if (path === '/api/kit/recover') return recover(env, ctx, data, mode)
  const o = await order(db, data.token)
  if (path === '/api/kit/status') return Response.json(info(o, mode))
  if (path === '/api/kit/return') {
    const hash = await digest(field(data, 'sessionId', 10, 255))
    const match = await db
      .prepare('SELECT 1 FROM kit_payments WHERE order_id=? AND session_hash=?')
      .bind(o.id, hash)
      .first()
    if (!match) throw new Invalid('Waiting for payment confirmation.', 409)
    return Response.json({ ok: true })
  }
  if (path === '/api/kit/checkout') {
    if (mode === 'offline') throw new Invalid('Checkout is not available on this host.', 503)
    if (!['quoted', 'checkout'].includes(validOrder(o)) || (o.provider !== mode && o.provider !== 'offline'))
      throw new Invalid('This order cannot be paid again.', 409)
    let pay: URL | undefined
    if (mode === 'live') {
      const catalogue = await catalogueFor(env, mode, o.version)
      if (!catalogue.checkoutUrl) throw new Invalid('Checkout is temporarily unavailable.', 503)
      pay = new URL(catalogue.checkoutUrl)
      if (o.preview !== previewKit(o, catalogue))
        throw new Invalid('The interview materials changed. Request a new quote.', 409)
    }
    const checked = await db
      .prepare(
        "UPDATE kit_orders SET state='checkout',provider=?,updated_at=? WHERE id=? AND state IN ('quoted','checkout') AND expires_at>? RETURNING id",
      )
      .bind(mode, now(), o.id, now())
      .first()
    if (!checked) throw new Invalid('Quote changed or expired.', 409)
    if (!pay) return Response.json({ url: url.origin + '/kit/demo#access=' + String(data.token) })
    pay.searchParams.set('client_reference_id', o.reference)
    return Response.json({ url: pay.href })
  }
  if (path === '/api/kit/simulate' && demo) return demoPayment(env, ctx, url, o, String(data.scenario))
  if (path === '/api/kit/accept') {
    const ok = await db
      .prepare(
        "UPDATE kit_orders SET state='accepted',accepted_at=coalesce(accepted_at,?),updated_at=? WHERE id=? AND state IN ('ready','accepted') AND expires_at>? RETURNING id",
      )
      .bind(now(), now(), o.id, now())
      .first()
    if (!ok) throw new Invalid('No completed kit available.', 409)
    return Response.json({ ok: true })
  }
  if (path === '/api/kit/help') {
    const topic = field(data, 'topic', 4, 12)
    let answer = ''
    const state = validOrder(o)
    if (topic === 'payment')
      answer = ['quoted', 'checkout'].includes(state)
        ? 'Payment is not yet confirmed. If you have already paid, keep your Stripe receipt and refresh this private page. Do not pay twice.'
        : 'Order status: ' + state + '. Your Stripe receipt is the payment record.'
    if (topic === 'delivery')
      answer =
        state === 'expired'
          ? 'Your access period has ended.'
          : o.markdown
            ? 'Download your files from this page. Keep the interviewer guide private.'
            : state === 'blocked'
              ? 'Delivery paused. Your order has been flagged for review.'
              : state === 'refunded'
                ? 'Refunded orders are closed.'
                : 'After confirmation we build the kit automatically. Save your link and revisit it. Interrupted builds are retried in the cloud.'
    if (topic === 'usage')
      answer =
        'Give only the candidate handout to the interviewee. Run one 45-minute exercise. Have interviewers record task evidence independently and compare against the guide. The hiring decision stays with your team.'
    if (topic === 'refund') {
      if (['quoted', 'checkout', 'expired'].includes(state))
        answer =
          'There is no confirmed payment on this quote. If you just paid, wait for confirmation and refresh.'
      else if (state === 'refunded')
        answer = 'A full refund has been recorded. Please check the original payment method.'
      else {
        await db
          .prepare('UPDATE kit_orders SET refund_requested_at=coalesce(refund_requested_at,?) WHERE id=?')
          .bind(now(), o.id)
          .run()
        answer =
          'Review request recorded for ' +
          o.id +
          '. No automatic refund was issued. Keep your Stripe receipt and check back here for status.'
      }
    }
    if (!answer) throw new Invalid('Choose a support topic.')
    await db.prepare('UPDATE kit_orders SET help_at=? WHERE id=?').bind(now(), o.id).run()
    return Response.json({ answer })
  }
  throw new Invalid('Not found.', 404)
}
