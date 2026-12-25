import { readFile, stat } from 'node:fs/promises'
import { dialog, type BrowserWindow } from 'electron'
import type { WorkspaceController } from './controller'
import { webURL } from './links'
export async function backup(win: BrowserWindow, c: WorkspaceController, restore: boolean) {
  const filters = [{ name: 'Magicland', extensions: ['magicland'] }]
  if (!restore) {
    const path = (await dialog.showSaveDialog(win, { defaultPath: 'Workspace.magicland', filters })).filePath
    if (!path) return ''
    await c.store.save(c.state, path)
    return '已保存加密备份'
  }
  const path = (await dialog.showOpenDialog(win, { properties: ['openFile'], filters })).filePaths[0]
  if (!path) return ''
  if ((await stat(path)).size > 64 * 1024 * 1024) throw Error('文件过大')
  const data = await c.store.decode(await readFile(path))
  data.links = data.links.filter((l) => l.local === false).map((l) => ({ ...l, url: webURL(l.url) }))
  const choice = await dialog.showMessageBox(win, {
    type: 'warning',
    buttons: ['取消', '恢复'],
    defaultId: 0,
    cancelId: 0,
    message: '恢复工作台备份？',
    detail:
      '将替换待办、通知、笔记、网站、翻译和计时。保留本机授权、快捷键、本地应用和剪贴板。当前工作台会另存为恢复前副本。',
  })
  if (choice.response !== 1) return ''
  await c.edit(async (w) => {
    await c.store.save(w, c.store.file + '.before-' + Date.now() + '.magicland')
    c.cancelTranslation()
    const { ai, media, shortcut, login, system, localTranslation } = w.prefs
    const local = w.links.filter((l) => l.local)
    Object.assign(w, data, {
      links: [...data.links.filter((l) => !local.some((p) => p.id === l.id)), ...local],
      prefs: { ...data.prefs, ai, media, shortcut, login, system, localTranslation },
    })
  })
  c.dismiss()
  return '已恢复工作台'
}
