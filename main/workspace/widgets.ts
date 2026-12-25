import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { cpus, freemem, totalmem } from 'node:os'
import type { Media, Request } from './model'
import type { WorkspaceController } from './controller'
const mac = process.platform === 'darwin'
const run = async (file: string, args: string[]) =>
  (
    await promisify(execFile)(file, args, { timeout: 4500, windowsHide: true, maxBuffer: 3 * 1024 * 1024 })
  ).stdout.trim()
const powershell = (cmd: string) =>
  run('powershell.exe', [
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    '[Console]::OutputEncoding=[Text.Encoding]::UTF8;' + cmd,
  ])
type Key = Extract<Request, { op: 'media' }>['key']
const apple = { playpause: 'playpause', next: 'next track', previous: 'previous track' }
const windows = {
  playpause: 'TryTogglePlayPauseAsync',
  next: 'TrySkipNextAsync',
  previous: 'TrySkipPreviousAsync',
}
export function normalizeMedia(value: Media): Media {
  const duration = Number.isFinite(value.duration) && value.duration > 0 ? value.duration : 0
  const position = Number.isFinite(value.position) ? Math.min(duration, Math.max(0, value.position)) : 0
  return { ...value, duration, position, title: value.title || '未知曲目', artist: value.artist || '' }
}

async function macMedia(
  key: Key | undefined,
  target: string | undefined,
  active: () => boolean,
): Promise<Media | undefined> {
  let paused: Media | undefined
  let failed = false
  for (const app of ['Music', 'Spotify']) {
    if (!active()) return
    if (key && target !== app) continue
    const running = await run('/usr/bin/osascript', ['-e', 'application "' + app + '" is running']).catch(
      () => 'false',
    )
    if (!active()) return
    if (running !== 'true') continue
    const script = [
      'tell application "' + app + '"',
      'if player state is stopped then return ""',
      ...(key ? [apple[key]] : []),
      'set tr to current track',
      'return (name of tr) & linefeed & (artist of tr) & linefeed & (player state as text) & linefeed & (player position as text) & linefeed & (duration of tr as text)',
      'end tell',
    ].join('\n')
    const data = await run('/usr/bin/osascript', ['-e', script]).catch(() => {
      failed = true
      return ''
    })
    if (!data) continue
    const [title, artist, state, position, duration] = data.split('\n')
    const art =
      app === 'Music'
        ? await run('/usr/bin/osascript', [
            '-e',
            'tell application "Music" to return raw data of artwork 1 of current track',
          ]).catch(() => '')
        : ''
    const hex = art?.match(/data ....([a-f0-9]{12,})/i)?.[1]
    const track = {
      title,
      artist,
      playing: state === 'playing',
      position: parseFloat(position?.replace(',', '.')),
      duration: parseFloat(duration?.replace(',', '.')) / (app === 'Music' ? 1 : 1000),
      app,
      cover: hex ? 'data:image/jpeg;base64,' + Buffer.from(hex, 'hex').toString('base64') : undefined,
    }
    if (track.playing || key) return track
    paused ??= track
  }
  if (!paused && failed) throw Error('媒体访问失败，请检查系统授权')
  return paused
}
async function winMedia(key?: Key): Promise<Media | undefined> {
  const code = [
    'Add-Type -AssemblyName System.Runtime.WindowsRuntime',
    '$null=[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]',
    '$await=[System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {$_.Name -eq "AsTask" -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -like "IAsyncOperation*"} | Select-Object -First 1',
    'function Wait-Media($op,$type){$await.MakeGenericMethod($type).Invoke($null,@($op)).GetAwaiter().GetResult()}',
    '$m=Wait-Media ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])',
    '$s=$m.GetCurrentSession()',
    'if(!$s){exit}',
    ...(key ? ['if (!(Wait-Media ($s.' + windows[key] + '()) ([bool]))) {throw "Control unavailable"}'] : []),
    '$p=Wait-Media ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])',
    '$t=$s.GetTimelineProperties()',
    '@{title=$p.Title;artist=$p.Artist;app=$s.SourceAppUserModelId;position=$t.Position.TotalSeconds;duration=$t.EndTime.TotalSeconds;playing=($s.GetPlaybackInfo().PlaybackStatus -eq "Playing")} | ConvertTo-Json -Compress',
  ].join('\n')
  const raw = await powershell(code)
  return raw ? JSON.parse(raw) : undefined
}
function totals() {
  return cpus().reduce(
    (r, c) => ({
      idle: r.idle + c.times.idle,
      total: r.total + Object.values(c.times).reduce((a, b) => a + b, 0),
    }),
    { idle: 0, total: 0 },
  )
}
const battery = () =>
  mac
    ? run('/usr/bin/pmset', ['-g', 'batt'])
    : powershell('(Get-CimInstance Win32_Battery).EstimatedChargeRemaining')

export function widgets(
  c: WorkspaceController,
  visible: () => boolean,
  readMedia = mac ? macMedia : winMedia,
  readBattery = battery,
) {
  let prev: (ReturnType<typeof totals> & { revision: number }) | undefined
  let busy = false,
    stopped = false,
    generation = 0,
    controlling = false
  const open = () => !stopped && visible()
  async function media(key?: Key) {
    if (!open() || !c.state.prefs.media) return false
    if (key && !Object.hasOwn(apple, key)) throw Error('未知按键')
    if (controlling) return false
    if (key) controlling = true
    const request = ++generation
    const revision = c.revision.media
    const active = () =>
      open() && request === generation && c.state.prefs.media && c.revision.media === revision
    try {
      const result = await readMedia(key, c.runtime.media?.app, active)
      if (!active()) return false
      c.runtime.media = result ? normalizeMedia(result) : undefined
      if (c.runtime.message === '媒体访问失败，请检查系统授权') c.runtime.message = ''
      if (key && !result) throw Error('当前媒体不可用')
      return true
    } catch {
      if (!active()) return false
      if (key) throw Error('无法控制当前媒体，请检查播放器和权限')
      c.runtime.media = undefined
      c.runtime.message = '媒体访问失败，请检查系统授权'
      return true
    } finally {
      if (key) controlling = false
    }
  }
  const interval = setInterval(async () => {
    const p = c.state.prefs
    if (!open() || !p.stats || prev?.revision !== c.revision.stats) prev = undefined
    if (busy || !open() || (!p.stats && !p.media)) return
    busy = true
    const { stats, media: mediaRevision } = c.revision
    const statsActive = () => open() && c.state.prefs.stats && c.revision.stats === stats
    const mediaActive = () => open() && c.state.prefs.media && c.revision.media === mediaRevision
    let sampled = false
    try {
      if (p.stats) {
        const t = totals()
        const cpu =
          prev && t.total > prev.total && t.idle >= prev.idle
            ? Math.max(
                0,
                Math.min(100, Math.round(100 * (1 - (t.idle - prev.idle) / (t.total - prev.total)))),
              )
            : undefined
        const raw = await readBattery().catch(() => '')
        const level = mac ? raw.match(/(\d+)%/)?.[1] : raw.split(/\s/)[0]
        if (statsActive()) {
          prev = { ...t, revision: stats }
          sampled = true
          c.runtime.stats =
            'CPU ' +
            (cpu == null ? '采样中' : cpu + '%') +
            '　内存 ' +
            Math.round(100 * (1 - freemem() / totalmem())) +
            '%' +
            (level && /^\d+$/.test(level) && Number(level) <= 100 ? '　电池 ' + level + '%' : '')
        } else prev = undefined
      }
      const updated = p.media && mediaActive() && (await media())
      if ((sampled && statsActive()) || (updated && mediaActive())) c.publish()
    } finally {
      busy = false
    }
  }, 4000)
  return {
    media,
    stop() {
      stopped = true
      clearInterval(interval)
    },
  }
}
