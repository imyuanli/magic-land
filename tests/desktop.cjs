// Exercise the actual preload, controller, encryption and renderer without replacing
// the user's clipboard. The only system pasteboard call reads the change counter.
const { app, dialog, BrowserWindow, ClipboardItem, nativeImage, safeStorage, screen } = require('electron')
const { mkdtempSync, readFileSync, writeFileSync, mkdirSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { setTimeout: wait } = require('node:timers/promises')
const assert = require('node:assert/strict')
const { Store } = require('../dist/main/storage.js')
if (process.env.MAGICLAND_INSPECT) {
  require('../dist/main/workspace/agents.js').monitor = () => () => {}
  require('../dist/main/workspace/widgets.js').widgets = () => ({ stop() {} })
}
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
  if (process.env.MAGICLAND_SCREEN) {
    const d = screen
      .getAllDisplays()
      .find((display) => display.internal === (process.env.MAGICLAND_SCREEN === 'internal'))
    assert.ok(d, 'requested display must exist')
    // Test placement on actual connected displays without moving the user's pointer.
    screen.getCursorScreenPoint = () => ({
      x: d.bounds.x + Math.floor(d.bounds.width / 2),
      y: d.bounds.y + 5,
    })
  }
  const store = new Store(file, safeStorage)
  const simulated = {
    point: { x: -100000, y: -100000 },
    next: false,
    position: () => simulated.point,
    pressed: () => {
      const pending = simulated.next
      simulated.next = false
      return pending
    },
  }
  // Incidental mouse presses in other apps must not invalidate an automated
  // animation run. Outside dismissal has its own coordinate + focus suite.
  const { win, controller, work } = await createDesktop(
    store,
    {
      sequence: () => sequence,
      read: () => decode(items),
      write: async (item) => {
        copied = item
        sequence++
      },
    },
    simulated,
  )
  const contents = win.webContents
  const js = (code) =>
    contents.executeJavaScript(code).catch((error) => {
      throw new Error('Test command failed ' + code.slice(0, 100), { cause: error })
    })
  const click = (selector) => js('document.querySelector(' + JSON.stringify(selector) + ').click()')
  async function until(expression) {
    for (let i = 0; i < 75; i++) {
      if (await js(expression)) return
      await wait(55)
    }
    console.log(
      'metrics',
      await js(
        'JSON.stringify([document.querySelector("main").offsetWidth,document.querySelector(".workspace")?.className,document.querySelector("[title=固定面板]")?.ariaPressed,screen.availWidth])',
      ),
    )
    throw new Error('Timeout: ' + expression + ' · ' + (await js('document.body.innerText.slice(0,200)')))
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
  await until('!!document.querySelector("[data-page=clipboard]")')
  if (process.env.MAGICLAND_INSPECT) {
    await require('./inspect.cjs').inspect({ win, work, js, click, until, feed, previews })
    app.quit()
    return
  }
  if (process.env.MAGICLAND_SUMMARY) {
    const display = screen.getDisplayMatching(win.getBounds())
    const check = async (name, expected) => {
      work.publish()
      await wait(320)
      const metrics = await js(`Array.from(document.querySelectorAll('.reading'),el=>{
        const b=el.getBoundingClientRect()
        return [el.dataset.kind,b.left,b.right,b.width]
      })`)
      assert.deepEqual(
        metrics.map((m) => m[0]),
        expected,
      )
      const width = win.getBounds().width
      assert.ok(metrics[0][1] >= 0 && metrics[1][2] <= width)
      assert.ok(
        metrics[1][1] - metrics[0][2] >= (display.internal && width > 200 ? width - 112 : 8),
        'camera clearance ' + JSON.stringify(metrics),
      )
      await screenshot('compact-' + (display.internal ? 'internal' : 'external') + '-' + name)
    }
    await click('.collapse')
    await until('innerHeight<=70')
    controller.state.entries = Array(50).fill({ label: 'not in the summary' })
    controller.state.capture = 'recording'
    await check('idle', ['brand', 'date'])
    work.state.tasks = [
      { done: 0, due: 0 },
      { done: 0, due: 0 },
      { done: 0, due: 0 },
    ]
    work.state.inbox = [{ read: false }, { read: false }]
    await check('daily', ['tasks', 'inbox'])
    work.state.prefs.ai = true
    work.runtime.sessions = [{ status: '运行中' }, { status: '运行中' }]
    await check('ai', ['tasks', 'ai'])
    work.state.timer.end = Date.now() + 1112000
    await check('timer', ['timer', 'ai'])
    const t = await js('document.querySelector("[data-kind=timer]").textContent')
    await wait(1100)
    assert.notEqual(await js('document.querySelector("[data-kind=timer]").textContent'), t)
    work.state.tasks[0].due = Date.now() + 300000
    await check('due', ['due', 'timer'])
    work.state.tasks[0].due = Date.now() - 5000
    await check('overdue', ['overdue', 'timer'])
    console.log('Compact modes and live timer passed', display.id, win.getBounds())
    app.quit()
    return
  }
  if (process.env.MAGICLAND_OUTSIDE) {
    const frame = win.getBounds()
    const at = (x, y) => ({ x: frame.x + x, y: frame.y + y })
    const outside = at(2, frame.height - 10)
    const center = frame.width / 2
    const expanded = () => js('document.querySelector("main").dataset.expanded==="true"')
    const press = async (point) => {
      simulated.point = point
      simulated.next = true
      await wait(60)
      assert.ok(!simulated.next)
    }
    await wait(400)
    const dock = await js('document.querySelector(".dock").getBoundingClientRect().toJSON()')
    const main = await js('document.querySelector("main").getBoundingClientRect().toJSON()')
    assert.equal(Math.round(dock.x + dock.width / 2), center)
    assert.equal(dock.height, 36)
    assert.equal(Math.round(dock.y - main.bottom), 8)
    assert.equal(
      await js('getComputedStyle(document.querySelector(".dock")).backgroundColor'),
      'rgb(0, 0, 0)',
    )
    assert.equal(await js('document.querySelector(".dock svg").getAttribute("width")'), '15')
    await screenshot('dock')
    simulated.point = outside
    await wait(150)
    assert.ok(await expanded(), 'moving out must not close')
    await press(at(center, 100))
    await press(at(center, dock.y + dock.height / 2))
    assert.ok(await expanded(), 'clicking inside must not close')
    await click('[title=固定面板]')
    await until('document.querySelector("[title=固定面板]").ariaPressed==="true"')
    await press(outside)
    assert.ok(await expanded(), 'pinned')
    await click('[title=固定面板]')
    await until('document.querySelector("[title=固定面板]").ariaPressed==="false"')
    const picker = dialog.showOpenDialog
    let release
    dialog.showOpenDialog = () =>
      new Promise((resolve) => {
        release = resolve
      })
    const modal = js('window.island.request({op:"addFile"})')
    await wait(100)
    await press(outside)
    assert.ok(await expanded(), 'native picker')
    release({ filePaths: [], canceled: true })
    await modal
    dialog.showOpenDialog = picker
    await press(at(center, (main.bottom + dock.y) / 2))
    await until('innerHeight<=70')
    await click('.compact')
    await until('!!document.querySelector(".dock")')
    await press(at(-40, -20))
    await until('innerHeight<=70')
    console.log(
      'Panel, Dock, gap, pointer exit, external press, pin and picker passed with injected coordinates',
    )
    await click('.compact')
    await until('!!document.querySelector(".dock")')
    await wait(480)
    assert.ok(win.isFocused(), 'island must start focused')
    const other = new BrowserWindow({ width: 220, height: 110, show: false, frame: false })
    await other.loadURL('data:text/html,<button>Outside</button>')
    other.show()
    other.focus()
    await until('innerHeight<=70')
    assert.ok(other.isFocused())
    other.destroy()
    console.log('Real Electron focus transfer to another window passed')
    app.quit()
    return
  }
  if (process.env.MAGICLAND_PROFILE) {
    controller.state.entries = Array.from({ length: 50 }, (_, i) => ({
      id: String(i),
      kind: 'text',
      label: 'sample ' + i + ' ' + 'x'.repeat(32768),
      favorite: false,
      time: Date.now(),
    }))
    work.state.notes = Array.from({ length: 20 }, (_, i) => ({
      id: String(i),
      title: 'note ' + i,
      body: 'a'.repeat(64000),
      updated: 0,
      group: '',
      starred: false,
    }))
    console.log(
      'available displays',
      screen.getAllDisplays().map((d) => [d.id, d.internal, d.displayFrequency]),
    )
    await require('./motion.cjs').profile(win, screen.getDisplayMatching(win.getBounds()), js, until)
    app.quit()
    return
  }
  if (process.env.MAGICLAND_PAGES) {
    const request = (action) => js('window.island.request(' + JSON.stringify(action) + ')')
    await request({ op: 'prefs', patch: { cards: ['tasks', 'ai', 'clipboard', 'inbox', 'notes', 'links'] } })
    await request({ op: 'task', task: { title: '确认首页动效', priority: 'high' } })
    await request({ op: 'task', task: { title: '检查外接显示器布局' } })
    await request({ op: 'task', task: { title: '更新文档' } })
    await request({ op: 'done', id: work.state.tasks[0].id })
    await request({
      op: 'note',
      note: {
        id: 'example',
        title: '工作记录',
        body: '动态岛切页验证',
        group: '设计',
        updated: Date.now(),
        starred: false,
      },
    })
    await request({
      op: 'link',
      link: {
        id: 'example',
        title: 'GitHub',
        url: 'https://github.com',
        group: '开发',
        local: false,
        icon: '',
      },
    })
    await js('window.island.command({type:"start"})')
    await feed({ 'text/plain': 'Magicland · 本机剪贴板' })
    for (const theme of ['dark', 'light']) {
      await request({ op: 'prefs', patch: { theme } })
      for (const key of process.env.MAGICLAND_PAGES.split(',')) {
        await click('[data-page=' + key + ']')
        await until(
          '!!document.querySelector("[data-page=' +
            key +
            '][aria-pressed=true]") && document.querySelectorAll(".page").length===1',
        )
        await screenshot(theme + '-' + key)
        const state = await js(`(()=>{
          const p = document.querySelector('.page')
          const sc = p.querySelector('.scroll') || p
          return [document.documentElement.classList.contains('dark'), getComputedStyle(document.body).backgroundColor,sc.scrollWidth-sc.clientWidth, !!p.querySelector('[data-slot]'),p.innerText.slice(0,30)]
        })()`)
        console.log(key, state)
        assert.equal(state[0], theme === 'dark')
        assert.equal(state[1], 'rgba(0, 0, 0, 0)')
        assert.ok(state[2] <= 1 && state[3] && state[4])
      }
    }
    app.quit()
    return
  }
  await screenshot('home')
  if (process.env.MAGICLAND_SLIDE) {
    const switchPage = async (page, direction) => {
      await click('[data-page=' + page + ']')
      await until('!!document.querySelector(".page[inert]")')
      const samples = await js(`(async()=>{
        const result = []
        for (let i=0;i<30;i++) {
          const p=document.querySelector('.page:not([inert])')
          const m=new DOMMatrixReadOnly(getComputedStyle(p).transform)
          result.push([m.m41,m.m42,document.querySelector('.dock-highlight').getBoundingClientRect().top])
          await new Promise(requestAnimationFrame)
        }
        return result
      })()`)
      assert.ok(samples.every(([x, y, top]) => y === 0 && top === samples[0][2]))
      assert.ok(samples.some(([x]) => x * direction > 0.1))
      await until('document.querySelectorAll(".page").length===1')
    }
    await switchPage('clipboard', 1)
    await switchPage('tasks', -1)
    await js(`for(const k of ['notes','settings'])document.querySelector('[data-page='+k+']').click()`)
    await until(
      '!!document.querySelector("[data-page=settings][aria-pressed=true]") && document.querySelectorAll(".page").length===1',
    )
    console.log('Horizontal transitions and 2 rapid switches passed')
    app.quit()
    return
  }
  await click('[title=固定面板]')
  await click('[title=放大]')
  await until(
    'document.querySelector("main").offsetWidth>=890 && !!document.querySelector("[aria-pressed=true][title=固定面板]")',
  )
  await screenshot('expanded')
  await click('[title=缩小]')
  await click('[title=固定面板]')
  await until('document.querySelector("main").offsetWidth<=508')
  await click('[data-page=clipboard]')
  await js('window.island.request({op:"prefs",patch:{start:"clipboard"}})')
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
  for (let y = 0; y < 60; y++)
    for (let x = 0; x < 80; x++) {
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
  await click('li:nth-child(2) .details')
  await until('!!document.querySelector("pre")')
  await js('Array.from(document.querySelectorAll("button")).find(b=>b.innerText==="存笔记").click()')
  await js('Array.from(document.querySelectorAll("button")).find(b=>b.innerText==="存链接").click()')
  await click('[data-page=notes]')
  await until('!!document.querySelector("button.note-open")')
  await click('button.note-open')
  await until('!!document.querySelector("textarea")')
  await js('document.querySelector("textarea").focus()')
  await contents.insertText('自动保存')
  await click('[data-page=links]')
  await until('!!document.querySelector(".launch")')
  await screenshot('links')
  assert.ok(work.state.notes[0].body.includes('自动保存'))
  const roundtrip = await work.store.decode(readFileSync(work.store.file))
  assert.equal(roundtrip.notes[0].body, work.state.notes[0].body)
  assert.equal(roundtrip.links[0].url, 'https://www.figma.com/design/magicland')
  assert.equal(readFileSync(work.store.file).includes('figma'), false)
  await click('[data-page=clipboard]')
  await until('!!document.querySelector(".history")')
  console.log('Clipboard transfers, note auto-save on switch and encrypted workspace passed')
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
  await js(
    'document.querySelector(".history [role=tab]:nth-child(4)").dispatchEvent(new MouseEvent("mousedown",{bubbles:true,button:0}))',
  )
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
  await js(
    'document.querySelector("input").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))',
  )
  await until('!!document.querySelector(".compact")')
  assert.ok(copied.label.includes('github'))
  await click('.compact')
  await until('!!document.querySelector(".delete")')
  await click('.delete')
  await until('!!document.querySelector("[role=alertdialog]")')
  await click('button[value=clear]')
  await until('!document.querySelector("[role=alertdialog]")')
  await until('document.querySelectorAll("li").length === 4')
  await click('footer button')
  await until('!!document.querySelector("[role=alertdialog]")')
  await click('button[value=cancel]')
  await until('!document.querySelector("[role=alertdialog]")')
  assert.equal(controller.state.entries.length, 4)
  await click('footer button')
  await until('!!document.querySelector("[role=alertdialog]")')
  await click('button[value=clear]')
  await until('!!document.querySelector(".empty")')
  await controller.poll()
  await store.flush()
  assert.equal((await store.load()).entries.length, 0)
  console.log('Pause, resume, filtering, copy, keyboard search, delete, cancel and clear passed')
  const request = (action) => js('window.island.request(' + JSON.stringify(action) + ')')
  await click('[data-page=tasks]')
  await until('!!document.querySelector("form input")')
  await js('document.querySelector("form input").focus()')
  await contents.insertText('确认工作台动效')
  await click('form .round')
  await until('!!document.querySelector(".task-check")')
  await click('.task-check')
  await until('document.body.innerText.includes("撤销")')
  await request({
    op: 'task',
    task: {
      title: '和设计师过一遍交互',
      due: Date.now() + 900000,
      remind: Date.now() + 60000,
      priority: 'high',
    },
  })
  await screenshot('tasks')
  await click('button[aria-label=编辑]')
  await until('!!document.querySelector("[aria-label=选择日期]")')
  await click('[aria-label=选择日期]')
  await until('!!document.querySelector("[data-slot=popover-content] table")')
  await wait(220)
  assert.ok(
    await js(`(()=>{
    const p=document.querySelector('[data-slot=popover-content]').getBoundingClientRect()
    const m=document.querySelector('main').getBoundingClientRect()
    return p.left>=m.left && p.right<=m.right && p.bottom<=m.bottom && p.top>=m.top
  })()`),
  )
  await js('document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true,cancelable:true}))')
  await until(
    '!document.querySelector("[data-slot=popover-content]") && !!document.querySelector("[aria-label=选择日期]")',
  )
  console.log('Calendar bounds and Escape passed')
  await click('.collapse')
  await until('innerHeight<=70')
  const focused = win.isFocused()
  await work.tick(Date.now() + 61000)
  await until('!!document.querySelector(".notice-bar") && document.querySelector("main").offsetWidth>390')
  assert.equal(win.isFocused(), focused)
  await screenshot('reminder')
  await click('.notice-bar .chip')
  await until('innerHeight<=70')
  assert.equal(work.state.tasks[0].fired, 0)
  console.log('Quick task, completion, compact reminder without focus change and snooze passed')
  await click('.compact')
  await until('!!document.querySelector(".dock")')
  await click('[title=固定面板]')
  await until('!!document.querySelector("[title=固定面板][aria-pressed=true]")')
  await request({ op: 'prefs', patch: { cards: ['tasks', 'timer', 'links', 'inbox', 'notes', 'clipboard'] } })
  await click('[data-page=home]')
  await click('[title=放大]')
  await until('document.querySelector("main").offsetWidth>=890')
  await screenshot('workspace')
  for (const name of ['widgets', 'settings', 'translate', 'ai', 'inbox']) {
    await click('[data-page=' + name + ']')
    await until(
      '!!document.querySelector("[data-page=' +
        name +
        '][aria-pressed=true]") && !!document.querySelector(".page .scroll")',
    )
    await screenshot(name)
    assert.equal(
      await js(
        'document.querySelector(".scroll").scrollWidth<=document.querySelector(".scroll").clientWidth',
      ),
      true,
      name,
    )
  }
  await click('.card button.left')
  await until('!!document.querySelector("input[placeholder=待办标题]")')
  assert.equal(
    await js('document.querySelector("input[placeholder=待办标题]").value'),
    work.state.tasks[0].title,
  )
  console.log('Opening an inbox reminder returns to its task')
  const saved = join(dir, 'backup.magicland')
  // Route only this isolated test app's native pickers into its temporary profile.
  dialog.showSaveDialog = async () => ({ filePath: saved, canceled: false })
  dialog.showOpenDialog = async () => ({ filePaths: [saved], canceled: false })
  dialog.showMessageBox = async () => ({ response: 1 })
  await request({ op: 'backup' })
  assert.ok(!readFileSync(saved).includes('figma'))
  const tempId = await request({ op: 'task', task: { title: 'only after snapshot' } })
  assert.ok(work.state.tasks.some((t) => t.id === tempId))
  await request({ op: 'restore' })
  assert.ok(!work.state.tasks.some((t) => t.id === tempId))
  assert.equal(work.state.notes.length, 1)
  console.log('Encrypted backup and restore via isolated dialog fixtures passed')
  app.quit()
}
const timeout = setTimeout(() => {
  console.error('Desktop test timeout')
  app.exit(1)
}, 180000)
run()
  .catch((error) => {
    console.error(error)
    app.exit(1)
  })
  .finally(() => clearTimeout(timeout))
