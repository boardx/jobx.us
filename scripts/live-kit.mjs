// Read-only release test. Network guard prevents analytics POSTs, external calls, form submissions or Checkout.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
const base = 'https://jobx.us'
const out = '.local/kit-production'
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const results = { checkedAt: new Date().toISOString(), origin: base, ordersPlaced: 0 }
try {
  const page = await browser.newPage({ viewport: { width: 1380, height: 1010 }, serviceWorkers: 'block' })
  const errors = []
  await page.route('**/*', (route) => {
    const request = route.request(),
      url = new URL(request.url())
    if (
      !['GET', 'HEAD'].includes(request.method()) ||
      url.origin !== base ||
      url.pathname.startsWith('/out/')
    ) {
      errors.push(request.method() + ' blocked')
      return route.abort()
    }
    return route.continue()
  })
  page.on('pageerror', (error) => errors.push(error.name))
  const read = async (path) => {
    const r = await page.request.get(base + path, { maxRedirects: 0, timeout: 25000 })
    assert.equal(r.status(), 200, path)
    return r.json()
  }
  const offer = await read('/api/kit/offer')
  assert.equal(offer.checkout, 'live')
  assert.equal(offer.price, 49900)
  assert.equal(offer.currency, 'usd')
  results.offer = offer
  const sample = await read('/api/kit/sample')
  assert.match(sample.markdown, /A17/)
  assert.doesNotMatch(sample.markdown, /## Interviewer guide|12\/12/)
  const open = async (path) => {
    const response = await page.goto(new URL(path, base).href, {
      waitUntil: 'domcontentloaded',
      timeout: 40000,
    })
    assert.equal(response.status(), 200)
    await page.waitForSelector('h1')
    await page.evaluate(() => document.fonts.ready)
    assert(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      'overflow: ' + path,
    )
  }
  const shot = async (name) => page.screenshot({ path: out + '/' + name + '.png' })
  await open('/interview-guides')
  const paths = await page
    .locator('a[href*="/interview-guides/"]')
    .evaluateAll((links) => Array.from(new Set(links.map((a) => new URL(a.href).pathname))))
  assert.equal(paths.length, 6)
  results.guides = paths
  await shot('guides')
  for (const path of paths) {
    await open(path)
    const cta = page.locator('a[href*="/kit?"]').first()
    const next = await cta.getAttribute('href')
    assert.equal(new URL(next, base).origin, base)
    assert.equal(new URL(next, base).pathname, '/kit')
    await open(next)
    assert.match(await page.locator('body').innerText(), /499/)
    assert.equal(new URL(next, base).searchParams.get('track'), path.split('/').at(-1))
    assert.equal(await page.locator('#jkPlan').isVisible(), true)
    assert.equal(await page.locator('#jkBuyer').isVisible(), false)
    if (path === paths[0]) await shot('guide-offer')
  }
  await open('/kit')
  await shot('kit')
  for (const width of [390, 340, 768, 1030]) {
    await page.setViewportSize({ width, height: 860 })
    await open('/kit')
    if (width === 390) await shot('kit-mobile')
    await open('/interview-guides')
  }
  assert.deepEqual(errors, [])
  results.mobile = true
  results.passed = true
  await writeFile(out + '/report.json', JSON.stringify(results, null, 2))
  console.log(results)
} finally {
  await browser.close()
}
