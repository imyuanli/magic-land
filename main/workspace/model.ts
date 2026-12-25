export const modules = [
  'home',
  'tasks',
  'clipboard',
  'inbox',
  'ai',
  'notes',
  'links',
  'translate',
  'widgets',
  'settings',
] as const
export type Page = (typeof modules)[number]
export type Priority = 'high' | 'normal' | 'low'
export interface Task {
  id: string
  title: string
  description: string
  priority: Priority
  due: number
  remind: number
  reminderOffset?: number
  done: number
  fired: number
  created: number
  updated: number
  zone: string
}
export interface Notice {
  id: string
  source: 'tasks' | 'ai' | 'timer' | 'system'
  title: string
  body: string
  time: number
  read: boolean
  priority: Priority
  target?: string
}
export interface Note {
  id: string
  title: string
  body: string
  group: string
  starred: boolean
  updated: number
}
export interface Link {
  id: string
  title: string
  url: string
  group: string
  icon: string
  local: boolean
}
export interface Session {
  id: string
  agent: string
  project: string
  status: string
  time: number
  start: number
  context?: number
  tokens?: number
  limits?: { label: string; used: number; reset: number }[]
  balance?: string
}
export interface Preferences {
  start: Page
  order: Page[]
  hidden: Page[]
  cards: string[]
  large: string[]
  muted: string[]
  dnd: boolean
  system: boolean
  ai: boolean
  media: boolean
  stats: boolean
  localTranslation: boolean
  glass: boolean
  screen: 'cursor' | 'primary'
  shortcut: string
  login: boolean
  theme: 'dark' | 'light' | 'system'
  compactTasks: boolean
  compactAI: boolean
  quotaWindow: '5 小时' | '每周'
  fullscreen: boolean
}
export interface Workspace {
  version: 1
  tasks: Task[]
  inbox: Notice[]
  notes: Note[]
  links: Link[]
  translations: { original: string; result: string }[]
  timer: { end: number; duration: number; remaining: number; label: string }
  prefs: Preferences
}
export interface Media {
  title: string
  artist: string
  position: number
  duration: number
  playing: boolean
  app: string
  cover?: string
}
export interface Runtime {
  translationInput?: string
  translationKey?: string
  sessions: Session[]
  media?: Media
  stats: string
  files: string[]
  message: string
}
export const cards = ['tasks', 'clipboard', 'inbox', 'ai', 'notes', 'links', 'timer']
export function defaults(): Workspace {
  return {
    version: 1,
    tasks: [],
    inbox: [],
    notes: [],
    links: [],
    translations: [],
    timer: { end: 0, duration: 1500, remaining: 1500, label: '专注' },
    prefs: {
      start: 'home',
      order: [...modules],
      hidden: [],
      cards: cards.slice(0, 3),
      large: [],
      muted: [],
      dnd: false,
      system: false,
      ai: false,
      media: false,
      stats: false,
      localTranslation: false,
      glass: true,
      screen: 'cursor',
      shortcut: 'CommandOrControl+Shift+Space',
      login: false,
      fullscreen: true,
      theme: 'dark',
      compactTasks: true,
      compactAI: true,
      quotaWindow: '5 小时',
    },
  }
}
export type Request =
  | { op: 'prefs'; patch: Partial<Preferences> }
  | { op: 'task'; task: Partial<Task> & { title: string } }
  | { op: 'done'; id: string; completed?: boolean }
  | {
      op: 'deleteTask' | 'read' | 'removeNotice' | 'deleteNote' | 'deleteLink' | 'launch'
      id: string
    }
  | { op: 'snooze'; id: string; minutes: number }
  | { op: 'allRead' | 'clearInbox' | 'backup' | 'restore' | 'addFile' | 'clearFiles' | 'clearTranslations' }
  | { op: 'saveMarkdown'; text: string }
  | { op: 'note'; note: Note }
  | { op: 'browse'; url: string }
  | { op: 'link'; link: Link }
  | { op: 'sortLinks'; ids: string[] }
  | { op: 'local'; folder: boolean }
  | { op: 'input' | 'fromClipboard' }
  | { op: 'preview' | 'fromClip'; id: string }
  | { op: 'write'; text: string }
  | { op: 'translate'; text: string; lang: string; local: boolean }
  | { op: 'media'; key: 'playpause' | 'next' | 'previous' }
  | { op: 'timer'; action: 'start' | 'pause' | 'reset'; seconds?: number; label?: string }
  | { op: 'file'; path: string; remove: boolean }
  | { op: 'drop'; paths: string[] }
  | { op: 'dismiss' }
