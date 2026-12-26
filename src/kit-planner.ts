import { interpret, type KitBrief } from './kit-profile'
import type { Role, Domain, Focus, Level } from './kit-catalogue'

// Only editorial examples and labels belong in this module. It is bundled for the browser.
export const tracks = {
  delivery: {
    slug: 'forward-deployed-engineer',
    role: 'Forward Deployed Engineer',
    focus: 'Reliability',
    workflow: 'Prevent a second CRM update after the first request times out.',
    artifact: 'Draw the decision path and show where an engineer could safely stop it.',
  },
  sales: {
    slug: 'solutions-engineer',
    role: 'Solutions Engineer',
    focus: 'Client communication',
    workflow: 'Show a buyer how a support assistant handles a refund it cannot authorize.',
    artifact: 'Walk a buyer through the demo and agree on one measurable pilot outcome.',
  },
  product: {
    slug: 'ai-product-manager',
    role: 'AI Product Manager',
    focus: 'Rollout judgment',
    workflow: 'Decide whether to pilot ticket routing when a routine request hides an outage.',
    artifact: 'Write a launch recommendation with one stop condition and an owner.',
  },
  operations: {
    slug: 'ai-operations',
    role: 'AI Operations Lead',
    focus: 'Evaluation quality',
    workflow: 'Audit a knowledge base assistant for claims without supporting sources.',
    artifact: 'Prioritize the review queue and prepare a handoff for the next shift.',
  },
  data: {
    slug: 'ai-evaluation-analyst',
    role: 'AI Evaluation Analyst',
    focus: 'Evaluation quality',
    workflow: 'Measure errors in an assistant that answers invoice questions.',
    artifact: 'Build an error table and explain which failure is most important to measure.',
  },
  support: {
    slug: 'ai-implementation-specialist',
    role: 'AI Implementation Specialist',
    focus: 'Integration design',
    workflow: 'Help a client resolve conflicting room bookings in a calendar assistant.',
    artifact: 'Draft an update for the client and an escalation note for the technical team.',
  },
} satisfies Record<Role, { slug: string; role: string; focus: string; workflow: string; artifact: string }>
const topics: Record<Domain, [string, string]> = {
  sync: ['CRM synchronization', 'A request times out after a write. What can the team safely try next?'],
  orders: [
    'Order support',
    'A shopper asks for a change. What can the assistant promise from the available records?',
  ],
  billing: ['Invoice support', 'Which questions can an invoice answer without asking the billing team?'],
  triage: ['Ticket routing', 'A ticket covers two issues. Which one needs attention first?'],
  calendar: [
    'Scheduling',
    'Two people need the same room. What should the assistant confirm before replying?',
  ],
  knowledge: ['Knowledge base', 'A source looks relevant. Does it actually support the claim?'],
}
const skills: Record<Focus, string> = {
  business: 'Business impact',
  quality: 'Evaluation quality',
  integration: 'Integration design',
  customer: 'Client communication',
  reliability: 'Reliability',
  privacy: 'Privacy',
  rollout: 'Rollout judgment',
}
export const skillOptions = Object.values(skills)
const levels: Record<Level, string> = {
  entry: 'Entry',
  mid: 'Mid-level',
  senior: 'Senior',
  lead: 'Staff or lead',
}
export function planFor(b: KitBrief) {
  const p = interpret(b)
  const track = tracks[p.role]
  const [topic, opening] = topics[p.domain]
  const skill = skills[p.focus],
    level = levels[p.level]
  const alerts = [
    p.fallback
      ? 'No matching workflow. Order support is an example. Change the brief if this is not the exercise you want.'
      : '',
    p.alternatives.length
      ? 'We selected ' +
        topic +
        ' first. For ' +
        p.alternatives.map((k) => topics[k][0]).join(' or ') +
        ', narrow your description.'
      : '',
    p.roleFallback ? 'We used the default engineering track. Choose a closer role if needed.' : '',
    p.focusFallback ? 'We used reliability as the default skill.' : '',
  ].filter(Boolean)
  const url = 'https://jobx.us/kit?via=referral&track=' + track.slug
  // No interpolation of buyer-entered strings, query parameters or private links.
  const note = [
    'Approval request for a JobX interview kit',
    track.role + ' · ' + level + ' · ' + skill,
    'Suggested exercise area — ' + topic + '.',
    'Can we approve a one-time USD 499 purchase from BoardX for one role?',
    'The panel gets a 45-minute work sample, a separate candidate handout, 12 synthetic cases, a replay script and a private rubric. Our team reviews the work.',
    'For internal team use. No candidate sourcing or automated selection. Access lasts 90 days from delivery.',
    'Open the public role example, adjust the workflow and review the quote before paying.',
    url,
  ].join('\n')
  return { track, topic, opening, level, skill, alerts, note }
}
export function interviewCost(count: number) {
  return Number.isSafeInteger(count) && count >= 1 && count <= 1000 ? (499 / count).toFixed(2) : null
}
