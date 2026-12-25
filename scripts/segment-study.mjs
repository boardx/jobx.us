// Read only the public launch seed. No network, persistent database, profiles or contact data.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const entry = j => /\b(?:associate|new grad\w*|early career|junior|jr|entry.level|graduate|intern(?:ship)?|apprentice\w*|residency|fellows?\w*|rotational)\b/i.test(j.title)
const senior = j => /\b(?:sr|senior|principal|staff|director|vp|chief|lead|head|executive director|vice president|distinguished|founding|general manager|manager of|managing director)\b/i.test(j.title)
const unmarked = j => !entry(j) && !senior(j)
const bay = j => /\b(?:san francisco|bay area|palo alto|san jose|mountain view|menlo park|santa clara|redwood city|berkeley|san mateo|sunnyvale)\b/i.test(j.location)
const ny = j => /\b(?:new york|nyc|brooklyn)\b/i.test(j.location)
const london = j => /\blondon\b/i.test(j.location)
const bothMarkets = j => bay(j) || ny(j)
const applied = j => /\b(?:forward[ -]deployed(?: [a-z-]+){0,2} engineer|fde|applied ai (?:architect|engineer)|solutions? (?:architect|engineer)|customer engineer)\b/i.test(j.title)
  && !/\b(?:manager|counsel|legal|scientist|product|marketing|data scientist|program|sales manager)\b/i.test(j.title)
const product = j => /\bproduct manager\b/i.test(j.title)
const candidates = {
  技术交付: applied,
  软件工程: j => /\b(?:software|full.stack|front.end|backend|back.end|frontend) engineer\b/i.test(j.title),
  产品经理: product,
  商务客户: j => /\b(?:customer success|account executive|business development|sales|partnerships?)\b/i.test(j.title)
    && !/\b(?:engineer|architect)\b/i.test(j.title),
  运营项目: j => /\b(?:program manager|operations manager|ai outcomes manager|ai deployment strategist|project manager|delivery lead)\b/i.test(j.title),
  客户成功: j => /\bcustomer success\b/i.test(j.title),
  设计师: j => /\b(?:designers?|ux research|content design)\b/i.test(j.title),
  营销: j => /\bmarketing\b/i.test(j.title),
}
export const isCoreJob = j => bothMarkets(j) && unmarked(j) && applied(j)
export const isProductJob = j => bothMarkets(j) && unmarked(j) && product(j)

const markets = {
  美国: /\b(?:United States|US|USA|California|Texas|san francisco|bay area|nyc|new york|chicago|seattle|los angeles|austin|boston|washington|CA|NY|TX|DC|denver|atlanta|palo alto|mountain view|san diego|san jose|menlo park)\b/i,
  加拿大: /\b(?:canada|ottawa|toronto|vancouver|montreal|ontario|calgary)\b/i,
  欧洲: /\b(?:london|united kingdom|UK|paris|france|germany|spain|netherlands|switzerland|ireland|amsterdam|dublin|berlin|munich|z[uü]rich|europe|european|EU|italy|portugal|madrid|stockholm|poland|serbia|vienna|barcelona|helsinki|warsaw|belgrade|prague|romania|slovakia|austria|milan|sweden|luxembourg|latvia|bulgaria|hungary)\b/i,
  亚太: /\b(?:APAC|Asia|Japan|Tokyo|Korea|Seoul|Singapore|Taiwan|Taipei|China|Shanghai|Beijing|Shenzhen|Hong Kong|Malaysia|India|Bangalore|Bengaluru|Delhi|Mumbai|Sydney|Australia|Melbourne|Auckland|New Zealand)\b/i,
  中国大陆城市或中国: /\b(?:China|Shanghai|Beijing|Shenzhen)\b/i,
  拉美: /\b(?:Brazil|S[aã]o Paulo|Mexico|Argentina|Colombia|Chile|Costa Rica|LATAM)\b/i,
  非洲: /\b(?:Algeria|Algiers|Egypt|Cairo|Nigeria|Lagos|South Africa|Kenya|Nairobi|Tunisia|Tunis|Africa)\b/i,
  中东: /\b(?:UAE|United Arab Emirates|Dubai|Abu Dhabi|Kuwait|Doha|Qatar|Saudi Arabia|Riyadh|Israel|Middle East)\b/i,
}
const businessFamily = j => ['Business','Product','Operations','Marketing','Design'].includes(j.category)
const technicalWords = j => /\b(?:engineer\w*|developer\w*|solutions? architect\w*|technical|ml|infra\w*|software|security)\b/i.test(j.title)
const remote = j => j.workplace === 'Remote'
const unique = (rows, key) => new Set(rows.map(key)).size
const count = (rows, predicate) => rows.filter(predicate).length
const group = (rows, key) => Object.entries(Object.groupBy(rows, key))
  .map(([name, data]) => [name, data.length]).sort((a,b) => b[1]-a[1] || a[0].localeCompare(b[0]))
const summarize = rows => ({
  岗位: rows.length, 雇主: unique(rows, j => j.company), 薪酬: count(rows, j => j.salary),
  远程: count(rows, remote), 技术大类: count(rows, j => !businessFamily(j)),
  业务大类: count(rows, businessFamily), 业务无技术标题: count(rows, j => businessFamily(j) && !technicalWords(j)),
})
const mapRows = (groups, toData) => Object.fromEntries(Object.entries(groups).map(([name, match]) => [name, toData(match)]))

async function main() {
  const { DatabaseSync } = await import('node:sqlite')
  const sql = new DatabaseSync(':memory:', { allowExtension: false })
  const source = readFileSync(new URL('../.local/seed.sql', import.meta.url), 'utf8')
  const schema = readFileSync(new URL('../migrations/0001_initial.sql', import.meta.url), 'utf8')
  // Reject any SQL other than the exact literal values emitted by scripts/seed.ts.
  const insert = 'INSERT OR IGNORE INTO jobs (id,title,company,location,workplace,category,type,salary,description,skills,url,source,posted_at,updated_at,active) VALUES ('
  const lines = source.trim().split(/\r?\n/)
  const values = /^(?:'(?:[^']|'')*',){14}1\);$/
  if (lines.some(line => !line.startsWith(insert) || !values.test(line.slice(insert.length)))) {
    throw new Error('仅支持首发公开职位 SQL 快照，已停止执行。')
  }
  sql.exec(schema)
  sql.exec(source)
  sql.exec('PRAGMA query_only=ON')
  const jobs = sql.prepare("SELECT title,company,location,workplace,category,type,salary,url,source,posted_at,updated_at FROM jobs WHERE active=1 AND source!='direct'").all()
  sql.close()
  if (!jobs.length || jobs.length !== lines.length || jobs.some(j => !/^(ashby|greenhouse|lever):[a-z0-9.-]+$/.test(j.source))) {
    throw new Error('职位快照行数或来源异常。')
  }
  const latest = jobs.reduce((value, j) => value > j.updated_at ? value : j.updated_at, '')
  const age = j => (Date.parse(latest) - Date.parse(j.posted_at)) / 86400000
  const recent = j => age(j) >= 0 && age(j) < 30
  const duration = rows => ({ 三十天内: count(rows, recent), 九十天以上: count(rows, j => age(j) >= 90), 缺日期: count(rows, j => !j.posted_at) })
  const pressure = rows => {
    const orgs = group(rows, j => j.company)
    return { ...summarize(rows), ...duration(rows),
      最大雇主: orgs[0]?.[1] || 0, 除前二: orgs.slice(2).reduce((n, [,k]) => n+k, 0),
      每家最多三条: orgs.reduce((n, [,k]) => n + Math.min(k,3),0),
      每家最多五条: orgs.reduce((n, [,k]) => n + Math.min(k,5),0),
    }
  }
  const neutral = jobs.filter(unmarked)
  const allApplied = neutral.filter(applied)
  const core = jobs.filter(isCoreJob)
  const remoteOnly = jobs.filter(remote)
  const geography = Object.fromEntries(Object.entries(markets).map(([name, re]) => [name, j => re.test(j.location)]))
  const places = { 湾区: bay, 纽约: ny, 伦敦: london, 双城: bothMarkets, 两地皆列: j => bay(j) && ny(j) }
  const areas = {
    医疗生命科学: /\b(?:healthcare|health|life sciences?|medical|clinical|biotech)\b/i,
    金融: /\b(?:finance|financial|fsi|banking|fintech|buyout)\b/i,
    政府及公共部门: /\b(?:gov|govtech|government|public sector|federal)\b/i,
    广告: /\b(?:ads|advertising)\b/i,
    网络安全: /\b(?:cyber|cybersecurity)\b/i,
  }
  const focus = {
    架构师: j => /applied ai architect/i.test(j.title),
    应用工程: j => /applied ai engineer/i.test(j.title),
    部署工程: j => /forward[ -]deployed|\bfde\b/i.test(j.title),
  }
  const stats = {
    快照: { 日期: latest, SHA256: createHash('sha256').update(source).digest('hex'),
      ...summarize(jobs), 不重复网址: unique(jobs,j => j.url), 分来源: group(jobs, j => j.source.split(':')[0]) },
    角色: group(jobs, j => j.category),
    业务含技术标题: count(jobs, j => businessFamily(j) && technicalWords(j)),
    资历: {
      标注资深: count(jobs, senior), 入门宽口径: count(jobs, entry), 交集: count(jobs, j => entry(j) && senior(j)),
      无上述标记: neutral.length, 入门含硕博: count(jobs, j => entry(j) && /\b(?:phd|master|masters|doctoral|doctorate)\b/i.test(j.title)),
      实习类型: count(jobs, j => j.type === 'Internship'), 入门业务类: count(jobs, j => entry(j) && businessFamily(j)),
    },
    世界地区: mapRows(geography, f => summarize(jobs.filter(f))),
    未匹配地区: count(jobs, j => !Object.values(geography).some(f => f(j))),
    工作方式: group(jobs, j => j.workplace),
    远程: { 明确全球: count(remoteOnly, j => /\b(?:anywhere|worldwide|global)\b/i.test(j.location)),
      美国: count(remoteOnly, geography.美国), 中国大陆: count(remoteOnly, geography.中国大陆城市或中国),
      地点含远程但方式非远程: count(jobs, j => !remote(j) && /\bremote\b/i.test(j.location)) },
    语言: { 提及普通话或中文: count(jobs, j => /\b(?:mandarin|chinese)\b/i.test(j.title)),
      标题含汉字: count(jobs, j => /\p{Script=Han}/u.test(j.title)),
      提及语言: count(jobs, j => /\b(?:mandarin|chinese|english|arabic|russian|hindi|french|spanish|german|dutch|japanese|portuguese|korean|portugese)\b/i.test(j.title)) },
    雇主分布: group(jobs, j => j.company),
    城市对照: mapRows(places, f => summarize(jobs.filter(f))),
    角色对照: mapRows(candidates, f => ({ 原始: count(jobs,f), 全球无标记: pressure(neutral.filter(f)), 双城无标记: pressure(neutral.filter(f).filter(bothMarkets)) })),
    交付城市: mapRows(places, f => summarize(allApplied.filter(f))),
    交付双城: {
      职称: mapRows(focus, f => count(core,f)),
      仅匹配解决方案及客户: count(core, j => !Object.values(focus).some(f => f(j))),
      工作方式: group(core, j => j.workplace), 雇主: group(core, j => j.company),
      去城市后不同公司职称: unique(core, j => j.company + '|' + j.title.toLowerCase().replace(/\s*[-,]?\s*(?:new york|nyc|sf|san francisco)$/i,'')),
      近三十天雇主: unique(core.filter(recent), j => j.company),
      披露薪酬雇主: unique(core.filter(j => j.salary), j => j.company),
    },
    行业词: mapRows(areas, re => {
      const filter = j => re.test(j.title)
      return { 全球: count(jobs, filter), 交付双城: count(core,filter), 交付双城雇主: unique(core.filter(filter), j => j.company) }
    }),
    交付双城无行业词: count(core, j => !Object.values(areas).some(re => re.test(j.title))),
    发布时间: duration(jobs),
  }
  console.log(JSON.stringify(stats, null, 2))
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main()
