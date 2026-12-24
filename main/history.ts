import { randomUUID } from 'node:crypto'
import type { Capture, Clip } from './contracts'

export const MAX_TEXT = 256 * 1024
export const MAX_IMAGE = 4 * 1024 * 1024
const MAX_BYTES = 16 * 1024 * 1024
const MAX_ENTRIES = 100

export type Content = Pick<Clip, 'kind' | 'label' | 'thumbnail'> & { png?: string }
export type Entry = Clip & { png?: string }
export interface History {
  version: 1
  capture: Capture
  entries: Entry[]
}

export function emptyHistory(): History {
  return { version: 1, capture: 'new', entries: [] }
}

export function textContent(value: string): Content | null {
  if (!value.trim() || Buffer.byteLength(value) > MAX_TEXT) return null
  let link = false
  const trimmed = value.trim()
  if (/^https?:\/\/\S+$/i.test(trimmed)) link = URL.canParse(trimmed)
  return { kind: link ? 'link' : 'text', label: value }
}

function bytes(item: Content) {
  return item.png ? Buffer.byteLength(item.png, 'base64') : Buffer.byteLength(item.label)
}

export function remember(history: History, content: Content, time = Date.now()): boolean {
  if (history.capture !== 'recording') return false
  const existing = history.entries.find(e =>
    e.kind === content.kind && (e.kind === 'image' ? e.png === content.png : e.label === content.label))
  const next: Entry = {
    ...content, time, id: existing?.id ?? randomUUID(), favorite: existing?.favorite ?? false,
  }
  const entries = [next, ...history.entries.filter(e => e !== existing)]
  let total = entries.reduce((sum, item) => sum + bytes(item), 0)
  while (entries.length > MAX_ENTRIES || total > MAX_BYTES) {
    const index = entries.findLastIndex(item => !item.favorite)
    if (index <= 0) return false
    total -= bytes(entries[index])
    entries.splice(index, 1)
  }
  history.entries = entries
  return true
}

// A new epoch invalidates reads still in flight when the user pauses or clears.
export class Monitor {
  private epoch = 0
  private previous?: number
  private busy = false
  constructor(
    private readonly sequence: () => number,
    private readonly read: () => Promise<Content | null>,
    private readonly receive: (item: Content) => void,
  ) {}

  reset(active: boolean) {
    this.epoch++
    this.previous = active ? this.sequence() : undefined
  }

  async poll() {
    if (this.busy || this.previous === undefined) return
    const current = this.sequence()
    if (current === this.previous) return
    this.busy = true
    const epoch = this.epoch
    try {
      const content = await this.read()
      if (epoch !== this.epoch || current !== this.sequence()) return
      this.previous = current
      if (content) this.receive(content)
    } catch (error) {
      if (epoch !== this.epoch || current !== this.sequence()) return
      this.previous = current
      throw error
    } finally {
      this.busy = false
    }
  }
}
