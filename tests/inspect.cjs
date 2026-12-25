// Use a synthetic profile, including AI metrics. No personal session files,
// music apps or translation providers should be contacted by this test.
const assert = require('node:assert/strict')
const { writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { setTimeout: wait } = require('node:timers/promises')

exports.inspect = async ({ win, work, js, click, until, feed, previews }) => {
  const request = (action) => js('window.island.request(' + JSON.stringify(action) + ')')
  await until('!!document.querySelector(".home") && document.querySelector("main").offsetHeight>=470')
  await wait(270)
  assert.equal(await js('!!document.querySelector(".home [role=progressbar]")'), false)
  const now = Date.now()
  const long = 'Magicland-Desktop-Release-Notes-'.repeat(5)
  await request({
    op: 'prefs',
    patch: { cards: ['tasks', 'ai', 'clipboard', 'inbox', 'notes', 'links'], ai: true },
  })
  await request({ op: 'task', task: { title: '完成第一轮视觉走查' } })
  await request({ op: 'done', id: work.state.tasks[0].id })
  await request({
    op: 'task',
    task: { title: '核对桌面端通知样式', due: now + 3 * 3600000, priority: 'high' },
  })
  const id = await request({
    op: 'task',
    task: { title: '和设计师确认工作台交互', due: now - 20 * 60000, remind: now - 25 * 60000 },
  })
  await work.tick(now)
  work.dismiss()
  await request({ op: 'task', task: { title: long, priority: 'low' } })
  await request({
    op: 'note',
    note: {
      id: 'n1',
      title: '工作台交互备忘',
      body: '优先解决收起时遮挡问题，再验证双屏切换。',
      group: '设计',
      starred: true,
    },
  })
  await request({ op: 'note', note: { id: 'n2', title: long, body: long, group: '开发', starred: false } })
  for (const title of ['GitHub', 'Figma', 'Vercel', 'Gmail', 'Notion', 'Linear', long])
    await request({
      op: 'link',
      link: {
        id: title,
        title,
        url: 'https://example.org',
        group: title === 'Figma' ? '设计' : '工具',
        local: false,
        icon: '',
      },
    })
  await js('window.island.command({type:"start"})')
  for (const value of [
    '确认工作台交互',
    'https://example.org/some/long/path',
    '  #33cfaa  ',
    long,
    '新版本打包后，检查外接显示器上的小岛位置。',
  ])
    await feed({ 'text/plain': value })
  work.runtime.sessions = [
    {
      agent: 'Claude Code',
      id: 's0',
      project: 'desktop',
      status: '已完成',
      time: now,
      start: now - 35000,
      tokens: 9413,
    },
    {
      agent: 'Codex',
      id: 's1',
      project: 'magic-land',
      status: '运行中',
      time: now - 5000,
      start: now - 360000,
      context: 32.7,
      tokens: 124450,
      limits: [
        { label: '5 小时', used: 36, reset: now + 7200000 },
        { label: '每周', used: 93, reset: now + 5 * 86400000 },
      ],
    },
    { agent: 'Codex', id: 's2', project: long, status: '运行中', time: now - 65000, start: now - 90000 },
  ]
  await work.edit((w) => {
    w.inbox.unshift({
      id: 'in1',
      source: 'ai',
      time: now,
      title: 'Claude Code 任务完成',
      body: '桌面端布局验证',
      target: 's0',
      priority: 'normal',
      read: false,
    })
    w.translations = [
      { original: 'Focus on today', result: '专注当下' },
      { original: long, result: '工作台发布记录' },
    ]
  })
  await until('document.querySelector(".home").innerText.includes("已逾期")')
  const page = async (name) => {
    await click('[data-page=' + name + ']')
    await until(
      '!!document.querySelector("[data-page=' +
        name +
        '][aria-pressed=true]") && document.querySelectorAll(".page").length===1',
    )
    await wait(260)
  }
  const snap = async (name) => {
    win.webContents.invalidate()
    await js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))')
    const { x, width, height } = await js('document.querySelector("main").getBoundingClientRect().toJSON()')
    const image = await win.webContents.capturePage({
      x: Math.round(x) - 8,
      y: 0,
      width: Math.round(width) + 16,
      height: Math.ceil(height) + 56,
    })
    writeFileSync(
      join(previews, 'check-' + name + '.png'),
      image.resize({ width: Math.round(width) + 16 }).toPNG(),
    )
  }
  const check = async (key) => {
    const v = await js(`(()=>{
      const p=document.querySelector('.page:not([inert])')
      const scroll=p.querySelector('.scroll')||p
      const box=p.getBoundingClientRect()
      return {overflow:scroll.scrollWidth-scroll.clientWidth,
        clip:[...p.querySelectorAll('button,input,textarea')].filter(e=>e.offsetWidth && (e.getBoundingClientRect().left<box.left-1 || e.getBoundingClientRect().right>box.right+1)).map(e=>e.outerHTML.slice(0,70)),
        text:p.innerText.length}
    })()`)
    console.log(key, JSON.stringify(v))
    assert.ok(v.text > 0, key)
    await snap(key)
    return v.overflow > 1 || v.clip.length
  }
  const button = async (label, scope = '.page:not([inert])') =>
    js(
      `Array.from(document.querySelectorAll('${scope} button')).find(el=>el.textContent.trim()==='${label}').click()`,
    )
  const input = async (name, value) =>
    js(`(()=>{
    const el=document.querySelector('[aria-label="${name}"]')
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,${JSON.stringify(value)})
    el.dispatchEvent(new Event('input',{bubbles:true}))
  })()`)
  const escape = () =>
    js(
      'document.activeElement.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true,cancelable:true}))',
    )
  const errors = []
  const only = process.env.MAGICLAND_INSPECT
  for (const key of only === '1' ? work.state.prefs.order : only.split(',')) {
    assert.ok(work.state.prefs.order.includes(key))
    await page(key)
    if (await check(key)) errors.push(key)
    if (key === 'tasks') {
      await input('添加待办', '核对到期提醒')
      await button('时间与提醒')
      await until('!!document.querySelector("[aria-label=截止时间]")')
      const localTime = (minutes) => {
        const date = new Date(now + minutes * 60000)
        return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
      }
      await input('截止时间', localTime(60))
      await click('[aria-label=提醒]')
      await until('!!document.querySelector("[role=option]")')
      await js(
        `Array.from(document.querySelectorAll('[role=option]')).find(el=>el.textContent.includes('提前 5 分钟')).click()`,
      )
      await until('!document.querySelector("[role=listbox]") && document.body.innerText.includes("提醒时间")')
      await wait(170)
      if (await check('tasks-edit')) errors.push('tasks-edit')
      await button('保存')
      await until('!!document.querySelector("[aria-label=添加待办]")')
      const saved = work.state.tasks.find((t) => t.title === '核对到期提醒')
      assert.equal(saved.remind, Date.parse(localTime(60)) - 300000)
      await js(
        `Array.from(document.querySelectorAll('.page button.left')).find(el=>el.innerText.includes('核对到期提醒')).click()`,
      )
      await until('!!document.querySelector("[aria-label=截止时间]")')
      await input('截止时间', localTime(90))
      await button('保存')
      await until('!!document.querySelector("[aria-label=添加待办]")')
      assert.equal(work.state.tasks.find((t) => t.id === saved.id).remind, Date.parse(localTime(90)) - 300000)
      await request({ op: 'deleteTask', id: saved.id })
    }
    if (key === 'clipboard') {
      assert.equal(await js('document.querySelectorAll("button.collapse").length'), 1)
      await input('搜索剪贴板', '#33cfaa')
      await until('document.querySelectorAll(".history li").length===1')
      await click('.history .details')
      await until('document.querySelector("[aria-label^=颜色预览]")?.clientHeight>60')
      await escape()
      await until('document.querySelector("[aria-label=搜索剪贴板]")?.value==="#33cfaa"')
      await wait(40)
      await escape()
      await until('document.querySelectorAll(".history li").length===5')
      const raw = '{"id":9007199254740993,"item":"a","item":"b"}'
      await feed({ 'text/plain': raw })
      await until('document.querySelectorAll(".history li").length===6')
      await click('.history .details')
      await until('!!document.querySelector("pre")')
      assert.equal(await js('document.querySelector("pre").textContent'), raw)
      await escape()
      await until('!!document.querySelector(".history")')
    }
    if (key === 'links') {
      const grid = await js(`Array.from(document.querySelectorAll('.launch'),e=>{
        const a=e.querySelector('.site-icon').getBoundingClientRect(), b=e.lastElementChild.getBoundingClientRect()
        const container=e.parentElement.getBoundingClientRect()
        return {top:a.top,bottom:b.bottom,height:b.height,stacked:a.bottom<=b.top,
          inside:[a,b].every(r=>r.left>=container.left-1 && r.right<=container.right+1 && r.bottom<=container.bottom+1)}
      })`)
      assert.equal(grid.length, 7)
      assert.ok(
        grid.every(
          (e) =>
            e.stacked &&
            e.inside &&
            e.height > 10 &&
            !grid.some((n) => n.top > e.top + 1 && n.top < e.bottom),
        ),
        JSON.stringify(grid),
      )
      await button('管理')
      await wait(120)
      if (await check('links-manage')) errors.push('links-manage')
      await click('.launch')
      await until('!!document.querySelector("[role=dialog] [aria-label=网站地址]")')
      await wait(280)
      await snap('links-dialog')
      await button('取消', '[role=dialog]')
      await until('!document.querySelector("[role=dialog]")')
      assert.equal(work.state.links.length, 7)
    }
    if (key === 'notes') {
      await input('搜索笔记', '设计')
      await until('document.querySelectorAll(".note-open").length===1')
      await click('.note-open')
      await until('!!document.querySelector("[aria-label=笔记正文]")')
      await button('预览')
      await until('!!document.querySelector(".note-text")')
      assert.ok(await js('document.querySelector(".note-text").innerText.includes("优先解决收起时遮挡问题")'))
      await button('全部笔记')
    }
    if (key === 'translate') {
      await input('翻译原文', '字'.repeat(167))
      await until('document.querySelector("[aria-label=翻译原文]")?.ariaInvalid==="true"')
      assert.equal(await js('document.querySelector(".page .primary-action").disabled'), true)
    }
    if (key === 'widgets') {
      assert.ok(
        await js(
          'document.body.innerText.includes("媒体控制") && !document.body.innerText.includes("正在播放")',
        ),
      )
      await input('倒计时分钟', '0')
      assert.equal(await js('document.querySelector(".page form button").disabled'), true)
      await input('倒计时分钟', '8')
      await button('设定倒计时')
      await until('document.body.innerText.includes("08:00")')
      await button('开始')
      await until('document.body.innerText.includes("暂停")')
      await button('暂停')
      await until('!document.body.innerText.includes("暂停")')
      assert.equal(work.state.timer.end, 0)
    }
    if (key === 'inbox') {
      await js(
        `Array.from(document.querySelectorAll('.page [role=tab]')).find(el=>el.innerText==='待办').dispatchEvent(new MouseEvent('mousedown',{button:0,bubbles:true}))`,
      )
      await until('document.querySelectorAll(".page .card").length===1')
      assert.equal(
        await js('document.querySelector(".page .badge, .page [data-slot=badge]").textContent'),
        '1',
      )
      assert.ok(await js('document.querySelector(".page .card").innerText.includes("和设计师")'))
    }
    if (key === 'ai') {
      await click('[data-slot=collapsible-trigger]')
      await until('!!document.querySelector("[data-slot=collapsible-trigger][data-state=closed]")')
    }
  }
  if (only !== '1') {
    assert.deepEqual(errors, [])
    console.log('Focused inspection passed', only)
    return
  }
  const tab = async (label) => {
    await js(
      `[...document.querySelectorAll('.page [role=tab]')].find(el=>el.textContent==='${label}').dispatchEvent(new MouseEvent('mousedown',{button:0,bubbles:true}))`,
    )
    await wait(200)
  }
  for (const label of ['外观', '灵动岛', '概览', 'Dock', '通知', 'AI', '数据']) {
    await tab(label)
    if (label === 'Dock') {
      await js('document.querySelector(".page .scroll").scrollTo(0,500)')
      await wait(80)
      assert.ok(
        await js(
          'document.querySelector(".settings-nav").getBoundingClientRect().top>=document.querySelector(".page").getBoundingClientRect().top-1',
        ),
      )
    }
    if (label === '通知') assert.equal(await js('document.querySelector(".page .scroll").scrollTop'), 0)
    if (await check('settings-' + label)) errors.push(label)
  }
  await tab('外观')
  await click('[role=radio][value=light]')
  await until('!document.documentElement.classList.contains("dark")')
  await wait(200)
  await snap('light')
  await page('home')
  await snap('light-home')
  await click('[data-home-card=notes] button.row')
  await until('!!document.querySelector("[aria-label=笔记标题]")')
  assert.equal(await js('document.querySelector("[aria-label=笔记标题]").value'), work.state.notes[0].title)
  await page('home')
  await click('[data-home-card=tasks] button.left')
  await until('document.querySelector("[aria-label=待办标题]")?.value==="和设计师确认工作台交互"')
  await page('home')
  await click('[data-home-card=ai] button.row')
  await until('document.querySelector(".page:not([inert]) .card strong")?.textContent==="magic-land"')
  await page('home')
  await click('[data-home-card=inbox] button.row')
  await until('document.querySelector(".page:not([inert]) .card strong")?.textContent==="desktop"')
  assert.equal(work.state.inbox.find((n) => n.id === 'in1').read, true)
  await page('home')
  await request({ op: 'prefs', patch: { cards: [] } })
  await until('!!document.querySelector(".home button.chip")')
  await click('.home button.chip')
  await until('document.querySelector(".settings-nav [aria-selected=true]")?.textContent==="概览"')
  console.log(
    'Verified cross-page targets, reminder read status, clipboard preview and Escape, shortcuts, settings, translation limits and timer',
    id,
  )
  assert.deepEqual(errors, [])
}
