import type { Job } from './types'

// Only public postings on explicitly selected boards. Never follow links in a feed.
// https://developers.ashbyhq.com/docs/public-job-posting-api
// https://docs.greenhouse.io/job-board.html
// https://github.com/lever/postings-api
type Provider = 'ashby' | 'greenhouse' | 'lever'
type Board = { provider: Provider; slug: string; company: string; careers?: string }
type Fetcher = (url: string, init: RequestInit) => Promise<Response>

const boards: Board[] = [
  { provider: 'ashby', slug: 'openai', company: 'OpenAI' },
  { provider: 'ashby', slug: 'cohere', company: 'Cohere' },
  { provider: 'ashby', slug: 'elevenlabs', company: 'ElevenLabs' },
  { provider: 'ashby', slug: 'perplexity', company: 'Perplexity' },
  { provider: 'ashby', slug: 'deepgram', company: 'Deepgram' },
  { provider: 'ashby', slug: 'harvey', company: 'Harvey' },
  { provider: 'ashby', slug: 'mercor', company: 'Mercor' },
  { provider: 'ashby', slug: 'synthesia', company: 'Synthesia' },
  { provider: 'ashby', slug: 'mistral.ai', company: 'Mistral AI' },
  { provider: 'ashby', slug: 'artificialanalysis', company: 'Artificial Analysis' },
  { provider: 'ashby', slug: 'black-forest-labs', company: 'Black Forest Labs' },
  { provider: 'ashby', slug: 'liquid-ai', company: 'Liquid AI' },
  { provider: 'ashby', slug: 'meshy', company: 'Meshy' },
  { provider: 'greenhouse', slug: 'anthropic', company: 'Anthropic' },
  { provider: 'greenhouse', slug: 'scaleai', company: 'Scale AI' },
  { provider: 'greenhouse', slug: 'cloudflare', company: 'Cloudflare' },
  { provider: 'greenhouse', slug: 'gitlab', company: 'GitLab' },
  { provider: 'greenhouse', slug: 'xpengmotors', company: 'XPENG' },
  { provider: 'greenhouse', slug: 'appier', company: 'Appier' },
  { provider: 'greenhouse', slug: 'aift', company: 'AIFT' },
  { provider: 'greenhouse', slug: 'stripe', company: 'Stripe', careers: 'https://stripe.com/jobs/search' },
  {
    provider: 'greenhouse',
    slug: 'databricks',
    company: 'Databricks',
    careers: 'https://databricks.com/company/careers/open-positions/job',
  },
  {
    provider: 'greenhouse',
    slug: 'duolingo',
    company: 'Duolingo',
    careers: 'https://careers.duolingo.com/jobs/',
  },
  { provider: 'lever', slug: 'Yassir', company: 'Yassir' },
]

function endpoint({ provider, slug }: Board) {
  if (provider === 'ashby')
    return `https://api.ashbyhq.com/posting-api/job-board/${slug}?includeCompensation=true`
  if (provider === 'lever') return `https://api.lever.co/v0/postings/${slug}?mode=json`
  return `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs`
}

function sourceOf(board: Board) {
  return board.provider + ':' + board.slug.toLowerCase()
}

function listingURL({ provider, slug, careers }: Board, raw: string, id: string) {
  // Match the complete board and listing ID. Drop tracking and redirect parameters.
  const link = new URL(raw)
  const path = link.origin + link.pathname
  if (link.username || link.password || !/^[a-z0-9-]{1,80}$/i.test(id)) return ''
  if (provider === 'greenhouse') {
    if (!/^\d+$/.test(id)) return ''
    if (careers) {
      const expected = careers.endsWith('/') ? careers + id : careers
      return path === expected && link.searchParams.get('gh_jid') === id ? expected + '?gh_jid=' + id : ''
    }
    return ['https://job-boards.greenhouse.io', 'https://boards.greenhouse.io'].includes(link.origin) &&
      link.pathname === `/${slug}/jobs/${id}`
      ? path
      : ''
  }
  const origin = provider === 'ashby' ? 'https://jobs.ashbyhq.com' : 'https://jobs.lever.co'
  return link.origin === origin && link.pathname.toLowerCase() === `/${slug}/${id}`.toLowerCase() ? path : ''
}

// Select AI work by title/team, not by a mention of AI in a company boilerplate.
const core =
  /\b(?:ai|artificial intelligence|genai|agentic|ml|mlops|machine learning|deep learning|llms?|nlp|computer vision|reinforcement learning|robotics|neural networks?|multimodal|generative|inference|model training|model evaluation|language models?|foundation models?|world models?|data annotation|speech recognition|text.to.speech|speech.to.text|chatgpt|claude|codex)\b/i
const lab =
  /\b(?:research(?:ers?)?|data scien(?:ce|tists?)|post.training|pre.training|model(?:s|ing|ling)?|human data|model safety|rl|evals?|alignment|frontier|agents?|forward.deployed|legal engineer(?:ing)?|transcription)\b/i
const bridge =
  /\b(?:product (?:design\w*|manag\w*|marketing|architect|operations|policy)|customer success|solutions? (?:architect|engineer)|partnerships?|technical writers?|user research|ux|content design\w*|creative technologist|developer (?:advocate|relations|education)|safety (?:operations|systems)|policy (?:manager|lead|analyst))\b/i
const unrelated =
  /\b(?:talent (?:pool|community)|general application|expression of interest|recruit(?:er|ing)|executive assistant|security guard|payroll|accountant|facilities)\b/i

function category(title: string): Job['category'] {
  // Prioritize the occupation over context, e.g. "Engineering Manager, AI for Chip Design".
  if (/\b(?:product manager|product management|product lead|vp product)\b/i.test(title)) return 'Product'
  if (
    /\b(?:program manager|program lead|project lead|project manager|technical program management)\b/i.test(
      title,
    )
  )
    return 'Operations'
  if (
    /\b(?:data annotation specialist|data engineer|data scientist|data science|data analyst)\b/i.test(title)
  )
    return 'Data'
  if (
    /\b(?:customer success|account executive|business development|enterprise solutions sales)\b/i.test(title)
  )
    return 'Business'
  if (
    /\b(?:applied scientist|research scientist|research engineer|machine learning scientist|fellows program|foundation models?|world models?)\b/i.test(
      title,
    )
  )
    return 'Research'
  if (
    /\b(?:ai architect\w*|solutions architect|forward.deployed engineer|sdet|robotics technician|tech lead|software engineer\w*|full.stack engineer|ai engineer\w*|(?:analog|hardware|mechanical|chip|molecular) design)\b/i.test(
      title,
    )
  )
    return 'Engineering'
  if (
    /\b(?:marketing|marketer|copywriter|communications|campaigns|seo|brand|social media|developer relations|pmm)\b|マーケティング/i.test(
      title,
    )
  )
    return 'Marketing'
  if (/\b(?:designers?|design|ux|ui|creative|user research|illustrat\w+)\b/i.test(title)) return 'Design'
  if (
    /\b(?:operations|ops|program|project|trust|policy|compliance|counsel|education|governance|support|writer|transcription)\b/i.test(
      title,
    ) &&
    !/annotation|engineer|researcher/i.test(title)
  )
    return 'Operations'
  if (
    /\b(?:sales|business|customer|partnerships?|account|solutions?|commercial|success|advisory|partners?)\b/i.test(
      title,
    )
  )
    return 'Business'
  if (/\bproduct\b/i.test(title) && !/engineer|scientist|analyst/i.test(title)) return 'Product'
  if (
    /\b(?:data (?:scien\w+|engineer\w*|annotat\w*|quality|analyst\w*|label\w*|acquisition)|analysts?|analytics|human data|linguist\w*)\b/i.test(
      title,
    )
  )
    return 'Data'
  if (
    /\b(?:research\w*|scientists?|fellows?|fellowship|alignment|post.training|pre.training|reinforcement learning)\b/i.test(
      title,
    )
  )
    return 'Research'
  if (
    /\b(?:engineer\w*|developers?|technical|architects?|software|infrastructure|systems?|programmer|mlops|inference|ml)\b/i.test(
      title,
    )
  )
    return 'Engineering'
  return 'Operations'
}

const skillTerms: [string, RegExp][] = [
  ['Python', /\bpython\b/i],
  ['SQL', /\bsql\b/i],
  ['PyTorch', /\bpytorch\b/i],
  ['LLMs', /\b(?:llms?|large language models?)\b/i],
  ['RAG', /\b(?:rag|retrieval.augmented)\b/i],
  ['Data annotation', /\b(?:annotation|labeling|labelling)\b/i],
  ['AI agents', /\b(?:agents?|agentic)\b/i],
  ['Machine learning', /\b(?:machine learning|ml)\b/i],
  ['Deep learning', /\bdeep learning\b/i],
  ['NLP', /\b(?:nlp|natural language processing)\b/i],
  ['Computer vision', /\bcomputer vision\b/i],
  ['Reinforcement learning', /\b(?:rlhf|rl|reinforcement learning)\b/i],
  ['Inference', /\binference\b/i],
  ['AI safety', /\b(?:ai safety|model safety|model alignment|safety training)\b/i],
  ['Evaluation', /\b(?:evals?|evaluations?|benchmark\w*)\b/i],
  ['Data science', /\bdata scien(?:ce|tists?)\b/i],
  ['Research', /\bresearch(?:er)?\b/i],
  ['Statistics', /\bstatistic\w*\b/i],
  ['Analytics', /\b(?:analytics|data analysis)\b/i],
  ['Product management', /\bproduct manag\w*\b/i],
  ['UX research', /\b(?:ux|user) research\b/i],
  ['Figma', /\bfigma\b/i],
  ['Prototyping', /\bprototyp\w*\b/i],
  ['Design', /\b(?:designers?|product design|content design|interaction design|ux|ui|figma)\b/i],
  ['Writing', /\b(?:writing|writers?|copywriting)\b/i],
  ['Translation', /\btranslat\w*\b/i],
  ['Teaching', /\b(?:teaching|educators?|instructional design)\b/i],
  ['Marketing', /\bmarketing\b/i],
  ['Sales', /\b(?:sales|account executive)\b/i],
  ['Partnerships', /\bpartnerships?\b/i],
  ['Customer success', /\bcustomer success\b/i],
  ['Project management', /\b(?:project|program) manag\w*\b/i],
  ['Operations', /\boperations\b/i],
  ['Policy', /\bpolicy\b/i],
  ['Security', /\bsecurity\b/i],
  ['Privacy', /\bprivacy\b/i],
  ['Compliance', /\bcompliance\b/i],
  ['JavaScript', /\bjavascript\b/i],
  ['TypeScript', /\btypescript\b/i],
  ['Rust', /\brust\b/i],
  ['Go', /\b(?:golang|Go programming)\b/],
  ['C++', /\bC\+\+/i],
  ['Kubernetes', /\b(?:kubernetes|k8s)\b/i],
  ['AWS', /\baws\b/i],
  ['APIs', /\bapis?\b/i],
  ['Distributed systems', /\bdistributed systems?\b/i],
  ['MLOps', /\bmlops\b/i],
  ['Robotics', /\brobotics\b/i],
  ['Speech recognition', /\b(?:speech recognition|speech.to.text|asr)\b/i],
  ['Model training', /\b(?:training infra\w*|post.training|pre.training|model training)\b/i],
  ['Generative AI', /\b(?:gen ?ai|generative ai)\b/i],
  ['Applied AI', /\bapplied ai\b/i],
  ['AI engineering', /\bai engineer\w*\b/i],
  ['Forward deployment', /\b(?:forward.deployed|fde)\b/i],
  ['Software engineering', /\bsoftware engineer\w*\b/i],
  ['Engineering management', /\bengineering manag\w*\b/i],
  ['Solutions architecture', /\bsolutions? architect\w*\b/i],
  ['Data acquisition', /\bdata acquisition\b/i],
  ['Infrastructure', /\binfrastructure\b/i],
  ['AI automation', /\bai automation\b/i],
  ['Claude', /\bclaude\b/i],
  ['Strategy', /\bstrateg(?:y|ist)\b/i],
  ['Enterprise AI', /\benterprise ai\b/i],
  ['AI transformation', /\bai transformation\b/i],
  ['Search', /\bsearch\b/i],
  ['Developer relations', /\bdeveloper relations\b/i],
  ['Finance', /\bfinanc(?:e|ial)\b/i],
  ['Legal', /\blegal\b/i],
  ['AI security', /\bai security\b/i],
]

function keywords(focus: string, body: string) {
  const found = new Set<string>()
  for (const text of [focus, body.slice(0, 6500)]) {
    for (const [name, match] of skillTerms) {
      if (found.size === 6) break
      if (match.test(text)) found.add(name)
    }
  }
  return [...found].join(', ')
}

type Place = { location?: string; address?: { postalAddress?: { addressCountry?: string } } }
type Pay = {
  compensationType: string
  minValue: number
  maxValue: number
  currencyCode: string
  interval: string
}
type Posting = {
  id: string | number
  title?: string
  text?: string
  team?: string
  department?: string
  location?: string | { name: string }
  address?: Place['address']
  secondaryLocations?: Place[]
  categories?: { location: string; allLocations?: string[]; team?: string; commitment?: string }
  metadata?: { name: string; value: unknown }[]
  internal_job_id?: number | null
  isListed?: boolean
  publishedAt?: string
  first_published?: string
  application_deadline?: string
  descriptionPlain?: string
  jobUrl?: string
  hostedUrl?: string
  absolute_url?: string
  employmentType?: string
  workplaceType?: string
  isRemote?: boolean
  shouldDisplayCompensationOnJobPostings?: boolean
  compensation?: { summaryComponents?: Pay[] }
}

function clean(value: unknown) {
  return typeof value === 'string'
    ? value
        .replace(/[<>\x00-\x1f\x7f]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    : ''
}

function place({ location, address }: Place) {
  const city = clean(location)
  const country = clean(address?.postalAddress?.addressCountry)
  if (!city || !country || city.includes(country) || /\b(?:USA|UK|US|Europe|EMEA|APAC|LATAM)\b/.test(city))
    return city
  return city + ', ' + (country === 'USA' ? 'United States' : country)
}

function locationOf(row: Posting) {
  if (typeof row.location === 'object' && row.location) return clean(row.location.name)
  const options = row.categories?.allLocations?.length
    ? row.categories.allLocations.map(clean)
    : [
        place({ location: clean(row.location) || row.categories?.location, address: row.address }),
        ...(row.secondaryLocations || []).map(place),
      ]
  return [...new Set(options.filter(Boolean))].join(' · ')
}

function workplace(row: Posting, location: string): Job['workplace'] {
  const metadata = row.metadata?.find((entry) => entry.name === 'Location Type')?.value
  const value = clean(row.workplaceType || metadata) || location
  if (/\bhybrid\b/i.test(value)) return 'Hybrid'
  if (/\bon[ -]?site\b/i.test(value)) return 'On-site'
  if (/\bremote\b/i.test(value) || row.isRemote) return 'Remote'
  return 'Unspecified'
}

function salaryOf(row: Posting) {
  if (row.shouldDisplayCompensationOnJobPostings !== true) return ''
  const pay = row.compensation?.summaryComponents?.find((item) => item.compensationType === 'Salary')
  if (
    !pay ||
    !Number.isFinite(pay.minValue) ||
    !Number.isFinite(pay.maxValue) ||
    pay.minValue <= 0 ||
    pay.maxValue < pay.minValue ||
    !/^[A-Z]{3}$/.test(pay.currencyCode)
  )
    return ''
  const interval = pay.interval === '1 YEAR' ? '/yr' : pay.interval === '1 HOUR' ? '/hr' : ''
  if (!interval) return ''
  const amount = (value: number) =>
    (pay.currencyCode === 'USD' ? '$' : pay.currencyCode + ' ') +
    (value >= 10000 && value % 1000 === 0 ? value / 1000 + 'K' : value.toLocaleString('en-US'))
  return amount(pay.minValue) + (pay.minValue === pay.maxValue ? '' : ' – ' + amount(pay.maxValue)) + interval
}

function typeOf(row: Posting) {
  const value = clean(row.employmentType || row.categories?.commitment)
  if (/^full[ -]?time$/i.test(value)) return 'Full-time'
  if (/^part[ -]?time$/i.test(value)) return 'Part-time'
  if (/^contract(?:or)?$/i.test(value)) return 'Contract'
  if (/^intern(?:ship)?$/i.test(value)) return 'Internship'
  if (!value && /\bintern(?:ship)?\b/i.test(clean(row.title))) return 'Internship'
  return value
}

function normalize(board: Board, row: Posting, now: string): Job | null {
  if (board.provider === 'ashby' && row.isListed !== true) return null
  if (
    row.internal_job_id === null ||
    (row.application_deadline && Date.parse(row.application_deadline) <= Date.parse(now))
  )
    return null
  const title = clean(row.title || row.text)
  if (!title || unrelated.test(title)) return null
  const team = clean(row.team || row.categories?.team || row.department).slice(0, 120)
  const body = clean(row.descriptionPlain?.slice(0, 9000))
  const focus = title + ' ' + team
  const aiCompany = board.provider === 'ashby' || board.slug === 'anthropic' || board.slug === 'scaleai'
  if (!core.test(focus) && !(aiCompany && (lab.test(title) || (bridge.test(title) && core.test(body)))))
    return null
  const remoteID = String(row.id ?? '')
  const url = listingURL(board, row.jobUrl || row.absolute_url || row.hostedUrl || '', remoteID)
  if (!url) throw new Error('Invalid job link')
  const location = locationOf(row) || 'Not specified'
  const date = Date.parse(row.publishedAt || row.first_published || '')
  const skills = keywords(focus, body)
  const source = sourceOf(board)
  // Index role facts and topics only. Keep employer prose and applications on the source site.
  const description = [
    team
      ? `${board.company} lists this role on its ${team} team.`
      : `${board.company} is hiring for ${title}.`,
    skills ? `The posting mentions ${skills}.` : '',
    'Check the employer’s listing for responsibilities, eligibility and how to apply.',
  ]
    .filter(Boolean)
    .join(' ')
  return {
    id: source.replace(/[:.]/g, '-') + '-' + remoteID,
    title,
    company: board.company,
    location,
    workplace: workplace(row, location),
    category: category(title),
    type: typeOf(row),
    salary: salaryOf(row),
    description,
    skills,
    url,
    source,
    posted_at: Number.isFinite(date) && date <= Date.parse(now) ? new Date(date).toISOString() : '',
    updated_at: now,
    active: 1,
  }
}

async function readBoard(board: Board, fetcher: Fetcher, now: string) {
  const response = await fetcher(endpoint(board), {
    headers: { Accept: 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(20_000),
  })
  if (!response.ok || !response.body) throw new Error('HTTP ' + response.status)
  // Check decoded bytes too. Transfer sizes can be far smaller than the expanded response.
  let bytes = 0
  const bounded = response.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        bytes += chunk.byteLength
        if (bytes > 22 * 1024 * 1024) throw new Error('Feed too large')
        controller.enqueue(chunk)
      },
    }),
  )
  const payload: Posting[] | { jobs: Posting[]; meta?: { total: number } } = await new Response(
    bounded,
  ).json()
  const records = Array.isArray(payload) ? payload : payload.jobs
  if (
    !Array.isArray(records) ||
    !records.length ||
    records.length > 5000 ||
    (board.provider === 'greenhouse' && !Array.isArray(payload) && payload.meta?.total !== records.length)
  ) {
    throw new Error('Empty or incomplete board')
  }
  const jobs = new Map<string, Job>()
  const ids = new Set<string>()
  for (const record of records) {
    const job = normalize(board, record, now)
    if (!job || ids.has(job.id)) continue
    ids.add(job.id)
    const key = [job.title, job.location, job.workplace, job.type].join('|').toLowerCase()
    const existing = jobs.get(key)
    if (!existing || job.posted_at > existing.posted_at) jobs.set(key, job)
  }
  if (!jobs.size) throw new Error('No matching jobs')
  return [...jobs.values()]
}

async function sync(fetcher: Fetcher, save: (jobs: Job[]) => Promise<number>) {
  const now = new Date().toISOString()
  const result = { updated: 0, expired: 0, sources: 0, failed: [] as string[] }
  // One board at a time to keep even large employers within the Worker memory budget.
  for (const board of boards) {
    try {
      const jobs = await readBoard(board, fetcher, now)
      result.expired += await save(jobs)
      result.updated += jobs.length
      result.sources++
    } catch (error) {
      result.failed.push(sourceOf(board))
      console.warn({ event: 'feed_failure', source: sourceOf(board), reason: String(error).slice(0, 180) })
    }
  }
  return result
}

export async function fetchJobs(fetcher: Fetcher = fetch): Promise<Job[]> {
  const jobs: Job[] = []
  await sync(fetcher, async (rows) => {
    jobs.push(...rows)
    return 0
  })
  if (!jobs.length) throw new Error('No job boards available')
  return jobs
}

const columns: (keyof Job)[] = [
  'id',
  'title',
  'company',
  'location',
  'workplace',
  'category',
  'type',
  'salary',
  'description',
  'skills',
  'url',
  'source',
  'posted_at',
  'updated_at',
  'active',
]
const upsert = `INSERT INTO jobs (${columns.join(',')})
  SELECT ${columns.map((key) => "json_extract(value, '$." + key + "')").join(',')} FROM json_each(?) WHERE true
  ON CONFLICT(id) DO UPDATE SET ${columns
    .slice(1)
    .map((key) => key + '=excluded.' + key)
    .join(',')}
  WHERE jobs.source=excluded.source AND jobs.updated_at <= excluded.updated_at`

// Keep the transactional D1 subset small enough for an offline SQLite test double.
type WriteResult = { meta: { changes: number } }
type FeedStorage<S> = {
  prepare(sql: string): { bind(...values: string[]): S }
  batch(statements: S[]): Promise<WriteResult[]>
}

export async function refreshJobs<S extends { run(): Promise<WriteResult> }>(
  db: FeedStorage<S>,
  fetcher: Fetcher = fetch,
) {
  const result = await sync(fetcher, async (jobs) => {
    // D1 batches are transactional. A failed batch must not close previously indexed roles.
    const statements: S[] = []
    for (let start = 0; start < jobs.length; start += 50) {
      statements.push(db.prepare(upsert).bind(JSON.stringify(jobs.slice(start, start + 50))))
    }
    statements.push(
      db
        .prepare('UPDATE jobs SET active=0 WHERE active=1 AND source=? AND updated_at<?')
        .bind(jobs[0].source, jobs[0].updated_at),
    )
    const changes = await db.batch(statements)
    return changes[changes.length - 1].meta.changes
  })
  // A prolonged outage must not leave unverified postings online indefinitely.
  const cutoff = new Date(Date.now() - 7 * 86400000).toISOString()
  const stale = await db
    .prepare(
      `UPDATE jobs SET active=0 WHERE active=1 AND updated_at<?
    AND source IN (SELECT value FROM json_each(?))`,
    )
    .bind(cutoff, JSON.stringify(boards.map(sourceOf)))
    .run()
  result.expired += stale.meta.changes
  return result
}
