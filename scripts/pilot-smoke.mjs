import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
const origin = new URL(process.argv[2] ?? 'http://127.0.0.1:8792')
const local = origin.hostname === '127.0.0.1'
const dir = '.local/' + (local ? 'local' : 'live')
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: process.env.JOBX_RESOLVE
    ? ['--host-resolver-rules=MAP ' + origin.hostname + ' ' + process.env.JOBX_RESOLVE]
    : [],
})
try {
  const page = await browser.newPage({ baseURL: origin.origin, viewport: { width: 1366, height: 960 } })
  page.setDefaultTimeout(13000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
  })
  const shot = async (n) => {
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: dir + '/' + n + '.png' })
  }
  await page.goto('/projects?track=Engineering&via=workshop')
  assert.equal(await page.locator('.task').count(), 7)
  await page.locator('.task input').first().check()
  await page.fill('#note0', 'Fictional support manual demo')
  await page.reload()
  assert.equal(await page.locator('#done').innerText(), '1 of 7')
  assert.equal(await page.locator('#note0').inputValue(), 'Fictional support manual demo')
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#download')])
  const file = await readFile(await download.path(), 'utf8')
  assert.match(file, /Fictional support manual demo/)
  assert.match(file, /\[x\]/)
  await page.evaluate(() => window.scrollTo(0, 0))
  await shot('projects')
  await page.locator('a[href="/?collection=delivery"]').click()
  await page.waitForSelector('.collection')
  console.log('Deployment', await page.locator('.result-count').innerText())
  await page.goto('/?collection=product')
  await page.waitForSelector('.collection')
  console.log('Product', await page.locator('.result-count').innerText())
  await page.goto('/hire?via=partner')
  await page.waitForSelector('.offer')
  await shot('hire')
  await page.click('[data-offer=plus]')
  assert.equal(await page.locator('[name=offer]').inputValue(), 'plus')
  if (local) {
    await page.fill('[name=organization]', 'Fictional Pilot')
    await page.fill('[name=email]', 'private@example.org')
    await page.fill('[name=need]', 'Hiring an applied engineer for the local test ' + Date.now())
    await page.check('[name=consent]')
    await page.click('#posting button')
    await page.getByText('Interest registered').waitFor()
  }
  for (const width of [1440, 1062, 847, 780, 390, 330]) {
    await page.setViewportSize({ width, height: 850 })
    for (const path of ['/', '/hire', '/projects?track=Business']) {
      await page.goto(path)
      await page.waitForSelector('h1')
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        width + ' ' + path,
      )
      if (width === 390)
        await shot(path === '/' ? 'board-mobile' : path === '/hire' ? 'hire-mobile' : 'projects-mobile')
      if (width === 1440 && path === '/') await shot('home')
    }
  }
  assert.deepEqual(errors, [])
  console.log('Work sample, download, cohorts and pilot UI passed', origin.hostname)
} finally {
  await browser.close()
}
