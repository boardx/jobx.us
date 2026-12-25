export const categories = [
  'Engineering',
  'Research',
  'Design',
  'Product',
  'Data',
  'Business',
  'Operations',
  'Marketing',
] as const
export const workplaces = ['Remote', 'Hybrid', 'On-site', 'Unspecified'] as const
export interface Job {
  id: string
  title: string
  company: string
  location: string
  workplace: (typeof workplaces)[number]
  category: (typeof categories)[number]
  type: string
  salary: string
  description: string
  skills: string
  url: string
  source: string
  posted_at: string
  updated_at: string
  active: number
}
export const employment = ['Full-time', 'Part-time', 'Contract', 'Internship', 'Temporary'] as const
export type JobPage = {
  jobs: Job[]
  total: number
  page: number
  pages: number
  facets: Record<string, number>
  companies: number
  indexed: number
  checked: string
}
export type Advice = {
  answer: string
  matches: { id: string; reason: string; job: Job }[]
  gaps: string[]
  plan: string[]
  mode: 'local' | 'ai'
}
export function escapeHtml(text: string) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}
export type Market = Record<
  string,
  {
    roles: number
    employers: number
    remote: number
    paid: number
    topics: [string, number][]
    comparison: null | { earlier: number; now: number; sources: number }
  }
>
export const channels = [
  'direct',
  'partner',
  'community',
  'workshop',
  'referral',
  'content',
  'employer',
] as const
export function sourceChannel(value: unknown) {
  return channels.find((c) => value === c) ?? 'direct'
}
export const offers = [
  {
    id: 'launch',
    name: 'Launch',
    price: '$2,500',
    unit: 'one role · 30 days',
    text: 'A role brief and a shared review rubric. Target three interested candidates with work samples reviewed by a person.',
  },
  {
    id: 'plus',
    name: 'Plus',
    price: '$5,000',
    unit: 'one role · 30 days',
    text: 'Target five interested candidates. Includes sample walkthroughs with a reviewer and interview handoffs.',
  },
  {
    id: 'cohort',
    name: 'Cohort',
    price: '$1,250',
    unit: 'per month · up to 50 learners',
    text: 'For training partners. Guided practice projects, a review rubric and a group progress report without individual names.',
  },
] as const
