import { homedir } from 'node:os'
import { basename, join } from 'node:path'
import { open, readdir, stat } from 'node:fs/promises'
import type { Session } from './model'
import type { WorkspaceController } from './controller'

function count(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

export function metadata(lines: string, agent: string, id: string, time: number): Session | undefined {
  const session: Session = { agent, id, time, start: 0, status: '近期活动', project: '' }
  let found = false
  let lastActivity = time
  for (const line of lines.split('\n')) {
    if (!line.startsWith('{')) continue
    try {
      const event = JSON.parse(line)
      const p = event.payload
      const ts = Date.parse(event.timestamp) || time
      if (agent === 'Codex') {
        if (event.type === 'session_meta' || event.type === 'turn_context') {
          if (typeof p?.cwd === 'string') session.project = basename(p.cwd)
          continue
        }
        if (event.type !== 'event_msg' || !p) continue
        if (p.type === 'task_started') {
          session.start = ts
          session.status = '运行中'
        } else if (p.type === 'task_complete') session.status = '已完成'
        else if (p.type === 'turn_aborted') session.status = '已中断'
        else if (p.type === 'token_count') {
          const info = p.info
          const used = info?.last_token_usage?.total_tokens
          if (info) {
            const size = info.model_context_window
            session.context =
              count(used) && count(size) && size > 0 && used <= size ? (100 * used) / size : undefined
          }
          const total = info?.total_token_usage?.total_tokens
          if (count(total)) session.tokens = total
          const r = p.rate_limits
          if (r) {
            session.limits = [r.primary, r.secondary]
              .filter((l) => Number.isFinite(l?.used_percent) && l.used_percent >= 0 && l.used_percent <= 100)
              .map((l) => ({
                label:
                  l.window_minutes === 10080
                    ? '每周'
                    : l.window_minutes === 300
                      ? '5 小时'
                      : count(l.window_minutes) && l.window_minutes
                        ? l.window_minutes + ' 分钟'
                        : '额度',
                used: l.used_percent,
                reset: count(l.resets_at) && l.resets_at <= 8640000000000 ? l.resets_at * 1000 : 0,
              }))
            const balance = r.credits?.balance
            session.balance =
              balance != null && /^\d+(\.\d+)?$/.test(String(balance)) ? String(balance) : undefined
          }
        } else continue
      } else {
        if (!['assistant', 'user', 'progress'].includes(event.type)) continue
        if (typeof event.cwd === 'string') session.project = basename(event.cwd)
        // Background tool progress may arrive after the assistant's end_turn.
        if (event.type === 'progress' && session.status !== '运行中') continue
        if (event.type === 'user' && session.status !== '运行中') session.start = ts
        const reason = event.message?.stop_reason
        if (reason === 'end_turn' || reason === 'stop_sequence') session.status = '已完成'
        else if (reason === 'max_tokens' || reason === 'refusal') session.status = '已中断'
        else session.status = '运行中'
        const u = event.message?.usage
        if (u) {
          const values = [
            u.input_tokens,
            u.output_tokens ?? 0,
            u.cache_read_input_tokens ?? 0,
            u.cache_creation_input_tokens ?? 0,
          ]
          const total = values.every(count) ? values.reduce((a, b) => a + b, 0) : undefined
          session.tokens = count(total) ? total : undefined
        }
      }
      lastActivity = ts
      found = true
    } catch {
      /* Partial last line or unsupported version. */
    }
  }
  session.time = lastActivity
  if (session.status === '运行中' && Date.now() - lastActivity > 600000) session.status = '状态未知'
  return found ? session : undefined
}

async function entries(dir: string) {
  return readdir(dir, { withFileTypes: true }).catch(() => [])
}
async function scan(active: () => boolean) {
  const root = join(homedir(), '.claude', 'projects')
  const dirs = (await entries(root))
    .filter((d) => d.isDirectory())
    .map((d) => ({ dir: join(root, d.name), agent: 'Claude Code' }))
  for (let days = 0; days < 3; days++) {
    const dt = new Date()
    dt.setDate(dt.getDate() - days)
    dirs.push({
      dir: join(
        process.env.CODEX_HOME || join(homedir(), '.codex'),
        'sessions',
        String(dt.getFullYear()),
        String(dt.getMonth() + 1).padStart(2, '0'),
        String(dt.getDate()).padStart(2, '0'),
      ),
      agent: 'Codex',
    })
  }
  const files = []
  for (const { dir, agent } of dirs) {
    if (!active()) return []
    for (const d of await entries(dir)) {
      if (!active()) return []
      if (!d.isFile() || !d.name.endsWith('.jsonl')) continue
      const path = join(dir, d.name),
        st = await stat(path).catch(() => null)
      if (st && Date.now() - st.mtimeMs < 72 * 3600000)
        files.push({ path, agent, time: st.mtimeMs, size: st.size })
    }
  }
  const result: Session[] = []
  for (const f of files.sort((a, b) => b.time - a.time).slice(0, 12)) {
    if (!active()) return []
    const file = await open(f.path, 'r').catch(() => null)
    if (!file) continue
    try {
      const buffer = Buffer.alloc(Math.min(256 * 1024, f.size))
      const { bytesRead } = await file.read(buffer, 0, buffer.length, f.size - buffer.length)
      const item = metadata(
        buffer.toString('utf8', 0, bytesRead),
        f.agent,
        basename(f.path, '.jsonl'),
        f.time,
      )
      if (!item) continue
      if (active() && !item.project && f.agent === 'Codex' && f.size > buffer.length) {
        // Large sessions often leave the project metadata outside the recent tail.
        const head = Buffer.alloc(16384)
        const { bytesRead: n } = await file.read(head, 0, head.length, 0)
        try {
          const first = JSON.parse(head.toString('utf8', 0, n).split('\n', 1)[0])
          if (first.type === 'session_meta' && typeof first.payload?.cwd === 'string')
            item.project = basename(first.payload.cwd)
        } catch {
          /* The first record may exceed the bounded header read. */
        }
      }
      result.push(item)
    } finally {
      await file.close()
    }
  }
  return result.sort((a, b) => b.time - a.time)
}
export function monitor(c: WorkspaceController, readSessions = scan) {
  let busy = false
  let stopped = false
  async function refresh() {
    const revision = c.revision.ai
    const active = () => !stopped && c.state.prefs.ai && c.revision.ai === revision
    if (busy || !active()) return
    busy = true
    try {
      const sessions = await readSessions(active)
      if (!active()) return
      const before = c.runtime.sessions
      if (c.runtime.message === 'AI 活动读取失败') c.runtime.message = ''
      else if (JSON.stringify(before) === JSON.stringify(sessions)) return
      const notices = sessions
        .filter((v) => v.status === '已完成' && before.some((p) => p.id === v.id && p.status === '运行中'))
        .map((v) => ({
          id: v.id + '-' + v.time,
          title: v.agent + ' 任务完成',
          body: v.project || '会话已结束',
          time: Date.now(),
          read: false,
          priority: 'normal' as const,
          source: 'ai' as const,
          target: v.id,
        }))
      if (notices.length) {
        await c.edit((w) => {
          // A queued preference change can invalidate the scan before this edit starts.
          if (!active() || !w.prefs.ai) throw Error('AI 监控已关闭')
          w.inbox = [...notices, ...w.inbox].slice(0, 300)
        })
        if (!active()) return
        c.alert(notices)
      }
      c.runtime.sessions = sessions
      c.publish()
    } catch {
      if (!active()) return
      c.runtime.sessions = []
      c.runtime.message = 'AI 活动读取失败'
      c.publish()
    } finally {
      busy = false
    }
  }
  const handle = setInterval(refresh, 5000)
  return () => {
    stopped = true
    clearInterval(handle)
  }
}
