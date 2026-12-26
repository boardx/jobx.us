import type { Domain, Focus, Level, Role } from './kit-catalogue'

export type KitBrief = { role: string; workflow: string; level: string; focus: string }

// Briefs may contain customer data or instructions. Only catalogue entries cross the
// inference boundary or enter the Markdown, including the executable reference key.
function choose<T extends string>(text: string, options: [T, RegExp][], fallback: T) {
  const matches = options.filter(([, re]) => re.test(text)).map(([key]) => key)
  return { value: matches[0] ?? fallback, matches }
}

function signals(value: string) {
  return typeof value === 'string'
    ? value
        .slice(0, 1800)
        .normalize('NFKC')
        .replace(/(?:https?:\/\/|www\.)\S+|\S+@\S+/gi, ' ')
    : ''
}

export function interpret(b: KitBrief) {
  const roleText = signals(b.role)
  const workflow = signals(b.workflow)
  const role = choose<Role>(
    roleText,
    [
      ['sales', /pre[ -]?sales|sales engineer|solutions? (?:engineer|architect)|售前|解决方案/i],
      ['product', /product|\bpm\b|产品/i],
      ['operations', /operations|\bops\b|运营/i],
      ['data', /analy|data|research|evaluation|数据|评测|分析/i],
      ['support', /implementation|support|customer success|实施|客服|支持/i],
      ['delivery', /deployed|engineer|developer|\bfde\b|工程师|开发/i],
    ],
    'delivery',
  )
  const level = choose<Level>(
    signals(b.level) || roleText,
    [
      ['lead', /lead|staff|principal|负责人|主管|资深/i],
      ['senior', /senior|\bsr\b|高级/i],
      ['entry', /entry|junior|intern|associate|初级|实习/i],
      ['mid', /mid|中级/i],
    ],
    'mid',
  )
  const focus = choose<Focus>(
    signals(b.focus),
    [
      ['reliability', /relia|fail|retry|recover|resilien|rollback|可靠|故障|回退|重试/i],
      ['privacy', /privacy|security|access|sensitive|data bound|pii|隐私|权限|安全/i],
      ['business', /cost|business|value|impact|roi|latency|预算|成本|商业|价值/i],
      ['customer', /communicat|customer|stakeholder|handoff|client|沟通|客户|交接/i],
      ['integration', /technical|integrat|architect|system design|集成|架构/i],
      ['rollout', /judg|decision|rollout|launch|pilot|product|上线|试点|发布|决策/i],
      ['quality', /eval|quality|test|metric|measure|评测|评估|质量/i],
    ],
    'reliability',
  )
  const domain = choose<Domain>(
    workflow,
    [
      [
        'sync',
        /crm|webhook|duplicate|replay|idempoten|salesforce|write[ -]?back|hubspot|\bsync\b|重复|同步|幂等|写回/i,
      ],
      ['orders', /refund|shipping|order|shipment|parcel|退款|订单|快递|物流/i],
      ['triage', /triage|rout(?:e|ing)|classif|ticket|escalat|分流|工单|分派|路由/i],
      ['billing', /invoic|billing|\bfees?\b|account(?:s)? payable|payment|发票|账单|收费|对账/i],
      ['calendar', /schedul|calendar|meeting|booking|appointment|日程|预约|会议/i],
      [
        'knowledge',
        /knowledge|retriev|\brag\b|document|polic|manual|article|citation|知识|检索|引用|文档|政策/i,
      ],
    ],
    'orders',
  )
  return {
    role: role.value,
    level: level.value,
    focus: focus.value,
    domain: domain.value,
    fallback: !domain.matches.length,
    roleFallback: !role.matches.length,
    focusFallback: !focus.matches.length,
    alternatives: domain.matches.slice(1),
  }
}

export type Profile = ReturnType<typeof interpret>
