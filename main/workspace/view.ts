import { taskOrder, relevant } from './summary'
import { defaults, type Page, type Runtime, type Workspace } from './model'
import type { Clip } from '../contracts'

// Send only data needed by this page. A home card never needs an image
// thumbnail, a full note, or the full text of a clipboard entry.
export function viewFor(page: Page | null, w: Workspace, r: Runtime, entries: Clip[]) {
  const work = defaults()
  work.prefs = w.prefs
  const runtime: Runtime = { sessions: [], stats: '', files: [], message: r.message }
  let clips: Clip[] = []
  if (page === 'home') {
    const cards = w.prefs.cards
    const now = Date.now()
    if (cards.includes('clipboard'))
      clips = entries.slice(0, 2).map(({ id, kind, label, time, favorite }) => ({
        id,
        kind,
        label: label.slice(0, 160),
        time,
        favorite,
      }))
    if (cards.includes('notes'))
      work.notes = w.notes.slice(0, 2).map((n) => ({ ...n, body: n.body.slice(0, 160) }))
    if (cards.includes('links')) work.links = w.links.slice(0, 5)
    if (cards.includes('inbox'))
      work.inbox = [...w.inbox]
        .sort((a, b) => Number(a.read) - Number(b.read) || b.time - a.time)
        .slice(0, 2)
        .map((n) => ({
          ...n,
          body: '',
          target: n.source === 'tasks' && !w.tasks.some((t) => t.id === n.target) ? undefined : n.target,
        }))
    if (cards.includes('tasks'))
      work.tasks = w.tasks
        .filter((t) => relevant(t, now))
        .sort(taskOrder(now))
        .slice(0, 2)
        .map((t) => ({ ...t, description: '' }))
    if (cards.includes('ai') && w.prefs.ai)
      runtime.sessions = [...r.sessions]
        .sort((a, b) => Number(b.status === '运行中') - Number(a.status === '运行中') || b.time - a.time)
        .slice(0, 2)
  }
  if (page === 'clipboard')
    clips = entries.map(({ id, kind, label, time, favorite, thumbnail }) => ({
      id,
      kind,
      label,
      time,
      favorite,
      thumbnail,
    }))
  if (page === 'tasks' || page === 'inbox' || page === 'widgets') work.tasks = w.tasks
  if (page === 'inbox') work.inbox = w.inbox
  if (page === 'notes') work.notes = w.notes
  if (page === 'links') work.links = w.links
  if (page === 'translate') work.translations = w.translations
  if (page === 'ai' && w.prefs.ai) runtime.sessions = r.sessions
  if (page === 'settings' || page === 'translate') runtime.translationKey = r.translationKey
  if (page === 'translate') runtime.translationInput = r.translationInput
  if (page === 'home' || page === 'widgets') work.timer = w.timer
  if (page === 'widgets')
    Object.assign(runtime, {
      media: w.prefs.media ? r.media : undefined,
      stats: w.prefs.stats ? r.stats : '',
      files: r.files,
    })
  return { work, runtime, clips }
}
