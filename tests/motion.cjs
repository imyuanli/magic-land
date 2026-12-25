const assert = require('node:assert/strict')
const { setTimeout: wait } = require('node:timers/promises')
const { compactSize } = require('../dist/main/hitArea')

module.exports = async function verifyMotion(win, display, js, until) {
  const frame = win.getBounds()
  const notch = display.internal && process.platform === 'darwin' ? display.workArea.y - display.bounds.y : 0
  const camera = (await require('../dist/main/safeArea').readCameras())[display.id]
  const compact = compactSize(camera?.height ?? (notch >= 30 ? notch : 0), camera?.width)
  const trace = []
  for (const name of ['blur', 'focus', 'resize', 'show', 'hide'])
    win.on(name, () => {
      trace.push([Math.round(performance.now()), name, win.getBounds().height])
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
    assert.ok(Math.abs(current.x + current.width / 2 - frame.x - frame.width / 2) <= 0.5)
    assert.equal(current.y, frame.y)
    assert.notEqual(ignoring, true, 'the resting window cannot ignore the first click')
    assert.equal(await js('document.elementFromPoint(innerWidth / 2, innerHeight - 6).className'), 'compact')
  }

  try {
    await close()
    await settled()
    const reduced = await js('matchMedia("(prefers-reduced-motion: reduce)").matches')
    const rounds = 2
    // Do not fight the developer's foreground app repeatedly during stress runs.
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
    const p95 = timings.sort((a, b) => a - b)[Math.ceil(rounds * 0.95) - 1]
    console.log(rounds, 'compact restores and reopens passed, max first resize (ms)', p95)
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
      console.log(
        'Reversal samples [ms, height, cx offset, top, panel opacity]',
        JSON.stringify(frames.filter((_, i) => i % 3 === 0).slice(0, 16)),
      )
      assert.ok(frames.every(([, , dx, y]) => dx === 0 && y === 0))
      assert.ok(frames.some(([, h]) => h > 70 && h < 465))
      assert.equal(frames.at(-1)[4], 1)
    } else {
      await open()
      await until('!!document.querySelector(".history")')
      assert.equal(await js('getComputedStyle(document.querySelector(".panel")).opacity'), '1')
    }
    if (process.env.MAGICLAND_STRESS) {
      await js(`(async()=>{
        const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve))
        const keys=Array.from(document.querySelectorAll('[data-page]'),b=>b.dataset.page)
        for(let i=0;i<2;i++){
          const page=keys[i%keys.length]
          await window.island.command({type:'page',page})
          for(let n=0;n<60 && document.querySelector('.dock [aria-pressed=true]')?.dataset.page!==page;n++)await frame()
          if(document.querySelector('.dock [aria-pressed=true]')?.dataset.page!==page||!document.querySelector('.page')?.firstChild)throw Error('Failed module '+page)
          await frame()
        }
        for(let i=0;i<2;i++){
          await window.island.command({type:'wide'})
          const wide=i%2===0
          for(let n=0;n<100;n++){
            await frame()
            const w=document.querySelector('main').offsetWidth
            if(wide?w>890:w<510)break
            if(n===99)throw Error('Resize timeout')
          }
        }
        await window.island.command({type:'page',page:'clipboard'})
      })()`)
      await until('!!document.querySelector(".history")')
      console.log('2 module switches and 2 resizes passed')
    }
  } catch (error) {
    console.error('Recent window events', JSON.stringify(trace.slice(-15)), 'ignore', ignoring)
    throw error
  } finally {
    win.setIgnoreMouseEvents = original
    win.show = show
    win.focus = focus
  }
}

// Sample renderer frames separately from the end-to-end polling test. The fixture
// mirrors a busy homepage without reading any user data.
module.exports.profile = async (win, display, js, until) => {
  const { ipcMain } = require('electron')
  let reports = 0
  const count = () => reports++
  ipcMain.on('island:frame', count)
  const timings = [],
    intervals = []
  const p = (values, n) => [...values].sort((a, b) => a - b)[Math.ceil(values.length * n) - 1]
  const show = win.show,
    focus = win.focus
  win.show = win.showInactive.bind(win)
  win.focus = () => {}
  try {
    for (let i = 0; i < 2; i++) {
      await js('window.island.command({type:"close"})')
      await until('innerHeight<=70 && !!document.querySelector(".compact")')
      const samples = await js(`new Promise(resolve=>{
        const main=document.querySelector('main')
        const t0=performance.now(), frames=[]
        let first
        document.querySelector('.compact').click()
        function sample(){
          const time=performance.now()-t0
          if(first===undefined&&main.offsetHeight>70)first=time
          frames.push(time)
          if(time<460)requestAnimationFrame(sample)
          else resolve({first,frames})
        }
        requestAnimationFrame(sample)
      })`)
      assert.ok(samples.first > 0)
      timings.push(samples.first)
      intervals.push(...samples.frames.map((t, i, a) => t - (a[i - 1] || 0)).slice(1))
      await until('!!document.querySelector(".home")')
    }
    const period = p(intervals, 0.5)
    const missed = intervals.reduce((n, dt) => n + Math.max(0, Math.round(dt / period) - 1), 0)
    console.log(
      'Profile',
      JSON.stringify({
        display: display.id,
        frequency: display.displayFrequency,
        median: period,
        firstP95: p(timings, 0.95),
        frameP95: p(intervals, 0.95),
        worst: Math.max(...intervals),
        longFrames: intervals.filter((t) => t >= 50).length,
        estimatedDropPct: (100 * missed) / (missed + intervals.length),
        reports,
      }),
    )
  } finally {
    win.show = show
    win.focus = focus
    ipcMain.off('island:frame', count)
  }
}
