import { Progress } from '@/components/ui/progress'
import { Checkbox } from '@/components/ui/checkbox'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { SheetCard } from '@/components/shared/controls'
import { quotaText } from '../../main/workspace/summary'
import { openNotice } from './Inbox'
import { Timer } from './Widgets'
import type { Snapshot } from '../../main/contracts'
import { Glyph, go, send } from '../shell/controls'
export function Home({ s, copy }: { s: Snapshot; copy: (id: string) => void }) {
  const today = new Date()
  const { doneToday: done, unread } = s.overview
  const total = done + s.overview.pending
  const now = today.getTime()
  return (
    <div className="scroll home">
      <div className="today">
        <div className="flex items-baseline gap-2">
          <h2>今天</h2>
          <small>
            {today.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })}
          </small>
        </div>
        <Button variant="ghost" size="sm" className="quiet" onClick={() => go('inbox')}>
          <Glyph name="inbox" />
          {unread ? unread + ' 条未读' : '暂无新通知'}
        </Button>
      </div>
      {!s.work.prefs.cards.length && (
        <Button variant="outline" size="sm" className="chip" onClick={() => go('settings', '概览')}>
          在设置中选择概览卡片
        </Button>
      )}
      <div className="card-grid">
        {s.work.prefs.cards.map((k) => (
          <SheetCard
            data-home-card={k}
            key={k}
            className={'card ' + (s.work.prefs.large.includes(k) ? 'span' : '')}
          >
            {k === 'timer' && <Timer s={s} />}
            {k === 'notes' && (
              <>
                <Button variant="ghost" size="sm" className="card-head" onClick={() => go('notes')}>
                  <Glyph name="notes" />
                  笔记 <small>{s.overview.noteCount}</small>
                  <Glyph name="more" size={14} />
                </Button>
                {s.work.notes.slice(0, 2).map((n) => (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="row"
                    key={n.id}
                    onClick={() => go('notes', n.id)}
                  >
                    <span className="truncate">{n.title || n.body || '无标题'}</span>
                  </Button>
                ))}
                {!s.overview.noteCount && (
                  <Button variant="ghost" size="sm" className="quiet" onClick={() => go('notes', 'new')}>
                    记录想法
                  </Button>
                )}
              </>
            )}
            {k === 'links' && (
              <>
                <Button variant="ghost" size="sm" className="card-head" onClick={() => go('links')}>
                  <Glyph name="links" />
                  快捷启动
                  <Glyph name="more" size={14} />
                </Button>
                <div className="bar">
                  {s.work.links.slice(0, 5).map((l) => (
                    <Button
                      variant="outline"
                      size="sm"
                      className="chip"
                      key={l.id}
                      onClick={() => send({ op: 'launch', id: l.id })}
                    >
                      {l.icon} <span className="truncate">{l.title}</span>
                    </Button>
                  ))}
                </div>
                {!s.work.links.length && (
                  <Button variant="ghost" size="sm" className="quiet" onClick={() => go('links')}>
                    添加网站或应用
                  </Button>
                )}
              </>
            )}
            {k === 'ai' && (
              <>
                <Button variant="ghost" size="sm" className="card-head" onClick={() => go('ai')}>
                  <Glyph name="ai" />
                  AI 任务{' '}
                  {s.work.prefs.ai && (
                    <Badge variant="secondary">
                      {s.overview.running ? s.overview.running + ' 运行中' : '空闲'}
                    </Badge>
                  )}
                  <Glyph name="more" size={14} />
                </Button>
                {s.overview.quota && (
                  <div className="spread">
                    <small>Codex · {s.overview.quota.label}剩余</small>
                    <strong className={s.overview.quota.remaining < 10 ? 'late' : undefined}>
                      {quotaText(s.overview.quota.remaining)}
                    </strong>
                  </div>
                )}
                {s.runtime.sessions.slice(0, 2).map((v) => (
                  <Button variant="ghost" size="sm" className="row" key={v.id} onClick={() => go('ai', v.id)}>
                    <span className="truncate">
                      {v.agent} · {v.project}
                    </span>
                    <small>{v.status}</small>
                  </Button>
                ))}
                {!s.runtime.sessions.length && (
                  <Button variant="ghost" size="sm" className="quiet" onClick={() => go('ai')}>
                    {s.work.prefs.ai ? '暂无活动' : '设置本机监控'}
                  </Button>
                )}
              </>
            )}
            {k === 'tasks' && (
              <>
                <Button variant="ghost" size="sm" className="card-head" onClick={() => go('tasks')}>
                  <Glyph name="tasks" />
                  待办{' '}
                  <small>
                    {!total
                      ? '今天暂无待办'
                      : done === total
                        ? '已全部完成 · ' + done + ' 项'
                        : done + ' / ' + total + ' 完成'}
                  </small>
                  <Glyph name="more" size={14} />
                </Button>
                {total > 0 && (
                  <Progress aria-label="今日完成进度" value={(100 * done) / total} className="my-2 h-1.5" />
                )}
                {s.work.tasks.map((t) => (
                  <div key={t.id} className="row">
                    <Checkbox
                      className={'task-check ' + t.priority}
                      aria-label="完成"
                      checked={false}
                      onCheckedChange={() => send({ op: 'done', id: t.id, completed: true })}
                    />
                    <Button variant="ghost" size="sm" className="grow left" onClick={() => go('tasks', t.id)}>
                      <span className="truncate">{t.title}</span>
                      {t.due > 0 ? (
                        <small className={t.due <= now ? 'late' : undefined}>
                          {t.due <= now
                            ? '已逾期'
                            : new Date(t.due).toLocaleTimeString('zh-CN', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                        </small>
                      ) : (
                        t.priority === 'high' && <small>高优先级</small>
                      )}
                    </Button>
                  </div>
                ))}
                <Button variant="ghost" size="sm" className="quiet" onClick={() => go('tasks', 'new')}>
                  <Glyph name="plus" />
                  添加待办
                </Button>
              </>
            )}
            {k === 'inbox' && (
              <>
                <Button variant="ghost" size="sm" className="card-head" onClick={() => go('inbox')}>
                  <Glyph name="inbox" />
                  通知 <small>{unread}</small>
                  <Glyph name="more" size={14} />
                </Button>
                {s.work.inbox.slice(0, 2).map((n) => (
                  <Button variant="ghost" size="sm" className="row" key={n.id} onClick={() => openNotice(n)}>
                    {!n.read && <i />}
                    <span className="truncate">{n.title}</span>
                    <small>
                      {new Date(n.time).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
                    </small>
                  </Button>
                ))}
                {!s.work.inbox.length && <p>待办提醒和任务进度会出现在这里</p>}
              </>
            )}
            {k === 'clipboard' && (
              <>
                <Button variant="ghost" size="sm" className="card-head" onClick={() => go('clipboard')}>
                  <Glyph name="clipboard" />
                  最近复制 <small>{s.count}</small>
                  <Glyph name="more" size={14} />
                </Button>
                {s.clips.slice(0, 2).map((c) => (
                  <Button variant="ghost" size="sm" key={c.id} onClick={() => copy(c.id)} className="row">
                    <span className="truncate">{c.label}</span>
                    <small>复制</small>
                  </Button>
                ))}
                {!s.count && (
                  <Button variant="ghost" size="sm" className="quiet" onClick={() => go('clipboard')}>
                    {s.capture === 'new'
                      ? '开启本机剪贴板'
                      : s.capture === 'paused'
                        ? '已暂停记录，前往继续'
                        : '还没有复制记录'}
                  </Button>
                )}
              </>
            )}
          </SheetCard>
        ))}
      </div>
    </div>
  )
}
