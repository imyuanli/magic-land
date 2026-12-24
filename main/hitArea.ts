type Size = { width: number; height: number }
type Rect = Size & { x: number; y: number }

// Leave a strip below the camera that is both visible and clickable.
export function compactSize(notch: number): Size {
  return { width: notch ? 356 : 176, height: Math.max(44, notch + 17) }
}

export function compactBounds(rect: Rect, compact: Size): Rect {
  return { ...compact, x: Math.round(rect.x + (rect.width - compact.width) / 2), y: rect.y }
}

export function insideIsland(frame: Rect, shape: Size, point: { x: number; y: number }) {
  const dx = Math.abs(point.x - frame.x - frame.width / 2)
  const y = point.y - frame.y
  if (dx > shape.width / 2 || y < 0 || y >= shape.height) return false
  const radius = Math.min(30, shape.height / 2)
  const cornerX = Math.max(0, dx - shape.width / 2 + radius)
  const cornerY = Math.max(0, y - shape.height + radius)
  return cornerX ** 2 + cornerY ** 2 <= radius ** 2
}
