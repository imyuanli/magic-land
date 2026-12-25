import { rename, readFile, writeFile } from 'node:fs/promises'
import { defaults, cards, modules, type Workspace } from './model'

export function validate(raw: unknown): Workspace {
  const w = raw as Workspace
  if (w?.version === 1 && w.prefs && typeof w.prefs === 'object' && w.prefs.localTranslation === undefined)
    w.prefs.localTranslation = false
  if (w?.version === 1 && w.prefs && typeof w.prefs === 'object') {
    const base = defaults().prefs
    w.prefs.theme ??= base.theme
    w.prefs.compactAI ??= base.compactAI
    w.prefs.compactTasks ??= base.compactTasks
    w.prefs.quotaWindow ??= base.quotaWindow
  }
  if (
    !w ||
    w.version !== 1 ||
    !w.prefs ||
    !['dark', 'light', 'system'].includes(w.prefs.theme) ||
    !['5 小时', '每周'].includes(w.prefs.quotaWindow) ||
    !w.timer ||
    ![
      w.tasks,
      w.notes,
      w.inbox,
      w.links,
      w.translations,
      w.prefs.order,
      w.prefs.hidden,
      w.prefs.cards,
      w.prefs.large,
      w.prefs.muted,
    ].every(Array.isArray) ||
    Object.entries(defaults().prefs).some(
      ([key, v]) => typeof w.prefs[key as keyof Workspace['prefs']] !== typeof v,
    ) ||
    w.prefs.order.length !== modules.length ||
    new Set(w.prefs.order).size !== modules.length ||
    w.prefs.hidden.includes('settings') ||
    w.prefs.hidden.includes('home') ||
    w.prefs.cards.some((k) => !cards.includes(k)) ||
    ![w.timer.duration, w.timer.end, w.timer.remaining].every(Number.isFinite) ||
    typeof w.timer.label !== 'string' ||
    w.translations.some((v) => typeof v.original !== 'string' || typeof v.result !== 'string') ||
    w.inbox.some(
      (n) =>
        typeof n.body !== 'string' ||
        !Number.isFinite(n.time) ||
        !['tasks', 'ai', 'system', 'timer'].includes(n.source),
    ) ||
    !modules.includes(w.prefs.start) ||
    !w.prefs.order.every((k) => modules.includes(k)) ||
    ![w.tasks, w.notes, w.inbox, w.links].every((list) =>
      list.every((v) => typeof v.id === 'string' && typeof v.title === 'string'),
    ) ||
    w.notes.some((n) => typeof n.body !== 'string' || typeof n.group !== 'string') ||
    w.tasks.some(
      (t) => typeof t.description !== 'string' || ![t.due, t.remind, t.done, t.fired].every(Number.isFinite),
    ) ||
    w.links.some(
      (l) => typeof l.url !== 'string' || typeof l.group !== 'string' || typeof l.icon !== 'string',
    )
  ) {
    throw Error('工作台数据版本或格式无效')
  }
  return w
}

type Cipher = Pick<Electron.SafeStorage, 'encryptStringAsync' | 'decryptStringAsync'>

export class WorkspaceStore {
  constructor(
    readonly file: string,
    private cipher: Cipher,
  ) {}
  async decode(bytes: Buffer) {
    return validate(JSON.parse((await this.cipher.decryptStringAsync(bytes)).result))
  }
  async load() {
    try {
      return await this.decode(await readFile(this.file))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return defaults()
      throw error
    }
  }
  async save(data: Workspace, file = this.file) {
    const bytes = await this.cipher.encryptStringAsync(JSON.stringify(data))
    await writeFile(file + '.tmp', bytes, { mode: 0o600 })
    await rename(file + '.tmp', file)
  }
}
