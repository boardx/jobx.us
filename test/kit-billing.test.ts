import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import Stripe from 'stripe'
import { kitRoute } from '../src/kit'
import { drainOrders, link, purgeKits, randomKey } from '../src/kit-payments'
import { Invalid } from '../src/forms'
import { demoCatalogue } from '../src/kit-demo'

function fixture() {
  const sql = new DatabaseSync(':memory:')
  for (const f of readdirSync('migrations').sort()) sql.exec(readFileSync('migrations/' + f, 'utf8'))
  const catalogue = structuredClone(demoCatalogue)
  catalogue.checkoutUrl = 'https://buy.stripe.com/test_fixture'
  catalogue.scenarios.sync.situation = 'A D1-only preview for this test.'
  catalogue.scenarios.sync.reasons[0] = 'A D1-only answer for the interviewer.'
  const content = JSON.stringify(catalogue)
  sql.prepare('INSERT INTO kit_catalogues(version,content) VALUES(?,?)').run(link.sku, content)
  function prepare(s: string, ...args: SQLInputValue[]) {
    const st = sql.prepare(s)
    return {
      bind: (...v: SQLInputValue[]) => prepare(s, ...v),
      first: async () => st.get(...args) ?? null,
      all: async () => ({ results: st.all(...args) }),
      run: async () => st.run(...args),
    }
  }
  const key = 'whsec_' + randomKey()
  const env = {
    JOBX_STRIPE_SIGNING: key,
    JOBX_KIT_SHA256: createHash('sha256').update(content).digest('hex'),
    DB: {
      prepare,
      batch: async (arr: ReturnType<typeof prepare>[]) => {
        sql.exec('BEGIN')
        try {
          const r = await Promise.all(arr.map((q) => q.all()))
          sql.exec('COMMIT')
          return r
        } catch (e) {
          sql.exec('ROLLBACK')
          throw e
        }
      },
    },
  } as unknown as Env & { JOBX_STRIPE_SIGNING: string }
  const q: Promise<void>[] = []
  const ctx = { waitUntil: (t: Promise<void>) => q.push(t) } as unknown as ExecutionContext
  const url = (s: string) => new URL('https://jobx.us/api/kit/' + s)
  const post = async (action: string, data: object) => {
    const u = url(action)
    const r = await kitRoute(
      new Request(u, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: u.origin },
        body: JSON.stringify(data),
      }),
      env,
      ctx,
      u,
    )
    return (await r.json()) as Record<string, any>
  }
  const brief = {
    organization: 'Customer lab',
    email: 'lead@quality.example',
    workflow: 'Avoid duplicate actions in the CRM support workflow.',
    role: 'Solutions Engineer',
    level: 'Senior',
    focus: 'Reliability',
    consent: true,
    authority: true,
    timeline: 'now',
  }
  const pending = async () => {
    const quote = await post('quote', brief)
    const { url } = await post('checkout', { token: quote.token })
    return { token: quote.token, ref: new URL(url).searchParams.get('client_reference_id'), id: quote.id }
  }
  const signed = async (
    obj: Record<string, unknown>,
    type = 'checkout.session.completed',
    opts: { mode?: boolean; bad?: boolean; expired?: boolean } = {},
  ) => {
    const body = JSON.stringify({
      object: 'event',
      livemode: opts.mode ?? true,
      id: 'evt_' + randomKey(),
      type,
      data: {
        object: {
          id: 'cs_test_order_0001',
          metadata: { app: 'jobx', sku: link.sku },
          customer_details: { email: brief.email },
          payment_link: link.id,
          mode: 'payment',
          amount_total: 49900,
          amount_subtotal: 49900,
          currency: 'usd',
          payment_status: 'paid',
          payment_intent: 'pi_demo',
          ...obj,
        },
      },
    })
    const sig = await Stripe.webhooks.generateTestHeaderStringAsync({
      payload: body,
      secret: opts.bad ? randomKey() : key,
      timestamp: Math.floor(Date.now() / 1000) - (opts.expired ? 700 : 0),
      cryptoProvider: Stripe.createSubtleCryptoProvider(),
    })
    const u = url('stripe')
    await kitRoute(
      new Request(u, { method: 'POST', body, headers: { 'stripe-signature': sig } }),
      env,
      ctx,
      u,
    )
    await Promise.all(q)
  }
  return { post, brief, pending, signed, env, sql, q }
}
test('Live previews and delivery use the versioned D1 catalogue and isolate the private key', async () => {
  const f = fixture()
  const order = await f.pending()
  const preview = await f.post('status', order)
  assert.match(preview.preview, /D1-only preview/)
  assert.doesNotMatch(JSON.stringify(preview), /D1-only answer/)
  await f.signed({ client_reference_id: order.ref })
  const { markdown } = await f.post('status', order)
  const [handout, guide] = markdown.split('## Interviewer guide')
  assert.doesNotMatch(handout, /D1-only answer/)
  assert.match(guide, /D1-only answer/)
})
test('Missing or changed live materials stop checkout and never deliver demo answers', async () => {
  const f = fixture()
  const pending = await f.pending()
  const quote = await f.post('quote', f.brief)
  const unavailable = (error: unknown) => error instanceof Invalid && error.status === 503
  f.sql.prepare('UPDATE kit_catalogues SET content=?').run(JSON.stringify(demoCatalogue))
  await assert.rejects(f.post('checkout', quote), unavailable)
  await assert.rejects(f.post('quote', f.brief), unavailable)
  await f.signed({ client_reference_id: pending.ref })
  assert.equal((await f.post('status', pending)).state, 'paid')
  f.sql.exec('DELETE FROM kit_catalogues')
  await assert.rejects(f.post('quote', f.brief), unavailable)
  await drainOrders(f.env)
  assert.equal((await f.post('status', pending)).markdown, undefined)
})
test('Processor signatures, timing, mode, product, amount and buyer link are independently checked', async () => {
  const f = fixture(),
    o = await f.pending()
  const session = { client_reference_id: o.ref }
  for (const opts of [{ bad: true }, { expired: true }, { mode: false }])
    await assert.rejects(f.signed(session, undefined, opts), Invalid)
  for (const change of [
    { currency: 'eur' },
    { amount_total: 1 },
    { amount_subtotal: 1 },
    { metadata: {} },
    { mode: 'subscription' },
  ])
    await assert.rejects(f.signed({ ...session, ...change }), Invalid)
  await f.signed({ ...session, payment_link: 'plink_other' })
  await f.signed({ ...session, payment_status: 'unpaid' })
  await assert.rejects(f.post('simulate', { token: o.token, scenario: 'payment' }), Invalid)
  await assert.rejects(f.post('accept', { token: o.token }), Invalid)
  await assert.rejects(f.post('status', { token: o.ref }), Invalid)
  assert.equal((await f.post('status', o)).markdown, undefined)
  await f.signed(session, 'checkout.session.async_payment_succeeded')
  const kit = await f.post('status', o)
  assert.equal(kit.state, 'ready')
  assert.match(kit.markdown, /## Interviewer guide/)
  await f.signed(session)
  await f.post('accept', o)
  await f.post('accept', o)
  assert.equal(f.sql.prepare("SELECT count(*) n FROM kit_events WHERE kind='building'").get()!.n, 1)
  assert.equal(f.sql.prepare('SELECT count(*) n FROM kit_payments').get()!.n, 1)
  assert.equal((await f.post('status', o)).state, 'accepted')
  assert.ok((await f.post('help', { token: o.token, topic: 'refund' })).answer.includes('request recorded'))
  await f.signed({ ...session, amount_refunded: 49900 }, 'charge.refunded')
  await f.signed(session)
  const closed = await f.post('status', o)
  assert.equal(closed.state, 'refunded')
  assert.equal(closed.markdown, undefined)
})
test('Reversals racing ahead of a signed checkout cannot be undone by a later webhook or cron', async () => {
  const f = fixture(),
    o = await f.pending()
  await f.signed({ amount_refunded: 49900 }, 'charge.refunded')
  await f.signed({ client_reference_id: o.ref })
  await drainOrders(f.env)
  assert.equal((await f.post('status', o)).state, 'refunded')
  assert.equal(f.sql.prepare('SELECT count(*) n FROM kit_orders WHERE markdown IS NOT NULL').get()!.n, 0)
})
test('Unmatched payments require both a session and billing email, allow one recovery and never double charge', async () => {
  const f = fixture()
  await f.signed({})
  const buyer = { sessionId: 'cs_test_order_0001', email: f.brief.email }
  await assert.rejects(f.post('recover', { ...buyer, email: 'other@quality.example' }))
  assert.ok((await f.post('recover', buyer)).needsBrief)
  const { token } = await f.post('quote', f.brief)
  await f.post('recover', { ...buyer, token })
  await Promise.all(f.q)
  const recovered = await f.post('recover', buyer)
  assert.equal((await f.post('status', recovered)).state, 'ready')
  await assert.rejects(f.post('checkout', { token }))
  assert.equal((await f.post('return', { token, ...buyer })).ok, true)
  f.sql.exec("UPDATE kit_orders SET expires_at='2020-01-01T00:00:00.000Z'")
  await purgeKits(f.env.DB)
  await assert.rejects(f.post('status', { token }))
  assert.equal(
    f.sql.prepare("SELECT count(*) n FROM kit_orders WHERE markdown IS NOT NULL OR workflow!=''").get()!.n,
    0,
  )
})
test('A guide creates an attributable, private offer, not a customer sale', async () => {
  const f = fixture()
  for (const bad of [
    { workflow: 'short' },
    { email: 'bad' },
    { authority: false },
    { consent: false },
    { workflow: 'Private email john@example.org' },
  ])
    await assert.rejects(f.post('quote', { ...f.brief, ...bad }))
  const o = await f.post('quote', { ...f.brief, via: 'guide', price: 1 })
  assert.equal(o.price, 49900)
  const db = f.sql.prepare('SELECT * FROM kit_orders').get()
  assert.equal(db?.channel, 'guide')
  assert.equal(db?.state, 'quoted')
  assert.ok(!JSON.stringify(db).includes(o.token))
  assert.ok(!JSON.stringify(db).includes(f.brief.email))
  assert.equal(f.sql.prepare('SELECT count(*) n FROM kit_payments').get()?.n, 0)
})
