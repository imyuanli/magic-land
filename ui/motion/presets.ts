export const unfold = { stiffness: 405, damping: 34, mass: 1 }
export const fold = { stiffness: 600, damping: 46, mass: 1 }
export const controlSpring = { type: 'spring', stiffness: 560, damping: 39, mass: 0.85 } as const

export const pageTransition = {
  duration: 0.2,
  ease: [0.22, 0.68, 0.25, 1],
  opacity: { duration: 0.16 },
} as const
export const pageSlide = {
  enter: (direction: number) => ({ x: direction * 32, opacity: 0 }),
  visible: { x: 0, opacity: 1 },
  exit: (direction: number) => ({ x: direction * -32, opacity: 0 }),
}
