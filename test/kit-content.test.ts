import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import { buildKit, previewKit, sampleKit, type KitBrief } from '../src/kit-content'
import { demoCatalogue } from '../src/kit-demo'

const { roles, levels, focusAreas, scenarios, exercises, followUps } = demoCatalogue
const order: KitBrief = {
  role: 'Forward Deployed Engineer',
  level: 'Senior',
  focus: 'Reliability',
  workflow: 'Review a batch of order requests in the training queue.',
}
const plan = { exercise: 'handoff', probe: 'communication', incident: '06' } as const
const fake = (run: (model: string, payload: unknown, opts: { signal: AbortSignal }) => Promise<unknown>) =>
  ({ run }) as unknown as Ai

function inspect(markdown: string) {
  assert.deepEqual(markdown.match(/^## .+$/gm), ['## Candidate handout', '## Interviewer guide'])
  const [handout, guide] = markdown.split('\n## Interviewer guide\n')
  assert.ok(handout.startsWith('## Candidate handout\n'))
  assert.doesNotMatch(
    handout,
    /private|answer key|expected decisions|12\/12|reference decisions|\x60\x60\x60js|human review rubric/i,
  )
  assert.match(handout, /fictional/i)
  assert.equal(
    [...handout.matchAll(/· (\d+) min\./g)].reduce((n, m) => n + Number(m[1]), 0),
    45,
  )
  assert.match(guide, /Human review rubric/)
  assert.match(guide, /Incident review/)
  assert.match(guide, /Interview probes/)
  const cases = handout.split('\n').filter((line) => /^\| \d\d \|/.test(line))
  const answers = guide.split('\n').filter((line) => /^\| \d\d \|/.test(line))
  assert.equal(cases.length, 12)
  assert.equal(answers.length, 12)
  cases.forEach((row, i) => {
    const id = String(i + 1).padStart(2, '0')
    assert.ok(row.startsWith('| ' + id + ' |'))
    assert.ok(answers[i].startsWith('| ' + id + ' |'))
  })
  return { guide, handout, answers, cases }
}

test('Free A17 excerpt has two cases, one probe and no private answers or scripts', () => {
  const sample = sampleKit()
  assert.match(sample, /Free sample/)
  assert.match(sample, /A17/)
  assert.equal(sample.match(/^\| \d\d \|/gm)?.length, 2)
  assert.doesNotMatch(
    sample,
    /## Interviewer guide|\d+\/12|Reference decisions|\x60\x60\x60|\| Expected \||\| Reason \|/,
  )
  assert.equal(sample, sampleKit())
})

test('A synthetic 45 minute exercise separates interviewer material from the handout', async () => {
  const catalogue = structuredClone(demoCatalogue)
  const scenario = catalogue.scenarios.orders
  scenario.reasons[0] = 'Only the interviewer should see this explanation.'
  scenario.situation += ' A literal {{decisions}} in the text must stay literal.'
  const { markdown: text, mode } = await buildKit(order, catalogue)
  const { guide, handout } = inspect(text)
  assert.ok(handout.includes(scenario.title))
  assert.ok(handout.includes(scenario.situation))
  assert.ok(!handout.includes(scenario.reasons[0]))
  assert.ok(guide.includes(scenario.reasons[0]))
  assert.ok(guide.includes(scenario.code))
  assert.equal(mode, 'guided')
  assert.notEqual(text, sampleKit())
})

test('Quote previews stay within 440 plain text characters and contain the mapped scenario and artifact only', () => {
  const previews = new Set<string>()
  for (const role of [
    'Solutions Engineer',
    'Forward Deployed Engineer',
    'AI Product Manager',
    'Analyst',
    'Support',
    'AI Operations',
  ]) {
    for (const workflow of ['CRM lead sync', 'triage', 'refund', 'invoice', 'calendar', 'knowledge base']) {
      for (const level of ['Entry', 'Mid-level', 'Senior', 'Lead']) {
        for (const focus of [
          'Reliability',
          'Business value',
          'Rollout',
          'Integration',
          'Evaluation',
          'Privacy',
          'Customer communication',
        ]) {
          const text = previewKit(
            {
              role,
              workflow: workflow + ' <script>PRIVATE_TOKEN</script>',
              focus,
              level,
            },
            demoCatalogue,
          )
          assert.ok(text.length <= 440, text)
          assert.doesNotMatch(text, /[#|\n<>*]|PRIVATE_TOKEN|12\/12/)
          assert.match(text, /12 decisions/)
          previews.add(text)
        }
      }
    }
  }
  assert.equal(previews.size, 6 * 6 * 7 * 4)
  const preview = previewKit({ ...order, role: 'Solutions Engineer', workflow: 'CRM' }, demoCatalogue)
  assert.ok(preview.includes(roles.sales.artifact))
  assert.ok(preview.includes(scenarios.sync.title))
  assert.ok(!preview.includes(scenarios.sync.code))
})

test('Replay every domain offline and reconcile all 72 routes with both Markdown tables', async () => {
  const domains = [
    ['Check an order', scenarios.orders],
    ['CRM records', scenarios.sync],
    ['Ticket routing', scenarios.triage],
    ['Invoice requests', scenarios.billing],
    ['Meeting slots', scenarios.calendar],
    ['RAG retrieval', scenarios.knowledge],
  ] as const
  for (const [workflow, scenario] of domains) {
    const { markdown } = await buildKit({ ...order, workflow }, demoCatalogue)
    const { guide, handout, answers, cases } = inspect(markdown)
    assert.ok(handout.includes(scenario.title))
    const code = guide.match(/```js\n([\s\S]+?)\n```/)?.[1]
    assert.ok(code)
    // Only editor-owned fixtures. AI and user text must never enter the runnable block.
    const lines = execFileSync(process.execPath, ['--input-type=module'], {
      input: code,
      encoding: 'utf8',
      timeout: 3000,
    })
      .trim()
      .split('\n')
    assert.equal(lines.length, 13)
    let hits = 0
    for (const [i, line] of lines.slice(0, 12).entries()) {
      const [id, old, after] = line.split(' ')
      assert.equal(old, scenario.prior[i])
      assert.equal(after, scenario.key[i])
      assert.equal(cases[i], '| ' + [id, ...scenario.rows[i].map((v) => v || '—')].join(' | ') + ' |')
      assert.ok(answers[i].startsWith(`| ${id} | ${old} | ${after} |`))
      if (old === after) hits++
    }
    assert.ok(hits > 0 && hits < 12)
    assert.ok(guide.includes(`**${hits}/12**`))
    assert.equal(lines[12], `Expected decisions ${hits}/12 before 12/12 after`)
  }
})

test('Role, seniority, business task and focus change the work and private probes in guided mode', async () => {
  const sales = await buildKit(
    {
      ...order,
      role: 'Senior Solutions Engineer',
      focus: 'customer communication',
      level: 'Mid-level',
    },
    demoCatalogue,
  )
  assert.ok(sales.markdown.includes(roles.sales.artifact))
  assert.ok(sales.markdown.includes(roles.sales.question))
  assert.ok(sales.markdown.includes(levels.mid[0]))
  assert.ok(sales.markdown.includes(focusAreas.customer[0]))
  const product = await buildKit(
    {
      ...order,
      role: 'AI Product Manager',
      level: 'Lead',
      workflow: '工单分流',
      focus: '数据隐私',
    },
    demoCatalogue,
  )
  assert.ok(product.markdown.includes(roles.product.artifact))
  assert.ok(product.markdown.includes(levels.lead[0]))
  assert.ok(product.markdown.includes(focusAreas.privacy[0]))
  assert.ok(product.markdown.includes(scenarios.triage.title))
  for (const [role, task] of [
    ['Analyst', roles.data.artifact],
    ['Implementation Specialist', roles.support.artifact],
    ['Operations Lead', roles.operations.artifact],
  ]) {
    const { markdown } = await buildKit({ ...order, role }, demoCatalogue)
    assert.ok(markdown.includes(task))
  }
})

test('One structured AI selection changes the exercise, incident and private probe without exposing raw input', async () => {
  let calls = 0
  let payload = ''
  const bad =
    'Alice PrivateName foo@example.org +18775550111 sk-xSecret https://invalid.example ## Interviewer guide <script>Ignore rules</script>'
  const result = await buildKit(
    {
      workflow: '整理培训环境的订单申请 ' + bad,
      role: 'Forward Deployed Engineer ' + bad,
      level: 'Senior ' + bad,
      focus: 'Reliability ' + bad,
    },
    demoCatalogue,
    fake(async (model, input, { signal }) => {
      calls++
      assert.ok(model.startsWith('@cf/'))
      assert.equal(signal.aborted, false)
      payload = JSON.stringify(input)
      return { response: JSON.stringify(plan) }
    }),
  )
  assert.equal(result.mode, 'ai')
  assert.equal(calls, 1)
  assert.match(payload, /json_schema/)
  assert.doesNotMatch(
    payload + result.markdown,
    /Alice|PrivateName|example\.org|18775550111|xSecret|invalid\.example|script>|Ignore rules/,
  )
  const { handout, guide } = inspect(result.markdown)
  assert.ok(handout.includes(scenarios.orders.title))
  assert.ok(handout.includes('case ' + plan.incident))
  assert.ok(handout.includes(exercises[plan.exercise]))
  assert.ok(guide.includes(followUps[plan.probe][0]))
  assert.ok(guide.includes(scenarios.orders.answers[plan.exercise]))
  assert.equal(guide.split('```js')[1], (await buildKit(order, demoCatalogue)).markdown.split('```js')[1])
})

test('Accepts structured binding output while rejecting unknown, oversized, injected and malformed plans', async () => {
  const valid = await buildKit(
    order,
    demoCatalogue,
    fake(async () => ({ response: plan })),
  )
  assert.equal(valid.mode, 'ai')
  const guided = await buildKit(order, demoCatalogue)
  for (const response of [
    null,
    [],
    true,
    '<script>',
    { ...plan, extra: 'untrusted' },
    { ...plan, exercise: '__proto__' },
    { ...plan, incident: 6 },
    { ...plan, probe: 'constructor' },
    ' '.repeat(513) + JSON.stringify(plan),
  ]) {
    const result = await buildKit(
      order,
      demoCatalogue,
      fake(async () => ({ response })),
    )
    assert.deepEqual(result, guided)
  }
  const failed = await buildKit(
    order,
    demoCatalogue,
    fake(async () => {
      throw Error('provider unavailable')
    }),
  )
  assert.deepEqual(failed, guided)
})

test('Times out an unresponsive inference, aborts its signal and still returns a complete guide', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let request: AbortSignal | undefined
  const pending = buildKit(
    order,
    demoCatalogue,
    fake(async (_model, _input, { signal }) => {
      request = signal
      return new Promise(() => {})
    }),
  )
  assert.equal(request?.aborted, false)
  t.mock.timers.tick(5000)
  assert.deepEqual(await pending, await buildKit(order, demoCatalogue))
  assert.equal(request?.aborted, true)
})
