export const kitActions = [
  'sample',
  'plan',
  'edit',
  'approval',
  'budget',
  'details',
  'mismatch',
  'export',
  'repeat',
] as const
export type KitAction = (typeof kitActions)[number]
export const kitChannels = [
  'guide',
  'hire',
  'post',
  'board',
  'footer',
  'community',
  'referral',
  'partner',
  'content',
  'workshop',
  'employer',
  'projects',
  'search',
  'agent',
  'direct',
] as const
export function kitChannel(value: unknown) {
  return kitChannels.find((c) => c === value) ?? 'direct'
}
