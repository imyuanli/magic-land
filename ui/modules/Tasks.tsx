import { Choice, Segments, Confirm } from '@/components/shared/controls'
import { lazy, Suspense, useEffect, useState } from 'react'
import { CalendarDays } from 'lucide-react'

import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, FieldGroup } from '@/components/ui/field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Empty, EmptyTitle } from '@/components/ui/empty'
import { taskOrder, relevant } from '../../main/workspace/summary'
import { motion, AnimatePresence } from 'motion/react'
import type { Snapshot } from '../../main/contracts'
import type { Task, Priority } from '../../main/workspace/model'
import { Glyph, send, flash } from '../shell/controls'
const Calendar = lazy(() => import('../components/shared/date-picker'))
const date = (ms: number) =>
  ms ? new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ''
function fmt(ms: number, today: string) {
  const [day, time] = date(ms).split('T')
  return (day === today ? '今天' : day.slice(0, 4) === today.slice(0, 4) ? day.slice(5) : day) + ' ' + time
}
function preset(task?: Partial<Task>) {
  return task?.reminderOffset != null ? String(task.reminderOffset) : task?.remind ? 'custom' : 'none'
}
const scopes = ['全部', '今天', '未来', '逾期', '已完成']
export function Tasks({ s }: { s: Snapshot }) {
  const [q, search] = useState(''),
    [filter, select] = useState('全部'),
    [undo, setUndo] = useState('')
  const target = s.work.tasks.find((t) => t.id === s.target)
  const [draft, edit] = useState<Partial<Task> | undefined>(target),
    [offset, setOffset] = useState(preset(target))
  const [pending, setPending] = useState(false)
  const [calendarOpen, setCalendarOpen] = useState(false)
  const [reminderEdited, changeReminder] = useState(false)
  const relative = offset !== 'none' && offset !== 'custom'
  const reminderTime = relative
    ? (draft?.due ?? 0) - Number(offset) * 60000
    : offset === 'custom'
      ? (draft?.remind ?? 0)
      : 0
  const missingTime = (relative && !draft?.due) || (offset === 'custom' && !draft?.remind)
  const [title, setTitle] = useState('')
  const [now, tick] = useState(Date.now)
  useEffect(() => {
    const i = setInterval(() => tick(Date.now()), 15000)
    return () => clearInterval(i)
  }, [])
  useEffect(() => {
    if (undo) {
      const id = setTimeout(() => setUndo(''), 5000)
      return () => clearTimeout(id)
    }
  }, [undo])
  const today = date(now).slice(0, 10)
  const query = q.trim().toLowerCase()
  const list = (draft ? [] : s.work.tasks)
    .filter((t) => {
      if (!(t.title + ' ' + t.description).toLowerCase().includes(query)) return false
      if (t.done) return filter === '已完成'
      return (
        filter === '全部' ||
        (filter === '今天' && relevant(t, now)) ||
        (filter === '未来' && date(t.due).slice(0, 10) > today) ||
        (filter === '逾期' && !!t.due && t.due <= now)
      )
    })
    .sort(taskOrder(now))
  function begin(t: Partial<Task>) {
    edit(t)
    setOffset(preset(t))
    changeReminder(false)
    setCalendarOpen(false)
  }
  async function save() {
    if (!draft?.title?.trim() || pending) return
    if (missingTime) return flash(relative ? '请先设置截止时间' : '请选择提醒时间')
    if (
      reminderTime &&
      (!draft.id || reminderEdited || reminderTime !== draft.remind) &&
      reminderTime <= Date.now()
    )
      return flash('提醒时间已过，请选择将来的时间')
    const { id, title, priority, description, due } = draft
    // Preserve snoozes made while the editor was open unless the user edited the reminder.
    const reminder =
      !id || reminderEdited
        ? { remind: reminderTime, reminderOffset: relative ? Number(offset) : undefined }
        : {}
    setPending(true)
    const saved = await send({ op: 'task', task: { id, title, priority, description, due, ...reminder } })
    setPending(false)
    if (saved) {
      if (!draft.id) {
        setTitle('')
        select('全部')
        search('')
      } else if (draft.done) select('已完成')
      edit(undefined)
      flash(id ? '待办已更新' : '已添加待办')
    }
  }
  if (draft)
    return (
      <form
        className="scroll stack"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <Input
          autoFocus
          className="full"
          maxLength={256}
          aria-label="待办标题"
          placeholder="待办标题"
          value={draft.title ?? ''}
          onChange={(e) => edit({ ...draft, title: e.target.value })}
        />
        <Textarea
          aria-label="说明"
          placeholder="说明"
          maxLength={16000}
          value={draft.description ?? ''}
          onChange={(e) => edit({ ...draft, description: e.target.value })}
        />
        <FieldGroup className="gap-3">
          <Field orientation="horizontal">
            <span className="grow">优先级</span>
            <Choice
              label="优先级"
              items={{ high: '高', normal: '普通', low: '低' }}
              value={draft.priority ?? 'normal'}
              onChange={(v) => edit({ ...draft, priority: v as Priority })}
            />
          </Field>
          <Field orientation="horizontal">
            <span className="shrink-0">截止时间</span>
            <Input
              type="datetime-local"
              className="task-deadline"
              aria-label="截止时间"
              value={date(draft.due || 0)}
              onChange={(e) => edit({ ...draft, due: Date.parse(e.target.value) || 0 })}
            />
            <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
              <PopoverTrigger asChild>
                <Button type="button" size="icon-sm" variant="outline" aria-label="选择日期">
                  <CalendarDays />
                </Button>
              </PopoverTrigger>
              <PopoverContent
                className="w-fit p-0"
                side="left"
                collisionBoundary={document.querySelector('.surface')}
                collisionPadding={12}
              >
                <Suspense fallback={<p>载入日历…</p>}>
                  <Calendar
                    mode="single"
                    defaultMonth={draft.due ? new Date(draft.due) : undefined}
                    selected={draft.due ? new Date(draft.due) : undefined}
                    onSelect={(day) => {
                      if (!day) return
                      const prev = new Date(draft.due || Date.now())
                      const time = prev.getHours() * 60 + prev.getMinutes()
                      day.setHours(0, draft.due ? time : Math.min(time + 30, 1439), 0, 0)
                      edit({ ...draft, due: day.getTime() })
                      setCalendarOpen(false)
                    }}
                  />
                </Suspense>
              </PopoverContent>
            </Popover>
          </Field>
          <Field orientation="horizontal">
            <span className="grow">提醒</span>
            <Choice
              label="提醒"
              items={{
                none: '不提醒',
                '0': '到期时',
                '5': '提前 5 分钟',
                '10': '提前 10 分钟',
                '30': '提前 30 分钟',
                '60': '提前 60 分钟',
                custom: '自定义时间',
              }}
              value={offset}
              onChange={(v) => {
                changeReminder(true)
                setOffset(v)
              }}
            />
          </Field>
        </FieldGroup>
        {offset === 'custom' && (
          <Input
            type="datetime-local"
            aria-label="提醒时间"
            value={date(draft.remind || 0)}
            onChange={(e) => {
              changeReminder(true)
              edit({ ...draft, remind: Date.parse(e.target.value) || 0 })
            }}
          />
        )}
        {relative && (
          <small className="block" role="status">
            {draft.due ? '提醒时间 · ' + fmt(reminderTime, today) : '请先设置截止时间'}
          </small>
        )}
        <div className="spread">
          <div>
            {draft.id && (
              <Confirm
                title="删除这项待办？"
                onConfirm={async () => {
                  if (draft.id && (await send({ op: 'deleteTask', id: draft.id })) !== null) edit(undefined)
                }}
              >
                <Button type="button" disabled={pending} variant="ghost" className="danger">
                  删除
                </Button>
              </Confirm>
            )}
          </div>
          <div className="bar">
            <Button
              type="button"
              disabled={pending}
              variant="outline"
              size="sm"
              className="chip"
              onClick={() => edit(undefined)}
            >
              取消
            </Button>
            <Button
              className="primary-action"
              type="submit"
              disabled={pending || !draft.title?.trim() || missingTime}
            >
              保存
            </Button>
          </div>
        </div>
      </form>
    )
  return (
    <div className="scroll stack">
      <form
        className="field"
        onSubmit={async (e) => {
          e.preventDefault()
          if (!title.trim() || pending) return
          setPending(true)
          const saved = await send({ op: 'task', task: { title } })
          setPending(false)
          if (saved) {
            setTitle((current) => (current === title ? '' : current))
            select('全部')
            search('')
          }
        }}
      >
        <Input
          autoFocus={s.target === 'new'}
          aria-label="添加待办"
          placeholder="添加待办，回车保存"
          maxLength={256}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <Button
          variant="ghost"
          size="sm"
          type="button"
          className="chip"
          disabled={pending}
          onClick={() => begin({ title })}
        >
          <Glyph name="inbox" />
          时间与提醒
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="round"
          aria-label="添加"
          type="submit"
          disabled={pending || !title.trim()}
        >
          <Glyph name="plus" />
        </Button>
      </form>
      <Segments label="待办分类" items={scopes} value={filter} onChange={select} />
      <Input
        className="full"
        aria-label="搜索待办"
        placeholder="搜索标题与说明"
        value={q}
        onChange={(e) => search(e.target.value)}
      />
      {undo && (
        <div className="spread">
          <small role="status" className="truncate">
            已完成 · {s.work.tasks.find((t) => t.id === undo)?.title}
          </small>
          <Button
            variant="ghost"
            size="sm"
            className="chip on"
            disabled={pending}
            onClick={async () => {
              if (!s.work.tasks.some((t) => t.id === undo && t.done)) return setUndo('')
              setPending(true)
              if ((await send({ op: 'done', id: undo, completed: false })) !== null) setUndo('')
              setPending(false)
            }}
          >
            撤销
          </Button>
        </div>
      )}
      <div>
        <AnimatePresence initial={false}>
          {list.map((t) => (
            <motion.div
              layout="position"
              exit={{ opacity: 0, x: 12 }}
              transition={{ duration: 0.17 }}
              className="row"
              key={t.id}
            >
              <Checkbox
                className={'task-check ' + t.priority}
                disabled={pending}
                checked={!!t.done}
                aria-label={t.done ? '恢复' : '完成'}
                onCheckedChange={async () => {
                  if (pending) return
                  setPending(true)
                  if ((await send({ op: 'done', id: t.id, completed: !t.done })) !== null)
                    setUndo(t.done ? '' : t.id)
                  setPending(false)
                }}
              />
              <Button variant="ghost" size="sm" className="grow left" onClick={() => begin(t)}>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate" title={t.title}>
                      {t.title}
                    </span>
                    {t.priority !== 'normal' && (
                      <Badge variant="outline">{t.priority === 'high' ? '高' : '低'}</Badge>
                    )}
                  </span>
                  {(!!t.due || !!t.remind || !!t.done) && (
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      {t.done ? (
                        <small>完成于 {fmt(t.done, today)}</small>
                      ) : (
                        <>
                          {!!t.due && (
                            <small className={t.due <= now ? 'late' : ''}>
                              {t.due <= now ? '逾期' : '截止'} {fmt(t.due, today)}
                            </small>
                          )}
                          {!!t.remind && (
                            <small className="inline-flex items-center gap-1">
                              <Glyph name="inbox" size={12} />
                              {t.fired === t.remind ? '已提醒' : fmt(t.remind, today)}
                            </small>
                          )}
                        </>
                      )}
                    </span>
                  )}
                </span>
              </Button>
              <Button variant="ghost" size="sm" className="quiet" aria-label="编辑" onClick={() => begin(t)}>
                <Glyph name="more" />
              </Button>
            </motion.div>
          ))}
        </AnimatePresence>
        {!list.length && (
          <Empty>
            <EmptyTitle>
              {query
                ? '没有匹配的待办'
                : filter === '逾期'
                  ? '没有逾期事项'
                  : filter === '已完成'
                    ? '暂无已完成事项'
                    : '暂无待办'}
            </EmptyTitle>
          </Empty>
        )}
      </div>
    </div>
  )
}
