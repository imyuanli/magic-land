import { randomUUID } from 'node:crypto'
import type { Task, Workspace } from './model'

export function saveTask(w: Workspace, t: Partial<Task> & { title: string }, now: number) {
  const prev = w.tasks.find((v) => v.id === t.id)
  if (t.id && !prev) throw Error('待办已删除')
  const title = t.title.trim()
  const priority = t.priority ?? prev?.priority ?? 'normal'
  if (!['high', 'normal', 'low'].includes(priority)) throw Error('优先级无效')
  const due = t.due ?? prev?.due ?? 0
  // An explicit timestamp without a preset is an absolute reminder. Old records
  // and snoozes must not become relative just because the times happen to match.
  const offset = t.reminderOffset ?? (t.remind == null ? prev?.reminderOffset : undefined)
  if (offset != null && (!due || ![0, 5, 10, 30, 60].includes(offset)))
    throw Error('请检查截止时间和提前提醒时间')
  const remind = offset == null ? (t.remind ?? prev?.remind ?? 0) : due - offset * 60000
  if (
    !title ||
    title.length > 256 ||
    (offset != null && !remind) ||
    ![due, remind].every((x) => Number.isSafeInteger(x) && x >= 0 && x < 8640000000000000)
  )
    throw Error('请检查标题和时间')
  const item: Task = {
    id: prev?.id ?? randomUUID(),
    created: prev?.created ?? now,
    updated: now,
    title,
    description: (t.description ?? prev?.description ?? '').slice(0, 16000),
    priority,
    due,
    remind,
    reminderOffset: offset,
    done: prev?.done ?? 0,
    fired: prev?.remind === remind ? prev.fired : 0,
    zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  }
  if (prev) Object.assign(prev, item)
  else w.tasks.unshift(item)
  return item.id
}
