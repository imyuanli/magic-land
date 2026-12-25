import { useState, useEffect } from 'react'
import { motion } from 'motion/react'
import { indicators, type Indicator, type Overview } from '../../main/workspace/summary'
import { Glyph } from './controls'
import { Mark } from '../Artwork'

const icons = {
  overdue: 'tasks',
  due: 'deadline',
  timer: 'timer',
  ai: 'ai',
  tasks: 'tasks',
  inbox: 'inbox',
  done: 'tick',
  date: 'calendar',
  copied: 'tick',
  warning: 'clipboard',
} as const
function Wing({ value, reduced }: { value?: Indicator; reduced: boolean }) {
  const offset = reduced ? 0 : 4
  return (
    <span className="wing">
      <motion.span
        className="reading"
        key={(value?.kind ?? 'brand') + (value?.kind === 'timer' ? '' : (value?.text ?? ''))}
        data-kind={value?.kind ?? 'brand'}
        data-tone={value?.tone}
        data-running={value?.running}
        initial={{ opacity: 0, y: offset }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduced ? 0 : 0.15 }}
      >
        {value ? (
          <>
            {!['timer', 'date', 'copied'].includes(value.kind) && (
              <Glyph name={icons[value.kind]} size={13} />
            )}
            {value.text}
            {value.running && value.remaining !== undefined && value.remaining > 0 && (
              <svg
                width="11"
                height="11"
                viewBox="0 0 12 12"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="6" cy="6" r="5" opacity=".23" />
                <circle
                  cx="6"
                  cy="6"
                  r="5"
                  pathLength="100"
                  strokeDasharray={value.remaining + ' 100'}
                  transform="rotate(-90 6 6)"
                />
              </svg>
            )}
          </>
        ) : (
          <Mark />
        )}
      </motion.span>
    </span>
  )
}
export function Compact({
  summary,
  active,
  copied,
  warning,
  reduced,
}: {
  summary: Overview
  active: boolean
  copied: boolean
  warning: boolean
  reduced: boolean
}) {
  const [now, tick] = useState(Date.now)
  useEffect(() => {
    if (!active) return
    tick(Date.now())
    if (summary.timerEnd) {
      const id = setInterval(() => tick(Date.now()), 1000)
      return () => clearInterval(id)
    }
    if (!summary.nextDue) return
    const id = setInterval(() => tick(Date.now()), 10000)
    return () => clearInterval(id)
  }, [active, summary.timerEnd, summary.nextDue, summary.day, summary.quota?.reset])
  const { left, right } = indicators(summary, now, copied, warning)
  return (
    <span className="readings" role="img" aria-label={[left?.label, right.label].filter(Boolean).join('，')}>
      <Wing value={left} reduced={reduced} />
      <Wing value={right} reduced={reduced} />
    </span>
  )
}
