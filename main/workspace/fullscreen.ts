import { load } from 'koffi'
export function windowsFullscreen() {
  if (process.platform !== 'win32') return () => false
  const get = load('shell32.dll').func('long __stdcall SHQueryUserNotificationState(_Out_ int *state)')
  return () => {
    const state = [0]
    return get(state) === 0 && [2, 3, 4].includes(state[0])
  }
}
