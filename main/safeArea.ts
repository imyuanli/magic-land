import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

export interface Camera {
  height: number
  width: number
}

// AppKit reports points in the same scale as Electron DIP. Read once per
// display configuration, never spawn a process on click or during animation.
const query = `
ObjC.import('AppKit')
const screens = $.NSScreen.screens
const result = {}
for (let i=0; i<screens.count; i++) {
  const s = screens.objectAtIndex(i)
  const id = ObjC.unwrap(s.deviceDescription.objectForKey('NSScreenNumber'))
  const height = s.safeAreaInsets.top
  const width = height ? s.frame.size.width - s.auxiliaryTopLeftArea.size.width - s.auxiliaryTopRightArea.size.width : 0
  result[id] = {height,width}
}
JSON.stringify(result)`
export async function readCameras(): Promise<Record<number, Camera>> {
  if (process.platform !== 'darwin') return {}
  try {
    const { stdout } = await promisify(execFile)('/usr/bin/osascript', ['-l', 'JavaScript', '-e', query], {
      timeout: 1500,
    })
    const screens = JSON.parse(stdout)
    for (const key in screens) {
      const { height, width } = screens[key]
      if (height === 0 && width === 0) continue
      if (!(width >= 100 && width <= 350 && height >= 22 && height <= 60)) delete screens[key]
    }
    return screens
  } catch {
    return {}
  }
}
