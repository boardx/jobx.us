import {
  createElement,
  Search,
  MapPin,
  ArrowUpRight,
  ArrowRight,
  ArrowLeft,
  Bookmark,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Check,
  X,
  Plus,
  SlidersHorizontal,
  BriefcaseBusiness,
  Building2,
  Globe2,
  Shapes,
  Sparkles,
  Menu,
  Send,
  Flag,
  Copy,
  CircleCheck,
  Clock3,
  Banknote,
  LayoutGrid,
  List,
  CheckCheck,
  Compass,
  WandSparkles,
  ChartNoAxesCombined,
  PenTool,
  CodeXml,
  FlaskConical,
  Layers,
  Megaphone,
  Handshake,
  Headphones,
  GraduationCap,
  RotateCcw,
  ExternalLink,
  MessagesSquare,
  LoaderCircle,
  Info,
  type IconNode,
} from 'lucide'
import { escapeHtml as e, type Job } from '../src/types'
export { e }
const icons = {
  Search,
  MapPin,
  ArrowUpRight,
  ArrowRight,
  ArrowLeft,
  Bookmark,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Check,
  X,
  Plus,
  SlidersHorizontal,
  BriefcaseBusiness,
  Building2,
  Globe2,
  Shapes,
  Sparkles,
  Menu,
  Send,
  Flag,
  Copy,
  CircleCheck,
  Clock3,
  Banknote,
  LayoutGrid,
  List,
  CheckCheck,
  Compass,
  WandSparkles,
  ChartNoAxesCombined,
  PenTool,
  CodeXml,
  FlaskConical,
  Layers,
  Megaphone,
  Handshake,
  Headphones,
  GraduationCap,
  RotateCcw,
  ExternalLink,
  MessagesSquare,
  LoaderCircle,
  Info,
}
export type Icon = keyof typeof icons
const cache = new Map<string, string>()
export function icon(name: Icon, size = 18) {
  const id = name + size
  if (!cache.has(id))
    cache.set(
      id,
      createElement(icons[name] as IconNode, {
        width: size,
        height: size,
        'aria-hidden': 'true',
        'stroke-width': 1.85,
      }).outerHTML,
    )
  return cache.get(id)!
}
export const get = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!
export const modal = get<HTMLDialogElement>('#modal')
export const app = get('#app')
let timer = 0
export function flash(text: string) {
  const el = get('#toast')
  el.textContent = text
  el.classList.add('show')
  clearTimeout(timer)
  timer = window.setTimeout(() => el.classList.remove('show'), 2600)
}
export function num(n: number) {
  return n.toLocaleString('en-US')
}
export function date(iso: string) {
  return iso
    ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    : ''
}
export function ago(iso: string) {
  if (!iso) return ''
  const min = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60000))
  if (min < 2) return 'just now'
  if (min < 60) return min + 'm ago'
  if (min < 1440) return Math.floor(min / 60) + 'h ago'
  if (min < 43200) return Math.floor(min / 1440) + 'd ago'
  return date(iso)
}
export function mark(job: Job) {
  const key = job.company.toLowerCase().replace(/[^a-z]/g, '')
  return job.source === 'direct'
    ? `<span class="mark monogram">${e(job.company.substring(0, 1))}</span>`
    : `<img class="mark" src="/marks/${key}.png" alt="" width="50" height="50">`
}
export async function request<T>(endpoint: string, data?: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch(
    endpoint,
    data
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
          signal,
        }
      : { signal },
  )
  const value = await res.json()
  if (!res.ok) throw Error(value.error || 'Something went wrong.')
  return value
}
export function showDialog(body: string, kind = '') {
  modal.className = kind
  modal.innerHTML =
    `<button class="icon-btn close" data-close aria-label="Close">${icon('X', 21)}</button>` + body
  if (!modal.open) modal.showModal()
  modal.scrollTop = 0
}
export function empty(title: string, description: string, action: string) {
  return `<section class="empty"><div class="halo">${icon('Compass', 28)}</div><h2>${title}</h2><p>${description}</p>${action}</section>`
}
