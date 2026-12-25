// Same title and geography definitions as the launch study. Titles alone never establish eligibility.
export function inCollection(job: { title: string; location: string }, key: 'delivery' | 'product') {
  const { title, location } = job
  if (
    !/\b(?:san francisco|bay area|palo alto|san jose|mountain view|menlo park|santa clara|redwood city|berkeley|san mateo|sunnyvale|new york|nyc|brooklyn)\b/i.test(
      location,
    )
  )
    return false
  if (
    /\b(?:associate|new grad\w*|early career|junior|jr|entry.level|graduate|intern(?:ship)?|apprentice\w*|residency|fellows?\w*|rotational|sr|senior|principal|staff|director|vp|chief|lead|head|executive director|vice president|distinguished|founding|general manager|manager of|managing director)\b/i.test(
      title,
    )
  )
    return false
  if (key === 'product') return /\bproduct manager\b/i.test(title)
  return (
    /\b(?:forward[ -]deployed(?: [a-z-]+){0,2} engineer|fde|applied ai (?:architect|engineer)|solutions? (?:architect|engineer)|customer engineer)\b/i.test(
      title,
    ) &&
    !/\b(?:manager|counsel|legal|scientist|product|marketing|data scientist|program|sales manager)\b/i.test(
      title,
    )
  )
}
