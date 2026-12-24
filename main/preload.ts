import { contextBridge, ipcRenderer } from 'electron'
import type { IslandAPI, Snapshot } from './contracts'

const island: IslandAPI = {
  subscribe(listener) {
    const update = (_event: Electron.IpcRendererEvent, state: Snapshot) => listener(state)
    ipcRenderer.on('island:state', update)
    ipcRenderer.send('island:ready')
    return () => { ipcRenderer.off('island:state', update) }
  },
  command: action => ipcRenderer.invoke('island:command', action),
  frame: (width, height) => ipcRenderer.send('island:frame', width, height),
  pointer: () => ipcRenderer.send('island:pointer'),
}
contextBridge.exposeInMainWorld('island', island)
