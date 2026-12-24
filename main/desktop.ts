import { app, BrowserWindow, globalShortcut, ipcMain, Menu, nativeImage, screen, Tray } from 'electron'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Controller, type ClipboardPort } from './controller'
import type { Command, Snapshot } from './contracts'
import { emptyHistory } from './history'
import { compactBounds, compactSize, insideIsland } from './hitArea'
import type { Store } from './storage'

const mac = process.platform === 'darwin'
const accelerator = 'CommandOrControl+Shift+Space'
const documentPath = join(__dirname, '../ui/index.html')

function placement(display: Electron.Display) {
  const { bounds, workArea } = display
  const inset = workArea.y - bounds.y
  // Reserve the camera strip on internal MacBook screens with a tall menu bar.
  const notch = mac && display.internal && inset >= 30 ? Math.min(inset, 50) : 0
  const width = Math.min(556, workArea.width)
  const height = Math.min(526, workArea.height)
  const x = Math.round(workArea.x + (workArea.width - width) / 2)
  const y = notch ? bounds.y : workArea.y
  return { notch, rect: { x, y, width, height } }
}

function trayIcon() {
  const data = Buffer.alloc(36 * 36 * 4)
  const rows = [
    '     ######     ',
    '    ##    ##    ',
    '  ###      ###  ',
    ' ## ######## ## ',
    ' ##          ## ',
    ' ##          ## ',
    ' ##   ####   ## ',
    ' ##          ## ',
    ' ##   ####   ## ',
    ' ##          ## ',
    ' ##   ###    ## ',
    ' ##          ## ',
    ' ##          ## ',
    '  ############  ',
  ]
  rows.forEach((row, y) => [...row].forEach((pixel, x) => {
    if (pixel !== '#') return
    const offset = ((y * 2 + 4) * 36 + 2 * x + 2) * 4
    data.fill(255, offset, offset + 8)
    data.fill(255, offset + 144, offset + 152)
  }))
  const image = nativeImage.createFromBitmap(data, { width: 36, height: 36, scaleFactor: 2 })
  if (mac) image.setTemplateImage(true)
  return image
}

export async function createDesktop(store: Store, clipboard: ClipboardPort) {
  let loadError = ''
  const history = await store.load().catch(() => {
    loadError = '原历史未能解锁，本次记录仅留在内存'
    return emptyHistory()
  })
  let expanded = history.capture === 'new'
  let screenId = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).id
  const placementForScreen = () => placement(
    screen.getAllDisplays().find(d => d.id === screenId) ?? screen.getPrimaryDisplay(),
  )
  let { notch, rect } = placementForScreen()
  let compact = compactSize(notch)
  let fitted = !expanded
  let shape = compact
  const win = new BrowserWindow({
    ...(fitted ? compactBounds(rect, compact) : rect),
    title: 'Magicland', show: false, frame: false, transparent: true,
    backgroundColor: '#00000000', hasShadow: false, resizable: false,
    fullscreenable: false, maximizable: false, minimizable: false, skipTaskbar: true,
    alwaysOnTop: true, acceptFirstMouse: true, autoHideMenuBar: true,
    ...(mac ? { type: 'panel', enableLargerThanScreen: true } : {}),
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false,
    },
  })
  win.setAlwaysOnTop(true, mac ? 'screen-saver' : 'floating')
  if (mac) win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', event => event.preventDefault())
  win.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))

  const tray = new Tray(trayIcon())
  tray.setToolTip('Magicland · 剪贴板')
  let shortcut = ''
  const controller = new Controller(history, clipboard, store, publish, loadError)
  function publish() {
    if (win.isDestroyed()) return
    const state: Snapshot = {
      expanded, notch, compact, shortcut, capture: history.capture,
      warning: controller.warning, count: history.entries.length,
      clips: expanded ? history.entries.map(({ png: _png, ...clip }) => clip) : [],
    }
    win.webContents.send('island:state', state)
  }

  // The resting island is a normal clickable window. Only its expanded canvas
  // needs click-through. Use the live screen position even if no DOM move arrived.
  let ignoring = false
  let openingAt = -Infinity
  let previewOnly = false
  let blurTimer: NodeJS.Timeout | undefined
  function syncPointer() {
    const ignore = !fitted && !insideIsland(rect, shape, screen.getCursorScreenPoint())
    if (previewOnly && ignore) close()
    if (ignore === ignoring) return
    ignoring = ignore
    win.setIgnoreMouseEvents(ignore, { forward: ignore })
  }
  function resizeFrame() {
    win.setBounds(fitted ? compactBounds(rect, compact) : rect)
    syncPointer()
  }
  function reposition() {
    const placement = placementForScreen()
    notch = placement.notch
    compact = compactSize(notch)
    rect = placement.rect
    fitted = !expanded
    if (fitted) shape = compact
    resizeFrame()
    publish()
  }
  function open(followCursor = true) {
    clearTimeout(blurTimer)
    previewOnly = false
    openingAt = performance.now()
    if (followCursor && !expanded) {
      screenId = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).id
    }
    expanded = true
    reposition()
    win.show()
    win.focus()
  }
  function close() {
    if (!expanded) return
    clearTimeout(blurTimer)
    previewOnly = false
    expanded = false
    publish()
    if (win.isFocused()) win.blur()
  }
  function toggle() {
    if (expanded) close()
    else open()
  }
  const registered = globalShortcut.register(accelerator, toggle)
  if (registered) shortcut = mac ? '⇧ ⌘ 空格' : 'Ctrl + Shift + Space'
  function menu() {
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: '打开剪贴板', click: () => open() },
      ...(history.capture === 'new' ? [] : [{
        label: history.capture === 'recording' ? '暂停记录' : '继续记录',
        click: () => { void command({ type: history.capture === 'recording' ? 'pause' : 'start' }) },
      }]),
      { type: 'separator' }, { label: '退出 Magicland', click: () => app.quit() },
    ]))
  }
  menu()
  async function command(action: Command) {
    if (action.type === 'open') { open(false); return true }
    if (action.type === 'close') { close(); return true }
    const success = await controller.command(action)
    if (success && action.type === 'copy') close()
    if (action.type === 'start' || action.type === 'pause') menu()
    return success
  }

  const trusted = (event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) =>
    event.sender === win.webContents && event.senderFrame === win.webContents.mainFrame &&
    event.senderFrame.url === pathToFileURL(documentPath).href
  ipcMain.on('island:ready', event => { if (trusted(event)) publish() })
  ipcMain.handle('island:command', (event, action: Command) => {
    if (!trusted(event) || !action || typeof action.type !== 'string') return false
    return command(action)
  })
  ipcMain.on('island:frame', (event, width: number, height: number) => {
    if (!trusted(event) || !Number.isFinite(width) || !Number.isFinite(height)) return
    shape = { width, height }
    if (!expanded && !fitted && width <= compact.width && height <= compact.height) {
      fitted = true
      resizeFrame()
    } else syncPointer()
  })
  ipcMain.on('island:pointer', event => { if (trusted(event)) syncPointer() })
  const pointerTimer = setInterval(() => { if (!fitted) syncPointer() }, 50)
  win.on('focus', () => {
    clearTimeout(blurTimer)
    previewOnly = false
  })
  win.on('blur', () => {
    if (!expanded) return
    // A nonactivating macOS panel can lose key status during the opening click.
    // Do not steal focus back. Let the user finish that click over the island.
    if (performance.now() - openingAt >= 180) return close()
    clearTimeout(blurTimer)
    blurTimer = setTimeout(() => {
      if (!expanded || win.isFocused()) return
      previewOnly = insideIsland(rect, shape, screen.getCursorScreenPoint())
      if (!previewOnly) close()
    }, 85)
  })
  win.on('close', event => { event.preventDefault(); close() })
  screen.on('display-metrics-changed', reposition)
  screen.on('display-removed', reposition)
  app.on('activate', () => open())
  app.on('second-instance', () => open())

  const timer = setInterval(() => void controller.poll(), 250)
  let quitting = false
  app.on('before-quit', event => {
    if (quitting) return
    quitting = true
    event.preventDefault()
    clearInterval(timer)
    clearInterval(pointerTimer)
    clearTimeout(blurTimer)
    if (registered) globalShortcut.unregister(accelerator)
    tray.destroy()
    void controller.stop().finally(() => app.exit(0))
  })
  await win.loadFile(documentPath)
  win.showInactive()
  resizeFrame()
  return { win, controller }
}
