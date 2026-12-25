import { useEffect, useState } from 'react'
import { ChevronDown, Sparkles } from 'lucide-react'
import type { Snapshot } from '../../main/contracts'
import { quotaText } from '../../main/workspace/summary'
import type { Session } from '../../main/workspace/model'
import { send } from '../shell/controls'
import { SheetCard } from '@/components/shared/controls'
import { Switch } from '@/components/ui/switch'
import { Progress } from '@/components/ui/progress'
import { Badge } from '@/components/ui/badge'
import { Empty, EmptyHeader, EmptyTitle, EmptyDescription, EmptyMedia } from '@/components/ui/empty'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'

const dateTime = (time: number) =>
  new Date(time).toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })

function Meter({ label, value, reset }: { label: string; value?: number; reset?: number }) {
  return (
    <div>
      <div className="spread">
        <small>
          {label}
          {reset ? ' · ' + dateTime(reset) + ' 重置' : ''}
        </small>
        <small className={reset && value != null && value < 10 ? 'late' : undefined}>
          {value == null ? '暂无数据' : reset ? quotaText(value) : value.toFixed(1) + '%'}
        </small>
      </div>
      {value != null && <Progress aria-label={label} className="mt-1 h-1.5" value={value} />}
    </div>
  )
}

function SessionCard({ session, now }: { session: Session; now: number }) {
  const active = session.status === '运行中'
  const seconds = Math.max(0, Math.floor(((active ? now : session.time) - session.start) / 1000))
  const limits = session.limits ?? []
  return (
    <SheetCard className="stack">
      <div className="spread">
        <strong className="truncate" title={session.project}>
          {session.project || session.id.slice(-8)}
        </strong>
        <Badge variant={active ? 'default' : 'outline'}>{session.status}</Badge>
      </div>
      <small>
        更新于 {dateTime(session.time)}
        {session.start > 0 &&
          session.status !== '状态未知' &&
          ' · ' + Math.floor(seconds / 60) + ' 分 ' + (seconds % 60) + ' 秒'}
      </small>
      <div className="spread">
        <small>{session.agent === 'Codex' ? '累计' : '最近一次'} Token</small>
        <strong className="font-mono">{session.tokens?.toLocaleString() ?? '—'}</strong>
        {session.balance != null && <small>余额 {session.balance}</small>}
      </div>
      {session.agent === 'Codex' && <Meter label="上下文使用率" value={session.context} />}
      {limits.map((l, i) => {
        const current = l.reset > now
        const label = l.label === '额度' ? '剩余额度' : l.label + '剩余'
        return current ? (
          <Meter key={i} label={label} reset={l.reset} value={100 - l.used} />
        ) : (
          <div key={i} className="spread">
            <small>{label}</small>
            <small>{l.reset ? '已过期，等待更新' : '缺少重置时间'}</small>
          </div>
        )
      })}
      {!limits.length && <small>此会话未上报额度</small>}
    </SheetCard>
  )
}

export function Agents({ s }: { s: Snapshot }) {
  const enabled = s.work.prefs.ai
  const [now, tick] = useState(Date.now)
  const sessions = enabled ? s.runtime.sessions : []
  const hasLimits = sessions.some((v) => v.limits?.length)
  useEffect(() => {
    if (!enabled || (!hasLimits && !s.overview.running)) return
    tick(Date.now())
    const id = setInterval(() => tick(Date.now()), s.overview.running ? 1000 : 5000)
    return () => clearInterval(id)
  }, [enabled, hasLimits, s.overview.running])
  const score = (v: Session) => (v.id === s.target ? 2 : v.status === '运行中' ? 1 : 0)
  const sorted = [...sessions].sort((a, b) => score(b) - score(a) || b.time - a.time)
  const byAgent = Array.from(new Set(sorted.map((v) => v.agent)))
  return (
    <div className="scroll stack">
      <div className="spread">
        <label htmlFor="monitor-ai">
          <strong>本机 AI 监控</strong>
        </label>
        {enabled && <Badge variant="secondary">{s.overview.running} 运行中</Badge>}
        <Switch
          id="monitor-ai"
          checked={enabled}
          aria-label="本机 AI 监控"
          onCheckedChange={(ai) => send({ op: 'prefs', patch: { ai } })}
        />
      </div>
      {!sessions.length && (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Sparkles />
            </EmptyMedia>
            <EmptyTitle>{enabled ? '暂无近期会话' : 'Codex 与 Claude Code'}</EmptyTitle>
            <EmptyDescription>
              {enabled
                ? '每 5 秒检查一次本机日志。开始任务后，进度与用量将在此显示。'
                : '开启后在本机读取近期会话日志，显示任务状态、用量和可用额度。'}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
      {byAgent.map((agent) => {
        const rows = sorted.filter((v) => v.agent === agent)
        return (
          <Collapsible defaultOpen key={agent}>
            <CollapsibleTrigger className="field w-full py-2 group">
              {agent}
              <small>{rows.length}</small>
              <ChevronDown
                className="ml-auto transition-transform group-data-[state=closed]:-rotate-90"
                size={14}
              />
            </CollapsibleTrigger>
            <CollapsibleContent>
              <div className="card-grid">
                {rows.map((v) => (
                  <SessionCard key={v.id} session={v} now={now} />
                ))}
              </div>
            </CollapsibleContent>
          </Collapsible>
        )
      })}
    </div>
  )
}
