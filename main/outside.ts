import { load } from 'koffi'

// Non-activating panels can remain unfocused for an entire session. Sample
// mouse presses independently of focus. Never hook, consume or replay input.
export function pressReader(): () => boolean {
  try {
    if (process.platform === 'darwin') {
      const cg = load('/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics')
      const counter = cg.func('uint32_t CGEventSourceCounterForEventType(int32_t, uint32_t)')
      // Combined session, left / right / other mouse-down. Counters also
      // catch short clicks that begin and end between consecutive polls.
      const current = () => Number(counter(0, 1)) + Number(counter(0, 3)) + Number(counter(0, 25))
      let last = current()
      return () => {
        const next = current(),
          down = next !== last
        last = next
        return down
      }
    }
    if (process.platform === 'win32') {
      const state = load('user32.dll').func('int16_t __stdcall GetAsyncKeyState(int)')
      const current = () =>
        [1, 2, 4].reduce((bits, button) => bits | (Number(state(button)) & 0x8000 ? button : 0), 0)
      let last = current()
      return () => {
        const next = current(),
          down = !!(next & ~last)
        last = next
        return down
      }
    }
  } catch {
    console.warn('无法读取鼠标按键状态，将使用窗口失焦事件')
  }
  return () => false
}
