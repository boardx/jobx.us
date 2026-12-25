import { categories, type Market } from './types'

// Derive public summaries from feeds alone. Never rank unreviewed or withdrawn openings.
export async function market(db: D1Database): Promise<Market> {
  const current = await db
    .prepare(
      `SELECT source, category, skills, workplace='Remote' AS remote, salary!='' AS paid
     FROM published_jobs WHERE source!='direct'`,
    )
    .all<{ source: string; category: string; skills: string; remote: number; paid: number }>()
  const earlier = await db
    .prepare(`SELECT source, category, openings FROM market_samples WHERE day=date('now','-7 days')`)
    .all<{ source: string; category: string; openings: number }>()
  const previousSources = new Set(earlier.results.map((r) => r.source))
  const shared = new Set(current.results.map((r) => r.source).filter((s) => previousSources.has(s)))
  const result: Market = {}
  for (const category of categories) {
    const items = current.results.filter((r) => r.category === category)
    const counts = new Map<string, number>()
    for (const row of items) {
      for (const s of new Set(row.skills.split(',').map((x) => x.trim()))) {
        if (!s || s.toLowerCase() === category.toLowerCase()) continue
        counts.set(s, (counts.get(s) ?? 0) + 1)
      }
    }
    const before = earlier.results
      .filter((r) => r.category === category && shared.has(r.source))
      .reduce((n, r) => n + r.openings, 0)
    const after = items.filter((r) => shared.has(r.source)).length
    result[category] = {
      roles: items.length,
      employers: new Set(items.map((r) => r.source)).size,
      remote: items.filter((r) => r.remote).length,
      paid: items.filter((r) => r.paid).length,
      topics: [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3),
      comparison:
        Math.min(before, after) >= 30 && shared.size >= 2
          ? { earlier: before, now: after, sources: shared.size }
          : null,
    }
  }
  return result
}

export async function snapshot(db: D1Database) {
  await db.batch([
    db.prepare("DELETE FROM market_samples WHERE day=date('now') OR day<date('now','-400 days')"),
    db.prepare('INSERT INTO market_samples SELECT * FROM current_market'),
  ])
}
