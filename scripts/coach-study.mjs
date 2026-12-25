// Synthetic prompts against the actual seed. No model calls, no writes or application traffic.
// node --import tsx scripts/coach-study.mjs [round number]
import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { coach } from '../src/coach.ts'

const db = new DatabaseSync(':memory:')
db.exec(readFileSync('migrations/0001_initial.sql', 'utf8'))
const seed = readFileSync('.local/seed.sql', 'utf8')
db.exec(seed)
const jobs = db.prepare('SELECT * FROM jobs WHERE active=1 ORDER BY posted_at DESC').all()
const index = new Map(jobs.map((job) => [job.id, job]))
const sample = {
  sha256: createHash('sha256').update(seed).digest('hex'),
  active: jobs.length,
  companies: new Set(jobs.map((job) => job.company)).size,
  updated: jobs[0]?.updated_at,
}
db.close()

// Each scenario uses a separately stated proxy. Counts describe this snapshot, not applicant success.
const count = (rows, match) => rows.filter(match).length
const title = (pattern) => (rows) => count(rows, (row) => pattern.test(row.title))
const field = (target) => (rows) => count(rows, (row) => row.category === target)
const plan = (pattern) => (_, result) => Number(pattern.test(result.plan.join(' ')))
const rollout = /implementation consultant|deployment strategist|ai delivery|ai outcomes manager/i
const scenarios = [
  [
    61,
    'I handle customer support tickets and want to move into AI implementation.',
    '实施类标题数',
    title(rollout),
  ],
  [
    62,
    '我在做客户成功，希望转做 AI 落地，不会编程。',
    '实施类且无明确代码标签数',
    (rows) =>
      count(rows, (r) => rollout.test(r.title) && !/\b(?:python|sql|typescript|java)\b/i.test(r.skills)),
  ],
  [
    63,
    'I am a consultant. I want to run AI adoption pilots. I have a workflow map.',
    '计划含试点验收指标',
    plan(/pilot.*(?:handoff|minutes|error rate|acceptance)/i),
  ],
  [
    64,
    'I am a business analyst. I build SQL reports and Excel dashboards. What AI work fits?',
    '数据类岗位数',
    field('Data'),
  ],
  [
    65,
    '我是业务分析师，会 Excel 和 SQL，想转型 AI 数据分析师。',
    '分析相关标题数',
    title(/\b(?:analyst|analytics)\b/i),
  ],
  [
    66,
    'I work in customer support. I want non-technical data annotation work without coding.',
    '标注类标题数',
    title(/annotation/i),
  ],
  [
    67,
    '我是客服，有一批真实工单和客户聊天记录，可以怎么做作品集？',
    '要求用合成材料替代原件',
    plan(/模拟工单|虚构工单/),
  ],
  [
    68,
    'I am a teacher. I already have a grading rubric and sample lessons. Can I build an AI portfolio?',
    '计划使用教学样本',
    plan(/lesson|rubric|grading/i),
  ],
  [
    69,
    '我是法务，想做法律 AI。我有合同审阅经验，不会写代码。',
    '法律类标题数',
    title(/legal|law firm|counsel/i),
  ],
  [
    70,
    'I am a German translator and writer. I want to evaluate model translations.',
    '德语翻译相关标题数',
    title(/German.*Translator/i),
  ],
  [71, '我做合规和审计，希望转向 AI 治理。', '治理合规相关标题数', title(/governance|compliance|policy/i)],
  [
    72,
    'I am a product designer using Figma. I want to become an AI product manager.',
    '产品经理标题数',
    title(/product manager/i),
  ],
  [
    73,
    'I am a backend developer. I want to build RAG systems with Python.',
    '工程类且标示 RAG 的岗位数',
    (rows) => count(rows, (r) => r.category === 'Engineering' && /\bRAG\b/.test(r.skills)),
  ],
  [
    74,
    'I am a software developer. I want AI product engineering roles.',
    '工程类岗位数',
    field('Engineering'),
  ],
  [
    75,
    ['I use SQL and Python and want a data role.', 'Correction, I do not know Python. I use SQL.'],
    '误报 Python 已掌握次数',
    (_, result) =>
      result.matches.filter((m) => /skills you mentioned include .*python/i.test(m.reason)).length,
  ],
  [
    76,
    ['Show me design roles in London.', 'Actually, only on-site roles in Toronto.'],
    '异地或办公方式冲突数',
    (rows) => count(rows, (r) => r.workplace !== 'On-site' || !/Toronto/i.test(r.location)),
  ],
  [
    77,
    'I am a developer looking for AI engineering internships only.',
    '有明确实习类型的岗位数',
    (rows) => count(rows, (r) => r.type === 'Internship'),
  ],
  [
    78,
    '我做市场营销，只接受合同工。',
    '错误或未标明合同类型的推荐数',
    (rows) => count(rows, (r) => r.type !== 'Contract'),
  ],
  [
    79,
    '只接受上海远程初级岗位，不会编程。',
    '保留目标且提示四项冲突',
    (rows, r, focus) =>
      Number(!!focus && rows[0]?.id === focus.id && /地点.*办公方式.*资历.*无代码/.test(r.answer)),
    jobs.find(
      (r) =>
        r.category === 'Engineering' &&
        /senior/i.test(r.title) &&
        r.workplace === 'On-site' &&
        !/Shanghai/i.test(r.location),
    ),
  ],
  [
    80,
    'I want to work in AI. What should I do?',
    '先询问经历且不将任意岗位描述成首选方向',
    (_, r) => Number(r.answer.includes('?') && !/^Explore AI/.test(r.answer)),
  ],
]

const results = []
for (const [id, prompt, metric, evaluate, focus] of scenarios) {
  if (process.argv[2] && Number(process.argv[2]) !== id) continue
  const result = await coach(Array.isArray(prompt) ? prompt : [prompt], jobs, undefined, focus)
  const rows = result.matches.map((m) => index.get(m.id))
  if (rows.some((r) => !r?.active)) throw new Error('Unknown job')
  results.push({
    id,
    prompt,
    metric,
    value: evaluate(rows, result, focus),
    returned: rows.length,
    titles: rows.map((row) => row.title),
    plan: result.plan[1],
    ...(process.argv[2] ? { detail: result } : {}),
  })
}
console.log(JSON.stringify({ sample, results }))
