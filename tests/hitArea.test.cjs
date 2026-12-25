const { test } = require('node:test')
const assert = require('node:assert/strict')
const { compactBounds, compactSize, insideIsland } = require('../dist/main/hitArea')

for (const notch of [0, 33, 38]) {
  test('fixed top center with ' + notch + 'pt inset, including secondary monitors', () => {
    const screen = { x: -1178, y: -120, width: 556, height: 526 }
    const frame = compactBounds(screen, compactSize(notch))
    assert.equal(frame.y, screen.y)
    assert.equal(frame.x + frame.width / 2, screen.x + screen.width / 2)
    assert.equal(frame.height, notch || 27)
    assert.ok(frame.width < screen.width)
  })
}
test('transparent sides, corners and lower area stay outside the interaction path', () => {
  const frame = { x: 478, y: 0, width: 556, height: 526 }
  const shape = { width: 464, height: 505 }
  const hit = (x, y) => insideIsland(frame, shape, { x, y })
  assert.ok(hit(756, 0))
  assert.ok(hit(756, 504))
  assert.ok(hit(530, 55))
  assert.ok(!hit(756, 510))
  assert.ok(!hit(530, 504))
  assert.ok(!hit(1000, 20))
  assert.ok(!hit(756, -5))
})
