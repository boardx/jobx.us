import Stripe from 'stripe'
import { Invalid } from './forms'
import { buildKit } from './kit-content'
import type { KitCatalogue } from './kit-catalogue'
import { demoCatalogue } from './kit-demo'

export type KitEnv = Env & { JOBX_STRIPE_SIGNING?: string; KIT_SIMULATOR?: string }
export const link = {
  id: 'plink_1UqVoCD1FiAI3FNgTBjR1pwC',
  sku: 'interview_kit_499_v1',
} as const
export type Order = {
  id: string
  reference: string
  state: string
  provider: 'demo' | 'live' | 'offline'
  price: number
  version: string
  role: string
  workflow: string
  focus: string
  level: string
  preview: string
  org_hash: string
  email_hash: string
  expires_at: string
  markdown: string | null
  mode: string | null
}
export const now = (inMs = 0) => new Date(Date.now() + inMs).toISOString()
export const randomKey = () => (crypto.randomUUID() + crypto.randomUUID()).replaceAll('-', '')
export async function digest(s: string) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return Array.from(new Uint8Array(h), (v) => v.toString(16).padStart(2, '0')).join('')
}
export const emailKey = (email: string) => digest('buyer:' + email.trim().toLowerCase())

// Live content includes the offline replay printed in the buyer's guide.
// Pin the exact reviewed bytes independently of the database.
export async function catalogueFor(
  env: KitEnv,
  mode: Order['provider'],
  version: string,
): Promise<KitCatalogue> {
  if (mode === 'demo' || mode === 'offline') return demoCatalogue
  const unavailable = new Invalid('Interview materials are temporarily unavailable.', 503)
  if (mode !== 'live' || !env.JOBX_KIT_SHA256 || version !== link.sku) throw unavailable
  try {
    const row = await env.DB.prepare('SELECT content FROM kit_catalogues WHERE version=?')
      .bind(version)
      .first<{ content: string }>()
    if (row && (await digest(row.content)) === env.JOBX_KIT_SHA256) {
      const catalogue: KitCatalogue = JSON.parse(row.content)
      if (catalogue.checkoutUrl && /^https:\/\/buy\.stripe\.com\/[a-zA-Z0-9_]+$/.test(catalogue.checkoutUrl))
        return catalogue
    }
  } catch {
    // Do not log catalogue data, malformed JSON or database error details.
  }
  throw unavailable
}
export const isDemo = (env: KitEnv, url: URL) =>
  !env.JOBX_STRIPE_SIGNING &&
  env.KIT_SIMULATOR === 'local-only' &&
  url.protocol === 'http:' &&
  ['127.0.0.1', 'localhost'].includes(url.hostname)
export function provider(env: KitEnv, url: URL) {
  if (isDemo(env, url)) return 'demo'
  return url.origin === 'https://jobx.us' && env.JOBX_STRIPE_SIGNING?.startsWith('whsec_')
    ? 'live'
    : 'offline'
}
export async function generate(env: KitEnv, id: string) {
  const db = env.DB
  const started = now()
  const o = await db
    .prepare(
      `UPDATE kit_orders SET state='building',attempts=attempts+1,updated_at=? WHERE id=? AND state='paid' AND attempts<4 AND EXISTS(SELECT 1 FROM kit_payments p WHERE p.order_id=kit_orders.id AND NOT EXISTS(SELECT 1 FROM kit_reversals WHERE intent=p.intent)) RETURNING *`,
    )
    .bind(started, id)
    .first<Order>()
  if (!o) return
  try {
    const catalogue = await catalogueFor(env, o.provider, o.version)
    const kit = await buildKit(o, catalogue, o.provider === 'live' ? env.AI : undefined)
    if (
      !kit.markdown.includes('## Candidate handout') ||
      !kit.markdown.includes('## Interviewer guide') ||
      kit.markdown.length < 1200
    )
      throw Error('Incomplete kit')
    await db
      .prepare(
        `UPDATE kit_orders SET state='ready',markdown=?,mode=?,delivered_at=?,updated_at=?,expires_at=? WHERE id=? AND state='building' AND updated_at=?`,
      )
      .bind(kit.markdown, kit.mode, now(), now(), now(90 * 86400000), id, started)
      .run()
  } catch {
    await db
      .prepare(
        `UPDATE kit_orders SET state=CASE WHEN attempts<4 THEN 'paid' ELSE 'blocked' END, updated_at=? WHERE id=? AND state='building' AND updated_at=?`,
      )
      .bind(now(), id, started)
      .run()
    console.warn({ event: 'kit_delivery_retry' })
  }
}
export async function drainOrders(env: KitEnv) {
  const db = env.DB
  await db
    .prepare(
      `UPDATE kit_orders SET state=CASE WHEN attempts>=4 THEN 'blocked' ELSE 'paid' END,updated_at=? WHERE state='building' AND updated_at<?`,
    )
    .bind(now(), now(-120000))
    .run()
  const rows = await db
    .prepare("SELECT id FROM kit_orders WHERE state='paid' ORDER BY paid_at LIMIT 5")
    .all<{ id: string }>()
  await Promise.all(rows.results.map((o) => generate(env, o.id)))
}
export async function purgeKits(db: D1Database) {
  await db
    .prepare(
      `UPDATE kit_orders SET state=CASE WHEN state IN ('quoted','checkout') THEN 'expired' ELSE state END,workflow='',role='',focus='',level='',preview='',markdown=NULL,recovery_hash=NULL,email_hash='',token_hash='expired_'||id WHERE expires_at<? AND state IN ('ready','accepted','refunded','quoted','checkout') AND role!='' AND (paid_at IS NOT NULL OR created_at<?)`,
    )
    .bind(now(), now(-14 * 86400000))
    .run()
  await db
    .prepare("UPDATE kit_payments SET payer_hash='' WHERE paid_at<? AND payer_hash!=''")
    .bind(now(-90 * 86400000))
    .run()
}
const checkoutEvents = [
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
  'checkout.session.async_payment_failed',
]
type EventData = { id: string; type: string; livemode: boolean; data: { object: Record<string, unknown> } }
async function reconcile(
  env: KitEnv,
  ctx: ExecutionContext,
  event: EventData,
  mode: 'demo' | 'live',
  timeout = false,
) {
  const db = env.DB,
    obj = event.data.object
  if (event.livemode !== (mode === 'live')) throw new Invalid('Incorrect mode.')
  const meta = obj.metadata as Record<string, string> | undefined
  const own = meta?.app === 'jobx' && meta.sku === link.sku
  const intent = typeof obj.payment_intent === 'string' ? obj.payment_intent : ''
  if (event.type === 'charge.refunded' || event.type === 'charge.dispute.created') {
    if (!intent) return
    // Only handle this product on a shared merchant account. A refund can precede completion.
    if (
      !own &&
      !(await db
        .prepare('SELECT 1 FROM kit_payments WHERE intent=? AND provider=?')
        .bind(intent, mode)
        .first())
    )
      return
    const state = event.type === 'charge.refunded' && obj.amount_refunded === 49900 ? 'refunded' : 'blocked'
    await db.batch([
      db
        .prepare(
          "INSERT INTO kit_reversals(intent,kind,amount,reported_at) VALUES(?,?,?,?) ON CONFLICT(intent) DO UPDATE SET amount=max(amount,excluded.amount),kind=CASE WHEN kind='refunded' THEN kind ELSE excluded.kind END",
        )
        .bind(intent, state, Number(obj.amount_refunded || 0), now()),
      db
        .prepare(
          `UPDATE kit_orders SET state=?,markdown=NULL,updated_at=? WHERE id IN (SELECT order_id FROM kit_payments WHERE intent=? AND provider=?) AND state!='refunded'`,
        )
        .bind(state, now(), intent, mode),
    ])
    return
  }
  if (!checkoutEvents.includes(event.type) || obj.payment_link !== link.id) return
  if (
    !own ||
    obj.mode !== 'payment' ||
    obj.currency !== 'usd' ||
    obj.amount_total !== 49900 ||
    obj.amount_subtotal !== 49900 ||
    typeof obj.id !== 'string'
  )
    throw new Invalid('Wrong payment details.')
  const reference = typeof obj.client_reference_id === 'string' ? obj.client_reference_id : ''
  if (event.type.endsWith('_failed') || obj.payment_status !== 'paid') {
    await db
      .prepare(
        "INSERT INTO kit_events(order_id,kind) SELECT id,? FROM kit_orders WHERE reference=? AND provider=? AND state='checkout' AND NOT EXISTS (SELECT 1 FROM kit_events e WHERE e.order_id=kit_orders.id AND e.kind=?)",
      )
      .bind(event.type, reference, mode, event.type)
      .run()
    return
  }
  if (!intent || !event.id) throw new Invalid('Missing processor reference.')
  const email = (obj.customer_details as { email?: string })?.email
  const payer = email ? await emailKey(email) : ''
  const hash = await digest(obj.id),
    at = now()
  // A reused link must never transfer the first customer's work. Unmatched settled payments
  // can be bound once with the checkout session and payer email from the return flow.
  await db.batch([
    db
      .prepare(
        `INSERT OR IGNORE INTO kit_payments(session_hash,intent,payer_hash,order_id,provider,amount,paid_at,event_id)
 VALUES(?,?,?,(SELECT id FROM kit_orders WHERE reference=? AND provider=? AND state='checkout' AND role!='' AND version=?),?,49900,?,?)`,
      )
      .bind(hash, intent, payer, reference, mode, link.sku, mode, at, event.id),
    db
      .prepare(
        `UPDATE kit_orders SET state=coalesce((SELECT kind FROM kit_reversals WHERE intent=?),'paid'),paid_at=?,updated_at=? WHERE state='checkout' AND provider=? AND id=(SELECT order_id FROM kit_payments WHERE session_hash=? AND intent=?)`,
      )
      .bind(intent, at, at, mode, hash, intent),
  ])
  const row = await db
    .prepare('SELECT order_id FROM kit_payments WHERE session_hash=?')
    .bind(hash)
    .first<{ order_id: string }>()
  if (!row?.order_id) return
  if (timeout && mode === 'demo') {
    await db
      .prepare("UPDATE kit_orders SET state='building',updated_at=?,attempts=1 WHERE id=? AND state='paid'")
      .bind(now(-300000), row.order_id)
      .run()
    await drainOrders(env)
  } else if (mode === 'demo') await generate(env, row.order_id)
  else ctx.waitUntil(generate(env, row.order_id))
}
export async function verifyWebhook(
  env: KitEnv,
  ctx: ExecutionContext,
  raw: string,
  signature: string,
  mode: 'live' | 'demo',
  demoKey?: string,
  timeout = false,
) {
  const key = mode === 'live' ? env.JOBX_STRIPE_SIGNING : demoKey
  if (!key) throw new Invalid('Webhook disabled.', 503)
  let ev: Stripe.Event
  try {
    ev = await Stripe.webhooks.constructEventAsync(
      raw,
      signature,
      key,
      300,
      Stripe.createSubtleCryptoProvider(),
    )
  } catch {
    throw new Invalid('Invalid signature.', 400)
  }
  await reconcile(env, ctx, ev as unknown as EventData, mode, timeout)
}
export async function webhook(req: Request, env: KitEnv, ctx: ExecutionContext, url: URL) {
  if (provider(env, url) !== 'live') throw new Invalid('Not available.', 404)
  const sig = req.headers.get('stripe-signature')
  if (!req.body || !sig) throw new Invalid('Missing signature.')
  const reader = req.body.getReader(),
    decoder = new TextDecoder()
  let raw = '',
    size = 0
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > 524288) {
      await reader.cancel()
      throw new Invalid('Payload too large.', 413)
    }
    raw += decoder.decode(value, { stream: true })
  }
  await verifyWebhook(env, ctx, raw + decoder.decode(), sig, 'live')
  return Response.json({ received: true })
}
export async function demoPayment(env: KitEnv, ctx: ExecutionContext, url: URL, o: Order, scenario: string) {
  if (!isDemo(env, url) || o.provider !== 'demo') throw new Invalid('Not available.', 404)
  const key = randomKey()
  const base = {
    id: 'cs_test_' + o.id,
    mode: 'payment',
    payment_link: link.id,
    metadata: { app: 'jobx', sku: link.sku },
    client_reference_id: o.reference,
    payment_intent: 'pi_' + o.id,
    amount_total: scenario === 'mismatch' ? 1 : 49900,
    amount_subtotal: 49900,
    amount_refunded: 49900,
    currency: scenario === 'wrongcurrency' ? 'eur' : 'usd',
    payment_status: ['unpaid', 'failed'].includes(scenario) ? 'unpaid' : 'paid',
    customer_details: { email: 'buyer@kitqa.example' },
  }
  const type =
    scenario === 'refund'
      ? 'charge.refunded'
      : scenario === 'delay'
        ? 'checkout.session.async_payment_succeeded'
        : scenario === 'failed'
          ? 'checkout.session.async_payment_failed'
          : 'checkout.session.completed'
  const raw = JSON.stringify({
    id: 'evt_' + o.id + type,
    object: 'event',
    type,
    livemode: false,
    data: { object: base },
  })
  const signature = await Stripe.webhooks.generateTestHeaderStringAsync({
    payload: raw,
    secret: key,
    cryptoProvider: Stripe.createSubtleCryptoProvider(),
  })
  await verifyWebhook(env, ctx, raw, signature, 'demo', key, scenario === 'timeout')
  return Response.json({ ok: true })
}
