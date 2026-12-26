// Launched only by verify-e2e.mjs inside its disposable snapshot.
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { chromium } from 'playwright'

const config = JSON.parse(await readFile('wrangler.jsonc', 'utf8'))
assert.equal(config.name, 'jobx-e2e')
assert.equal(config.vars.KIT_SIMULATOR, 'local-only')
assert.equal(config.d1_databases[0].database_id, process.env.JOBX_VERIFY_ID)
assert.ok(!config.ai && !config.routes && !config.triggers && !config.d1_databases[0].remote)
const origin = process.argv[2]
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/)
const brief = {
  role: 'Forward Deployed Engineer',
  workflow: 'Fix unreliable refunds for a support assistant',
  focus: 'Reliability',
  level: 'Senior',
  organization: 'KitQA',
  email: 'buyer@kitqa.example',
  authority: true,
  consent: true,
  timeline: 'now',
  via: 'guide',
}

const evidence = []
const prints = []
async function post(endpoint, data, expected) {
  const response = await fetch(origin + '/api/kit/' + endpoint, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
    headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify(data),
  })
  if (expected) assert.equal(response.status, expected, endpoint + ' returned HTTP ' + response.status)
  else assert(response.ok, endpoint + ' returned HTTP ' + response.status)
  if (!response.ok || response.status === 204) return
  return response.json()
}
function checkPreview(quote) {
  assert.equal(quote.checkout, 'demo')
  assert.equal(quote.price, 49900)
  assert.equal(quote.currency, 'usd')
  assert(quote.token?.length >= 24 && quote.id)
  assert(quote.preview.length > 30)
  assert.doesNotMatch(quote.preview, /## Interviewer guide|Reference decisions|12\/12/)
  assert(!quote.markdown)
}
function checkURL(value) {
  const url = new URL(value, origin)
  assert.equal(url.origin, origin, 'Demo checkout must remain on the local worker')
  assert.equal(url.pathname, '/kit/demo')
}
function checkDelivery(markdown) {
  assert.equal(typeof markdown, 'string')
  const [candidate, guide] = markdown.split('\n## Interviewer guide\n')
  assert.match(candidate, /## Candidate handout/)
  assert.doesNotMatch(candidate, /Reference decisions|Private answer key|12\/12/)
  assert.match(guide, /### Human review rubric/)
  assert.match(guide, /### Offline verification/)
  for (const section of [candidate, guide]) assert.equal(section.match(/^\| \d\d \|/gm)?.length, 12)
  assert(!markdown.includes(brief.email))
}
const status = (token) => post('status', { token })
const simulate = (token, scenario, expected) => post('simulate', { token, scenario }, expected)
async function ready(token) {
  const until = Date.now() + 15000
  do {
    const result = await status(token)
    if (result.state === 'ready') {
      checkDelivery(result.markdown)
      return result
    }
    assert(
      ['checkout', 'building', 'paid'].includes(result.state),
      'Unexpected delivery state ' + result.state,
    )
    assert(!result.markdown)
    await sleep(300)
  } while (Date.now() < until)
  throw Error('Timed out waiting for a complete local delivery')
}
async function begin(existing) {
  const quote = existing ?? (await post('quote', brief))
  checkPreview(quote)
  const { token } = quote
  const draft = await status(token)
  assert.equal(draft.state, 'quoted')
  assert(!draft.markdown)
  await post('accept', { token }, 409)
  const checkout = await post('checkout', { token })
  checkURL(checkout.url)
  assert.equal((await status(token)).state, 'checkout')
  return quote
}
async function edgeCases({ previousToken, repeatQuote }) {
  const response = await fetch(origin + '/api/kit/sample', {
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  })
  assert.equal(response.status, 200)
  const sample = await response.json()
  assert.match(sample.markdown, /A17/)
  assert.doesNotMatch(sample.markdown, /## Interviewer guide|Reference decisions|12\/12/)
  await post('status', { token: '0'.repeat(previousToken.length) }, 404)
  await post('stripe', { type: 'checkout.session.completed', data: { object: {} } }, 404)
  await post('quote', { ...brief, authority: false }, 400)
  await post('quote', { ...brief, consent: false }, 400)
  await post('checkout', { token: previousToken }, 409)
  evidence.push('public excerpt, unknown access rejected, live webhook unavailable locally')

  const repeat = await begin(repeatQuote)
  assert(repeat.token !== previousToken)
  await simulate(repeat.token, 'payment')
  const result = await ready(repeat.token)
  assert.equal(result.id, repeat.id)
  const sessionId = 'cs_test_' + repeat.id
  await post('recover', { sessionId, email: 'different@kitqa.example' }, 409)
  const recovery = await post('recover', { sessionId, email: brief.email })
  assert(recovery.token && recovery.token !== repeat.token)
  assert.equal((await status(recovery.token)).id, repeat.id)
  evidence.push('receipt recovery verifies payer and issues independent access')
  await simulate(repeat.token, 'duplicate')
  const duplicate = await status(repeat.token)
  assert.equal(duplicate.state, 'ready')
  assert.equal(duplicate.markdown, result.markdown)
  await simulate(repeat.token, 'refund')
  // A retried refund and an out-of-order success must not restore the revoked delivery.
  await simulate(repeat.token, 'refund')
  await simulate(repeat.token, 'duplicate')
  const refund = await status(repeat.token)
  assert.equal(refund.state, 'refunded')
  assert(!refund.markdown)
  assert(!(await status(recovery.token)).markdown)
  await post('recover', { sessionId, email: brief.email }, 409)
  await post('accept', { token: repeat.token }, 409)
  assert.equal((await status(previousToken)).state, 'accepted')
  evidence.push('repeat order, idempotent payment, refund revocation and prior delivery isolation')

  for (const scenario of ['failed', 'unpaid', 'mismatch', 'wrongcurrency']) {
    const { token } = await begin()
    await simulate(token, scenario, ['mismatch', 'wrongcurrency'].includes(scenario) ? 400 : undefined)
    const result = await status(token)
    assert.equal(result.state, 'checkout', scenario + ' must not complete checkout')
    assert(!result.markdown)
    evidence.push(scenario + ' prevented delivery')
  }
  for (const scenario of ['delay', 'timeout']) {
    const { token } = await begin()
    if (scenario === 'delay') {
      await simulate(token, 'unpaid')
      const pending = await status(token)
      assert.equal(pending.state, 'checkout')
      assert(!pending.markdown)
    }
    await simulate(token, scenario)
    await ready(token)
    evidence.push(scenario + ' recovered')
  }
}

async function isolatedPage(browser, width = 1400) {
  const context = await browser.newContext({
    baseURL: origin,
    serviceWorkers: 'block',
    viewport: { width, height: 920 },
    acceptDownloads: true,
  })
  const errors = []
  await context.route('**/*', async (route) => {
    const target = new URL(route.request().url())
    if (target.origin === origin && !/[0-9a-f]{64}/i.test(target.pathname + target.search))
      return route.continue()
    errors.push('Blocked a non-local request or a token in the HTTP URL')
    await route.abort()
  })
  const page = await context.newPage()
  page.setDefaultTimeout(14000)
  page.on('pageerror', (error) => errors.push(error.name))
  page.on('response', (res) => {
    if (res.status() >= 400) errors.push(res.status() + ' ' + new URL(res.url()).pathname)
  })
  return { page, assertClean: () => assert.deepEqual(errors, []) }
}

async function screenshot(page, name) {
  await page.evaluate(() => document.fonts.ready)
  assert(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    name + ' horizontal overflow',
  )
  await page.screenshot({
    path: '.local/kit/' + name + '.png',
    fullPage: true,
    maskColor: '#dbe5ff',
    mask: [page.locator('[readonly], a[href*="#access="], code')],
  })
}

async function submit(page, endpoint, button) {
  const response = page.waitForResponse(
    (res) => new URL(res.url()).pathname === '/api/kit/' + endpoint && res.request().method() === 'POST',
  )
  const [result] = await Promise.all([response, button.click()])
  assert(result.ok(), endpoint + ' HTTP ' + result.status())
  return result.json()
}

async function download(page, button) {
  const [file] = await Promise.all([page.waitForEvent('download'), button.click()])
  assert.match(file.suggestedFilename(), /\.md$/i)
  return readFile(await file.path(), 'utf8')
}

function assertPrivate(text, token) {
  // Do not log the text or token on failure.
  assert(!text.includes(token) && !text.includes(brief.email), 'Private order data in a handout')
  assert(!/(?:#|%23)access(?:=|%3d)|[0-9a-f]{64}/i.test(text), 'Private access link in a handout')
}

async function checkPaper(page, view, source, token) {
  const [tab] = await Promise.all([page.waitForEvent('popup'), page.locator('#kit-read-' + view).click()])
  tab.setDefaultTimeout(14000)
  try {
    const paper = tab.locator('.kit-paper')
    const button = tab.locator('#kit-print')
    await paper.waitFor()
    await button.waitFor()
    await tab.waitForFunction(
      () => getComputedStyle(document.querySelector('.kp-tools')).display === 'flex',
      undefined,
      { polling: 100 },
    )
    assert(await tab.evaluate(() => window.opener === null), 'Reader still has access to the order window')
    assert(tab.url() === 'about:blank', 'Reader must not navigate to a private order URL')
    assert(page.url().endsWith('#access=' + token), 'Buyer access link was not restored')
    assertPrivate(await tab.content(), token)
    assertPrivate(await tab.evaluate(() => document.referrer), token)
    assertPrivate(await tab.evaluate(() => document.baseURI), token)
    assertPrivate(source, token)
    const text = await paper.innerText()
    if (view === 'candidate') {
      assert.match(text, /Candidate handout/i)
      assert.match(text, /Your assignment/i)
      assert.doesNotMatch(
        text,
        /Interviewer guide|Reference decisions|Private answer key|12\/12|Human review rubric|Offline verification/i,
      )
    } else {
      assert.match(text, /Interviewer guide/i)
      assert.match(text, /Reference decisions/i)
      assert.match(text, /Human review rubric/i)
      assert.match(text, /Offline verification/i)
      assert.doesNotMatch(text, /Candidate handout|Your assignment|Operating rules/i)
    }
    // Compare every visible case with its own downloaded Markdown file.
    const expected = source
      .split('\n')
      .filter((line) => /^\| \d\d \|/.test(line))
      .map((line) =>
        line
          .slice(1, -1)
          .split('|')
          .map((cell) => cell.trim()),
      )
    const actual = await paper
      .locator('table tr:visible')
      .evaluateAll((rows) =>
        rows
          .map((row) => Array.from(row.cells, (cell) => cell.innerText.trim()))
          .filter(([id]) => /^\d\d$/.test(id)),
      )
    assert.equal(expected.length, 12)
    assert.deepEqual(actual, expected)

    // Exercise the print control without invoking a system printer. Then use
    // headless Chrome's actual print layout and PDF renderer for both documents.
    await tab.evaluate(() => {
      window.print = () => {
        window.printCalls = (window.printCalls || 0) + 1
      }
    })
    await button.click()
    assert.equal(await tab.evaluate(() => window.printCalls), 1)
    await tab.emulateMedia({ media: 'print' })
    await tab.waitForFunction(
      async () => {
        await document.fonts.ready
        return document.fonts.status === 'loaded'
      },
      undefined,
      { timeout: 5000 },
    )
    assert(await paper.isVisible())
    assert.equal(await tab.locator('.kp-tools').evaluate((el) => getComputedStyle(el).display), 'none')
    assert(await button.isHidden(), 'Print UI must be omitted from the document')
    const pdf = await tab.pdf({
      format: 'A4',
      margin: { top: '12mm', right: '12mm', bottom: '12mm', left: '12mm' },
      preferCSSPageSize: true,
      printBackground: true,
      displayHeaderFooter: false,
    })
    const raw = pdf.toString('latin1')
    const pages = raw.match(/\/Type\s*\/Page\b/g)?.length || 0
    assert(raw.startsWith('%PDF-') && raw.trimEnd().endsWith('%%EOF') && pages > 0)
    assert(!raw.includes(token) && !raw.includes(brief.email) && !raw.includes('#access='))
    await writeFile('.local/kit/print/' + view + '.pdf', pdf)
    prints.push({ view, pages, bytes: pdf.length, caseRows: actual.length })
  } finally {
    await tab.close()
  }
}

async function fillQuote(page, values) {
  const form = page.locator('form').filter({ has: page.locator('[name=workflow]') })
  for (const key of ['role', 'workflow', 'focus', 'level', 'organization', 'email', 'timeline']) {
    if (key === 'organization') {
      assert.equal(await form.locator('[name=email]').isVisible(), false)
      await form.locator('#jkPlan').click()
      await form.locator('#jkDetails').click()
    }
    const input = form.locator('[name=' + key + ']')
    const tag = await input.evaluate((el) => el.tagName)
    if (tag === 'SELECT') await input.selectOption(values[key])
    else await input.fill(values[key])
  }
  for (const key of ['authority', 'consent']) await form.locator('[name=' + key + ']').check()
  return submit(page, 'quote', form.locator('#jkBuyer button[type=submit]'))
}

async function browserFlow(browser) {
  const checkout = await isolatedPage(browser)
  const { page } = checkout
  await page.goto('/hire')
  const [landing] = await Promise.all([
    page.waitForResponse(
      (res) => new URL(res.url()).pathname === '/kit' && res.request().isNavigationRequest(),
    ),
    page.locator('a[href="/kit?via=hire"]').click(),
  ])
  assert.equal(landing.headers()['referrer-policy'], 'no-referrer')
  assert.match(landing.headers()['cache-control'], /no-store/)
  await page.locator('[name=workflow]').waitFor()
  await screenshot(page, 'desktop')
  await page.click('#jkSample')
  const excerpt = await page.locator('dialog[open] pre').innerText()
  assert.match(excerpt, /A17/)
  assert.doesNotMatch(excerpt, /## Interviewer guide|Reference decisions|12\/12/)
  await page.keyboard.press('Escape')
  await page.locator('dialog[open]').waitFor({ state: 'hidden' })
  const calls = []
  page.on('request', (r) => {
    if (r.method() === 'POST') calls.push([new URL(r.url()).pathname, r.postData()])
  })
  await page.selectOption('[name=role]', 'AI Evaluation Analyst')
  assert.match(await page.inputValue('[name=workflow]'), /invoice/)
  await page.fill('[name=workflow]', 'Keep this local only ABC-test: evaluate invoice mistakes')
  await page.click('#jkPlan')
  await page.locator('#jkOutline h2').waitFor()
  assert.match(await page.innerText('#jkOutline'), /Invoice support/)
  assert.equal(await page.locator('.jktimes li').count(), 5)
  assert.equal(await page.locator('[name=email]').isVisible(), false)
  await screenshot(page, 'plan')
  await page.click('#jkBudget summary')
  await page.fill('#jkCount', '10')
  assert.match(await page.innerText('#jkCost'), /49\.90/)
  await page.fill('#jkCount', '0')
  assert.match(await page.innerText('#jkCost'), /whole number/)
  await page.click('#jkApproval summary')
  const note = await page.inputValue('#jkApproval textarea')
  assert.match(note, /via=referral&track=ai-evaluation-analyst/)
  assert.doesNotMatch(note, /ABC-test|#access=|@/)
  const plan = await download(page, page.locator('#jkExport'))
  assert.match(plan, /AI Evaluation Analyst/)
  assert.doesNotMatch(plan, /ABC-test|#access=|@/)
  await page.click('#jkDetails')
  assert(await page.locator('[name=email]').isVisible())
  await page.click('#jkBack')
  await page.click('#jkEdit')
  assert.match(await page.inputValue('[name=workflow]'), /ABC-test/)
  await page.selectOption('[name=role]', '')
  await page.fill('[name=customRole]', 'Designer')
  await page.fill('[name=workflow]', 'Plan a workshop about drawing')
  await page.click('#jkPlan')
  assert.match(await page.innerText('#jkOutline'), /No matching workflow/)
  await page.click('#jkEdit')
  assert(calls.some(([path]) => path === '/api/kit/activity'))
  assert(calls.every(([path, body]) => path === '/api/kit/activity' && !/ABC-test|workflow|@/.test(body)))
  assert.equal(page.url().includes('#access'), false)
  evidence.push('Free plan, approval handoff, cost, mismatch, privacy and editing before a quote')
  const quote = await fillQuote(page, brief)
  checkPreview(quote)
  assert.equal((await status(quote.token)).state, 'quoted')
  const privateLink = await page.getByLabel('Your private link').inputValue()
  assert(privateLink === origin + '/kit#access=' + quote.token, 'Expected a private fragment link')
  const paidControls = '#kit-guide, #kit-handout, #kit-read-candidate, #kit-read-interviewer'
  assert.equal(await page.locator(paidControls).count(), 0)
  await screenshot(page, 'preview')
  await page.locator('#kit-checkout').click()
  await page.waitForURL((url) => url.pathname === '/kit/demo')
  checkURL(page.url())
  assert.equal((await status(quote.token)).state, 'checkout')
  await page.click('#simulate-payment')
  await page.waitForURL((url) => url.pathname === '/kit')
  const order = await ready(quote.token)
  assert.equal(order.id, quote.id)
  assert.equal(order.mode, 'guided')
  await page.locator('#kit-accept').waitFor()
  checkout.assertClean()
  evidence.push('employer entry, price preview, local checkout and automatic guided delivery')

  // A separate browser profile must recover the order from its private link alone.
  const privateView = await isolatedPage(browser, 390)
  const receiver = privateView.page
  await receiver.goto(privateLink)
  await receiver.locator('#kit-accept').waitFor()
  await screenshot(receiver, 'mobile-private')
  const handout = await download(receiver, receiver.locator('#kit-handout'))
  assert.match(handout, /Candidate handout/)
  assert.doesNotMatch(handout, /Interviewer guide|Reference decisions|12\/12|Private answer key/)
  const guide = await download(receiver, receiver.locator('#kit-guide'))
  assert.match(guide, /Interviewer guide/)
  assert.match(guide, /Human review rubric/)
  await checkPaper(page, 'candidate', handout, quote.token)
  await checkPaper(page, 'interviewer', guide, quote.token)
  evidence.push('separate readers, role-specific case tables, print controls and two local QA PDFs')
  const help = await submit(receiver, 'help', receiver.locator('#jkUsage'))
  assert.match(help.answer, /candidate handout/i)
  await receiver.getByText(help.answer, { exact: true }).waitFor()
  await submit(receiver, 'accept', receiver.locator('#kit-accept'))
  await receiver.locator('#kit-accept:disabled').filter({ hasText: 'Receipt confirmed' }).waitFor()
  await screenshot(receiver, 'mobile-accepted')
  await post('accept', { token: quote.token })
  assert.equal((await status(quote.token)).state, 'accepted')
  await receiver.click('#jkAnother')
  await screenshot(receiver, 'mobile-brief')
  const repeatQuote = await fillQuote(receiver, {
    ...brief,
    workflow: 'Resolve missing policies for support ticket refunds',
  })
  await receiver.locator('#kit-checkout').waitFor()
  assert.equal(await receiver.locator(paidControls).count(), 0)
  privateView.assertClean()
  checkout.assertClean()
  evidence.push(
    'private access on mobile, candidate and interviewer files, support and idempotent acceptance',
  )
  return { previousToken: quote.token, repeatQuote }
}

await mkdir('.local/kit/print', { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const orders = await browserFlow(browser)
  await edgeCases(orders)
  console.log(JSON.stringify({ browser: browser.version(), checks: evidence, prints }))
} finally {
  await browser.close()
}
