import { Confirm, Segments, SheetCard } from '@/components/shared/controls'
import { Fragment, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Empty, EmptyTitle } from '@/components/ui/empty'
import { X } from 'lucide-react'
import type { Snapshot } from '../../main/contracts'
import type { Notice } from '../../main/workspace/model'
import { send, Glyph } from '../shell/controls'
const sources = { tasks: '待办', ai: 'AI', timer: '计时', system: '系统' }
export function openNotice(n: Notice) {
  if (!n.read) void send({ op: 'read', id: n.id })
  return window.island.command({
    type: 'page',
    page: n.source === 'timer' ? 'widgets' : n.source === 'system' || !n.target ? 'inbox' : n.source,
    target: n.target,
  })
}
export function Banner({ n, compact = false }: { n: Notice; compact?: boolean }) {
  return (
    <div className="notice-bar">
      <Button
        variant="ghost"
        size="sm"
        className="grow left"
        onClick={async () => {
          if (compact) await window.island.command({ type: 'open' })
          if (n.target || n.source === 'timer') await openNotice(n)
          else await window.island.command({ type: 'page', page: 'inbox' })
          void send({ op: 'dismiss' })
        }}
      >
        <Glyph name="inbox" />
        <span className="truncate">{n.title}</span>
      </Button>
      {n.source === 'tasks' && n.target && (
        <Button
          variant="outline"
          size="sm"
          className="chip"
          onClick={() => send({ op: 'snooze', id: n.target!, minutes: 5 })}
        >
          5 分钟后
        </Button>
      )}
      <Button
        variant="ghost"
        size="sm"
        className="quiet"
        aria-label="收起提醒"
        onClick={() => send({ op: 'dismiss' })}
      >
        <X />
      </Button>
    </div>
  )
}
export function Inbox({ s }: { s: Snapshot }) {
  const [filter, set] = useState(''),
    [unread, only] = useState(false)
  const { prefs, inbox, tasks } = s.work
  const [busy, setBusy] = useState(false)
  const byId = new Map(tasks.map((t) => [t.id, t]))
  const matching = inbox.filter((n) => !filter || filter === n.source)
  const unreadCount = matching.filter((n) => !n.read).length
  const list = matching.filter((n) => !unread || !n.read).sort((a, b) => b.time - a.time)
  async function resolve(id: string, minutes?: number) {
    if (busy) return
    setBusy(true)
    await send(minutes ? { op: 'snooze', id, minutes } : { op: 'done', id, completed: true })
    setBusy(false)
  }
  return (
    <div className="scroll stack">
      <div className="spread">
        <Segments
          label="通知来源"
          items={['全部', ...Object.values(sources)]}
          value={sources[filter as Notice['source']] || '全部'}
          onChange={(v) => set(Object.keys(sources).find((k) => sources[k as Notice['source']] === v) ?? '')}
        />
        <Button
          variant="outline"
          size="sm"
          className="chip"
          aria-pressed={unread}
          onClick={() => only(!unread)}
        >
          未读 <Badge variant="secondary">{unreadCount}</Badge>
        </Button>
      </div>
      <div className="spread">
        <Button
          variant="ghost"
          size="sm"
          className="chip"
          aria-pressed={prefs.dnd}
          onClick={() => send({ op: 'prefs', patch: { dnd: !prefs.dnd } })}
        >
          勿扰{prefs.dnd ? '中' : ''}
        </Button>
        <div className="bar">
          <Button
            variant="ghost"
            size="sm"
            className="quiet"
            disabled={!s.overview.unread}
            onClick={() => send({ op: 'allRead' })}
          >
            全部已读
          </Button>
          <Confirm title="清空全部通知？" action="清空" onConfirm={() => send({ op: 'clearInbox' })}>
            <Button variant="ghost" size="sm" disabled={!inbox.length}>
              清空
            </Button>
          </Confirm>
        </div>
      </div>
      {list.map((n, i) => {
        const task = n.source === 'tasks' && n.target ? byId.get(n.target) : undefined
        const current =
          task &&
          !task.done &&
          !!task.fired &&
          task.fired === task.remind &&
          n.id === task.id + '-' + task.fired
        return (
          <Fragment key={n.id}>
            {(!i || new Date(list[i - 1].time).toDateString() !== new Date(n.time).toDateString()) && (
              <h3>{new Date(n.time).toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' })}</h3>
            )}
            <SheetCard>
              <div className="spread">
                <small>
                  {sources[n.source]} ·{' '}
                  {new Date(n.time).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
                </small>
                <Button
                  variant="ghost"
                  size="sm"
                  className="quiet"
                  aria-label="删除通知"
                  onClick={() => send({ op: 'removeNotice', id: n.id })}
                >
                  <X />
                </Button>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="left full field"
                onClick={() =>
                  n.source === 'tasks' && !task ? send({ op: 'read', id: n.id }) : openNotice(n)
                }
              >
                {!n.read && <i />}
                <strong className="truncate" title={n.title}>
                  {n.title}
                </strong>
                {n.source === 'tasks' && (!task || task.done || !current) && (
                  <Badge variant="outline">{!task ? '已删除' : task.done ? '已完成' : '提醒已更新'}</Badge>
                )}
              </Button>
              <p>{n.body}</p>
              {current && (
                <div className="bar">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="chip on"
                    disabled={busy}
                    onClick={() => resolve(task.id)}
                  >
                    完成
                  </Button>
                  {[5, 10, 60].map((minutes) => (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="chip"
                      key={minutes}
                      disabled={busy}
                      onClick={() => resolve(task.id, minutes)}
                    >
                      {minutes} 分钟后
                    </Button>
                  ))}
                </div>
              )}
            </SheetCard>
          </Fragment>
        )
      })}
      {!list.length && (
        <Empty>
          <EmptyTitle>暂无{unread ? '未读' : ''}通知</EmptyTitle>
        </Empty>
      )}
    </div>
  )
}
