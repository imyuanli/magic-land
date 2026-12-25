const test = require('node:test')
const assert = require('node:assert/strict')
const { metadata, monitor } = require('../dist/main/workspace/agents')
const { normalizeMedia, widgets } = require('../dist/main/workspace/widgets')

const fixture = (agent, rows) =>
  metadata(rows.map((row) => JSON.stringify(row)).join('\n'), agent, 'mock', Date.now())
const codex = (payload) => ({ type: 'event_msg', payload })

test('Claude terminal state and completion timestamp survive delayed tool progress', () => {
  const now = Date.now()
  const rows = [
    { type: 'user', timestamp: new Date(now - 20000), cwd: '/tmp/sample' },
    {
      type: 'assistant',
      timestamp: new Date(now - 3000),
      message: {
        stop_reason: 'end_turn',
        usage: { input_tokens: 20, output_tokens: 5, cache_read_input_tokens: 15 },
      },
    },
    { type: 'progress', timestamp: new Date(now) },
  ]
  const result = fixture('Claude Code', rows)
  assert.equal(result.status, '已完成')
  assert.equal(result.tokens, 40)
  assert.equal(result.project, 'sample')
  assert.equal(result.time, now - 3000)
  assert.equal(result.start, now - 20000)
  assert.equal(fixture('Claude Code', [...rows, { type: 'user', timestamp: new Date(now) }]).status, '运行中')
})

test('invalid metrics are omitted and a new quota snapshot clears an old balance', () => {
  const result = fixture('Codex', [
    codex({ type: 'token_count', rate_limits: { credits: { balance: '18.5' } } }),
    codex({
      type: 'token_count',
      info: {
        last_token_usage: { total_tokens: 501 },
        model_context_window: 500,
        total_token_usage: { total_tokens: -1 },
      },
      rate_limits: {
        credits: { balance: null },
        primary: { used_percent: -3 },
        secondary: { used_percent: 5, window_minutes: 10080, resets_at: 1800000000 },
      },
    }),
  ])
  assert.equal(result.context, undefined)
  assert.equal(result.tokens, undefined)
  assert.equal(result.balance, undefined)
  assert.deepEqual(result.limits, [{ label: '每周', used: 5, reset: 1800000000000 }])
  assert.equal(
    fixture('Claude Code', [
      {
        type: 'assistant',
        message: { stop_reason: 'max_tokens', usage: { input_tokens: 5, output_tokens: '20' } },
      },
    ]).tokens,
    undefined,
  )
})

test('recent file timestamp does not resurrect stale AI activity', () => {
  const result = fixture('Codex', [
    { ...codex({ type: 'task_started' }), timestamp: new Date(Date.now() - 610000) },
  ])
  assert.equal(result.status, '状态未知')
})

test('media progress never exceeds the track and handles unavailable timing', () => {
  const media = { title: 'Example', artist: '', app: 'Player', duration: 180, position: 270, playing: false }
  assert.equal(normalizeMedia(media).position, 180)
  assert.equal(normalizeMedia({ ...media, position: -10 }).position, 0)
  assert.equal(normalizeMedia({ ...media, position: NaN }).position, 0)
  assert.equal(normalizeMedia({ ...media, duration: Infinity }).duration, 0)
  assert.equal(normalizeMedia({ ...media, title: '' }).title, '未知曲目')
})

function serviceFixture(t) {
  let tick
  t.mock.method(global, 'setInterval', (callback) => {
    tick = callback
    return null
  })
  const c = {
    revision: { ai: 0, stats: 0, media: 0 },
    state: { prefs: { ai: true, stats: false, media: false }, inbox: [] },
    runtime: { sessions: [{ id: 'demo', status: '运行中' }], stats: '', message: '' },
    publish: t.mock.fn(),
    alert: t.mock.fn(),
    async edit(change) {
      await change(c.state)
    },
  }
  return { c, tick: () => tick() }
}

const done = [{ id: 'demo', status: '已完成', agent: 'Codex', time: 42 }]

test('stale scans cannot announce or restore a task after restarting AI monitoring', async (t) => {
  const { c, tick } = serviceFixture(t)
  const scan = Promise.withResolvers()
  const stop = monitor(c, () => scan.promise)
  const pending = tick()
  c.revision.ai += 2
  scan.resolve(done)
  await pending
  assert.equal(c.state.inbox.length, 0)
  assert.equal(c.publish.mock.callCount(), 0)
  assert.equal(c.alert.mock.callCount(), 0)
  await tick()
  assert.equal(c.state.inbox.length, 1)
  assert.equal(c.alert.mock.callCount(), 1)
  assert.deepEqual(c.runtime.sessions, done)
  stop()
})

test('queued AI notices are discarded if an earlier edit disables monitoring', async (t) => {
  const { c, tick } = serviceFixture(t)
  const queued = Promise.withResolvers()
  const resume = Promise.withResolvers()
  c.edit = async (change) => {
    queued.resolve()
    await resume.promise
    change(c.state)
  }
  const stop = monitor(c, async () => done)
  const pending = tick()
  await queued.promise
  c.state.prefs.ai = false
  c.revision.ai++
  resume.resolve()
  await pending
  assert.deepEqual(c.state.inbox, [])
  assert.equal(c.alert.mock.callCount(), 0)
  assert.equal(c.publish.mock.callCount(), 0)
  stop()
})

test('a late AI scan error after shutdown is ignored', async (t) => {
  const { c, tick } = serviceFixture(t)
  const scan = Promise.withResolvers()
  const stop = monitor(c, () => scan.promise)
  const pending = tick()
  stop()
  scan.reject(Error('late scan'))
  await pending
  assert.equal(c.runtime.message, '')
  assert.equal(c.publish.mock.callCount(), 0)
})

test('media data and errors from stale requests cannot update the widget', async (t) => {
  const { c, tick } = serviceFixture(t)
  c.state.prefs.media = true
  let visible = true
  let read = Promise.withResolvers()
  const service = widgets(
    c,
    () => visible,
    () => read.promise,
  )
  const poll = tick()
  c.revision.media += 2
  read.resolve({ title: 'Old song' })
  await poll
  assert.equal(c.runtime.media, undefined)
  read = Promise.withResolvers()
  const hidden = tick()
  visible = false
  read.reject(Error('late media error'))
  await hidden
  assert.equal(c.runtime.message, '')
  visible = true
  read = Promise.withResolvers()
  const command = service.media('next')
  service.stop()
  read.resolve({ title: 'After stop' })
  assert.equal(await command, false)
  assert.equal(c.runtime.media, undefined)
  assert.equal(c.publish.mock.callCount(), 0)
})

test('battery readings are rejected across preference changes and shutdown', async (t) => {
  const { c, tick } = serviceFixture(t)
  c.state.prefs.stats = true
  let read = Promise.withResolvers()
  const service = widgets(
    c,
    () => true,
    async () => undefined,
    () => read.promise,
  )
  const poll = tick()
  c.revision.stats += 2
  read.resolve('25')
  await poll
  assert.equal(c.runtime.stats, '')
  assert.equal(c.publish.mock.callCount(), 0)
  await tick()
  assert.match(c.runtime.stats, /CPU 采样中/)
  assert.equal(c.publish.mock.callCount(), 1)
  const current = c.runtime.stats
  read = Promise.withResolvers()
  const stopped = tick()
  service.stop()
  read.resolve('39')
  await stopped
  assert.equal(c.runtime.stats, current)
  assert.equal(c.publish.mock.callCount(), 1)
})
