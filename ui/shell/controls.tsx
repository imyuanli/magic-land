import {
  House,
  ListChecks,
  ClipboardList,
  Bell,
  Sparkles,
  SquarePen,
  LayoutGrid,
  Languages,
  Music2,
  Settings,
  Pin,
  Maximize,
  Minimize,
  ChevronUp,
  ChevronRight,
  Plus,
  Check,
  Timer,
  Flag,
  CalendarDays,
} from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import type { Snapshot } from '../../main/contracts'
import type { Page, Request } from '../../main/workspace/model'
import { controlSpring } from '../motion/presets'
export const names: Record<Page, string> = {
  home: '概览',
  tasks: '待办',
  clipboard: '剪贴板',
  inbox: '通知',
  ai: 'AI 任务',
  notes: '笔记',
  links: '快捷启动',
  translate: '翻译',
  widgets: '组件',
  settings: '设置',
}
const paths = {
  deadline: Flag,
  calendar: CalendarDays,
  home: House,
  tasks: ListChecks,
  clipboard: ClipboardList,
  inbox: Bell,
  ai: Sparkles,
  notes: SquarePen,
  links: LayoutGrid,
  translate: Languages,
  widgets: Music2,
  settings: Settings,
  pin: Pin,
  wide: Maximize,
  small: Minimize,
  close: ChevronUp,
  more: ChevronRight,
  plus: Plus,
  tick: Check,
  timer: Timer,
}
export function Glyph({ name, size = 17 }: { name: keyof typeof paths; size?: number }) {
  const Icon = paths[name]
  return <Icon size={size} strokeWidth={1.8} aria-hidden />
}
export const go = (page: Page, target?: string) => window.island.command({ type: 'page', page, target })
export function flash(message: string) {
  window.dispatchEvent(new CustomEvent('feedback', { detail: message }))
}
export async function send(action: Request) {
  try {
    return await window.island.request(action)
  } catch (error) {
    flash(String(error).split('Error: ').at(-1)?.slice(0, 85) || '操作失败')
    return null
  }
}
export function Dock({ s, pages }: { s: Snapshot; pages: Page[] }) {
  const reduced = useReducedMotion()
  const items = s.work.prefs.order.filter((k) => pages.includes(k) && !s.work.prefs.hidden.includes(k))
  const selected = items.indexOf(s.page)
  const spring = reduced ? { duration: 0 } : controlSpring
  return (
    <nav
      className="dock"
      aria-label="工作台导航"
      onKeyDown={(e) => {
        if (!['ArrowRight', 'ArrowLeft'].includes(e.key)) return
        e.preventDefault()
        const from = items.indexOf((e.target as HTMLElement).closest('button')?.dataset.page as Page)
        const next =
          items[
            ((from < 0 ? selected : from) + (e.key === 'ArrowRight' ? 1 : -1) + items.length) % items.length
          ]
        void go(next)
        document.querySelector<HTMLButtonElement>('[data-page="' + next + '"]')?.focus()
      }}
    >
      {selected >= 0 && (
        <motion.span
          aria-hidden
          initial={false}
          className="dock-highlight"
          animate={{ x: selected * 29 }}
          transition={spring}
        />
      )}
      {items.map((k) => (
        <motion.button
          initial={false}
          animate={{ width: k === s.page ? 78 : 29 }}
          transition={spring}
          key={k}
          data-page={k}
          title={names[k]}
          aria-label={names[k]}
          aria-pressed={k === s.page}
          onClick={(event) => {
            if (event.detail) event.currentTarget.blur()
            void go(k)
          }}
        >
          <Glyph name={k} size={15} />
          <motion.span
            initial={false}
            aria-hidden
            className="dock-label"
            animate={{ width: k === s.page ? 49 : 0, opacity: k === s.page ? 1 : 0 }}
            transition={spring}
          >
            {names[k]}
          </motion.span>
          {k === 'inbox' && s.overview.unread > 0 && <i />}
        </motion.button>
      ))}
    </nav>
  )
}
export function Header({ s }: { s: Snapshot }) {
  return (
    <header className="workspace-head">
      <h1>{s.page === 'home' ? 'Magicland' : names[s.page]}</h1>
      <div className="actions">
        <button
          aria-pressed={s.pinned}
          title="固定面板"
          aria-label="固定面板"
          onClick={() => window.island.command({ type: 'pin' })}
        >
          <Glyph name="pin" />
        </button>
        <button
          title={s.wide ? '缩小' : '放大'}
          aria-label={s.wide ? '缩小' : '放大'}
          onClick={() => window.island.command({ type: 'wide' })}
        >
          <Glyph name={s.wide ? 'small' : 'wide'} />
        </button>
        <button
          className="collapse"
          aria-label="收起工作台"
          onClick={() => window.island.command({ type: 'close' })}
        >
          <Glyph name="close" />
        </button>
      </div>
    </header>
  )
}
