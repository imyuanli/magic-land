const test = require('node:test')
const assert = require('node:assert/strict')
const { WorkspaceController } = require('../dist/main/workspace/controller')
const { defaults } = require('../dist/main/workspace/model')
async function fixture() {
  let data = defaults()
  const c = new WorkspaceController(
    {
      load: async () => data,
      save: async (w) => {
        data = w
      },
    },
    () => {},
  )
  await c.load()
  return c
}
test('concurrent task edits, undo and deletion survive reload', async () => {
  const c = await fixture()
  const [id] = await Promise.all(['a', 'b'].map((title) => c.handle({ op: 'task', task: { title } })))
  await c.handle({ op: 'task', task: { id, title: 'c', due: 3456, remind: 3333 } })
  await c.handle({ op: 'done', id })
  assert.ok(c.state.tasks[1].done)
  await c.handle({ op: 'done', id })
  await c.load()
  assert.equal(c.state.tasks[1].done, 0)
  assert.equal(c.state.tasks[1].title, 'c')
  await c.handle({ op: 'deleteTask', id })
  assert.equal(c.state.tasks.length, 1)
  await assert.rejects(c.handle({ op: 'task', task: { title: ' ' } }))
})
test('wake batches, duplicate ticks, restart, snooze and DND', async () => {
  const c = await fixture()
  const id = await c.handle({ op: 'task', task: { title: 'one', remind: 2 } })
  await c.handle({ op: 'task', task: { title: 'two', remind: 2 } })
  await Promise.all([c.tick(3), c.tick(3)])
  assert.equal(c.activity.title, '2 条新提醒')
  await c.load()
  await c.tick(4)
  assert.equal(c.state.inbox.length, 2)
  await c.handle({ op: 'snooze', id, minutes: 10 })
  await c.handle({ op: 'prefs', patch: { dnd: true } })
  await c.tick(Date.now() + 700000)
  assert.equal(c.state.inbox.length, 3)
  assert.equal(c.activity, undefined)
})
test('agent logs expose only metrics, skip partial JSON and unknown credits', () => {
  const { metadata } = require('../dist/main/workspace/agents')
  const rows = [
    { type: 'task_started' },
    {
      type: 'token_count',
      info: {
        model_context_window: 500,
        last_token_usage: { total_tokens: 100 },
        total_token_usage: { total_tokens: 200 },
      },
      rate_limits: { primary: { window_minutes: 300, used_percent: 22 }, credits: { balance: null } },
    },
    { type: 'task_complete', last_agent_message: 'PRIVATE' },
  ]
  const m = metadata(
    rows.map((payload) => JSON.stringify({ type: 'event_msg', payload })).join('\n') + '\n{"',
    'Codex',
    'id',
    Date.now(),
  )
  assert.equal(m.context, 20)
  assert.equal(m.limits[0].used, 22)
  assert.equal(m.status, '已完成')
  assert.equal(m.balance, undefined)
  assert.ok(!JSON.stringify(m).includes('PRIVATE'))
  assert.equal(
    metadata(
      '{"type":"assistant","message":{"usage":{"input_tokens":44},"stop_reason":"end_turn"}}',
      'Claude Code',
      'id',
      1,
    ).tokens,
    44,
  )
})
test('autosaves update one note, deletion survives reload', async () => {
  const c = await fixture()
  const note = { id: '1', title: 'test', body: 'a', group: 'group' }
  await c.handle({ op: 'note', note })
  await c.handle({ op: 'note', note: { ...note, body: 'b' } })
  assert.equal(c.state.notes.length, 1)
  assert.equal(c.state.notes[0].body, 'b')
  await c.handle({ op: 'deleteNote', id: '1' })
  await c.load()
  assert.equal(c.state.notes.length, 0)
})
test('launcher rejects file URLs and forged local apps, preserves sorting', async () => {
  const c = await fixture()
  const link = { title: 'Entry', group: '', icon: '', local: true, id: '1', url: 'file:///foo' }
  await assert.rejects(c.handle({ op: 'link', link }))
  for (const id of ['1', '2'])
    await c.handle({ op: 'link', link: { ...link, id, url: 'https://example.org' } })
  await c.handle({ op: 'sortLinks', ids: ['2', '1'] })
  assert.equal(c.state.links[0].id, '2')
  assert.equal(c.state.links[0].local, false)
})
test('translation detects Chinese, limits encoded size and handles offline', async () => {
  const { translate } = require('../dist/main/workspace/translate')
  const result = await translate('你好', 'auto', async (url) => {
    assert.equal(new URL(url).searchParams.get('langpair'), 'zh-CN|en')
    return Response.json({ responseStatus: 200, responseData: { translatedText: 'Hello' } })
  })
  assert.equal(result, 'Hello')
  await assert.rejects(translate('字'.repeat(200), 'auto'))
  await assert.rejects(
    translate('Hello', 'auto', async () => {
      throw Error()
    }),
  )
})
test('timer pauses and resumes across reload, expires only once', async () => {
  const c = await fixture()
  await c.handle({ op: 'timer', action: 'start', seconds: 60, label: 'focus' })
  await c.handle({ op: 'timer', action: 'pause' })
  assert.equal(c.state.timer.end, 0)
  await c.handle({ op: 'timer', action: 'start' })
  await c.load()
  const end = c.state.timer.end
  await c.tick(end + 1)
  await c.tick(end + 2)
  assert.equal(c.state.timer.end, 0)
  assert.equal(c.state.inbox.length, 1)
})
test('hidden default falls back to home, settings remains reachable, invalid backup rejected', async () => {
  const { validate } = require('../dist/main/workspace/store')
  const c = await fixture()
  await c.handle({ op: 'prefs', patch: { start: 'notes', hidden: ['notes'] } })
  assert.equal(c.state.prefs.start, 'home')
  await assert.rejects(c.handle({ op: 'prefs', patch: { hidden: ['settings'] } }))
  assert.throws(() => validate({ ...c.state, notes: [null] }))
  assert.throws(() => validate({ ...c.state, version: 123 }))
  assert.equal(validate(c.state).version, 1)
})
test('Dock accepts its center and passes through gap and rounded corners', () => {
  const { insideDock } = require('../dist/main/hitArea')
  const rect = { x: -1000, y: 20, width: 984, height: 724 }
  assert.ok(insideDock(rect, 490, 400, { x: -508, y: 542 }))
  assert.ok(!insideDock(rect, 490, 400, { x: -508, y: 515 }))
  assert.ok(!insideDock(rect, 490, 400, { x: -706, y: 521 }))
  assert.ok(insideDock(rect, 490, 400, { x: -508, y: 518 }))
  assert.ok(!insideDock(rect, 490, 400, { x: -508, y: 555 }))
  assert.ok(!insideDock(rect, 490, 0, { x: -508, y: 542 }))
})
test('LibreTranslate uses loopback only and does not fall back to cloud', async () => {
  const { translate } = require('../dist/main/workspace/translate')
  const calls = []
  const result = await translate(
    'hello',
    'auto',
    async (url, options) => {
      calls.push(url)
      assert.equal(JSON.parse(options.body).target, 'zh')
      return Response.json({ translatedText: '你好' })
    },
    true,
  )
  assert.equal(result, '你好')
  await assert.rejects(
    translate(
      '你好',
      'auto',
      async (url) => {
        calls.push(url)
        throw Error('offline')
      },
      true,
    ),
  )
  assert.deepEqual(calls, Array(2).fill('http://127.0.0.1:5000/translate'))
})

test('home and compact snapshots transfer only previews or counts, never full history', () => {
  const { viewFor } = require('../dist/main/workspace/view')
  const { overview } = require('../dist/main/workspace/summary')
  const w = defaults(),
    r = { sessions: [], message: '', stats: '', files: ['/private/file'] }
  const text = 'a'.repeat(1024) + 'SENSITIVE'
  w.notes = [{ title: 'one', body: text }]
  const clips = Array(50).fill({ id: 'one', label: text, thumbnail: 'private', png: 'private' })
  const compact = viewFor(null, w, r, clips)
  assert.equal(compact.clips.length, 0)
  assert.deepEqual(compact.runtime.files, [])
  assert.ok(!JSON.stringify(overview(w, r)).includes('SENSITIVE'))
  const home = viewFor('home', w, r, clips)
  assert.equal(home.clips.length, 2)
  assert.equal(home.clips[0].label.length, 160)
  assert.ok(!JSON.stringify(home).includes('SENSITIVE'))
  const full = viewFor('clipboard', w, r, clips)
  assert.equal(full.clips.length, 50)
  assert.equal(full.clips[0].label, text)
  assert.equal(full.clips[0].png, undefined)
})
test('compact summary respects urgency, focus, AI, tasks, unread, copy, idle and day boundaries', () => {
  const { indicators, overview } = require('../dist/main/workspace/summary')
  const now = new Date(2026, 5, 4, 12).getTime(),
    w = defaults(),
    r = { sessions: [] }
  const read = (copied = false) => {
    const { left, right } = indicators(overview(w, r, now), now, copied)
    return [left?.kind, right.kind]
  }
  assert.deepEqual(read(), [undefined, 'date'])
  w.tasks.push({ done: now - 86400000, due: now - 1000 })
  assert.deepEqual(read(), [undefined, 'date'])
  w.tasks.push({ done: now - 5000, due: now - 1000 })
  assert.deepEqual(read(), ['done', 'date'])
  w.tasks.push({ done: 0, due: 0 })
  assert.deepEqual(read(), ['tasks', 'date'])
  w.inbox.push({ read: false }, { read: true })
  assert.deepEqual(read(), ['tasks', 'inbox'])
  assert.deepEqual(read(true), ['tasks', 'copied'])
  w.prefs.ai = true
  r.sessions.push({ status: '运行中' })
  assert.deepEqual(read(), ['tasks', 'ai'])
  w.timer.end = now + 1112000
  assert.deepEqual(read(), ['timer', 'ai'])
  assert.equal(indicators(overview(w, r, now), now).left.text, '18:32')
  w.tasks.push({ due: now + 300000, done: 0 })
  assert.deepEqual(read(), ['due', 'timer'])
  w.tasks.push({ due: now - 300000, done: 0 })
  assert.deepEqual(read(), ['overdue', 'timer'])
  assert.equal(overview(w, r, now).pending, 3)
  assert.equal(overview(w, r, now).unread, 1)
})
test('compact quota requires opt-in and a live window and omits future tasks', () => {
  const { indicators, overview } = require('../dist/main/workspace/summary')
  const now = Date.now(),
    w = defaults()
  const r = {
    sessions: [{ agent: 'Codex', time: now, limits: [{ label: '5 小时', used: 94, reset: now + 5000 }] }],
  }
  w.tasks = [
    { due: now + 86400000, priority: 'high' },
    { due: 0, priority: 'low' },
  ]
  const read = () => indicators(overview(w, r, now), now)
  assert.equal(read().left.text, '1')
  assert.equal(read().left.tone, 'low')
  assert.equal(read().right.kind, 'date')
  w.prefs.ai = true
  assert.equal(read().right.text, '6%')
  assert.equal(read().right.tone, 'danger')
  assert.equal(overview(w, r, now + 5000).quota, undefined)
})
test('beta.2 configuration retains explicit preferences after upgrade', () => {
  const { validate } = require('../dist/main/workspace/store')
  const old = defaults()
  for (const key of ['theme', 'quotaWindow', 'compactAI', 'compactTasks']) delete old.prefs[key]
  old.prefs.fullscreen = false
  old.prefs.start = 'notes'
  const { prefs } = validate(old)
  assert.equal(prefs.theme, 'dark')
  assert.equal(prefs.quotaWindow, '5 小时')
  assert.equal(prefs.fullscreen, false)
  assert.equal(prefs.start, 'notes')
  assert.equal(defaults().prefs.fullscreen, true)
})

test('a cleared or superseded translation cannot restore the previous text', async () => {
  const c = await fixture()
  const req = { op: 'translate', text: '测试', lang: 'en', local: false }
  for (const op of [{ op: 'clearTranslations' }, { op: 'prefs', patch: { localTranslation: true } }]) {
    let reply, signal
    const pending = c.translate(
      req,
      (_url, init) =>
        new Promise((resolve) => {
          signal = init.signal
          reply = resolve
        }),
    )
    await assert.rejects(c.handle(req), /正在翻译/)
    await c.handle(op)
    assert.equal(signal.aborted, true)
    reply({ ok: true, json: async () => ({ responseStatus: 200, responseData: { translatedText: 'test' } }) })
    assert.equal(await pending, '')
    await c.load()
    assert.deepEqual(c.state.translations, [])
  }
  await assert.rejects(c.handle(req), /服务已变更/)
})

test('snoozing detaches relative timing and deleting removes only linked reminders', async () => {
  const c = await fixture()
  const now = Date.now()
  const id = await c.handle({ op: 'task', task: { title: 'old', due: now + 5000, reminderOffset: 5 } })
  await c.tick(now)
  assert.equal(c.activity.target, id)
  await c.handle({ op: 'snooze', id, minutes: 5 })
  assert.equal(c.activity, undefined)
  const postponed = c.state.tasks[0].remind
  await c.handle({ op: 'task', task: { id, title: 'changed', due: now + 1800000 } })
  assert.equal(c.state.tasks[0].remind, postponed)
  assert.equal(c.state.inbox[0].title, 'old')
  await c.handle({ op: 'task', task: { title: 'keep', remind: now - 50 } })
  await c.tick(now)
  await c.tick(postponed)
  assert.equal(c.activity.target, id)
  await c.handle({ op: 'deleteTask', id })
  assert.equal(c.activity, undefined)
  await c.load()
  assert.deepEqual(
    c.state.inbox.map((n) => n.title),
    ['keep'],
  )
})

test('home prioritizes overdue tasks, unread notices and running sessions without mutating storage', () => {
  const { viewFor } = require('../dist/main/workspace/view')
  const now = Date.now()
  const w = defaults()
  w.prefs.cards.push('ai')
  w.prefs.ai = true
  w.tasks = [
    { title: 'low', priority: 'low', due: 0 },
    { title: 'high', priority: 'high', due: 0 },
    { title: 'overdue', priority: 'low', due: now - 1000 },
  ]
  w.inbox = [
    { id: 'older', read: false, time: 1 },
    { id: 'read', read: true, time: 3 },
    { id: 'unread', read: false, time: 2 },
  ]
  const r = {
    sessions: [
      { id: 'done', status: '已完成', time: 3 },
      { id: 'run', status: '运行中', time: 1 },
    ],
  }
  const home = viewFor('home', w, r, [])
  assert.deepEqual(
    home.work.tasks.map((t) => t.title),
    ['overdue', 'high'],
  )
  assert.deepEqual(
    home.work.inbox.map((n) => n.id),
    ['unread', 'older'],
  )
  assert.equal(home.runtime.sessions[0].id, 'run')
  assert.equal(r.sessions[0].id, 'done')
  assert.equal(w.tasks[0].title, 'low')
  w.prefs.ai = false
  assert.deepEqual(viewFor('home', w, r, []).runtime.sessions, [])
})

test('compact quota selects newest valid sample for the selected period and distinguishes near-zero from exhausted', () => {
  const { overview, indicators } = require('../dist/main/workspace/summary')
  const w = defaults()
  w.prefs.ai = true
  const now = Date.now()
  const sample = { label: '5 小时', used: 99.9, reset: now + 3600000 }
  const r = {
    sessions: [
      { agent: 'Codex', time: now, limits: [{ ...sample, label: '每周', used: 9 }] },
      { agent: 'Codex', time: now - 1, limits: [{ ...sample, used: 101 }] },
      { agent: 'Codex', time: now - 3, limits: [{ ...sample, used: 52 }] },
      { agent: 'Codex', time: now - 2, limits: [sample] },
    ],
  }
  const read = () => indicators(overview(w, r, now), now).right.text
  assert.equal(read(), '<1%')
  sample.used = 100
  assert.equal(read(), '0%')
  w.prefs.quotaWindow = '每周'
  assert.equal(read(), '91%')
})

test('settings changes are atomic and disabling a service immediately hides its activity and data', async () => {
  const c = await fixture()
  const prefs = structuredClone(c.state.prefs)
  for (const patch of [
    { screen: 'invalid' },
    { cards: ['tasks', 'tasks'] },
    { hidden: ['settings'] },
    { large: ['unknown'] },
    { muted: ['other'] },
  ]) {
    await assert.rejects(c.handle({ op: 'prefs', patch }))
    assert.deepEqual(c.state.prefs, prefs)
  }
  await c.handle({ op: 'prefs', patch: { ai: true, media: true, stats: true, start: 'notes' } })
  c.activity = { source: 'ai' }
  c.runtime.sessions = [{ id: '1' }]
  c.runtime.stats = 'cpu'
  c.runtime.media = { app: 'demo' }
  await c.handle({ op: 'prefs', patch: { ai: false, media: false, stats: false, hidden: ['notes'] } })
  assert.deepEqual(c.revision, { ai: 2, media: 2, stats: 2 })
  assert.equal(c.state.prefs.start, 'home')
  assert.deepEqual(c.runtime.sessions, [])
  assert.equal(c.runtime.media, undefined)
  assert.equal(c.runtime.stats, '')
  assert.equal(c.activity, undefined)
})

test('repeat completion and undo events leave tasks at the requested state', async () => {
  const c = await fixture()
  const id = await c.handle({ op: 'task', task: { title: 'once' } })
  for (const completed of [true, false]) {
    const change = () => c.handle({ op: 'done', id, completed })
    await Promise.all([change(), change()])
    assert.equal(!!c.state.tasks[0].done, completed)
  }
})
test('a deadline entering the fifteen-minute window sorts above undated tasks on both pages', () => {
  const { taskOrder, dueSoon, quotaText } = require('../dist/main/workspace/summary')
  const now = Date.now(),
    due = now + dueSoon + 1
  const tasks = [
    { title: 'later', due: 0, priority: 'high', done: 0 },
    { title: 'soon', due, priority: 'low', done: 0 },
  ]
  assert.equal(tasks.sort(taskOrder(now))[0].title, 'later')
  assert.equal(tasks.sort(taskOrder(now + 1))[0].title, 'soon')
  assert.equal(quotaText(0.0001), '<0.1%')
  assert.equal(quotaText(0), '0%')
})
