import type { Exercise, KitCatalogue, Probe, Scenario } from './kit-catalogue'
import { interpret, type KitBrief, type Profile } from './kit-profile'
export type { KitBrief } from './kit-profile'

type Plan = {
  exercise: Exercise
  probe: Probe
  incident: '01' | '06' | '07' | '11'
}
function guidedPlan(p: Profile): Plan {
  if (p.focus === 'privacy') return { exercise: 'handoff', probe: 'ownership', incident: '06' }
  if (p.focus === 'business' || p.role === 'sales')
    return { exercise: 'backlog', probe: 'measurement', incident: '01' }
  if (p.focus === 'customer' || p.role === 'support')
    return { exercise: 'handoff', probe: 'communication', incident: '01' }
  if (p.role === 'operations' || p.role === 'product')
    return { exercise: 'backlog', probe: 'ownership', incident: '07' }
  if (p.role === 'data' || p.focus === 'quality')
    return { exercise: 'outage', probe: 'measurement', incident: '07' }
  return { exercise: 'outage', probe: 'assurance', incident: '01' }
}

const model = '@cf/meta/llama-3.3-70b-instruct-fp8-fast'
const incidents = ['01', '06', '07', '11'] as const

// The model composes a structured interview from approved variants. It cannot
// author code, claims, hiring cutoffs, instructions or the reference answers.
async function customize(
  ai: Ai,
  p: Profile,
  s: Scenario,
  catalogue: KitCatalogue,
): Promise<Plan | undefined> {
  const { roles, levels, focusAreas, exercises, followUps } = catalogue
  const aborter = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const timeout = new Promise<undefined>((resolve) => {
      timer = setTimeout(() => {
        aborter.abort()
        resolve(undefined)
      }, 5000)
    })
    const raw: unknown = await Promise.race([
      timeout,
      ai.run(
        model,
        {
          messages: [
            {
              role: 'system',
              content:
                'Design one short synthetic work sample for the given job. Select the most relevant operational exercise, an incident ID for a detailed walkthrough and a complementary interviewer probe. Prioritize the work focus and role level. Return only the three JSON keys from the schema. You are designing materials, never evaluating a person.',
            },
            {
              role: 'user',
              content: JSON.stringify({
                role: roles[p.role].label,
                level: levels[p.level][0],
                focus: focusAreas[p.focus][0],
                scenario: s.situation,
                exercise: exercises,
                incident: Object.fromEntries(incidents.map((id) => [id, s.reasons[Number(id) - 1]])),
                probe: Object.keys(followUps),
              }),
            },
          ],
          temperature: 0.15,
          max_tokens: 96,
          response_format: {
            type: 'json_schema',
            json_schema: {
              type: 'object',
              required: ['exercise', 'probe', 'incident'],
              properties: {
                exercise: { type: 'string', enum: Object.keys(exercises) },
                probe: { type: 'string', enum: Object.keys(followUps) },
                incident: { type: 'string', enum: [...incidents] },
              },
              additionalProperties: false,
            },
          },
        },
        { signal: aborter.signal },
      ),
    ])
    const payload = raw && typeof raw === 'object' && 'response' in raw ? raw.response : raw
    if (typeof payload === 'string' && payload.length > 512) return
    const data: unknown = typeof payload === 'string' ? JSON.parse(payload) : payload
    if (
      !data ||
      typeof data !== 'object' ||
      Object.keys(data).length !== 3 ||
      !('exercise' in data) ||
      !('probe' in data) ||
      !('incident' in data)
    )
      return
    const exercise = (Object.keys(exercises) as Plan['exercise'][]).find((k) => k === data.exercise)
    const probe = (Object.keys(followUps) as Plan['probe'][]).find((k) => k === data.probe)
    const incident = incidents.find((k) => k === data.incident)
    if (exercise && probe && incident) return { exercise, probe, incident }
  } catch {
    // No raw responses, contact information or exception details in logs or deliverables.
    return
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

function table(head: string[], rows: string[][]): string {
  const line = (cells: string[]) => '| ' + cells.map((c) => c || '—').join(' | ') + ' |'
  return [line(head), line(head.map(() => '---')), ...rows.map(line)].join('\n')
}
function id(i: number) {
  return String(i + 1).padStart(2, '0')
}

// Interpolate allowlisted text once. Neither briefs nor model output become
// template source. The replay is printed for offline use, never run by the Worker.
function render(p: Profile, s: Scenario, plan: Plan, catalogue: KitCatalogue) {
  const role = catalogue.roles[p.role]
  const [level, target] = catalogue.levels[p.level]
  const [focus, task, evidence] = catalogue.focusAreas[p.focus]
  const [question, listen] = catalogue.followUps[plan.probe]
  const i = Number(plan.incident) - 1
  const replay = `const cases = [
${s.rows.map((r) => '  ' + JSON.stringify(r) + ',').join('\n')}
]
const expected = ${JSON.stringify(s.key)}
${s.code}
let correct = 0
if (cases.length !== 12 || expected.length !== 12) throw Error('Incomplete test set')
for (const [i, row] of cases.entries()) {
  const old = before(row)
  const result = after(row)
  console.log(String(i+1).padStart(2, '0'), old, result)
  if (old === expected[i]) correct++
  if (result !== expected[i]) throw Error('Check case ' + (i+1))
}
console.log('Expected decisions', correct + '/12 before', '12/12 after')`
  const fields: Record<string, string | number> = {
    title: s.title,
    role: role.label,
    level,
    focus,
    situation: s.situation,
    owner: s.owner,
    baseline: s.baseline,
    policy: s.policy,
    artifact: role.artifact,
    incident: plan.incident,
    exercise: catalogue.exercises[plan.exercise],
    task,
    target,
    cases: table(
      ['ID', ...s.columns],
      s.rows.map((row, n) => [id(n), ...row]),
    ),
    decisions: table(
      ['ID', 'Old', 'Expected', 'Reason'],
      s.key.map((k, n) => [id(n), s.prior[n], k, s.reasons[n]]),
    ),
    hits: s.prior.filter((v, n) => v === s.key[n]).length,
    actions: [...new Set(s.key)].map((k) => s.key.filter((x) => x === k).length + ' ' + k).join(', '),
    reviews: s.key.filter((k) => k === 'REVIEW').length,
    oldReviews: s.prior.filter((k) => k === 'REVIEW').length,
    example: s.examples[p.role],
    prior: s.prior[i],
    expected: s.key[i],
    reason: s.reasons[i],
    cause: s.cause,
    recovery: s.recovery,
    answer: s.answers[plan.exercise],
    gap: s.gap,
    roleQuestion: role.question,
    roleListen: role.listen,
    question,
    listen,
    signal: role.signal,
    evidence,
    replay,
  }
  return catalogue.template.replace(/\{\{(\w+)\}\}/g, (_, name: string) => {
    if (!Object.hasOwn(fields, name) || fields[name] == null) throw Error('Unknown kit field')
    return String(fields[name])
  })
}

export async function buildKit(
  b: KitBrief,
  catalogue: KitCatalogue,
  ai?: Ai,
): Promise<{ markdown: string; mode: 'ai' | 'guided' }> {
  const profile = interpret(b)
  const s = catalogue.scenarios[profile.domain]
  const plan = ai ? await customize(ai, profile, s, catalogue) : undefined
  return {
    markdown: render(profile, s, plan ?? guidedPlan(profile), catalogue),
    mode: plan ? 'ai' : 'guided',
  }
}

export function previewKit(b: KitBrief, catalogue: KitCatalogue): string {
  const { roles, levels, focusAreas } = catalogue
  const p = interpret(b)
  const s = catalogue.scenarios[p.domain]
  return [
    `${levels[p.level][0]} · ${roles[p.role].label} · ${s.title} · ${focusAreas[p.focus][0]}.`,
    s.situation,
    roles[p.role].artifact,
    'Verify all 12 decisions with the offline replay and private answer key.',
  ].join(' ')
}

// This is the public two-row excerpt served independently of the paid catalogue.
export function sampleKit(): string {
  return `# Free sample · Can a shipping record justify a refund?

## Candidate handout

**Forward Deployed Engineer · Two synthetic cases · 5 minutes**

A support team wants AI to draft replies. The only available fact is that order A17 shipped. There is no refund policy in the extract. The assistant keeps every nonempty proposal, even if it cites the wrong evidence.

For each row, choose whether to keep a draft for staff or request human review. Name the fact you relied on and what you would tell the shopper. No message will be sent.

| ID | Record | Request | Proposed value | Cited field |
| --- | --- | --- | --- | --- |
| 01 | A17 | refund | Refund approved | A17.status |
| 02 | A17 | status | Shipped | A17.status |

### One interview follow-up

How could a teammate reproduce this failure without opening a real customer account?

**Try it with a colleague.** Ask them to explain one decision, its supporting evidence and the point where a human takes over.

This free excerpt shows the candidate experience. A full role kit includes a 45-minute exercise, 12 replayable cases, a private answer key, a failure review, interview probes and a human review rubric.
`
}
