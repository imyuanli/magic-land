const test = require('node:test')
const assert = require('node:assert/strict')
const { saveTask } = require('../dist/main/workspace/tasks')

const minute = 60000
const now = new Date(2026, 1, 10, 23, 30).getTime()

test('relative reminders follow edited deadlines, including reminders at the deadline', () => {
  for (const offset of [0, 5, 10, 30, 60]) {
    const w = { tasks: [], inbox: [] }
    const id = saveTask(
      w,
      { title: 'review', due: now + 90 * minute, reminderOffset: offset, priority: 'high' },
      now,
    )
    const task = w.tasks[0]
    assert.equal(task.remind, now + (90 - offset) * minute)
    task.fired = task.remind
    saveTask(w, { id, title: 'renamed' }, now)
    assert.equal(task.fired, task.remind)
    assert.equal(task.priority, 'high')
    saveTask(w, { id, title: 'renamed', due: now + 150 * minute }, now)
    assert.equal(task.remind, now + (150 - offset) * minute)
    assert.equal(task.fired, 0)
    saveTask(w, { id, title: 'renamed', remind: 0 }, now)
    assert.equal(task.remind, 0)
    assert.equal(task.reminderOffset, undefined)
  }
})

test('custom reminders keep their timestamp even if it matches a preset', () => {
  const w = { tasks: [], inbox: [] }
  const id = saveTask(w, { title: 'call', due: now + 60 * minute, remind: now + 55 * minute }, now)
  saveTask(w, { id, title: 'call', due: now + 120 * minute }, now)
  assert.equal(w.tasks[0].remind, now + 55 * minute)
  saveTask(w, { id, title: 'call', reminderOffset: 5 }, now)
  assert.equal(w.tasks[0].remind, now + 115 * minute)
  saveTask(w, { id, title: 'call', remind: now + 30 * minute }, now)
  assert.equal(w.tasks[0].reminderOffset, undefined)
  saveTask(w, { id, title: 'call', due: 0 }, now)
  assert.equal(w.tasks[0].remind, now + 30 * minute)
})

test('invalid task priority and reminder presets never change persisted state', () => {
  const w = { tasks: [], inbox: [] }
  for (const task of [
    { priority: 'urgent' },
    { reminderOffset: 5 },
    { due: now, reminderOffset: -1 },
    { due: now, reminderOffset: 3 },
  ]) {
    assert.throws(() => saveTask(w, { title: 'bad', ...task }, now))
  }
  assert.equal(w.tasks.length, 0)
})
