export type Capture = 'new' | 'recording' | 'paused'
export type Clip = {
  id: string
  kind: 'text' | 'link' | 'image'
  label: string
  thumbnail?: string
  time: number
  favorite: boolean
}

export interface Snapshot {
  capture: Capture
  clips: Clip[]
  expanded: boolean
  count: number
  notch: number
  compact: { width: number; height: number }
  shortcut: string
  warning: string
}

export type Command =
  | { type: 'open' | 'close' | 'start' | 'pause' | 'clear' }
  | { type: 'copy' | 'favorite' | 'delete'; id: string }

export interface IslandAPI {
  subscribe(listener: (state: Snapshot) => void): () => void
  command(action: Command): Promise<boolean>
  frame(width: number, height: number): void
  pointer(): void
}
