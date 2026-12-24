import type { Command } from './contracts'
import { Monitor, remember, type Content, type History } from './history'
import type { Store } from './storage'

export interface ClipboardPort {
  sequence(): number
  read(): Promise<Content | null>
  write(content: Content): Promise<void>
}

export class Controller {
  private monitor: Monitor
  private message = ''
  private diskError = ''
  private copying = false
  private stopped = false

  constructor(
    readonly state: History,
    private readonly clipboard: ClipboardPort,
    private readonly store: Store,
    private readonly update: () => void,
    initialError = '',
  ) {
    this.diskError = initialError
    this.monitor = new Monitor(clipboard.sequence, clipboard.read, item => {
      if (remember(this.state, item)) {
        this.message = ''
        this.changed()
      } else {
        this.warn('收藏已满，请先删除部分记录')
      }
    })
    this.monitor.reset(state.capture === 'recording')
  }

  get warning() { return this.diskError || this.message }

  private warn(message: string) {
    this.message = message
    this.update()
  }

  private changed() {
    this.update()
    void this.store.save(this.state).then(() => {
      if (this.diskError) {
        this.diskError = ''
        this.update()
      }
    }, () => {
      this.diskError = '更改仅在内存中生效，无法保存到本机'
      this.update()
    })
  }

  async poll() {
    if (this.stopped) return
    try {
      await this.monitor.poll()
    } catch (error) {
      const message = error instanceof Error ? error.message : ''
      this.warn(message.endsWith('已跳过') ? message : '读取失败，请检查系统剪贴板权限')
    }
  }

  async command(action: Command): Promise<boolean> {
    if (this.stopped) return false
    if (action.type === 'start' || action.type === 'pause') {
      this.state.capture = action.type === 'start' ? 'recording' : 'paused'
      this.monitor.reset(this.state.capture === 'recording')
      this.message = ''
    } else if (action.type === 'clear') {
      this.monitor.reset(this.state.capture === 'recording')
      this.state.entries = []
      this.message = ''
    } else if ('id' in action) {
      const entry = this.state.entries.find(item => item.id === action.id)
      if (!entry) return false
      switch (action.type) {
        case 'copy':
          if (this.copying) return false
          this.copying = true
          this.monitor.reset(false)
          try {
            await this.clipboard.write(entry)
            this.warn('')
            return true
          } catch {
            this.warn('复制失败，请重试')
            return false
          } finally {
            this.monitor.reset(!this.stopped && this.state.capture === 'recording')
            this.copying = false
          }
        case 'delete':
          this.state.entries = this.state.entries.filter(item => item.id !== action.id)
          break
        case 'favorite':
          entry.favorite = !entry.favorite
          break
        default:
          return false
      }
    } else return false
    this.changed()
    return true
  }

  stop() {
    this.stopped = true
    this.monitor.reset(false)
    return this.store.flush()
  }
}
