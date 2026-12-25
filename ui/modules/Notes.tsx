import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { ChevronLeft, Star } from 'lucide-react'
import { Confirm, SheetCard } from '@/components/shared/controls'
import { useIsPresent } from 'motion/react'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useEffect, useRef, useState } from 'react'
import type { Snapshot } from '../../main/contracts'
import type { Note } from '../../main/workspace/model'
import { flash, send, Glyph } from '../shell/controls'
export const fresh = (body = ''): Note => ({
  id: crypto.randomUUID(),
  title: '',
  body,
  starred: false,
  group: '',
  updated: 0,
})
export async function saveText(body: string) {
  if (
    (await send({ op: 'note', note: { ...fresh(body), title: body.split('\n')[0].slice(0, 48) } })) !== null
  )
    flash('已存入笔记')
}
function Markdown({ text }: { text: string }) {
  if (!text.trim()) return <small>输入正文后即可预览</small>
  // Avoid mounting hundreds of thousands of inline elements on large pastes.
  if (text.length > 50000)
    return (
      <div className="note-text">
        <small>长笔记以纯文本预览</small>
        <div>{text}</div>
      </div>
    )
  return (
    <div className="note-text">
      {text.split('\n').map((line, i) => {
        if (/^#{1,3} /.test(line))
          return (
            <h3 className="font-semibold" key={i}>
              {line.replace(/^#+ /, '')}
            </h3>
          )
        return (
          <div key={i}>
            {line
              .replace(/^[-*] /, '• ')
              .split(/(\*\*.+?\*\*|\x60.+?\x60)/)
              .map((v, j) =>
                j % 2 === 0 ? (
                  v
                ) : v.startsWith('**') ? (
                  <strong className="whitespace-pre-wrap font-bold" key={j}>
                    {v.slice(2, -2)}
                  </strong>
                ) : (
                  <code key={j}>{v.slice(1, -1)}</code>
                ),
              )}
            {!line && <br />}
          </div>
        )
      })}
    </div>
  )
}
export function Notes({ s }: { s: Snapshot }) {
  const [q, find] = useState(''),
    [draft, set] = useState<Note | undefined>(() =>
      s.target === 'new' ? fresh() : s.work.notes.find((n) => n.id === s.target),
    ),
    [preview, show] = useState(false)
  const [status, label] = useState('')
  const present = useIsPresent()
  const pending = useRef<Note | null>(null)
  const timeout = useRef<number>(0)
  async function flush() {
    clearTimeout(timeout.current)
    const n = pending.current
    if (!n) return true
    if (saving.current?.note === n) return saving.current.promise
    const promise = save(n)
    saving.current = { note: n, promise }
    return promise
  }
  const saving = useRef<{ note: Note; promise: Promise<boolean> } | null>(null)
  async function save(n: Note) {
    const ok = (await send({ op: 'note', note: n })) !== null
    if (pending.current === n) {
      if (ok) pending.current = null
      label(ok ? '已保存' : '保存失败')
    }
    if (saving.current?.note === n) saving.current = null
    return ok
  }
  useEffect(() => {
    if (!present) void flush()
  }, [present])
  useEffect(
    () => () => {
      void flush()
    },
    [],
  )
  function edit(note: Note) {
    pending.current = note
    set(note)
    label('保存中…')
    clearTimeout(timeout.current)
    timeout.current = window.setTimeout(flush, 280)
  }
  if (draft) {
    const title = draft.title.trim() || draft.body.trim().split('\n', 1)[0].slice(0, 128)
    return (
      <div className="scroll stack">
        <div className="spread">
          <Button
            variant="ghost"
            size="sm"
            className="chip"
            onClick={async () => {
              if ((await flush()) && !pending.current) {
                set(undefined)
                show(false)
                label('')
              }
            }}
          >
            <ChevronLeft data-icon="inline-start" />
            全部笔记
          </Button>
          {status === '保存失败' ? (
            <Button size="sm" variant="outline" onClick={() => void flush()}>
              重试保存
            </Button>
          ) : (
            <small role="status">{status}</small>
          )}
          <ToggleGroup
            type="single"
            value={preview ? 'preview' : 'edit'}
            onValueChange={(v) => v && show(v === 'preview')}
            aria-label="笔记模式"
          >
            <ToggleGroupItem value="edit">编辑</ToggleGroupItem>
            <ToggleGroupItem value="preview">预览</ToggleGroupItem>
          </ToggleGroup>
        </div>
        <div className="field">
          <Input
            autoFocus
            aria-label="笔记标题"
            placeholder="标题"
            maxLength={256}
            value={draft.title}
            onChange={(e) => edit({ ...draft, title: e.target.value })}
          />
          <Input
            aria-label="分组或标签"
            placeholder="分组 / 标签"
            maxLength={80}
            value={draft.group}
            onChange={(e) => edit({ ...draft, group: e.target.value })}
          />
        </div>
        {preview ? (
          <SheetCard>
            <Markdown text={draft.body} />
          </SheetCard>
        ) : (
          <Textarea
            className="min-h-48 max-h-64"
            aria-label="笔记正文"
            rows={9}
            maxLength={300000}
            placeholder="记录想法，支持标题、列表、粗体和行内代码"
            value={draft.body}
            onChange={(e) => edit({ ...draft, body: e.target.value })}
          />
        )}
        <div className="bar">
          <Button
            variant="ghost"
            size="sm"
            className="chip"
            aria-pressed={draft.starred}
            onClick={() => edit({ ...draft, starred: !draft.starred })}
          >
            <Star data-icon="inline-start" fill={draft.starred ? 'currentColor' : 'none'} />
            {draft.starred ? '已收藏' : '收藏'}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="chip"
            disabled={!title}
            onClick={async () => {
              if (
                await send({
                  op: 'task',
                  task: { title, description: draft.body.slice(0, 16000) },
                })
              )
                flash(draft.body.length > 16000 ? '已添加待办，说明保留前 16000 个字符' : '已添加待办')
            }}
          >
            转待办
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="chip"
            disabled={!title}
            onClick={async () => {
              const heading = draft.title.trim()
              if (
                (await send({
                  op: 'saveMarkdown',
                  text: heading ? '# ' + heading + '\n\n' + draft.body : draft.body,
                })) === 'saved'
              )
                flash('已导出 Markdown')
            }}
          >
            导出 .md
          </Button>
          <Confirm
            title="删除这条笔记？"
            onConfirm={async () => {
              clearTimeout(timeout.current)
              // Do not enqueue an unmount save after a pending deletion.
              const unsaved = pending.current
              pending.current = null
              if ((await send({ op: 'deleteNote', id: draft.id })) !== null) {
                set(undefined)
                show(false)
                label('')
              } else if (unsaved && !pending.current) {
                pending.current = unsaved
                void flush()
              }
            }}
          >
            <Button variant="ghost" size="sm" className="danger">
              删除
            </Button>
          </Confirm>
        </div>
      </div>
    )
  }
  const query = q.trim().toLowerCase()
  const list = s.work.notes
    .filter((n) => !query || [n.title, n.group, n.body].some((part) => part.toLowerCase().includes(query)))
    .sort((a, b) => Number(b.starred) - Number(a.starred))
  return (
    <div className="scroll stack">
      <div className="field">
        <Input
          type="search"
          aria-label="搜索笔记"
          placeholder="搜索标题、内容或分组"
          value={q}
          onChange={(e) => find(e.target.value)}
        />
        <Button
          className="primary-action"
          onClick={() => {
            find('')
            set(fresh())
          }}
        >
          <Glyph name="plus" />
          新笔记
        </Button>
      </div>
      <div className="card-grid">
        {list.map((n) => (
          <SheetCard key={n.id}>
            <Button variant="ghost" size="sm" className="left full note-open" onClick={() => set(n)}>
              <span className="flex min-w-0 w-full flex-col gap-1">
                <span className="flex items-center gap-2">
                  {n.starred && <Star aria-label="已收藏" fill="currentColor" />}
                  <strong className="truncate grow">{n.title.trim() || '无标题'}</strong>
                  <small className="shrink-0">
                    {new Date(n.updated).toLocaleString('zh-CN', {
                      month: 'numeric',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </small>
                </span>
                <small className="truncate">
                  {n.group && n.group + ' · '}
                  {n.body.slice(0, 200) || '暂无正文'}
                </small>
              </span>
            </Button>
          </SheetCard>
        ))}
      </div>
      {!list.length && (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Glyph name="notes" />
            </EmptyMedia>
            <EmptyTitle>{query ? '没有匹配的笔记' : '写下第一条笔记'}</EmptyTitle>
            <EmptyDescription>{query ? '试试其他标题、内容或分组' : '编辑时自动保存在本机'}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </div>
  )
}
