const assert = require('node:assert/strict')
const { setTimeout: wait } = require('node:timers/promises')
const { compactSize } = require('../dist/main/hitArea')

module.exports = async function verifyMotion(win, display, js, until) {
  const frame = win.getBounds()
  const notch = display.internal && process.platform === 'darwin' ? display.workArea.y - display.bounds.y : 0
  const compact = compactSize(notch >= 30 ? notch : 0)
  const trace = []
  for (const name of ['blur','focus','resize','show','hide']) win.on(name, () => {
    trace.push([Math.round(performance.now()),name,win.getBounds().height])
  })
  const original = win.setIgnoreMouseEvents.bind(win)
  const show = win.show.bind(win)
  const focus = win.focus.bind(win)
  let ignoring
  win.setIgnoreMouseEvents = (value, options) => {
    ignoring = value
    original(value, options)
  }
  const close = () => js('window.island.command({type:"close"})')
  const open = () => js('document.querySelector(".compact").click()')
  async function settled() {
    await until('window.innerHeight <= 70 && !!document.querySelector(".compact")')
    const current = win.getBounds()
    assert.equal(current.width, compact.width)
    assert.equal(current.height, compact.height)
    assert.equal(current.x + current.width / 2, frame.x + frame.width / 2)
    assert.equal(current.y, frame.y)
    assert.notEqual(ignoring, true, 'the resting window cannot ignore the first click')
    assert.equal(await js('document.elementFromPoint(innerWidth / 2, innerHeight - 6).className'), 'compact')
  }

  try {
    await close()
    await settled()
    const reduced = await js('matchMedia("(prefers-reduced-motion: reduce)").matches')
    const rounds = process.env.MAGICLAND_STRESS ? 30 : 3
    // Do not fight the developer's foreground app 30 times during stress runs.
    // The normal run and the subsequent clipboard flow use real focus changes.
    if (process.env.MAGICLAND_STRESS) {
      win.show = win.showInactive.bind(win)
      win.focus = () => {}
    }
    const timings = []
    for (let i = 0; i < rounds; i++) {
      const t = performance.now()
      await open()
      await until('document.querySelector("main").offsetHeight > 85')
      timings.push(performance.now() - t)
      await until('document.querySelector("main").offsetHeight >= 470 && !!document.querySelector("input")')
      await close()
      await settled()
    }
    console.log(rounds, 'compact restores and reopens passed, observed first resize (ms)', timings.map(Math.round))
    if (!reduced) {
      await js(`window.samples = []
        function measure() {
          const main = document.querySelector('main')
          const rect = main.getBoundingClientRect()
          const opacity = document.querySelector('.panel')?.style.opacity || 0
          window.samples.push([Math.round(performance.now()), Math.round(rect.height), Math.round(rect.x + rect.width / 2 - innerWidth / 2), rect.y, Number(opacity)])
          if (window.samples.length < 150) requestAnimationFrame(measure)
        }
        measure()`)
      await open()
      await until('document.querySelector("main").offsetHeight > 140')
      await close()
      await wait(65)
      await open()
      await until('document.querySelector("main").offsetHeight >= 470')
      await wait(350)
      const frames = await js('window.samples')
      console.log('Reversal samples [ms, height, cx offset, top, panel opacity]', JSON.stringify(frames.filter((_,i) => i % 3 === 0).slice(0,16)))
      assert.ok(frames.every(([, , dx, y]) => dx === 0 && y === 0))
      assert.ok(frames.some(([, h]) => h > 70 && h < 465))
      assert.equal(frames.at(-1)[4], 1)
    } else {
      await open()
      await until('!!document.querySelector(".history")')
      assert.equal(await js('getComputedStyle(document.querySelector(".panel")).opacity'), '1')
    }
  } catch (error) {
    console.error('Recent window events',JSON.stringify(trace.slice(-15)), 'ignore', ignoring)
    throw error
  } finally {
    win.setIgnoreMouseEvents = original
    win.show = show
    win.focus = focus
  }
}
