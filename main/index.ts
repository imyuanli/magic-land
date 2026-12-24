import { app, dialog, safeStorage } from 'electron'
import { join } from 'node:path'
import { readClipboard, systemSequence, writeClipboard } from './clipboard'
import { createDesktop } from './desktop'
import { Store } from './storage'

app.setName('Magicland')
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  if (process.platform === 'darwin') app.setActivationPolicy('accessory')
  app.whenReady().then(async () => {
    const store = new Store(join(app.getPath('userData'), 'clipboard-v1.bin'), safeStorage)
    await createDesktop(store, { sequence: systemSequence(), read: readClipboard, write: writeClipboard })
  }).catch(error => {
    console.error('Magicland 启动失败', error)
    dialog.showErrorBox('Magicland 启动失败', '请检查桌面运行环境和本地依赖。')
    app.exit(1)
  })
}
