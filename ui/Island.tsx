import { Compact } from './shell/Compact'
import { dockGap } from '../main/hitArea'
import { Banner } from './modules/Inbox'
import { Dock } from './shell/controls'
import { pages } from './modules/registry'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { animate, motion, useMotionValue, useTransform, useReducedMotion } from 'motion/react'
import type { Snapshot } from '../main/contracts'
import { Mark } from './Artwork'

// Preserve the velocity at the moment a click or hotkey reverses the spring.
import { controlSpring, fold, unfold } from './motion/presets'

function useTarget(target: number, spring: typeof unfold, reduced: boolean) {
  const value = useMotionValue(target)
  useLayoutEffect(() => {
    if (reduced) {
      // Derived Motion values resubscribe in later layout effects. Jump after
      // that commit, still before painting, even if no React update follows.
      let current = true
      queueMicrotask(() => {
        if (current) value.jump(target)
      })
      return () => {
        current = false
      }
    } else {
      const animation = animate(value, target, {
        type: 'spring',
        ...spring,
        velocity: value.getVelocity(),
        restDelta: 0.0005,
        restSpeed: 0.012,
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
    const dock = document.querySelector('.dock')
    let width = 0,
      height = 0,
      dockWidth = 0,
      last = 0,
      timer = 0
    const report = () => {
      last = performance.now()
      window.island.frame(width, height, dockWidth)
    }
    // Reuse observer measurements. Coalesce high-refresh samples and always
    // deliver the final resting bounds, including when a spring reverses.
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { inlineSize, blockSize } = entry.borderBoxSize[0]
        if (entry.target === node) {
          width = inlineSize
          height = blockSize
        } else dockWidth = inlineSize
      }
      clearTimeout(timer)
      const delay = 16 - (performance.now() - last)
      if (delay <= 0) report()
      else timer = window.setTimeout(report, delay)
    })
    observer.observe(node)
    if (dock) observer.observe(dock)
    let inside = false
    function pointer(event: MouseEvent) {
      const hit = node.contains(event.target as Node) || !!dock?.contains(event.target as Node)
      if (inside !== hit) {
        inside = hit
        window.island.pointer()
      }
    }
    window.addEventListener('mousemove', pointer)
    return () => {
      clearTimeout(timer)
      observer.disconnect()
      window.removeEventListener('mousemove', pointer)
    }
  }, [expanded])
  return root
}

export function Island({
  state,
  copied,
  children,
}: {
  state: Snapshot
  copied: boolean
  children: (snapshot: Snapshot) => ReactNode
}) {
  const { expanded, compact, notch } = state
  const root = useHitArea(expanded)
  const reduced = !!useReducedMotion()
  const [hover, setHover] = useState(false)
  const [pressed, press] = useState(false)
  const top = Math.max(0, notch - 12)
  const panelWidth = Math.min(screen.availWidth - 32, state.wide ? 900 : 500)
  const panelHeight = Math.min(screen.availHeight - 78, top + (state.wide ? 548 : 490))
  const progress = useTarget(+expanded, expanded ? unfold : fold, reduced)
  const lift = useTarget(!expanded && pressed ? -0.65 : hover && !expanded ? 1 : 0, controlSpring, reduced)
  const fullWidth = useTarget(panelWidth, controlSpring, reduced)
  const fullHeight = useTarget(panelHeight, controlSpring, reduced)
  const tip = useTarget(!expanded && state.activity ? 1 : 0, controlSpring, reduced)
  const width = useTransform(() => {
    const small = compact.width + (420 - compact.width) * tip.get()
    const p = progress.get()
    return small + (fullWidth.get() - small) * (1 - (1 - p) * Math.abs(1 - p))
  })
  const height = useTransform(() => {
    const small = compact.height + (top + 68 - compact.height) * tip.get()
    return small + (fullHeight.get() - small) * progress.get()
  })
  const dockY = useTransform(() => height.get() + dockGap)
  const radius = useTransform(progress, [0, 1], [10, 30])
  const dockOpacity = useTransform(progress, [0.58, 0.99], [0, 1])
  const content = useTransform(progress, [0, 0.39, 0.98, 1], {
    opacity: [0, 0, 1, 1],
    y: [-16, -16, 0, 0],
    scale: [0.945, 0.945, 1, 1],
  })
  const fade = useTransform(progress, [0, 0.34], [1, 0])
  const markOpacity = useTransform(progress, [0.16, 0.56], [0, 1])
  const markX = useTransform(progress, [0, 1], [13, 23])
  const markY = useTransform(
    () => compact.height / 2 - 12.5 + progress.get() * (top + 29.5 - compact.height / 2),
  )
  const emphasis = useTransform(lift, [-0.65, 0, 1], [0.72, 0.94, 1])
  const compactOpacity = useTransform(() => fade.get() * emphasis.get())
  const markScale = useTransform(progress, [0, 1], [0.86, 1])

  // Keep the same panel while reversing. Drop its private contents as soon as
  // they're invisible, and make the compact button interactive immediately.
  const last = useRef<Snapshot | undefined>(undefined)
  const [retired, retire] = useState(-1)
  useLayoutEffect(() => {
    if (expanded) {
      setHover(false)
      press(false)
      last.current = state
      return
    }
    document.querySelector<HTMLDialogElement>('dialog:modal')?.close()
    const release = () => {
      last.current = undefined
      retire(state.opening)
    }
    if (progress.get() <= 0.39) release()
    else
      return progress.on('change', (p) => {
        if (p <= 0.39) release()
      })
  }, [expanded, progress, state])
  const panel = expanded ? state : retired === state.opening ? undefined : last.current

  return (
    <>
      <motion.main
        ref={root}
        aria-label="Magicland"
        data-expanded={expanded}
        style={{
          width,
          height,
          borderBottomLeftRadius: radius,
          borderBottomRightRadius: radius,
          boxShadow: '0 10px 26px -6px #0005',
        }}
      >
        <div className="surface">
          {panel && (
            <motion.div
              className="panel"
              style={{ width: fullWidth, height: fullHeight, paddingTop: top, ...content }}
              inert={!expanded}
            >
              {children(panel)}
            </motion.div>
          )}
          {!expanded && state.activity ? (
            <div style={{ paddingTop: top + 8 }}>
              <Banner n={state.activity} compact />
            </div>
          ) : (
            <>
              <motion.div
                className="mark"
                style={{ x: markX, y: markY, scale: markScale, opacity: markOpacity }}
              >
                <Mark />
              </motion.div>
              <motion.div
                className="summary"
                id="island-summary"
                aria-hidden={expanded}
                style={{ opacity: compactOpacity, height: compact.height }}
              >
                <Compact
                  summary={state.overview}
                  active={!expanded}
                  copied={copied}
                  warning={!!state.warning}
                  reduced={reduced}
                />
              </motion.div>
            </>
          )}
        </div>
      </motion.main>
      {panel && (
        <motion.div className="dock-wrap" inert={!expanded} style={{ y: dockY, opacity: dockOpacity }}>
          <Dock s={panel} pages={pages} />
        </motion.div>
      )}
      {!expanded && !state.activity && (
        <button
          className="compact"
          aria-label="展开工作台"
          aria-describedby="island-summary"
          style={{ width: compact.width, height: compact.height }}
          onMouseEnter={() => setHover(true)}
          onPointerDown={() => press(true)}
          onPointerUp={() => press(false)}
          onPointerCancel={() => press(false)}
          onMouseLeave={() => {
            setHover(false)
            press(false)
          }}
          onClick={() => window.island.command({ type: 'open' })}
        />
      )}
    </>
  )
}
