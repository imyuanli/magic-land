import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { animate, AnimatePresence, motion, useMotionValue, useTransform, useReducedMotion } from 'motion/react'
import type { Snapshot } from '../main/contracts'
import { Icon, Mark } from './Artwork'

// Preserve the velocity at the moment a click or hotkey reverses the spring.
const unfold = { stiffness: 405, damping: 34, mass: 1 }
const fold = { stiffness: 600, damping: 46, mass: 1 }
export const controlSpring = { type: 'spring', stiffness: 560, damping: 39, mass: 0.85 } as const

function useTarget(target: number, spring: typeof unfold, reduced: boolean) {
  const value = useMotionValue(target)
  useLayoutEffect(() => {
    if (reduced) value.jump(target)
    else {
      const animation = animate(value, target, {
        type: 'spring', ...spring, velocity: value.getVelocity(),
        restDelta: 0.0005, restSpeed: 0.012,
      })
      return () => animation.stop()
    }
  }, [target, spring, reduced, value])
  return value
}

function useHitArea(expanded: boolean) {
  const root = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const node = root.current!
    const report = () => {
      const rect = node.getBoundingClientRect()
      window.island.frame(rect.width, rect.height)
    }
    const observer = new ResizeObserver(report)
    observer.observe(node)
    report()
    let inside = false
    function pointer(event: MouseEvent) {
      const hit = node.contains(event.target as Node)
      if (inside !== hit) {
        inside = hit
        window.island.pointer()
      }
    }
    window.addEventListener('mousemove', pointer)
    return () => {
      observer.disconnect()
      window.removeEventListener('mousemove', pointer)
    }
  }, [expanded])
  return root
}

function Status({ state, copied, reduced }: { state: Snapshot; copied: boolean; reduced: boolean }) {
  const key = copied ? 'copied' : state.warning ? 'warning' :
    state.capture === 'recording' ? String(state.count) : state.capture
  return <span className="status" role="status">
    <AnimatePresence initial={false}>
      <motion.span key={key}
        initial={{ opacity: 0, y: reduced ? 0 : 5, scale: reduced ? 1 : .89 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: reduced ? 0 : -5 }}
        transition={{ ...controlSpring, opacity: { duration: .1 } }}>
        {copied ? <><Icon name="check"/>{state.notch ? <span className="sr-only">已复制</span> : '已复制'}</> :
          state.warning ? '!' : state.capture === 'paused' ? <Icon name="pause" size={15}/> :
            <><i/>{state.capture === 'new' ? '开启' : state.count}</>}
      </motion.span>
    </AnimatePresence>
  </span>
}

export function Island({ state, copied, children }: {
  state: Snapshot; copied: boolean; children: (snapshot: Snapshot) => ReactNode
}) {
  const { expanded, compact, notch, count } = state
  const root = useHitArea(expanded)
  const reduced = !!useReducedMotion()
  const [hover, setHover] = useState(false)
  const top = Math.max(0, notch - 12)
  const welcome = state.capture === 'new'
  const panelWidth = welcome ? 424 : 464
  const panelHeight = top + (welcome ? 358 : 204 + 56 * Math.min(5, Math.max(3, count)))
  const progress = useTarget(+expanded, expanded ? unfold : fold, reduced)
  const lift = useTarget(hover && !expanded ? 1 : 0, controlSpring, reduced)
  const fullWidth = useTarget(panelWidth, controlSpring, reduced)
  const fullHeight = useTarget(panelHeight, controlSpring, reduced)
  const width = useTransform(() => {
    const small = compact.width - 16 + 8 * lift.get()
    const p = progress.get()
    return small + (fullWidth.get() - small) * (1 - (1 - p) * Math.abs(1 - p))
  })
  const height = useTransform(() => {
    const small = compact.height - 4 + 4 * lift.get()
    return small + (fullHeight.get() - small) * progress.get()
  })
  const radius = useTransform(progress, [0, 1], [17, 30])
  const strength = useTransform(progress, [0, 1], [.1, .42])
  const shadow = useTransform(() => '0 12px 32px -6px rgb(0 0 0 / ' + strength.get() + ')')
  const content = useTransform(progress, [0, .39, .98, 1], {
    opacity: [0, 0, 1, 1],
    y: [-16, -16, 0, 0],
    scale: [.945, .945, 1, 1],
    filter: ['blur(5px)', 'blur(5px)', 'blur(0px)', 'blur(0px)'],
  })
  const compactOpacity = useTransform(progress, [0, .34], [1, 0])
  const markX = useTransform(progress, [0, 1], [13, 23])
  const markY = useTransform(() => (compact.height - 4 + lift.get() * 4) / 2 - 12.5 +
    progress.get() * (top + 29.5 - (compact.height - 4 + lift.get() * 4) / 2))
  const markScale = useTransform(progress, [0, 1], [.86, 1])

  // Keep the same panel while reversing. Drop its private contents as soon as
  // they're invisible, and make the compact button interactive immediately.
  const [last, setLast] = useState<Snapshot>()
  useLayoutEffect(() => {
    if (expanded) {
      setHover(false)
      setLast(state)
      return
    }
    document.querySelector<HTMLDialogElement>('dialog:modal')?.close()
    if (progress.get() <= .39) setLast(undefined)
    else return progress.on('change', p => { if (p <= .39) setLast(undefined) })
  }, [expanded, progress, state])
  const panel = expanded ? state : last

  return <>
    <motion.main ref={root} aria-label="Magicland" data-expanded={expanded}
      style={{ width, height, borderBottomLeftRadius: radius, borderBottomRightRadius: radius, boxShadow: shadow }}>
      <div className="surface">
        {panel && <motion.div className="panel" style={{ width: panelWidth, height: fullHeight, paddingTop: top, ...content }}
          inert={!expanded}>
          {children(panel)}
        </motion.div>}
        <motion.div className="mark" style={{ x: markX, y: markY, scale: markScale }}><Mark/></motion.div>
        <motion.div className="summary" aria-hidden={expanded} style={{ opacity: compactOpacity, height: compact.height - 4 }}>
          {notch > 0 && <span className="grip"/>}
          <Status state={state} copied={copied} reduced={reduced}/>
        </motion.div>
      </div>
    </motion.main>
    {!expanded && <button className="compact" aria-label="展开剪贴板"
      style={{ width: compact.width, height: compact.height }}
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
      onClick={() => window.island.command({ type: 'open' })}/>}
  </>
}
