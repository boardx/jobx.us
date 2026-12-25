import { orderBy } from './ranking'
import { inCollection } from './collections'
import type { Job, JobPage } from './types'

export async function listJobs(db: D1Database, params: URLSearchParams): Promise<JobPage> {
  const where = ['1=1']
  const args: string[] = []
  const q = params.get('q')?.trim().slice(0, 120) ?? ''
  const place = params.get('location')?.trim().slice(0, 90) ?? ''
  for (const word of q.split(/\s+/).slice(0, 8).filter(Boolean)) {
    where.push("instr(lower(title||' '||company||' '||category||' '||skills||' '||workplace||' '||type),?)>0")
    args.push(word.toLowerCase())
  }
  if (place) {
    where.push("instr(lower(location||' '||workplace),?)>0")
    const alias = new Map([
      ['sf', 'san francisco'],
      ['nyc', 'new york'],
      ['纽约', 'new york'],
      ['旧金山', 'san francisco'],
      ['上海', 'shanghai'],
      ['北京', 'beijing'],
      ['伦敦', 'london'],
      ['东京', 'tokyo'],
      ['新加坡', 'singapore'],
      ['远程', 'remote'],
    ])
    args.push(alias.get(place.toLowerCase()) ?? place.toLowerCase())
  }
  const collection = params.get('collection')
  if (collection === 'delivery' || collection === 'product') {
    const sample = await db
      .prepare('SELECT id,title,location FROM published_jobs')
      .all<Pick<Job, 'id' | 'title' | 'location'>>()
    where.push('id IN (SELECT value FROM json_each(?))')
    args.push(JSON.stringify(sample.results.filter((j) => inCollection(j, collection)).map((j) => j.id)))
  }
  if (params.has('ids')) {
    where.push('id IN (SELECT value FROM json_each(?))')
    args.push(JSON.stringify(params.get('ids')!.slice(0, 7900).split(',').slice(0, 100)))
  }
  const base = where.join(' AND ')
  const baseArgs = [...args]
  for (const key of ['category', 'workplace', 'type']) {
    const filter = params.get(key)?.slice(0, 180).split(',').filter(Boolean) ?? []
    if (!filter.length) continue
    where.push(key + ' IN (SELECT value FROM json_each(?))')
    args.push(JSON.stringify(filter))
  }
  if (params.get('salary') === 'yes') where.push("salary!=''")
  const cond = where.join(' AND ')
  // Interleave employers, preferring recent listings with explicit AI work and compensation.
  const newest = params.get('sort') === 'newest'
  const sort = newest ? 'posted_at DESC,id' : orderBy()
  const page = Math.max(1, Math.min(500, Math.floor(Number(params.get('page')) || 1)))
  const limit = 15
  const [summary, counts, totals, rows] = await db.batch<
    Job & { n: number; indexed: number; companies: number; checked: string }
  >([
    db.prepare(
      "SELECT count(*) AS [indexed],count(distinct company) companies, max(CASE WHEN source!='direct' THEN updated_at END) checked FROM published_jobs",
    ),
    db
      .prepare(
        'SELECT category,workplace,type,count(*) n FROM published_jobs WHERE ' +
          base +
          ' GROUP BY category,workplace,type',
      )
      .bind(...baseArgs),
    db.prepare('SELECT count(*) n FROM published_jobs WHERE ' + cond).bind(...args),
    db
      .prepare(`SELECT * FROM published_jobs WHERE ${cond} ORDER BY ${sort} LIMIT ? OFFSET ?`)
      .bind(...args, limit, (page - 1) * limit),
  ])
  const facets: Record<string, number> = {}
  for (const item of counts.results) {
    for (const key of ['category', 'workplace', 'type'] as const) {
      const val = String(item[key])
      if (val) facets[val] = (facets[val] ?? 0) + Number(item.n)
    }
  }
  const total = Number(totals.results[0].n)
  return {
    jobs: rows.results,
    total,
    page,
    pages: Math.ceil(total / limit),
    facets,
    indexed: Number(summary.results[0].indexed),
    companies: Number(summary.results[0].companies),
    checked: String(summary.results[0].checked || ''),
  }
}

export function getJob(db: D1Database, id: string) {
  return db.prepare('SELECT * FROM published_jobs WHERE id=?').bind(id).first<Job>()
}
