import { chromium } from 'playwright'
import { strict as assert } from 'node:assert'
import { mkdir } from 'node:fs/promises'

const base = new URL(process.argv[2] || 'http://127.0.0.1:8792')
const local = ['127.0.0.1', 'localhost'].includes(base.hostname)
const errors = []
const browser = await chromium.launch({
  channel: process.env.JOBX_CHROME || 'chrome',
  headless: true,
  args: process.env.JOBX_RESOLVE
    ? ['--host-resolver-rules=MAP ' + base.hostname + ' ' + process.env.JOBX_RESOLVE]
    : [],
})
const dir = '.local/' + (local ? 'local' : 'live')
await mkdir(dir, { recursive: true })
try {
  const page = await browser.newPage({ baseURL: base.origin, viewport: { width: 1440, height: 1000 } })
  page.setDefaultTimeout(14000)
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  page.on('response', (res) => {
    if (res.status() >= 400) errors.push([res.status(), res.url()])
  })
  const shot = async (name) => {
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: dir + '/' + name + '.png' })
  }
  const click = async (target) => page.locator(target).first().click()
  const change = async (fn) => {
    const [res] = await Promise.all([page.waitForResponse((r) => r.url().includes('/api/jobs?')), fn()])
    assert.ok(res.ok(), res.statusText())
    await page.locator('#results[aria-busy=false]').waitFor()
    return res.json()
  }
  await page.goto('/', { waitUntil: 'networkidle' })
  await page.waitForSelector('.job')
  await shot('desktop')
  assert.equal(await page.locator('.job').count(), 15)
  assert.equal(await page.locator('img').evaluateAll((imgs) => imgs.every((i) => i.naturalWidth > 0)), true)
  console.log('Live inventory', await page.locator('.result-count').innerText())
  const title = await page.locator('.job h3').first().innerText()
  await click('.job .save')
  await click('.job h3 a')
  await page.waitForSelector('dialog[open]')
  assert.equal(await page.locator('dialog h2').innerText(), title)
  const apply = await page.locator('dialog .actions a').first().getAttribute('href')
  if (local) {
    const outbound = await page.request.get(apply, { maxRedirects: 0 })
    assert.equal(outbound.status(), 302)
    assert.match(outbound.headers().location, /^https:\/\//)
  }
  await shot('detail')
  await page.keyboard.press('Escape')
  await page.waitForURL(base.origin + '/')
  await click('.saved-link')
  await page.waitForSelector('.job')
  assert.equal(await page.locator('.job h3').innerText(), title)
  await click('.job .save')
  await page.locator('.empty').waitFor()
  await page.goto('/')
  await page.fill('[name=q]', 'Python')
  const filtered = await change(() => click('#search button'))
  assert.ok(filtered.total > 0 && filtered.jobs.every((j) => /python/i.test(j.skills + j.title)))
  await change(() => click('[data-clear]'))
  const remote = await change(() => click('input[value=Remote]'))
  assert.ok(remote.total > 0 && remote.jobs.every((j) => j.workplace === 'Remote'))
  await change(() => page.selectOption('#order', 'newest'))
  await click('[data-layout=grid]')
  await page.waitForSelector('.grid .job')
  await click('[data-layout=list]')
  await change(() => click('button[data-page="2"]'))
  await page.goto('/paths')
  assert.equal(await page.locator('[data-path]').count(), 8)
  await click('[data-path]')
  await page.waitForSelector('dialog .market .topic')
  await shot('path')
  await click('dialog a[href^="/?category"]')
  await page.waitForSelector('.job')
  const target = await page.locator('.job h3 a').first().innerText()
  await click('.job h3 a')
  await click('.path-link')
  await page.locator('.target').waitFor()
  assert.equal(await page.locator('.target strong').innerText(), target)
  await page.fill(
    '#chat textarea',
    'I have experience in automation, Python and testing. How should I prepare?',
  )
  await click('#chat button')
  await page.waitForSelector('.response ol')
  assert.equal(await page.locator('.response .match strong').first().innerText(), target)
  console.log('Target job', target, await page.locator('.response .kicker').innerText())
  await page.goto('/agent')
  await page.fill('#chat textarea', '我是老师，想转型做 AI 运营，如何准备作品集？')
  await click('#chat button')
  await page.waitForSelector('.response ol')
  const mode = await page.locator('.response small.kicker').first().innerText()
  console.log('Agent', mode, await page.locator('.response p').first().innerText())
  await shot('agent')
  await click('.match')
  await page.waitForSelector('dialog[open]')
  await page.keyboard.press('Escape')
  await page.waitForURL(base.origin + '/agent')
  await page.fill('#chat textarea', '只考虑远程工作')
  await click('#chat button')
  await page.locator('.response').nth(1).waitFor()
  if (local) {
    await page.goto('/post')
    const stamp = Date.now()
    const data = {
      company: 'Local Example',
      title: 'AI Research Analyst',
      location: 'London',
      email: 'test@example.org',
      skills: 'Research, Python',
      url: 'https://example.org/job/' + stamp,
      description:
        'Local test only. Analyze and review AI model performance and work closely with a cross-functional research team.',
    }
    for (const [name, value] of Object.entries(data)) await page.fill('#posting [name=' + name + ']', value)
    await click('[value=featured]')
    await click('[name=permission]')
    await click('#posting button')
    await page.waitForSelector('#posting code')
    const id = await page.locator('#posting code').innerText()
    const pending = await page.request.get('/api/jobs/' + id)
    assert.equal(pending.status(), 404)
    console.log('Pending submission hidden', id)
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/', { waitUntil: 'networkidle' })
  await shot('mobile')
  await click('[data-filters]')
  await change(() => click('dialog [value=Remote]'))
  await click('dialog .btn')
  await click('.job h3 a')
  await page.waitForSelector('dialog[open]')
  await shot('mobile-detail')
  await page.keyboard.press('Escape')
  await page.waitForURL((url) => url.pathname === '/')
  for (const path of ['/', '/post', '/paths', '/agent', '/privacy']) {
    await page.goto(path)
    await page.waitForSelector('h1')
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      path + ' overflows',
    )
  }
  assert.deepEqual(errors, [])
  console.log('All browser checks passed')
} catch (error) {
  console.error(errors)
  throw error
} finally {
  await browser.close()
}
