const { app, BrowserWindow } = require('electron')
const { mkdirSync, readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { execFileSync } = require('node:child_process')

app.setActivationPolicy('accessory')
app.whenReady().then(async () => {
  const iconset = 'dist/Magicland.iconset'
  mkdirSync(iconset, { recursive: true })
  const svg = readFileSync('assets/Magicland.svg').toString('base64')
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true } })
  await win.loadURL('data:text/html,<canvas></canvas>')
  const images = await win.webContents.executeJavaScript(`(async () => {
    const icon = new Image()
    icon.src = "data:image/svg+xml;base64,${svg}"
    await icon.decode()
    const canvas = document.querySelector('canvas')
    const rendered = {}
    for (const size of [16, 32, 64, 128, 256, 512, 1024]) {
      canvas.width = canvas.height = size
      canvas.getContext('2d').drawImage(icon, 0, 0, size, size)
      rendered[size] = canvas.toDataURL().split(',')[1]
    }
    return rendered
  })()`)
  for (const size of [16, 32, 128, 256, 512]) {
    const base = join(iconset, 'icon_' + size + 'x' + size)
    writeFileSync(base + '.png', Buffer.from(images[size], 'base64'))
    writeFileSync(base + '@2x.png', Buffer.from(images[size * 2], 'base64'))
  }
  execFileSync('iconutil', ['-c', 'icns', iconset])
  app.quit()
}).catch(error => { console.error(error); app.exit(1) })
