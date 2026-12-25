import { offers, sourceChannel, categories, employment, workplaces } from './types'
export class Invalid extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message)
  }
}

export async function formData(request: Request): Promise<Record<string, unknown>> {
  const origin = request.headers.get('Origin')
  if (origin && origin !== new URL(request.url).origin) throw new Invalid('Please submit from JobX.', 403)
  if (!request.headers.get('content-type')?.startsWith('application/json'))
    throw new Invalid('Send JSON.', 415)
  if (!request.body) throw new Invalid('Missing form data.')
  const reader = request.body.getReader()
  const decoder = new TextDecoder()
  let bytes = 0,
    raw = ''
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    bytes += value.length
    if (bytes > 18000) {
      await reader.cancel()
      throw new Invalid('Form too long.', 413)
    }
    raw += decoder.decode(value, { stream: true })
  }
  let data: unknown
  try {
    data = JSON.parse(raw + decoder.decode())
  } catch {
    throw new Invalid('Invalid form data.')
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Invalid('Invalid form.')
  return data as Record<string, unknown>
}

export function validateListing(data: Record<string, unknown>) {
  function field(key: string, max: number, min = 1, allowed?: readonly string[]) {
    const raw = data[key] ?? ''
    if (typeof raw !== 'string') throw new Invalid('Invalid ' + key + '.')
    const s = raw.trim().replace(/[\u0000-\u001F\u007f\u202a-\u202e\u2066-\u2069]/g, ' ')
    if (s.length < min || s.length > max || (allowed && !allowed.includes(s)))
      throw new Invalid('Check the ' + key + ' field.')
    return s
  }
  if (data.company_site || data.permission !== 'yes') throw new Invalid('Confirm your permission to publish.')
  const email = field('email', 200).toLowerCase()
  if (!/^[^\s@<>]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)) throw new Invalid('Enter a valid work email.')
  let link: URL
  try {
    link = new URL(field('url', 650))
  } catch {
    throw new Invalid('Enter the full application URL.')
  }
  if (
    link.protocol !== 'https:' ||
    link.username ||
    link.password ||
    link.port ||
    !/^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/i.test(link.hostname) ||
    /\.(?:local|internal|localhost|invalid|example|test)$|^(?:bit\.ly|t\.co|tinyurl\.com|jobx\.us|www\.jobx\.us)$/.test(
      link.hostname,
    )
  )
    throw new Invalid('Use an HTTPS link to the original application page.')
  return {
    email,
    url: link.href,
    plan: field('plan', 10, 1, ['free', 'featured', 'team']),
    company: field('company', 90, 2),
    title: field('title', 130, 3),
    location: field('location', 140, 2),
    workplace: field('workplace', 20, 1, workplaces),
    category: field('category', 20, 1, categories),
    type: field('type', 20, 1, employment),
    salary: field('salary', 65, 0),
    description: field('description', 2500, 60),
    skills: field('skills', 160, 2),
  }
}
export async function submit(db: D1Database, data: Record<string, unknown>) {
  const row = validateListing(data)
  const id = 'direct-' + crypto.randomUUID()
  const now = new Date().toISOString()
  try {
    await db.batch([
      db
        .prepare(
          `INSERT INTO jobs(id,title,company,location,workplace,category,type,salary,description,skills,url,source,posted_at,updated_at,active)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,'direct','',?,0)`,
        )
        .bind(
          id,
          row.title,
          row.company,
          row.location,
          row.workplace,
          row.category,
          row.type,
          row.salary,
          row.description,
          row.skills,
          row.url,
          now,
        ),
      db
        .prepare("INSERT INTO employers(job_id,email,plan,status,submitted_at) VALUES (?,?,?,'pending',?)")
        .bind(id, row.email, row.plan, now),
    ])
  } catch (e) {
    if (String(e).includes('UNIQUE constraint failed'))
      throw new Invalid('This application URL is already in the queue or live.', 409)
    throw e
  }
  return { reference: id, status: 'pending' }
}

export async function withinQuota(db: D1Database, bucket: string, limit: number, seconds: number) {
  const now = Math.floor(Date.now() / 1000)
  const expires = (Math.floor(now / seconds) + 1) * seconds
  const raw = new TextEncoder().encode(bucket + ':' + expires)
  const key = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', raw)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('')
  const result = await db
    .prepare(
      `INSERT INTO quotas(key,expires,hits) VALUES (?,?,1)
    ON CONFLICT(key) DO UPDATE SET hits=hits+1 WHERE hits<? RETURNING hits`,
    )
    .bind(key, expires, limit)
    .first()
  return !!result
}

export async function registerInterest(db: D1Database, data: Record<string, unknown>) {
  function field(key: string, min: number, max: number) {
    const raw = data[key]
    if (typeof raw !== 'string' || raw.trim().length < min || raw.trim().length > max)
      throw new Invalid('Please check the ' + key + ' field.')
    return raw.trim().replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ')
  }
  const email = field('email', 5, 180).toLowerCase()
  const offer = offers.find((o) => o.id === data.offer)
  const timeline = field('timeline', 2, 10)
  if (
    !offer ||
    !['now', 'quarter', 'research'].includes(timeline) ||
    data.consent !== 'yes' ||
    data.company_site ||
    !/^[^\s@<>]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)
  )
    throw new Invalid('Check your email and confirm your request.')
  const id = crypto.randomUUID()
  const created = await db
    .prepare(
      `INSERT INTO pilot_requests(id,organization,email,need,offer,timeline,channel,created_at)
     VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(email,offer,need) DO NOTHING RETURNING id`,
    )
    .bind(
      id,
      field('organization', 2, 90),
      email,
      field('need', 6, 380),
      offer.id,
      timeline,
      sourceChannel(data.channel),
      new Date().toISOString(),
    )
    .first()
  return { offer: offer.id, created: !!created }
}
