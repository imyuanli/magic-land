// Exercise the actual preload, controller, encryption and renderer without replacing
// the user's clipboard. The only system pasteboard call reads the change counter.
const { app, ClipboardItem, nativeImage, safeStorage, screen } = require('electron')
const { mkdtempSync, readFileSync, writeFileSync, mkdirSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { setTimeout: wait } = require('node:timers/promises')
const assert = require('node:assert/strict')
const { Store } = require('../dist/main/storage.js')
const { createDesktop } = require('../dist/main/desktop.js')
const { decode, systemSequence } = require('../dist/main/clipboard.js')

const dir = mkdtempSync(join(tmpdir(), 'magicland-test-'))
const file = join(dir, 'history.bin')
const previews = join(__dirname, '..', 'dist', 'preview')
mkdirSync(previews, { recursive: true })
app.setPath('userData', dir)
if (process.env.MAGICLAND_REDUCED) app.commandLine.appendSwitch('force-prefers-reduced-motion')
if (process.platform === 'darwin') app.setActivationPolicy('accessory')

async function run() {
  await app.whenReady()
  assert.ok(Number.isFinite(systemSequence()()))
  console.log('Native clipboard sequence is available')
  let sequence = 0
  let items = []
  let copied
  const store = new Store(file, safeStorage)
  const { win, controller } = await createDesktop(store, {
    sequence: () => sequence,
    read: () => decode(items),
    write: async item => { copied = item; sequence++ },
  })
  const contents = win.webContents
  const js = code => contents.executeJavaScript(code)
  const click = selector => js('document.querySelector(' + JSON.stringify(selector) + ').click()')
  async function until(expression) {
    for (let i = 0; i < 75; i++) {
      if (await js(expression)) return
      await wait(55)
    }
    throw new Error('Timeout: ' + expression + ' · ' + await js('document.body.innerText.slice(0,200)'))
  }
  async function screenshot(name) {
    await wait(550)
    const image = await contents.capturePage()
    writeFileSync(join(previews, name + '.png'), image.toPNG())
  }
  async function feed(data) {
    items = [new ClipboardItem(data)]
    sequence++
    await controller.poll()
  }
  await until('document.querySelector(".primary") !== null')
  const display = screen.getDisplayMatching(win.getBounds())
  console.log('Window', win.getBounds(), 'screen', display.bounds, 'work area', display.workArea)
  await screenshot('welcome')
  await click('.primary')
  await until('!!document.querySelector(".history")')
  await feed({ 'text/plain': '第一版 · 剪贴板交互细节' })
  await until('document.querySelectorAll("li").length === 1')
  await click('.star')
  await until('!!document.querySelector(".star.saved")')
  await feed({ 'text/plain': 'https://github.com/imyuanli/magic-land' })
  const bytes = Buffer.alloc(80 * 60 * 4, 255)
  for (let y = 0; y < 60; y++) for (let x = 0; x < 80; x++) {
    const offset = (y * 80 + x) * 4
    bytes[offset] = Math.min(255, 200 + x - y)
    bytes[offset + 1] = 190 - 2 * y
    bytes[offset + 2] = Math.max(0, 180 - 2 * x)
  }
  const png = nativeImage.createFromBitmap(bytes, { width: 80, height: 60 }).toPNG()
  await feed({ 'image/png': new Blob([new Uint8Array(png)], { type: 'image/png' }) })
  await feed({ 'text/plain': 'https://www.figma.com/design/magicland' })
  await feed({ 'text/plain': '明早 10:30，确认第二版动效和多屏适配。' })
  await until('document.querySelectorAll("li").length === 5 && !!document.querySelector("li img")')
  await screenshot('history')
  await require('./motion.cjs')(win, display, js, until)
  await store.flush()
  assert.equal(readFileSync(file).includes('figma'), false)
  const reloaded = await new Store(file, safeStorage).load()
  assert.equal(reloaded.entries.length, 5)
  assert.equal(reloaded.entries.at(-1).favorite, true)
  assert.equal(reloaded.entries[2].png, png.toString('base64'))
  console.log('Encrypted round trip with text, links, image and favorite passed')
  await click('.capture')
  await until('!!document.querySelector(".paused")')
  await feed({ 'text/plain': 'ignored' })
  await click('.capture')
  await until('!document.querySelector(".paused")')
  await controller.poll()
  assert.equal(controller.state.entries.length, 5)
  await click('nav button:nth-child(4)')
  await until('document.querySelectorAll("li").length === 1')
  await click('.item')
  await until('!!document.querySelector(".compact")')
  assert.equal(copied.kind, 'image')
  await screenshot('compact')
  await click('.compact')
  await until('!!document.querySelector("input")')
  await js('document.querySelector("input").focus()')
  await contents.insertText('github')
  await until('document.querySelectorAll("li").length === 1')
  await js('document.querySelector("input").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))')
  await until('!!document.querySelector(".compact")')
  assert.ok(copied.label.includes('github'))
  await click('.compact')
  await until('!!document.querySelector(".delete")')
  await click('.delete')
  await until('document.querySelectorAll("li").length === 4')
  await click('footer button')
  await until('!!document.querySelector("dialog:modal")')
  await click('button[value=cancel]')
  await until('!document.querySelector("dialog:modal")')
  assert.equal(controller.state.entries.length, 4)
  await click('footer button')
  await click('button[value=clear]')
  await until('!!document.querySelector(".empty")')
  await controller.poll()
  await store.flush()
  assert.equal((await store.load()).entries.length, 0)
  console.log('Pause, resume, filtering, copy, keyboard search, delete, cancel and clear passed')
  app.quit()
}
const timeout = setTimeout(() => { console.error('Desktop test timeout'); app.exit(1) }, 60000)
run().catch(error => { console.error(error); app.exit(1) }).finally(() => clearTimeout(timeout))
