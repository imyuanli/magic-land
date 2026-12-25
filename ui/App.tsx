import { Settings } from './modules/Settings'
import { Widgets } from './modules/Widgets'
import { Translate } from './modules/Translate'
import { Links } from './modules/Links'
import { Notes } from './modules/Notes'
import { Agents } from './modules/Agents'
import { Inbox } from './modules/Inbox'
import { Banner } from './modules/Inbox'
import { Tasks } from './modules/Tasks'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { pageSlide, pageTransition } from './motion/presets'
import { AnimatePresence, MotionConfig, motion, useIsPresent, useReducedMotion } from 'motion/react'
import type { IslandAPI, Snapshot } from '../main/contracts'
import { History, Welcome } from './modules/Clipboard'
import { Island } from './Island'
import { Home } from './modules/Home'
import { Header, flash } from './shell/controls'
import './island.css'
import './styles/workspace.css'

declare global {
  interface Window {
    island: IslandAPI
  }
}
const island = window.island
function PageSlide({ direction, children }: { direction: number; children: ReactNode }) {
  const active = useIsPresent()
  return (
    <motion.div
      className="page"
      inert={!active}
      aria-hidden={!active}
      custom={direction}
      variants={pageSlide}
      initial="enter"
      animate="visible"
      exit="exit"
      transition={pageTransition}
    >
      {children}
    </motion.div>
  )
}
function Panel({ s, copy }: { s: Snapshot; copy: (id: string) => void }) {
  const last = useRef(s.page)
  const reduced = useReducedMotion()
  const items = s.work.prefs.order.filter((k) => !s.work.prefs.hidden.includes(k))
  const from = items.indexOf(last.current),
    to = items.indexOf(s.page)
  const direction = reduced || from < 0 || to < 0 ? 0 : Math.sign(to - from)
  useLayoutEffect(() => {
    last.current = s.page
  }, [s.page])
  return (
    <div className={'workspace ' + (s.wide ? 'wide ' : '') + (s.work.prefs.glass ? 'glass' : 'solid')}>
      <Header s={s} />
      {s.activity && <Banner n={s.activity} />}
      <div className="page-stack">
        <AnimatePresence initial={false} custom={direction}>
          <PageSlide key={s.page} direction={direction}>
            {s.page === 'tasks' && <Tasks key={s.target} s={s} />}
            {s.page === 'inbox' && <Inbox s={s} />}
            {s.page === 'ai' && <Agents s={s} />}
            {s.page === 'notes' && <Notes key={s.target} s={s} />}
            {s.page === 'links' && <Links s={s} />}
            {s.page === 'translate' && <Translate s={s} />}
            {s.page === 'widgets' && <Widgets s={s} />}
            {s.page === 'home' && <Home s={s} copy={copy} />}
            {s.page === 'clipboard' &&
              (s.capture === 'new' ? <Welcome {...s} /> : <History state={s} onCopy={copy} />)}
            {s.page === 'settings' && <Settings key={s.target} s={s} />}
          </PageSlide>
        </AnimatePresence>
      </div>
      {s.runtime.message && <small role="alert">{s.runtime.message}</small>}
    </div>
  )
}
function App() {
  const [state, setState] = useState<Snapshot>()
  const [message, setMessage] = useState('')
  useEffect(() => island.subscribe(setState), [])
  const theme = state?.work.prefs.theme ?? 'dark'
  useLayoutEffect(() => {
    const system = matchMedia('(prefers-color-scheme: dark)')
    const apply = () =>
      document.documentElement.classList.toggle(
        'dark',
        theme === 'system' ? system.matches : theme === 'dark',
      )
    apply()
    system.addEventListener('change', apply)
    return () => system.removeEventListener('change', apply)
  }, [theme])
  useEffect(() => {
    setMessage('')
  }, [state?.opening, state?.page])
  useEffect(() => {
    let timer: number
    function feedback(e: Event) {
      setMessage((e as CustomEvent).detail)
      clearTimeout(timer)
      timer = window.setTimeout(() => setMessage(''), 2000)
    }
    window.addEventListener('feedback', feedback)
    return () => {
      window.removeEventListener('feedback', feedback)
      clearTimeout(timer)
    }
  }, [])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.key === 'Escape' &&
        !e.isComposing &&
        !e.defaultPrevented &&
        !document.querySelector(
          'dialog:modal,[role=alertdialog],[role=dialog],[role=menu],[role=listbox],[data-state=open][data-slot=popover-content]',
        )
      ) {
        e.preventDefault()
        void island.command({ type: 'close' })
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  async function copy(id: string) {
    if (await island.command({ type: 'copy', id })) flash('已复制')
  }
  if (!state) return null
  return (
    <Island state={state} copied={message === '已复制'}>
      {(s) => (
        <>
          <Panel key={s.opening} s={s} copy={copy} />
          {message && (
            <div className="feedback" role="status">
              {message}
            </div>
          )}
        </>
      )}
    </Island>
  )
}
createRoot(document.getElementById('root')!).render(
  <MotionConfig reducedMotion="user">
    <App />
  </MotionConfig>,
)
