import { readCameras, type Camera } from './safeArea'
import { dueSoon, overview } from './workspace/summary'
import { pressReader } from './outside'
import { existsSync } from 'node:fs'
import { backup } from './workspace/backup'
import { windowsFullscreen } from './workspace/fullscreen'
import { widgets } from './workspace/widgets'
import { selectedText } from './workspace/translate'
import { webURL } from './workspace/links'
import { randomUUID } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { monitor } from './workspace/agents'
import {
  dialog,
  shell,
  powerMonitor,
  Notification,
  app,
  safeStorage,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  screen,
  Tray,
} from 'electron'
import { basename, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Controller, type ClipboardPort } from './controller'
import type { Command, Snapshot } from './contracts'
import { emptyHistory } from './history'
import { compactBounds, compactSize, insideDock, insideIsland } from './hitArea'
import type { Store } from './storage'

import { WorkspaceController } from './workspace/controller'
import { WorkspaceStore } from './workspace/store'
import { viewFor } from './workspace/view'
import { modules, type Page, type Request } from './workspace/model'
const mac = process.platform === 'darwin'
const defaultKey = 'CommandOrControl+Shift+Space'
const documentPath = join(__dirname, '../ui/index.html')

function placement(display: Electron.Display, camera?: Camera) {
  const { bounds, workArea } = display
  const inset = workArea.y - bounds.y
  // Reserve the camera strip on internal MacBook screens with a tall menu bar.
  const notch = camera?.height ?? (mac && display.internal && inset >= 30 ? Math.min(inset, 50) : 0)
  const width = Math.min(984, workArea.width)
  const height = Math.min(724, workArea.height)
  const x = Math.round(
    notch ? bounds.x + (bounds.width - width) / 2 : workArea.x + (workArea.width - width) / 2,
  )
  const y = notch ? bounds.y : workArea.y
  return { notch, compact: compactSize(notch, camera?.width), rect: { x, y, width, height } }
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
  rows.forEach((row, y) =>
    [...row].forEach((pixel, x) => {
      if (pixel !== '#') return
      const offset = ((y * 2 + 4) * 36 + 2 * x + 2) * 4
      data.fill(255, offset, offset + 8)
      data.fill(255, offset + 144, offset + 152)
    }),
  )
  const image = nativeImage.createFromBitmap(data, { width: 36, height: 36, scaleFactor: 2 })
  if (mac) image.setTemplateImage(true)
  return image
}

export async function createDesktop(
  store: Store,
  clipboard: ClipboardPort,
  pointer = { position: () => screen.getCursorScreenPoint(), pressed: pressReader() },
) {
  let loadError = ''
  const history = await store.load().catch(() => {
    loadError = '原历史未能解锁，本次记录仅留在内存'
    return emptyHistory()
  })
  const work = new WorkspaceController(
    new WorkspaceStore(join(app.getPath('userData'), 'workspace-v1.bin'), safeStorage),
    publish,
  )
  await work.load()
  let page: Page = work.state.prefs.start
  let target: string | undefined
  let opening = 0
  let wide = false,
    pinned = false,
    dockWidth = 0
  let expanded = history.capture === 'new' && !existsSync(work.store.file)
  let hidden = false
  let dialogOpen = false
  let screenId =
    work.state.prefs.screen === 'primary'
      ? screen.getPrimaryDisplay().id
      : screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).id
  let cameras = await readCameras()
  const placementForScreen = () => {
    const display = screen.getAllDisplays().find((d) => d.id === screenId) ?? screen.getPrimaryDisplay()
    return placement(display, cameras[display.id])
  }
  let { notch, rect, compact } = placementForScreen()
  let fitted = !expanded
  let shape = compact
  const win = new BrowserWindow({
    ...(fitted ? compactBounds(rect, compact) : rect),
    title: 'Magicland',
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    fullscreenable: false,
    maximizable: false,
    minimizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    acceptFirstMouse: true,
    autoHideMenuBar: true,
    ...(mac ? { type: 'panel', enableLargerThanScreen: true } : {}),
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  })
  win.setAlwaysOnTop(true, mac ? 'screen-saver' : 'floating')
  function spaces() {
    if (mac)
      win.setVisibleOnAllWorkspaces(true, {
        visibleOnFullScreen: !work.state.prefs.fullscreen,
        skipTransformProcessType: true,
      })
  }
  spaces()
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))

  const tray = new Tray(trayIcon())
  tray.setToolTip('Magicland')
  let shortcut = ''
  const controller = new Controller(history, clipboard, store, publish, loadError)
  let summary = overview(work.state, work.runtime)
  let homeRefreshAt = 0
  function publish() {
    if (win.isDestroyed()) return
    if (work.activity && fitted) {
      fitted = false
      resizeFrame()
    }
    const now = Date.now()
    summary = overview(work.state, work.runtime, now)
    // Re-sort an open overview when the next task enters the 15-minute window.
    homeRefreshAt =
      expanded && page === 'home' && summary.nextDue > now + dueSoon ? summary.nextDue - dueSoon : 0
    const state: Snapshot = {
      overview: summary,
      ...viewFor(expanded ? page : null, work.state, work.runtime, history.entries),
      target,
      opening,
      page,
      wide,
      pinned,
      activity: work.activity,
      expanded,
      notch,
      compact,
      packaged: app.isPackaged,
      shortcut,
      capture: history.capture,
      warning: controller.warning,
      count: history.entries.length,
    }
    win.webContents.send('island:state', state)
  }

  // The resting island is a normal clickable window. Only its expanded canvas
  // needs click-through. Use the live screen position even if no DOM move arrived.
  let ignoring = false
  let openingAt = -Infinity
  let blurTimer: NodeJS.Timeout | undefined
  let pointerTimer: NodeJS.Timeout | undefined
  function syncPointer(checkPress = false) {
    const pressed = checkPress && expanded && pointer.pressed()
    const point = pointer.position()
    const inside =
      insideIsland(rect, shape, point) || (expanded && insideDock(rect, shape.height, dockWidth, point))
    const ignore = !fitted && !inside
    if (pressed && !inside && !pinned && !dialogOpen) close()
    if (ignore === ignoring) return
    ignoring = ignore
    win.setIgnoreMouseEvents(ignore, { forward: ignore })
  }
  function trackPointer() {
    if (fitted) {
      clearInterval(pointerTimer)
      pointerTimer = undefined
    } else if (!pointerTimer) {
      pointerTimer = setInterval(() => syncPointer(true), 12)
    }
  }
  function resizeFrame() {
    trackPointer()
    const targetBounds = fitted ? compactBounds(rect, compact) : rect
    const bounds = win.getBounds()
    if (
      bounds.x !== targetBounds.x ||
      bounds.y !== targetBounds.y ||
      bounds.width !== targetBounds.width ||
      bounds.height !== targetBounds.height
    )
      win.setBounds(targetBounds)
    syncPointer()
  }
  function reposition() {
    const placement = placementForScreen()
    notch = placement.notch
    compact = placement.compact
    rect = placement.rect
    fitted = !expanded && !work.activity
    if (fitted) shape = compact
    resizeFrame()
    publish()
  }
  function open(followCursor = true) {
    clearTimeout(blurTimer)
    // Discard the press which opened the island and any activity while closed.
    pointer.pressed()
    openingAt = performance.now()
    if (!expanded) opening++
    if (!expanded) page = work.activity ? 'inbox' : work.state.prefs.start
    if (followCursor && !expanded) {
      screenId =
        work.state.prefs.screen === 'primary'
          ? screen.getPrimaryDisplay().id
          : screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).id
    }
    expanded = true
    reposition()
    hidden = false
    win.show()
    win.focus()
  }
  function close() {
    if (!expanded) return
    clearTimeout(blurTimer)
    target = undefined
    work.runtime.translationInput = undefined
    pinned = false
    expanded = false
    publish()
    if (win.isFocused()) win.blur()
  }
  function toggle() {
    if (expanded) close()
    else open()
  }
  let accelerator = ''
  function register(key: string) {
    if (key === accelerator && key) return true
    if (!/^CommandOrControl\+Shift\+(Space|[A-Z])$/.test(key) || !globalShortcut.register(key, toggle))
      return false
    if (accelerator) globalShortcut.unregister(accelerator)
    accelerator = key
    shortcut =
      (mac ? '⇧ ⌘ ' : 'Ctrl + Shift + ') +
      key
        .split('+')
        .pop()!
        .replace('Space', mac ? '空格' : 'Space')
    return true
  }
  if (!register(work.state.prefs.shortcut)) register(defaultKey)
  function showTranslation(text: string) {
    target = undefined
    work.runtime.translationInput = text
    if (!expanded) open()
    page = 'translate'
    publish()
  }
  const translateKey = 'CommandOrControl+Shift+Y'
  if (
    globalShortcut.register(translateKey, async () => {
      const selected = await selectedText()
      const clip = selected ? null : await clipboard.read().catch(() => null)
      showTranslation(selected || (clip && clip.kind !== 'image' ? clip.label : ''))
    })
  )
    work.runtime.translationKey = mac ? '⇧ ⌘ Y' : 'Ctrl + Shift + Y'
  function menu() {
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: '打开工作台', click: () => open() },
        {
          label: '打开剪贴板',
          click: () => {
            open()
            page = 'clipboard'
            publish()
          },
        },
        ...(history.capture === 'new'
          ? []
          : [
              {
                label: history.capture === 'recording' ? '暂停记录' : '继续记录',
                click: () => {
                  void command({ type: history.capture === 'recording' ? 'pause' : 'start' })
                },
              },
            ]),
        { type: 'separator' },
        { label: '退出 Magicland', click: () => app.quit() },
      ]),
    )
  }
  menu()
  async function command(action: Command) {
    if (action.type === 'open') {
      open(false)
      return true
    }
    if (action.type === 'close') {
      close()
      return true
    }
    if (action.type === 'page' && modules.includes(action.page)) {
      if (page === action.page && !action.target) return true
      target = action.target
      page = action.page
      publish()
      return true
    }
    if (action.type === 'pin') {
      pinned = !pinned
      publish()
      return true
    }
    if (action.type === 'wide') {
      wide = !wide
      publish()
      return true
    }
    const success = await controller.command(action)
    if (success && action.type === 'copy' && !pinned) close()
    if (action.type === 'start' || action.type === 'pause') menu()
    return success
  }

  const trusted = (event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) =>
    event.sender === win.webContents &&
    event.senderFrame === win.webContents.mainFrame &&
    event.senderFrame.url === pathToFileURL(documentPath).href
  ipcMain.on('island:ready', (event) => {
    if (trusted(event)) publish()
  })
  ipcMain.handle('island:command', (event, action: Command) => {
    if (!trusted(event) || !action || typeof action.type !== 'string') return false
    return command(action)
  })
  ipcMain.handle('workspace:request', async (event, req: Request) => {
    if (!trusted(event)) throw Error('无效来源')
    const modal = ['local', 'addFile', 'saveMarkdown', 'backup', 'restore'].includes(req.op)
    if (modal) dialogOpen = true
    try {
      if (req.op === 'prefs') {
        const previous = accelerator
        if (req.patch.login !== undefined && !app.isPackaged) throw Error('请在安装版中设置登录启动')
        if (req.patch.shortcut !== undefined && !register(req.patch.shortcut))
          throw Error('快捷键不可用，已保留原设置')
        try {
          await work.handle(req)
        } catch (e) {
          if (previous) register(previous)
          throw e
        }
        if (req.patch.login !== undefined) app.setLoginItemSettings({ openAtLogin: req.patch.login })
        if (req.patch.fullscreen !== undefined) spaces()
        if (req.patch.screen) {
          screenId =
            req.patch.screen === 'primary'
              ? screen.getPrimaryDisplay().id
              : screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).id
          reposition()
        }
        return ''
      }
      if (req.op === 'backup' || req.op === 'restore') {
        const result = await backup(win, work, req.op === 'restore')
        if (req.op === 'restore' && result) {
          screenId =
            work.state.prefs.screen === 'primary'
              ? screen.getPrimaryDisplay().id
              : screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).id
          reposition()
          spaces()
        }
        return result
      }
      if (req.op === 'media') {
        if (await widgetService.media(req.key)) publish()
        return ''
      }
      if (req.op === 'addFile' || req.op === 'drop' || req.op === 'clearFiles' || req.op === 'file') {
        const r = work.runtime
        if (req.op === 'file' && r.files.includes(req.path)) {
          if (req.remove) r.files = r.files.filter((v) => v !== req.path)
          else shell.showItemInFolder(req.path)
        } else if (req.op === 'clearFiles') r.files = []
        else if (req.op === 'drop' || req.op === 'addFile') {
          const paths =
            req.op === 'drop'
              ? req.paths
              : (await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'] })).filePaths
          r.files = [...new Set([...paths.filter(Boolean), ...r.files])].slice(0, 30)
        }
        publish()
        return ''
      }
      if (req.op === 'input') {
        const input = work.runtime.translationInput || ''
        work.runtime.translationInput = undefined
        publish()
        return input
      }
      if (req.op === 'fromClipboard') {
        const clip = await clipboard.read()
        return clip && clip.kind !== 'image' ? clip.label : ''
      }
      if (req.op === 'fromClip' || req.op === 'preview') {
        const clip = history.entries.find((c) => c.id === req.id)
        if (!clip) throw Error('记录已移除')
        if (req.op === 'preview') return clip.png ? 'data:image/png;base64,' + clip.png : clip.label
        showTranslation(clip.label)
        return ''
      }
      if (req.op === 'write') {
        await clipboard.write({ kind: 'text', label: req.text })
        return ''
      }
      if (req.op === 'local') {
        const pick = await dialog.showOpenDialog(win, {
          properties: [req.folder ? 'openDirectory' : 'openFile'],
          filters: req.folder ? [] : [{ name: '应用程序', extensions: [mac ? 'app' : 'exe'] }],
        })
        const path = pick.filePaths[0]
        if (!path || pick.canceled) return ''
        if (!req.folder && !path.toLowerCase().endsWith(mac ? '.app' : '.exe')) throw Error('请选择应用程序')
        await work.edit((w) => {
          w.links.push({
            id: randomUUID(),
            title: basename(path),
            url: path,
            icon: req.folder ? '📁' : '◈',
            group: '本机',
            local: true,
          })
        })
        return ''
      }
      if (req.op === 'launch') {
        const link = work.state.links.find((l) => l.id === req.id)
        if (!link) throw Error('链接已移除')
        if (link.local) {
          if (await shell.openPath(link.url)) throw Error('无法打开，请重新选择')
        } else await shell.openExternal(webURL(link.url))
        return ''
      }
      if (req.op === 'browse') {
        await shell.openExternal(webURL(req.url))
        return ''
      }
      if (req.op === 'saveMarkdown') {
        const choice = await dialog.showSaveDialog(win, {
          defaultPath: 'Magicland.md',
          filters: [{ name: 'Markdown', extensions: ['md'] }],
        })
        if (choice.filePath && !choice.canceled) {
          await writeFile(choice.filePath, req.text, 'utf8')
          return 'saved'
        }
        return ''
      }
      return await work.handle(req)
    } finally {
      if (modal) {
        pointer.pressed()
        dialogOpen = false
      }
    }
  })
  ipcMain.on('island:frame', (event, width: number, height: number, dock: number) => {
    if (!trusted(event)) return
    dockWidth = Number.isFinite(dock) ? Math.min(rect.width, dock) : 0
    if (!Number.isFinite(width) || !Number.isFinite(height)) return
    shape = { width, height }
    if (!expanded && !fitted && !work.activity && width <= compact.width && height <= compact.height) {
      fitted = true
      resizeFrame()
    } else syncPointer()
  })
  ipcMain.on('island:outside', (event) => {
    if (trusted(event) && expanded && !pinned && !dialogOpen) close()
  })
  ipcMain.on('island:pointer', (event) => {
    if (trusted(event)) syncPointer()
  })
  win.on('focus', () => clearTimeout(blurTimer))
  win.on('blur', () => {
    if (!expanded || pinned || dialogOpen) return
    // The first key-window transition can be part of opening a Mac panel.
    // A real outside press is still handled immediately by syncPointer.
    if (mac && performance.now() - openingAt < 180) return
    clearTimeout(blurTimer)
    blurTimer = setTimeout(() => {
      if (expanded && !win.isFocused() && !dialogOpen && !pinned) close()
    }, 40)
  })
  win.on('close', (event) => {
    event.preventDefault()
    close()
  })
  let displayVersion = 0
  async function refreshDisplays() {
    const version = ++displayVersion
    const next = await readCameras()
    if (!win.isDestroyed() && version === displayVersion) {
      cameras = next
      reposition()
    }
  }
  screen.on('display-metrics-changed', refreshDisplays)
  screen.on('display-added', refreshDisplays)
  screen.on('display-removed', refreshDisplays)
  app.on('activate', () => open())
  app.on('second-instance', () => open())

  work.onAlert = (n) => {
    if (!expanded && work.state.prefs.system && Notification.isSupported()) {
      const note = new Notification({ title: n.title, body: n.body, silent: true })
      note.on('click', () => {
        open()
        page = 'inbox'
        publish()
      })
      note.show()
    }
  }
  const checkDue = () =>
    void work.tick(Date.now(), !expanded && !ignoring).catch(() => {
      work.runtime.message = '提醒保存失败，稍后重试'
      publish()
    })
  const widgetService = widgets(work, () => expanded && page === 'widgets')
  const stopAgents = monitor(work)
  const fullscreen = windowsFullscreen()
  const avoidance = setInterval(() => {
    if (mac || expanded) return
    const next = work.state.prefs.fullscreen && fullscreen()
    if (next !== hidden) {
      hidden = next
      if (hidden) win.hide()
      else win.showInactive()
    }
  }, 1200)
  const scheduler = setInterval(() => {
    const now = Date.now()
    if (
      (summary.quota && summary.quota.reset <= now) ||
      (summary.nextDue && summary.nextDue <= now) ||
      (homeRefreshAt && homeRefreshAt <= now) ||
      new Date(now).toDateString() !== summary.day
    )
      publish()
    checkDue()
  }, 1000)
  powerMonitor.on('resume', checkDue)
  const timer = setInterval(() => void controller.poll(), 250)
  let quitting = false
  app.on('before-quit', (event) => {
    if (quitting) return
    quitting = true
    event.preventDefault()
    widgetService.stop()
    stopAgents()
    clearInterval(avoidance)
    clearInterval(scheduler)
    powerMonitor.off('resume', checkDue)
    clearInterval(timer)
    clearInterval(pointerTimer)
    clearTimeout(blurTimer)
    if (accelerator) globalShortcut.unregister(accelerator)
    if (work.runtime.translationKey) globalShortcut.unregister(translateKey)
    tray.destroy()
    void Promise.all([controller.stop(), work.stop()]).finally(() => app.exit(0))
  })
  await win.loadFile(documentPath)
  win.showInactive()
  resizeFrame()
  return { win, controller, work }
}
