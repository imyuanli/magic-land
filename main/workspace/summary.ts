import type { Runtime, Workspace, Task, Priority } from './model'

export const rank = { high: 3, normal: 2, low: 1 }
export const dueSoon = 15 * 60_000
export function taskOrder(now: number) {
  const urgency = (due: number) => (!due ? 0 : due <= now ? 2 : due - now <= dueSoon ? 1 : 0)
  return (a: Task, b: Task) =>
    b.done - a.done ||
    urgency(b.due) - urgency(a.due) ||
    rank[b.priority] - rank[a.priority] ||
    (a.due || Infinity) - (b.due || Infinity)
}
export function quotaText(remaining: number) {
  return remaining > 0 && remaining < 0.1 ? '<0.1%' : Number(remaining.toFixed(1)) + '%'
}
export function relevant(task: Task, now: number) {
  return (
    !task.done &&
    (!task.due || task.due <= now || new Date(task.due).toDateString() === new Date(now).toDateString())
  )
}
export function overview(work: Workspace, runtime: Runtime, now = Date.now()) {
  const today = new Date(now).toDateString()
  let pending = 0,
    doneToday = 0,
    overdue = 0,
    nextDue = 0
  let priority: Priority = 'low'
  for (const task of work.tasks) {
    if (task.done) {
      if (new Date(task.done).toDateString() === today) doneToday++
      continue
    }
    if (relevant(task, now)) {
      pending++
      if (rank[task.priority ?? 'normal'] > rank[priority]) priority = task.priority ?? 'normal'
    }
    if (!task.due) continue
    if (task.due <= now) overdue++
    else if (!nextDue || task.due < nextDue) nextDue = task.due
  }
  const { ai, compactAI, compactTasks, quotaWindow } = work.prefs
  const sessions = ai ? runtime.sessions : []
  // Select the freshest sample for the requested window. Another session may
  // report only a weekly rate even while the five-hour sample is still valid.
  const quota = sessions
    .filter((v) => v.agent === 'Codex')
    .sort((a, b) => b.time - a.time)
    .flatMap((v) => v.limits ?? [])
    .find(
      (l) =>
        l.label === quotaWindow &&
        Number.isFinite(l.reset) &&
        Number.isFinite(l.used) &&
        l.used >= 0 &&
        l.used <= 100 &&
        l.reset > now,
    )
  return {
    pending,
    doneToday,
    overdue,
    nextDue,
    priority,
    compactAI,
    compactTasks,
    quota: quota && { remaining: 100 - quota.used, reset: quota.reset, label: quota.label },
    day: today,
    running: sessions.filter((v) => v.status === '运行中').length,
    unread: work.inbox.filter((n) => !n.read).length,
    noteCount: work.notes.length,
    timerEnd: work.timer.end,
  }
}
export type Overview = ReturnType<typeof overview>
export type Indicator = {
  kind: 'overdue' | 'due' | 'timer' | 'ai' | 'tasks' | 'inbox' | 'done' | 'date' | 'copied' | 'warning'
  text: string
  label: string
  tone?: Priority | 'danger'
  running?: boolean
  remaining?: number
}
const count = (value: number) => (value > 99 ? '99+' : String(value))
const padded = (value: number) => String(value).padStart(2, '0')
export function indicators(s: Overview, now: number, copied = false, warning = false) {
  let left: Indicator | undefined
  let right: Indicator | undefined
  const minutes = Math.ceil((s.nextDue - now) / 60000)
  if (s.compactTasks) {
    if (s.overdue)
      left = {
        kind: 'overdue',
        text: count(s.pending),
        label: s.pending + ' 项待办，' + s.overdue + ' 项逾期',
        tone: 'danger',
      }
    else if (minutes > 0 && s.nextDue - now <= dueSoon)
      left = { kind: 'due', text: minutes + '分', label: minutes + ' 分钟后到期', tone: 'high' }
    else if (s.pending)
      left = { kind: 'tasks', text: count(s.pending), label: s.pending + ' 项待办', tone: s.priority }
    else if (s.doneToday)
      left = { kind: 'done', text: count(s.doneToday), label: '今天已完成 ' + s.doneToday + ' 项' }
  }
  const quota = s.quota && s.quota.reset > now ? s.quota : undefined
  if (s.compactAI && (s.running || quota)) {
    const n = quota?.remaining
    right = {
      kind: 'ai',
      running: !!s.running,
      remaining: n,
      text: n === 0 ? '0%' : s.running || n == null ? count(s.running) : n < 1 ? '<1%' : Math.floor(n) + '%',
      label:
        s.running +
        ' 个 AI 任务运行中' +
        (quota ? '，Codex ' + quota.label + '剩余 ' + quotaText(quota.remaining) : ''),
      tone: n !== undefined && n < 10 ? 'danger' : n !== undefined && n < 20 ? 'high' : undefined,
    }
  }
  if (s.timerEnd > now) {
    const seconds = Math.ceil((s.timerEnd - now) / 1000)
    const text =
      seconds >= 6000
        ? Math.floor(seconds / 3600) + 'h' + padded(Math.floor(seconds / 60) % 60)
        : padded(Math.floor(seconds / 60)) + ':' + padded(seconds % 60)
    const timer: Indicator = { kind: 'timer', text, label: '倒计时 ' + text }
    if (right && !['overdue', 'due'].includes(left?.kind ?? '')) left = timer
    else right = timer
  }
  if (!right && s.unread) right = { kind: 'inbox', text: count(s.unread), label: s.unread + ' 条未读' }
  if (!right) {
    const d = new Date(now)
    const text = d.getMonth() + 1 + '/' + d.getDate()
    right = { kind: 'date', text, label: '今天 ' + text }
  }
  if (warning) right = { kind: 'warning', text: '!', label: '剪贴板提醒', tone: 'danger' }
  else if (copied && !s.running && !s.overdue && !quota && !s.timerEnd)
    right = { kind: 'copied', text: '已复制', label: '已复制' }
  return { left, right }
}
