import type { Overview } from './workspace/summary'
import type { Page, Request, Runtime, Workspace, Notice } from './workspace/model'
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
  work: Workspace
  runtime: Runtime
  activity?: Notice
  page: Page
  opening: number
  target?: string
  wide: boolean
  pinned: boolean
  overview: Overview
  count: number
  notch: number
  compact: { width: number; height: number }
  packaged: boolean
  shortcut: string
  warning: string
}

export type Command =
  | { type: 'open' | 'close' | 'start' | 'pause' | 'clear' }
  | { type: 'page'; page: Page; target?: string }
  | { type: 'wide' | 'pin' }
  | { type: 'copy' | 'favorite' | 'delete'; id: string }

export interface IslandAPI {
  subscribe(listener: (state: Snapshot) => void): () => void
  command(action: Command): Promise<boolean>
  request(action: Request): Promise<string>
  frame(width: number, height: number, dock?: number): void
  drop(files: File[]): Promise<string>
  pointer(): void
}
