import { webUtils, contextBridge, ipcRenderer } from 'electron'
import type { IslandAPI, Snapshot } from './contracts'

const island: IslandAPI = {
  subscribe(listener) {
    const update = (_event: Electron.IpcRendererEvent, state: Snapshot) => listener(state)
    ipcRenderer.on('island:state', update)
    ipcRenderer.send('island:ready')
    return () => {
      ipcRenderer.off('island:state', update)
    }
  },
  command: (action) => ipcRenderer.invoke('island:command', action),
  request: (action) => ipcRenderer.invoke('workspace:request', action),
  frame: (width, height, dock) => ipcRenderer.send('island:frame', width, height, dock),
  drop: (files) =>
    ipcRenderer.invoke('workspace:request', {
      op: 'drop',
      paths: files.map((f) => webUtils.getPathForFile(f)),
    }),
  pointer: () => ipcRenderer.send('island:pointer'),
}
contextBridge.exposeInMainWorld('island', island)

// A very fast press can arrive before the OS toggles click-through.
window.addEventListener(
  'pointerdown',
  (event) => {
    if (
      event.target instanceof Element &&
      !event.target.closest(
        'main,.dock,.compact,dialog,[data-radix-popper-content-wrapper],[data-slot=select-content]',
      )
    ) {
      ipcRenderer.send('island:outside')
    }
  },
  true,
)
