import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { motion, MotionConfig } from 'motion/react'
import type { Clip, IslandAPI, Snapshot } from '../main/contracts'
import { Icon, Papers } from './Artwork'
import { controlSpring, Island } from './Island'
import './island.css'

declare global { interface Window { island: IslandAPI } }
const island = window.island
const filters = { all: '全部', text: '文本', link: '链接', image: '图片', favorite: '收藏' } as const
type Filter = keyof typeof filters

function relativeTime(time: number, now: number) {
  const minutes = Math.floor((now - time) / 60000)
  if (minutes < 1) return '刚刚'
  if (minutes < 60) return minutes + ' 分钟前'
  if (minutes < 1440) return Math.floor(minutes / 60) + ' 小时前'
  return new Date(time).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })
}

function CloseButton() {
  return <button className="collapse" onClick={() => island.command({ type: 'close' })} aria-label="收起剪贴板">
    <Icon name="up" size={17}/>
  </button>
}

function Welcome({ shortcut, warning }: Snapshot) {
  return <div className="welcome">
    <header><h1 lang="en">Magicland</h1><CloseButton/></header>
    <section>
      <Papers/>
      <h2>剪贴板历史</h2>
      <p>复制的文字、链接和图片仅保留在这台电脑上。<br/>密码等敏感内容也可能被记录，可随时暂停。</p>
      <button className="primary" onClick={() => island.command({ type: 'start' })}>开始记录</button>
      {warning ? <small role="alert">{warning}</small> :
        <small>{shortcut ? <><kbd>{shortcut}</kbd> 随时唤出</> : '点击屏幕顶部的小岛随时唤出'}</small>}
    </section>
  </div>
}

function Row({ clip, now, active, copy }: {
  clip: Clip; now: number; active: boolean; copy: () => void
}) {
  const title = clip.label.trim().replace(/\s+/g, ' ')
  return <li className={active ? 'selected' : ''}>
    <button className="item" onClick={copy} aria-label={'复制 ' + title.slice(0, 90)}>
      {clip.kind === 'image' ?
        <img alt="" height="36" width="36" src={clip.thumbnail}/> :
        <span className={'symbol ' + clip.kind}><Icon name={clip.kind} size={19}/></span>}
      <span className="meta">
        <strong dir="auto">{title}</strong>
        <small>{filters[clip.kind]}<b>·</b><time dateTime={new Date(clip.time).toISOString()}>{relativeTime(clip.time, now)}</time></small>
      </span>
    </button>
    <button className={'tool star' + (clip.favorite ? ' saved' : '')} aria-pressed={clip.favorite}
      aria-label={clip.favorite ? '取消收藏' : '收藏'} onClick={() => island.command({ type: 'favorite', id: clip.id })}>
      <Icon name="star" size={17} solid={clip.favorite}/>
    </button>
    <button className="tool delete" aria-label="删除" onClick={() => island.command({ type: 'delete', id: clip.id })}>
      <Icon name="trash" size={16}/>
    </button>
  </li>
}

function History({ state, onCopy }: { state: Snapshot; onCopy: (id: string) => void }) {
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [selected, select] = useState('')
  const [now, setNow] = useState(Date.now)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const running = state.capture === 'recording'
  const term = query.trim().toLowerCase()
  const results = state.clips.filter(item =>
    (filter === 'all' || filter === item.kind || (filter === 'favorite' && item.favorite)) &&
    (!term || item.label.toLowerCase().includes(term)))
  const index = Math.max(0, results.findIndex(item => item.id === selected))
  const current = results[index]?.id

  useEffect(() => {
    input.current?.focus()
    const timer = setInterval(() => setNow(Date.now()), 30000)
    return () => clearInterval(timer)
  }, [])
  useLayoutEffect(() => {
    list.current?.children[index]?.scrollIntoView({ block: 'nearest' })
  }, [index, current])

  function navigate(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing || dialog.current?.open) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!results.length) return
      event.preventDefault()
      const next = (index + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length
      select(results[next].id)
      input.current?.focus()
    } else if (event.key === 'Enter' && current && event.target === input.current) {
      event.preventDefault()
      onCopy(current)
    } else if (event.key === 'Escape' && query) {
      event.preventDefault()
      event.stopPropagation()
      setQuery('')
    } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') {
      event.preventDefault()
      input.current?.select()
    }
  }

  const empty = term ? '没有匹配的记录' : filter === 'favorite' ? '还没有收藏' :
    !running ? '记录已暂停' : filter === 'all' ? '等待第一次复制' : '还没有' + filters[filter] + '记录'
  const hint = term ? '试试其他关键词或切换分类' : filter === 'favorite' ? '点亮记录旁的星标，方便下次取用' :
    running ? '在任意应用中复制，内容会显示在这里' : '点按右上方的「已暂停」继续记录'

  return <div className="history" onKeyDown={navigate}>
    <header>
      <h1>剪贴板<span className="count">{state.count}</span></h1>
      <div className="actions">
        <button className={'capture' + (running ? '' : ' paused')}
          aria-label={running ? '暂停记录' : '继续记录'}
          onClick={() => island.command({ type: running ? 'pause' : 'start' })}>
          {running ? <i/> : <Icon name="pause" size={12}/>}
          {running ? '记录中' : '已暂停'}
        </button>
        <CloseButton/>
      </div>
    </header>
    <search>
      <Icon name="search" size={18}/>
      <input ref={input} type="search" placeholder="搜索剪贴板" aria-label="搜索剪贴板" value={query}
        autoComplete="off" onChange={e => { select(''); setQuery(e.target.value) }}/>
      {query ? <button aria-label="清除搜索" onClick={() => { setQuery(''); input.current?.focus() }}><Icon name="close"/></button> :
        state.shortcut && <kbd>{state.shortcut}</kbd>}
    </search>
    <nav aria-label="筛选记录">
      {(Object.keys(filters) as Filter[]).map(key =>
        <button key={key} aria-pressed={key === filter} onClick={() => {
          setFilter(key)
          select('')
          input.current?.focus()
        }}>
          {key === filter && <motion.span className="rail" layoutId="current-filter" transition={controlSpring}/>}
          {key === 'favorite' && <Icon name="star" size={13}/>}
          {filters[key]}
        </button>)}
    </nav>
    {results.length ? <ul ref={list} aria-label="本机历史">
      {results.map(clip => <Row key={clip.id} clip={clip} now={now} active={clip.id === current} copy={() => onCopy(clip.id)}/>)}
    </ul> :
    <section className="empty">
      {filter === 'favorite' || term ?
        <span className="empty-icon"><Icon name={term ? 'search' : 'star'} size={34}/></span> : <Papers/>}
      <h2>{empty}</h2><p>{hint}</p>
    </section>}
    <footer>
      {state.warning ? <span role="alert">{state.warning}</span> :
        <span><kbd>↑</kbd><kbd>↓</kbd>选择<kbd>↵</kbd>复制<kbd>esc</kbd>收起</span>}
      <button disabled={!state.count} onClick={() => dialog.current?.showModal()}>
        <Icon name="trash" size={14}/>清空历史
      </button>
    </footer>
    <dialog ref={dialog} aria-labelledby="question" onClose={e => {
      const answer = e.currentTarget.returnValue
      e.currentTarget.returnValue = ''
      if (answer === 'clear') void island.command({ type: 'clear' })
    }}>
      <h1 id="question">清空全部历史？</h1>
      <p>收藏也会删除。系统剪贴板当前的内容会保留。</p>
      <form method="dialog"><button autoFocus value="cancel">取消</button><button value="clear">清空</button></form>
    </dialog>
  </div>
}

function App() {
  const [state, setState] = useState<Snapshot>()
  const [copied, setCopied] = useState(false)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => island.subscribe(setState), [])
  useEffect(() => () => window.clearTimeout(timer.current), [])
  useEffect(() => {
    if (!state?.expanded) return
    setCopied(false)
    function escape(event: globalThis.KeyboardEvent) {
      if (event.key !== 'Escape' || event.isComposing || document.querySelector('dialog:modal')) return
      event.preventDefault()
      void island.command({ type: 'close' })
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [state?.expanded])

  async function copy(id: string) {
    if (await island.command({ type: 'copy', id })) {
      setCopied(true)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setCopied(false), 1350)
    }
  }

  if (!state) return null
  return <Island state={state} copied={copied}>
    {panel => panel.capture === 'new' ? <Welcome {...panel}/> : <History state={panel} onCopy={copy}/>}
  </Island>
}

createRoot(document.getElementById('root')!).render(<MotionConfig reducedMotion="user"><App/></MotionConfig>)
