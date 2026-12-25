import { Progress } from '@/components/ui/progress'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Confirm, SheetCard } from '@/components/shared/controls'
import { useEffect, useState } from 'react'
import { Pause, Play, SkipBack, SkipForward, RotateCcw, CalendarDays, FolderOpen, Cpu } from 'lucide-react'
import type { Snapshot } from '../../main/contracts'
import { Glyph, go, send, flash } from '../shell/controls'
const clock = (sec: number) => {
  const seconds = Math.floor(Math.max(0, sec))
  const parts = [Math.floor(seconds / 60) % 60, seconds % 60]
  if (seconds >= 3600) parts.unshift(Math.floor(seconds / 3600))
  return parts.map((v) => String(v).padStart(2, '0')).join(':')
}
export function Timer({ s }: { s: Snapshot }) {
  const t = s.work.timer
  const [now, tick] = useState(Date.now),
    [minutes, change] = useState(t.label === '倒计时' ? String(t.duration / 60) : '15')
  const number = Number(minutes)
  const valid = Number.isInteger(number) && number >= 1 && number <= 1440
  useEffect(() => {
    if (t.end) {
      tick(Date.now())
      const id = setInterval(() => tick(Date.now()), 1000)
      return () => clearInterval(id)
    }
  }, [t.end])
  const remaining = Math.min(t.duration, t.end ? Math.max(0, Math.ceil((t.end - now) / 1000)) : t.remaining)
  const TimerIcon = t.end ? Pause : Play
  return (
    <>
      <div className="spread">
        <strong className="field">
          <Glyph name="timer" />
          {t.label}
        </strong>
        <b className="text-2xl tabular-nums">{clock(remaining)}</b>
      </div>
      <Progress className="my-3 h-1.5" aria-label="剩余计时" value={(100 * remaining) / t.duration} />
      <div className="bar">
        <Button
          size="sm"
          disabled={remaining <= 0}
          onClick={() => {
            tick(Date.now())
            void send({ op: 'timer', action: t.end ? 'pause' : 'start' })
          }}
        >
          <TimerIcon data-icon="inline-start" />
          {t.end ? '暂停' : remaining === t.duration ? '开始' : '继续'}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="quiet"
          onClick={() => send({ op: 'timer', action: 'reset' })}
        >
          <RotateCcw data-icon="inline-start" />
          重置
        </Button>
        {s.page === 'widgets' && (
          <>
            <Button
              variant="ghost"
              size="sm"
              className="chip"
              aria-pressed={t.label === '专注'}
              onClick={() => send({ op: 'timer', action: 'reset', seconds: 1500, label: '专注' })}
            >
              专注 25′
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="chip"
              aria-pressed={t.label === '休息'}
              onClick={() => send({ op: 'timer', action: 'reset', seconds: 300, label: '休息' })}
            >
              休息 5′
            </Button>
          </>
        )}
      </div>
      {s.page === 'widgets' && (
        <form
          className="field mt-3 flex-wrap"
          onSubmit={(e) => {
            e.preventDefault()
            if (valid) void send({ op: 'timer', action: 'reset', seconds: number * 60, label: '倒计时' })
          }}
        >
          <Input
            type="number"
            required
            min="1"
            max="1440"
            step="1"
            aria-invalid={!valid}
            aria-label="倒计时分钟"
            style={{ maxWidth: 80, flex: 'none' }}
            value={minutes}
            onChange={(e) => change(e.target.value)}
          />
          <small>分钟</small>
          <Button variant="outline" size="sm" disabled={!valid} type="submit">
            设定倒计时
          </Button>
          {!valid && (
            <small className="late" role="alert">
              1–1440 的整数
            </small>
          )}
        </form>
      )}
    </>
  )
}
export function Widgets({ s }: { s: Snapshot }) {
  const { media, stats, files } = s.runtime
  const p = s.work.prefs
  const [selected, pick] = useState('')
  const [controlling, setControlling] = useState(false)
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date()
    d.setDate(d.getDate() + i)
    return d
  })
  const day = days.some((d) => d.toDateString() === selected) ? selected : days[0].toDateString()
  const tasks = s.work.tasks
    .filter((t) => !t.done && t.due && new Date(t.due).toDateString() === day)
    .sort((a, b) => a.due - b.due)
  return (
    <div className="scroll">
      <div className="card-grid widgets">
        <SheetCard className="card">
          <Timer s={s} />
        </SheetCard>
        <SheetCard className="card stack">
          <div className="spread">
            <strong className="field">
              <CalendarDays size={15} />
              未来七天
            </strong>
            <Button variant="ghost" size="sm" className="quiet" onClick={() => go('tasks')}>
              全部待办 ›
            </Button>
          </div>
          <ToggleGroup
            className="w-full"
            type="single"
            spacing={1}
            aria-label="未来七天"
            value={day}
            onValueChange={(v) => v && pick(v)}
          >
            {days.map((d) => (
              <ToggleGroupItem
                className="flex-1 flex-col h-auto py-1 px-0"
                key={d.toDateString()}
                value={d.toDateString()}
                aria-label={d.toLocaleDateString('zh-CN')}
                size="sm"
              >
                <small>{d === days[0] ? '今天' : d.toLocaleDateString('zh-CN', { weekday: 'short' })}</small>
                {d.getDate()}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          {tasks.map((t) => (
            <Button variant="ghost" size="sm" className="row" key={t.id} onClick={() => go('tasks', t.id)}>
              <span className="truncate">{t.title}</span>
              <small>
                {new Date(t.due).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
              </small>
            </Button>
          ))}
          {!tasks.length && <p>当天没有到期待办</p>}
        </SheetCard>
        <SheetCard className="card stack">
          <div className="spread">
            <strong className="field">
              <Glyph name="widgets" size={15} />
              {!p.media || !media ? '媒体控制' : media.playing ? '正在播放' : '已暂停'}
            </strong>
            <Button
              variant="ghost"
              size="sm"
              className="chip"
              aria-pressed={p.media}
              onClick={() => send({ op: 'prefs', patch: { media: !p.media } })}
            >
              {p.media ? '关闭媒体访问' : '开启媒体访问'}
            </Button>
          </div>
          {p.media && media ? (
            <>
              <div className="field">
                {media.cover ? (
                  <img width="58" height="58" style={{ borderRadius: 12 }} src={media.cover} alt="封面" />
                ) : (
                  <Glyph name="widgets" size={32} />
                )}
                <div className="truncate" title={media.title}>
                  {media.title}
                  <p className="truncate">{[media.artist, media.app].filter(Boolean).join(' · ')}</p>
                </div>
              </div>
              {media.duration > 0 && (
                <>
                  <small>
                    {clock(media.position)} / {clock(media.duration)}
                  </small>
                  <Progress
                    aria-label="播放进度"
                    value={Math.min(100, (100 * media.position) / media.duration)}
                  />
                </>
              )}
              <div className="bar">
                {(['previous', 'playpause', 'next'] as const).map((key, i) => (
                  <Button
                    variant="ghost"
                    size="sm"
                    key={key}
                    className="chip"
                    disabled={controlling}
                    onClick={async () => {
                      setControlling(true)
                      try {
                        await send({ op: 'media', key })
                      } finally {
                        setControlling(false)
                      }
                    }}
                  >
                    {i === 0 ? (
                      <SkipBack data-icon="inline-start" />
                    ) : i === 2 ? (
                      <SkipForward data-icon="inline-start" />
                    ) : media.playing ? (
                      <Pause data-icon="inline-start" />
                    ) : (
                      <Play data-icon="inline-start" />
                    )}
                    {['上一首', media.playing ? '暂停' : '播放', '下一首'][i]}
                  </Button>
                ))}
              </div>
            </>
          ) : (
            <p>{p.media ? '未检测到正在播放的媒体' : '控制已运行的音乐应用，可能需要系统自动化权限。'}</p>
          )}
        </SheetCard>
        <SheetCard className="card">
          <div className="spread">
            <strong className="field">
              <Cpu size={15} />
              系统状态
            </strong>
            <Button
              variant="outline"
              size="sm"
              className="chip"
              onClick={() => send({ op: 'prefs', patch: { stats: !p.stats } })}
            >
              {p.stats ? '停止' : '开始监测'}
            </Button>
          </div>
          <p>{p.stats ? stats || '正在采样…' : 'CPU、内存与电量'}</p>
        </SheetCard>
        <SheetCard
          className="card span"
          onDragOver={(e) => e.preventDefault()}
          onDrop={async (e) => {
            e.preventDefault()
            if (!e.dataTransfer.files.length) return flash('请拖入本机文件')
            try {
              await window.island.drop(Array.from(e.dataTransfer.files))
            } catch {
              flash('文件暂存失败，请重试')
            }
          }}
        >
          <div className="spread">
            <strong className="field">
              <FolderOpen size={15} />
              文件暂存 <small>{files.length}/30</small>
            </strong>
            <div className="bar">
              <Button variant="outline" size="sm" className="chip" onClick={() => send({ op: 'addFile' })}>
                添加文件
              </Button>
              <Confirm
                title="清空文件暂存？"
                detail="仅移除暂存路径，原文件会保留。"
                action="清空"
                onConfirm={() => send({ op: 'clearFiles' })}
              >
                <Button variant="ghost" size="sm" disabled={!files.length} className="quiet">
                  清空
                </Button>
              </Confirm>
            </div>
          </div>
          {files.map((path) => (
            <div className="row" key={path}>
              <Button
                variant="ghost"
                size="sm"
                title={path}
                className="left grow"
                onClick={() => send({ op: 'file', path, remove: false })}
              >
                <span className="truncate">{path.split(/[\\/]/).pop()}</span>
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="quiet"
                onClick={() => send({ op: 'file', path, remove: true })}
              >
                移除
              </Button>
            </div>
          ))}
          <p>拖到这里，点击名称定位原文件。仅暂存路径，退出时清空。</p>
        </SheetCard>
      </div>
    </div>
  )
}
