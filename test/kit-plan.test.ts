import assert from 'node:assert/strict'
import { test } from 'node:test'
import { tracks, planFor, interviewCost } from '../src/kit-planner'
import { interpret } from '../src/kit-profile'
import { guidePaths } from '../src/kit-discovery'
import { kitActions, kitChannels, kitChannel } from '../src/kit-events'
import { kitMetricsQueries } from '../scripts/kit-metrics.mjs'

test('Every example resolves to its public role, intended exercise area and guide without a fallback', () => {
  const domains = {
    delivery: 'sync',
    sales: 'orders',
    product: 'triage',
    operations: 'knowledge',
    data: 'billing',
    support: 'calendar',
  }
  for (const [role, t] of Object.entries(tracks)) {
    const b = { ...t, level: 'Senior' }
    const mapped = interpret(b)
    assert.equal(mapped.role, role)
    assert.equal(mapped.domain, domains[role as keyof typeof domains])
    assert.equal(planFor(b).alerts.length, 0)
    assert.ok(guidePaths.includes('/interview-guides/' + t.slug))
  }
})
test('Conflicting or unrecognized tasks call attention to the mapping before quoting', () => {
  const brief = {
    role: '编剧',
    level: '初级',
    focus: 'visuals',
    workflow: 'Set up a stand for the annual fair',
  }
  assert.equal(planFor(brief).alerts.length, 3)
  const mixed = planFor({ ...brief, workflow: '日程与发票整理' })
  assert.equal(mixed.topic, 'Invoice support')
  assert.ok(mixed.alerts.some((message) => message.includes('Scheduling')))
  assert.equal(mixed.level, 'Entry')
})
test('Procurement copy contains a public example and never echoes user prose, links or private tokens', () => {
  const marker = 'PRIVATE_XYZ <script>alert(1)</script> #access=deadbeef buyer@example.org'
  const plan = planFor({
    role: 'Product ' + marker,
    level: 'Lead ' + marker,
    focus: 'Reliability ' + marker,
    workflow: 'CRM ' + marker,
  })
  assert.doesNotMatch(JSON.stringify(plan), /PRIVATE_XYZ|<script>|deadbeef|example.org/)
  const url = new URL(plan.note.split('\n').at(-1)!)
  assert.equal(url.href, 'https://jobx.us/kit?via=referral&track=ai-product-manager')
  assert.match(plan.note, /one-time USD 499/)
})
test('The budget tool divides a single purchase and rejects impossible volumes', () => {
  assert.equal(interviewCost(1), '499.00')
  assert.equal(interviewCost(3), '166.33')
  assert.equal(interviewCost(10), '49.90')
  for (const n of [NaN, Infinity, -1, 0, 0.5, 1001]) assert.equal(interviewCost(n), null)
})
test('Analytics query includes only expected role pages, channels and events', () => {
  const query = kitMetricsQueries().at(-1)
  assert.equal(kitChannel('buyer@example.org'), 'direct')
  for (const c of kitChannels)
    for (const a of kitActions) assert.ok(query.includes("'kit_step_" + a + '_' + c + "'"))
  for (const track of Object.values(tracks)) assert.ok(query.includes("'guide_" + track.slug + "'"))
})

test('All suggested skills map back to the same assessment dimension', () => {
  const skills = [
    'Reliability',
    'Evaluation quality',
    'Privacy',
    'Client communication',
    'Rollout judgment',
    'Integration design',
    'Business impact',
  ]
  for (const focus of skills)
    assert.equal(planFor({ ...tracks.delivery, focus, level: 'Senior' }).skill, focus)
})
