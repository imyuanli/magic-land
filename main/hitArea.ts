type Size = { width: number; height: number }
type Rect = Size & { x: number; y: number }

export function compactSize(notch: number, cameraWidth = 210): Size {
  return notch
    ? { width: Math.ceil(cameraWidth) + 112, height: Math.round(notch) }
    : { width: 128, height: 27 }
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

export const dockHeight = 36
export const dockGap = 8
export function insideDock(frame: Rect, panelHeight: number, width: number, point: { x: number; y: number }) {
  const center = frame.x + frame.width / 2
  const radius = dockHeight / 2
  const dx = Math.max(0, Math.abs(point.x - center) - width / 2 + radius)
  const dy = point.y - frame.y - panelHeight - dockGap - radius
  return width > 0 && dx * dx + dy * dy <= radius ** 2
}
