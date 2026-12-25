import { translate } from './translate'
import { webURL } from './links'
import { saveTask } from './tasks'
import { cards, defaults, modules, type Request, type Runtime, type Notice, type Workspace } from './model'
import { WorkspaceStore } from './store'

export class WorkspaceController {
  state = defaults()
  readonly revision = { ai: 0, media: 0, stats: 0 }
  runtime: Runtime = { sessions: [], stats: '', files: [], message: '' }
  private writable = false
  private queue = Promise.resolve()
  activity?: Notice
  constructor(
    readonly store: WorkspaceStore,
    readonly publish: () => void,
  ) {}
  async load() {
    try {
      this.state = await this.store.load()
      this.writable = true
    } catch {
      this.runtime.message = '工作台文件无法解锁，已保护原文件。剪贴板仍可使用。'
    }
  }
  edit(change: (next: Workspace) => void | Promise<void>) {
    const task = this.queue.then(async () => {
      if (!this.writable) throw Error('工作台存储不可用')
      const next = structuredClone(this.state)
      await change(next)
      await this.store.save(next)
      // Invalidate in-flight reads before publishing, including restored preferences.
      for (const key of ['ai', 'media', 'stats'] as const) {
        if (this.state.prefs[key] !== next.prefs[key]) this.revision[key]++
      }
      if (this.state.prefs.localTranslation !== next.prefs.localTranslation) this.cancelTranslation()
      if (!next.prefs.ai) {
        this.runtime.sessions = []
        if (this.activity?.source === 'ai') this.activity = undefined
      }
      if (!next.prefs.media) this.runtime.media = undefined
      if (!next.prefs.stats) this.runtime.stats = ''
      if (next.prefs.dnd || next.prefs.muted.includes(this.activity?.source || '')) this.activity = undefined
      this.state = next
      this.runtime.message = ''
      this.publish()
    })
    this.queue = task.catch(() => {})
    return task
  }
  // A slow provider must not be able to put private text back after Clear or Restore.
  private translation?: AbortController
  cancelTranslation() {
    this.translation?.abort()
    this.translation = undefined
  }
  async translate(req: Extract<Request, { op: 'translate' }>, request = fetch) {
    if (req.local !== this.state.prefs.localTranslation) throw Error('服务已变更，请重新确认')
    if (this.translation) throw Error('正在翻译，请稍候')
    const job = new AbortController()
    this.translation = job
    try {
      const result = await translate(
        req.text,
        req.lang,
        (input, init) =>
          request(input, {
            ...init,
            signal: init?.signal ? AbortSignal.any([job.signal, init.signal]) : job.signal,
          }),
        req.local,
      )
      job.signal.throwIfAborted()
      await this.edit((w) => {
        job.signal.throwIfAborted()
        w.translations = [{ original: req.text, result }, ...w.translations].slice(0, 30)
      })
      return result
    } catch (error) {
      if (job.signal.aborted) return ''
      throw error
    } finally {
      if (this.translation === job) this.translation = undefined
    }
  }
  private expiry = 0
  onAlert?: (notice: Notice) => void
  dismiss() {
    if (this.activity) {
      this.activity = undefined
      this.publish()
    }
  }
  alert(items: Notice[]) {
    const prefs = this.state.prefs
    const visible = items.filter((n) => !prefs.dnd && !prefs.muted.includes(n.source))
    if (!visible.length) return
    this.activity =
      visible.length === 1
        ? visible[0]
        : {
            ...visible[0],
            title: visible.length + ' 条新提醒',
            body: visible
              .map((n) => n.title)
              .join(' · ')
              .slice(0, 120),
            target: undefined,
          }
    this.expiry = Date.now() + 8000
    this.publish()
    this.onAlert?.(this.activity)
  }
  async tick(now = Date.now(), hold = false) {
    if (this.activity && hold) this.expiry = Math.max(this.expiry, now + 2500)
    if (this.activity && now >= this.expiry) this.dismiss()
    const due = (w: Workspace) =>
      w.tasks.filter((t) => !t.done && t.remind && t.remind <= now && t.fired !== t.remind)
    if (!due(this.state).length && !(this.state.timer.end && this.state.timer.end <= now)) return
    const batch: Notice[] = []
    await this.edit((w) => {
      for (const t of due(w)) {
        t.fired = t.remind
        batch.push({
          id: t.id + '-' + t.remind,
          source: 'tasks',
          title: t.title,
          body: t.due ? '截止于 ' + new Date(t.due).toLocaleString('zh-CN') : '待办提醒',
          priority: t.priority,
          time: now,
          read: false,
          target: t.id,
        })
      }
      if (w.timer.end && w.timer.end <= now) {
        batch.push({
          id: 'timer-' + w.timer.end,
          source: 'timer',
          title: w.timer.label + '结束',
          body: '计时已完成',
          priority: 'normal',
          time: now,
          read: false,
        })
        w.timer.end = 0
        w.timer.remaining = w.timer.duration
      }
      w.inbox = [...batch, ...w.inbox.filter((n) => !batch.some((b) => b.id === n.id))].slice(0, 300)
    })
    this.alert(batch)
  }
  async handle(req: Request): Promise<string> {
    if (req.op === 'dismiss') {
      this.dismiss()
      return ''
    }
    if (req.op === 'translate') return this.translate(req)
    if (req.op === 'clearTranslations') {
      this.cancelTranslation()
      await this.edit((w) => {
        w.translations = []
      })
      return ''
    }
    if (req.op === 'prefs') {
      await this.edit((w) => {
        for (const [key, value] of Object.entries(req.patch)) {
          if (!Object.hasOwn(w.prefs, key) || typeof value !== typeof w.prefs[key as keyof typeof w.prefs])
            throw Error()
          if (
            Array.isArray(w.prefs[key as keyof typeof w.prefs]) &&
            (!Array.isArray(value) || value.some((v) => typeof v !== 'string'))
          )
            throw Error()
        }
        const prefs = { ...w.prefs, ...req.patch }
        const invalid = (values: string[], allowed: readonly string[]) =>
          values.length !== new Set(values).size || values.some((v) => !allowed.includes(v))
        if (
          !['dark', 'light', 'system'].includes(prefs.theme) ||
          !['5 小时', '每周'].includes(prefs.quotaWindow) ||
          !modules.includes(prefs.start) ||
          !['primary', 'cursor'].includes(prefs.screen) ||
          invalid(prefs.cards, cards) ||
          invalid(prefs.large, cards) ||
          invalid(prefs.hidden, modules) ||
          invalid(prefs.muted, ['ai', 'tasks', 'timer', 'system']) ||
          modules.some((k) => !prefs.order.includes(k)) ||
          prefs.order.length !== modules.length ||
          prefs.hidden.includes('settings') ||
          prefs.hidden.includes('home')
        )
          throw Error('设置项无效或重复')
        if (prefs.hidden.includes(prefs.start)) prefs.start = 'home'
        w.prefs = prefs
      })
      return ''
    }
    let result = ''
    await this.edit((w) => {
      const now = Date.now()
      switch (req.op) {
        case 'timer': {
          const timer = w.timer
          if (req.seconds != null) {
            if (!Number.isInteger(req.seconds) || req.seconds < 1 || req.seconds > 86400)
              throw Error('计时范围为 1 秒至 24 小时')
            timer.duration = timer.remaining = req.seconds
            timer.label = req.label || '计时'
            timer.end = 0
          }
          if (req.action === 'start' && !timer.end) timer.end = now + timer.remaining * 1000
          if (req.action === 'pause' && timer.end) {
            timer.remaining = Math.max(1, Math.ceil((timer.end - now) / 1000))
            timer.end = 0
          }
          if (req.action === 'reset') {
            timer.remaining = timer.duration
            timer.end = 0
          }
          break
        }
        case 'link': {
          const l = req.link,
            prev = w.links.find((v) => v.id === l.id)
          if (!l.id || !l.title.trim() || l.title.length > 160 || l.icon.length > 12 || l.group.length > 80)
            throw Error('请检查快捷方式信息')
          const item = prev?.local
            ? { ...l, url: prev.url, local: true }
            : { ...l, url: webURL(l.url), local: false }
          if (prev) Object.assign(prev, item)
          else w.links.push(item)
          break
        }
        case 'deleteLink':
          w.links = w.links.filter((v) => v.id !== req.id)
          break
        case 'sortLinks': {
          if (req.ids.length !== w.links.length || w.links.some((l) => !req.ids.includes(l.id)))
            throw Error('请刷新列表')
          w.links.sort((a, b) => req.ids.indexOf(a.id) - req.ids.indexOf(b.id))
          break
        }
        case 'note': {
          const n = req.note
          if (!n.id || n.body.length > 300000 || n.title.length > 256 || n.group.length > 80)
            throw Error('笔记超出长度限制')
          w.notes = [{ ...n, updated: now }, ...w.notes.filter((k) => k.id !== n.id)]
          break
        }
        case 'deleteNote':
          w.notes = w.notes.filter((k) => k.id !== req.id)
          break
        case 'read':
          w.inbox.forEach((n) => {
            if (n.id === req.id) n.read = true
          })
          break
        case 'allRead':
          w.inbox.forEach((n) => (n.read = true))
          break
        case 'removeNotice':
          w.inbox = w.inbox.filter((n) => n.id !== req.id)
          break
        case 'clearInbox':
          w.inbox = []
          break
        case 'task':
          result = saveTask(w, req.task, now)
          if (req.task.id) {
            for (const notice of w.inbox) {
              if (notice.source !== 'tasks' || notice.target !== result) continue
              notice.read = true
            }
          }
          break
        case 'deleteTask':
          w.tasks = w.tasks.filter((t) => t.id !== req.id)
          w.inbox = w.inbox.filter((n) => n.source !== 'tasks' || n.target !== req.id)
          break
        case 'done':
        case 'snooze': {
          const task = w.tasks.find((t) => t.id === req.id)
          if (!task) throw Error('待办已删除')
          if (req.op === 'done') {
            const completed = req.completed ?? !task.done
            if (completed === !!task.done) break
            task.done = completed ? now : 0
          } else if (req.op === 'snooze') {
            if (task.done || ![5, 10, 60].includes(req.minutes)) throw Error('无法推迟提醒')
            task.remind = now + req.minutes * 60000
            delete task.reminderOffset
            task.fired = 0
          }
          task.updated = now
          w.inbox.forEach((n) => {
            if (n.target === task.id) n.read = true
          })
          break
        }
        default:
          throw Error('操作不可用')
      }
    })
    if (
      (req.op === 'task' && !!req.task.id && req.task.id === this.activity?.target) ||
      req.op === 'clearInbox' ||
      req.op === 'allRead' ||
      ('id' in req && (req.id === this.activity?.id || req.id === this.activity?.target))
    )
      this.dismiss()
    return result
  }
  async stop() {
    this.cancelTranslation()
    await this.queue
  }
}
