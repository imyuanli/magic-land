const assert = require('node:assert/strict')
const { test } = require('node:test')
const { mkdtemp, writeFile, readFile, rm } = require('node:fs/promises')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { Controller } = require('../dist/main/controller')
const { Store } = require('../dist/main/storage')
const { emptyHistory, MAX_TEXT, remember, textContent } = require('../dist/main/history')

function fixture() {
  const state = emptyHistory()
  let sequence = 0
  const clipboard = {
    value: 'before startup', reads: 0,
    sequence: () => sequence,
    set(value) { clipboard.value = value; sequence++ },
    read: async () => { clipboard.reads++; return textContent(clipboard.value) },
    write: async item => clipboard.set(item.label),
  }
  const store = { save: async () => {}, flush: async () => {} }
  const controller = new Controller(state, clipboard, store, () => {})
  return { state, clipboard, controller, action: (type, id) => controller.command({ type, id }) }
}

test('retains original whitespace, ignores blank/oversize text and classifies only valid HTTP(S) links', () => {
  assert.equal(textContent('  中\n文  ').label, '  中\n文  ')
  assert.equal(textContent('  \n'), null)
  assert.equal(textContent('你'.repeat(MAX_TEXT)), null)
  assert.equal(textContent('https://example.org/测试').kind, 'link')
  assert.equal(textContent('www.site').kind, 'text')
  assert.equal(textContent('javascript:alert(0)').kind, 'text')
})

test('no reading before opt-in, on start, while paused, on resume or after clear', async () => {
  const { state, clipboard, controller, action } = fixture()
  await controller.poll()
  await action('start')
  await controller.poll()
  assert.equal(clipboard.reads, 0)
  clipboard.set('first')
  await controller.poll()
  await action('pause')
  clipboard.set('private')
  await controller.poll()
  await action('start')
  await controller.poll()
  assert.equal(clipboard.reads, 1)
  assert.equal(state.entries[0].label, 'first')
  await action('clear')
  await controller.poll()
  assert.deepEqual(state.entries, [])
  assert.equal(clipboard.value, 'private')
  clipboard.set('first')
  await controller.poll()
  assert.equal(state.entries.length, 1)
})

test('external duplicate goes first with the same ID and favorite, internal copy is not recorded', async () => {
  const { state, clipboard, controller, action } = fixture()
  await action('start')
  clipboard.set('Alpha')
  await controller.poll()
  const id = state.entries[0].id
  await action('favorite', id)
  clipboard.set('Beta')
  await controller.poll()
  await action('copy', id)
  await controller.poll()
  assert.equal(clipboard.value, 'Alpha')
  assert.equal(clipboard.reads, 2)
  assert.equal(state.entries[0].label, 'Beta')
  clipboard.set('Alpha')
  await controller.poll()
  assert.equal(state.entries[0].id, id)
  assert.equal(state.entries[0].favorite, true)
  assert.equal(state.entries.length, 2)
  await action('delete', id)
  await controller.poll()
  assert.equal(state.entries.length, 1)
  assert.equal(await action('copy', id), false)
})

for (const action of ['pause', 'clear']) {
  test(action + ' invalidates an in-flight read', async () => {
    const { state, clipboard, controller } = fixture()
    const read = Promise.withResolvers()
    clipboard.read = () => read.promise
    await controller.command({ type: 'start' })
    clipboard.set('slow')
    const pending = controller.poll()
    await controller.command({ type: action })
    read.resolve(textContent('slow'))
    await pending
    assert.deepEqual(state.entries, [])
  })
}

test('eviction protects favorites and caps history at 100', () => {
  const state = emptyHistory()
  state.capture = 'recording'
  remember(state, textContent('keep'))
  state.entries[0].favorite = true
  for (let i = 0; i < 110; i++) remember(state, textContent(String(i)))
  assert.equal(state.entries.length, 100)
  assert.equal(state.entries.at(-1).label, 'keep')
  assert.equal(state.entries[0].label, '109')
  for (const item of state.entries) item.favorite = true
  assert.equal(remember(state, textContent('too many')), false)
  assert.equal(state.entries.length, 100)
})

test('restart baseline does not import the previous system clipboard', async () => {
  const { state, clipboard, controller, action } = fixture()
  await action('start')
  clipboard.set('previous')
  await controller.poll()
  await controller.stop()
  clipboard.set('during shutdown')
  const restarted = new Controller(state, clipboard, {}, () => {})
  await restarted.poll()
  assert.equal(state.entries.length, 1)
  assert.equal(state.entries[0].label, 'previous')
})

test('unreadable or newer history is never replaced', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'magicland-unit-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'data')
  await writeFile(file, 'protected')
  const store = new Store(file, { decryptStringAsync: async () => ({ result: '{"version":2}' }) })
  await assert.rejects(store.load())
  await assert.rejects(store.save(emptyHistory()))
  assert.equal(await readFile(file, 'utf8'), 'protected')
})
