export type Role = 'delivery' | 'sales' | 'product' | 'operations' | 'data' | 'support'
export type Level = 'entry' | 'mid' | 'senior' | 'lead'
export type Focus =
  'quality' | 'reliability' | 'privacy' | 'business' | 'customer' | 'integration' | 'rollout'
export type Domain = 'orders' | 'billing' | 'calendar' | 'knowledge' | 'sync' | 'triage'
export type Exercise = 'backlog' | 'outage' | 'handoff'
export type Probe = 'ownership' | 'assurance' | 'measurement' | 'communication'
export type Row = [string, string, string, string]
export type Scenario = {
  title: string
  situation: string
  owner: string
  policy: string
  baseline: string
  columns: Row
  rows: Row[]
  reasons: string[]
  prior: string[]
  key: string[]
  code: string
  cause: string
  recovery: string
  gap: string
  examples: Record<Role, string>
  answers: Record<Exercise, string>
}
export type KitCatalogue = {
  // Only the private catalogue can direct a buyer to a live checkout.
  checkoutUrl?: string
  roles: Record<Role, { label: string; artifact: string; signal: string; question: string; listen: string }>
  levels: Record<Level, [string, string]>
  focusAreas: Record<Focus, [string, string, string]>
  exercises: Record<Exercise, string>
  followUps: Record<Probe, [string, string]>
  scenarios: Record<Domain, Scenario>
  template: string
}
