import { Confirm, SheetCard } from '@/components/shared/controls'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Button } from '@/components/ui/button'
import { saveText } from './Notes'
import { webLink } from './Links'
import { send, flash, Glyph } from '../shell/controls'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import type { Clip, Snapshot } from '../../main/contracts'
import { Icon, Papers } from '../Artwork'

const island = window.island
const filters = { all: '全部', text: '文本', link: '链接', image: '图片', favorite: '收藏' } as const
type Filter = keyof typeof filters

function previewText(text: string) {
  if (text.length > 50000 || !/^\s*[{[]/.test(text)) return text
  try {
    const parsed = JSON.parse(text)
    // Only format if every token survives, including large IDs and repeated keys.
    const compact = text.replace(/"(?:\\.|[^"\\])*"|\s+/g, (token) => (token.startsWith('"') ? token : ''))
    if (compact === JSON.stringify(parsed)) return JSON.stringify(parsed, null, 2)
  } catch {
    // Plain text and partial JSON are valid clipboard entries.
  }
  return text
}

function relativeTime(time: number, now: number) {
  const minutes = Math.floor((now - time) / 60000)
  if (minutes < 1) return '刚刚'
  if (minutes < 60) return minutes + ' 分钟前'
  if (minutes < 1440) return Math.floor(minutes / 60) + ' 小时前'
  return new Date(time).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })
}

export function Welcome({ shortcut, warning }: Snapshot) {
  return (
    <div className="welcome">
      <section>
        <Papers />
        <h2>剪贴板历史</h2>
        <p>
          复制的文字、链接和图片仅保留在这台电脑上。
          <br />
          密码等敏感内容也可能被记录，可随时暂停。
        </p>
        <Button className="primary" onClick={() => island.command({ type: 'start' })}>
          开始记录
        </Button>
        {warning ? (
          <small role="alert">{warning}</small>
        ) : (
          <small>
            {shortcut ? (
              <>
                <kbd>{shortcut}</kbd> 随时唤出
              </>
            ) : (
              '点击屏幕顶部的小岛随时唤出'
            )}
          </small>
        )}
      </section>
    </div>
  )
}

function Row({
  clip,
  now,
  active,
  copy,
  preview,
}: {
  clip: Clip
  now: number
  active: boolean
  copy: () => void
  preview: () => void
}) {
  const title = clip.label.trimStart().slice(0, 512).replace(/\s+/g, ' ')
  return (
    <li className={active ? 'selected' : ''}>
      <Button
        variant="ghost"
        size="sm"
        className="item"
        onClick={copy}
        aria-label={'复制 ' + title.slice(0, 90)}
      >
        {clip.kind === 'image' ? (
          <img alt="" height="36" width="36" src={clip.thumbnail} />
        ) : (
          <span className={'symbol ' + clip.kind}>
            <Icon name={clip.kind} size={19} />
          </span>
        )}
        <span className="meta">
          <strong dir="auto">{title}</strong>
          <small>
            {filters[clip.kind]}
            <b>·</b>
            <time dateTime={new Date(clip.time).toISOString()}>{relativeTime(clip.time, now)}</time>
          </small>
        </span>
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        className="tool details"
        aria-label="预览和更多操作"
        onClick={preview}
      >
        <Glyph name="more" />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        className={'tool star' + (clip.favorite ? ' saved' : '')}
        aria-pressed={clip.favorite}
        aria-label={clip.favorite ? '取消收藏' : '收藏'}
        onClick={() => island.command({ type: 'favorite', id: clip.id })}
      >
        <Icon name="star" size={17} solid={clip.favorite} />
      </Button>
      <Confirm title="删除这条记录？" onConfirm={() => island.command({ type: 'delete', id: clip.id })}>
        <Button variant="ghost" size="icon-sm" className="tool delete" aria-label="删除">
          <Icon name="trash" size={16} />
        </Button>
      </Confirm>
    </li>
  )
}

export function History({ state, onCopy }: { state: Snapshot; onCopy: (id: string) => void }) {
  const [previewId, setPreview] = useState<string>()
  const preview = previewId ? state.clips.find((c) => c.id === previewId) : undefined
  const body = useMemo(() => previewText(preview?.label ?? ''), [preview?.label])
  const [image, show] = useState<{ id: string; src: string }>()
  const back = useRef<HTMLButtonElement>(null)
  const imageId = preview?.kind === 'image' ? preview.id : undefined
  useEffect(() => {
    if (!imageId) return
    let active = true
    void send({ op: 'preview', id: imageId }).then((src) => {
      if (active && src) show({ id: imageId, src })
    })
    return () => {
      active = false
    }
  }, [imageId])
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [selected, select] = useState('')
  const [now, setNow] = useState(Date.now)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const running = state.capture === 'recording'
  const term = query.trim().toLowerCase()
  const results = state.clips.filter(
    (item) =>
      (filter === 'all' || filter === item.kind || (filter === 'favorite' && item.favorite)) &&
      (!term || item.label.toLowerCase().includes(term)),
  )
  const index = Math.max(
    0,
    results.findIndex((item) => item.id === selected),
  )
  const current = results[index]?.id

  useEffect(() => {
    // Let the window paint before activating the OS input method.
    const frame = requestAnimationFrame(() => {
      if (document.activeElement === document.body) input.current?.focus({ preventScroll: true })
    })
    const timer = setInterval(() => setNow(Date.now()), 30000)
    return () => {
      cancelAnimationFrame(frame)
      clearInterval(timer)
    }
  }, [])
  useLayoutEffect(() => {
    if (preview) back.current?.focus({ preventScroll: true })
    else {
      list.current?.children[index]?.scrollIntoView({ block: 'nearest' })
      if (previewId) setPreview(undefined)
    }
  }, [index, current, preview?.id, previewId])
  function returnToList() {
    show(undefined)
    setPreview(undefined)
    requestAnimationFrame(() => input.current?.focus({ preventScroll: true }))
  }

  function navigate(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing || document.querySelector('[role=alertdialog]')) return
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

  const empty = term
    ? '没有匹配的记录'
    : filter === 'favorite'
      ? '还没有收藏'
      : !running
        ? '记录已暂停'
        : filter === 'all'
          ? '等待第一次复制'
          : '还没有' + filters[filter] + '记录'
  const hint = term
    ? '试试其他关键词或切换分类'
    : filter === 'favorite'
      ? '点亮记录旁的星标，方便下次取用'
      : running
        ? '在任意应用中复制，内容会显示在这里'
        : '点按右上方的「已暂停」继续记录'

  if (preview) {
    return (
      <div
        className="scroll stack"
        onKeyDown={(e) => {
          if (e.key !== 'Escape' || e.nativeEvent.isComposing) return
          e.preventDefault()
          e.stopPropagation()
          returnToList()
        }}
      >
        <div className="bar">
          <Button ref={back} variant="outline" size="sm" className="chip" onClick={returnToList}>
            ‹ 历史
          </Button>
          <Button variant="ghost" size="sm" className="chip on" onClick={() => onCopy(preview.id)}>
            复制
          </Button>
          {preview.kind !== 'image' && (
            <>
              <Button variant="outline" size="sm" className="chip" onClick={() => saveText(preview.label)}>
                存笔记
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="chip"
                onClick={() => send({ op: 'fromClip', id: preview.id })}
              >
                翻译
              </Button>
              {preview.kind === 'link' && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="chip"
                  onClick={async () => {
                    if ((await send({ op: 'link', link: webLink(body.trim()) })) !== null)
                      flash('已添加到快捷启动')
                  }}
                >
                  存链接
                </Button>
              )}
            </>
          )}
        </div>
        {/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(body.trim()) && (
          <div
            role="img"
            aria-label={'颜色预览 ' + body.trim()}
            className="h-24 rounded-xl border"
            style={{ backgroundColor: body.trim() }}
          />
        )}
        {preview.kind === 'image' ? (
          <img className="full" src={image?.id === preview.id ? image.src : preview.thumbnail} alt={body} />
        ) : (
          <SheetCard>
            <pre className="note-text">{body}</pre>
          </SheetCard>
        )}
      </div>
    )
  }
  return (
    <div className="history" onKeyDown={navigate}>
      <header>
        <h1>
          本机历史<span className="count">{state.count}</span>
        </h1>
        <div className="actions">
          <Button
            variant="ghost"
            size="sm"
            className={'capture' + (running ? '' : ' paused')}
            aria-label={running ? '暂停记录' : '继续记录'}
            onClick={() => island.command({ type: running ? 'pause' : 'start' })}
          >
            {running ? <i /> : <Icon name="pause" size={12} />}
            {running ? '记录中' : '已暂停'}
          </Button>
        </div>
      </header>
      <div className="mx-5">
        <InputGroup>
          <InputGroupAddon>
            <Icon name="search" size={18} />
          </InputGroupAddon>
          <InputGroupInput
            ref={input}
            type="search"
            placeholder="搜索剪贴板"
            aria-label="搜索剪贴板"
            value={query}
            autoComplete="off"
            onChange={(e) => {
              select('')
              setQuery(e.target.value)
            }}
          />
          <InputGroupAddon align="inline-end">
            {query ? (
              <Button
                variant="ghost"
                size="sm"
                aria-label="清除搜索"
                onClick={() => {
                  setQuery('')
                  input.current?.focus()
                }}
              >
                <Icon name="close" />
              </Button>
            ) : (
              state.shortcut && <kbd>{state.shortcut}</kbd>
            )}
          </InputGroupAddon>
        </InputGroup>
      </div>
      <Tabs
        className="mx-5 my-2"
        value={filter}
        onValueChange={(key) => {
          setFilter(key as Filter)
          select('')
          input.current?.focus()
        }}
      >
        <TabsList className="w-full" aria-label="筛选记录">
          {(Object.keys(filters) as Filter[]).map((key) => (
            <TabsTrigger key={key} value={key}>
              {key === 'favorite' && <Icon name="star" size={13} />}
              {filters[key]}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      {results.length ? (
        <ScrollArea className="min-h-0 flex-1">
          <ul ref={list} aria-label="本机历史">
            {results.map((clip) => (
              <Row
                key={clip.id}
                clip={clip}
                now={now}
                active={clip.id === current}
                preview={() => {
                  select(clip.id)
                  setPreview(clip.id)
                }}
                copy={() => onCopy(clip.id)}
              />
            ))}
          </ul>
        </ScrollArea>
      ) : (
        <section className="empty">
          {filter === 'favorite' || term ? (
            <span className="empty-icon">
              <Icon name={term ? 'search' : 'star'} size={34} />
            </span>
          ) : (
            <Papers />
          )}
          <h2>{empty}</h2>
          <p>{hint}</p>
        </section>
      )}
      <footer>
        {state.warning ? (
          <span role="alert">{state.warning}</span>
        ) : (
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd>选择<kbd>↵</kbd>复制<kbd>esc</kbd>
            {query ? '清除搜索' : '收起'}
          </span>
        )}
        <Confirm
          title="清空全部历史？"
          detail="收藏也会删除。系统剪贴板当前的内容会保留。"
          action="清空"
          onConfirm={() => island.command({ type: 'clear' })}
        >
          <Button variant="ghost" size="sm" disabled={!state.count}>
            <Icon name="trash" size={14} />
            清空历史
          </Button>
        </Confirm>
      </footer>
    </div>
  )
}
