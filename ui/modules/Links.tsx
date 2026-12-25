import { webURL } from '../../main/workspace/links'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { FieldGroup, Field, FieldError } from '@/components/ui/field'
import { Choice, Confirm } from '@/components/shared/controls'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import { Dialog, DialogTitle, DialogHeader, DialogContent } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useState } from 'react'
import type { Link } from '../../main/workspace/model'
import type { Snapshot } from '../../main/contracts'
import { send, Glyph } from '../shell/controls'
export function webLink(url = ''): Link {
  return {
    id: crypto.randomUUID(),
    url,
    title: URL.canParse(url) ? new URL(url).hostname.slice(0, 160) : '',
    icon: '',
    local: false,
    group: '',
  }
}
const engines = {
  Google: 'https://www.google.com/search?q=',
  Bing: 'https://www.bing.com/search?q=',
  百度: 'https://www.baidu.com/s?wd=',
}
export function Links({ s }: { s: Snapshot }) {
  const [q, find] = useState(''),
    [group, pick] = useState(''),
    [engine, choose] = useState<keyof typeof engines>('Google')
  const [draft, set] = useState<Link>(),
    [editing, manage] = useState(false)
  const [issue, report] = useState<{ field: 'title' | 'url' | 'save'; message: string }>()
  const [busy, saving] = useState(false)
  const links = s.work.links
  function open(link: Link) {
    report(undefined)
    set(link)
  }
  async function save() {
    if (!draft || busy) return
    const link = { ...draft, title: draft.title.trim(), icon: draft.icon.trim(), group: draft.group.trim() }
    if (!link.title) return report({ field: 'title', message: '请输入快捷方式名称' })
    if (!link.local) {
      try {
        link.url = webURL(link.url)
      } catch (error) {
        return report({ field: 'url', message: (error as Error).message })
      }
    }
    saving(true)
    const saved = await send({ op: 'link', link })
    saving(false)
    if (saved === null) return report({ field: 'save', message: '未能保存，请重试' })
    set(undefined)
    pick('')
    find('')
  }
  const list = links.filter(
    (l) => (!group || l.group === group) && (l.title + l.url).toLowerCase().includes(q.trim().toLowerCase()),
  )
  function move(id: string, step: number) {
    const ids = links.map((l) => l.id)
    const from = ids.indexOf(id)
    const target = list[list.findIndex((l) => l.id === id) + step]
    if (!target) return
    const to = ids.indexOf(target.id)
    ids.splice(from, 1)
    ids.splice(to, 0, id)
    void send({ op: 'sortLinks', ids })
  }
  if (draft)
    return (
      <div className="scroll stack">
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !busy) set(undefined)
          }}
        >
          <DialogContent aria-describedby={undefined}>
            <DialogHeader>
              <DialogTitle>{links.some((l) => l.id === draft.id) ? '编辑快捷方式' : '新建网站'}</DialogTitle>
            </DialogHeader>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void save()
              }}
              onChange={() => report(undefined)}
            >
              <FieldGroup className="gap-3">
                <Field data-invalid={issue?.field === 'title'}>
                  <Input
                    aria-invalid={issue?.field === 'title'}
                    aria-label="名称"
                    autoFocus
                    className="full"
                    value={draft.title}
                    maxLength={160}
                    placeholder="名称"
                    onChange={(e) => set({ ...draft, title: e.target.value })}
                  />
                  {issue?.field === 'title' && <FieldError>{issue.message}</FieldError>}
                </Field>
                <Field data-invalid={issue?.field === 'url'}>
                  <Input
                    aria-invalid={issue?.field === 'url'}
                    aria-label={draft.local ? '本地路径' : '网站地址'}
                    className="full"
                    disabled={draft.local}
                    placeholder="https://example.com"
                    value={draft.url}
                    onChange={(e) => set({ ...draft, url: e.target.value })}
                  />
                  {issue?.field === 'url' && <FieldError>{issue.message}</FieldError>}
                </Field>
                <div className="field">
                  <Input
                    maxLength={80}
                    aria-label="分组"
                    placeholder="分组"
                    value={draft.group}
                    onChange={(e) => set({ ...draft, group: e.target.value })}
                  />
                  <Input
                    maxLength={12}
                    aria-label="图标"
                    placeholder="图标，如 ✨"
                    value={draft.icon}
                    onChange={(e) => set({ ...draft, icon: e.target.value })}
                  />
                </div>
                {issue?.field === 'save' && <FieldError>{issue.message}</FieldError>}
                <div className="bar">
                  <Button type="submit" className="primary-action" disabled={busy}>
                    {busy ? '保存中…' : '保存'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="chip"
                    disabled={busy}
                    onClick={() => set(undefined)}
                  >
                    取消
                  </Button>
                  {links.some((l) => l.id === draft.id) && (
                    <Confirm
                      title="移除快捷方式？"
                      onConfirm={async () => {
                        if ((await send({ op: 'deleteLink', id: draft.id })) !== null) {
                          set(undefined)
                          pick('')
                        }
                      }}
                    >
                      <Button type="button" disabled={busy} variant="ghost" className="danger">
                        删除
                      </Button>
                    </Confirm>
                  )}
                </div>
              </FieldGroup>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    )
  return (
    <div className="scroll stack">
      <form
        className="field"
        onSubmit={(e) => {
          e.preventDefault()
          if (q.trim()) void send({ op: 'browse', url: engines[engine] + encodeURIComponent(q.trim()) })
        }}
      >
        <Choice
          label="搜索引擎"
          value={engine}
          items={{ Google: 'Google', Bing: 'Bing', 百度: '百度' }}
          onChange={(v) => choose(v as keyof typeof engines)}
        />
        <Input
          aria-label="筛选快捷方式或搜索网页"
          placeholder="筛选快捷方式，回车搜索网页"
          value={q}
          onChange={(e) => find(e.target.value)}
        />
        <Button variant="outline" size="sm" className="chip" disabled={!q.trim()}>
          搜索
        </Button>
      </form>
      <div className="bar">
        <Button variant="ghost" size="sm" className="chip on" onClick={() => open(webLink())}>
          <Glyph name="plus" />
          网站
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="chip"
          onClick={() => send({ op: 'local', folder: false })}
        >
          应用
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="chip"
          onClick={() => send({ op: 'local', folder: true })}
        >
          文件夹
        </Button>
        <Button variant="ghost" size="sm" className="quiet" onClick={() => manage(!editing)}>
          {editing ? '完成' : '管理'}
        </Button>
      </div>
      <div className="bar">
        {[...new Set(['', ...links.map((v) => v.group)])].map((g) => (
          <Button
            variant="ghost"
            size="sm"
            className="quiet max-w-full"
            title={g || '全部'}
            key={g}
            aria-pressed={g === group}
            onClick={() => pick(g)}
          >
            <span className="truncate">{g || '全部'}</span>
          </Button>
        ))}
      </div>
      <div className="launchpad">
        {list.map((l, i) => (
          <div key={l.id}>
            <ContextMenu>
              <ContextMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="launch"
                  aria-label={l.title}
                  title={l.url}
                  onClick={() => (editing ? open(l) : send({ op: 'launch', id: l.id }))}
                >
                  <Avatar className="site-icon">
                    <AvatarFallback>
                      <span className="truncate">
                        {l.icon || Array.from(l.title.trim()).slice(0, 2).join('').toUpperCase()}
                      </span>
                    </AvatarFallback>
                  </Avatar>
                  <span className="block w-full shrink-0 truncate">{l.title}</span>
                </Button>
              </ContextMenuTrigger>
              <ContextMenuContent
                collisionBoundary={document.querySelector('.surface')}
                collisionPadding={12}
              >
                <ContextMenuGroup>
                  <ContextMenuItem onSelect={() => send({ op: 'launch', id: l.id })}>打开</ContextMenuItem>
                  <ContextMenuItem onSelect={() => open(l)}>编辑</ContextMenuItem>
                  <ContextMenuItem disabled={!i} onSelect={() => move(l.id, -1)}>
                    向前移动
                  </ContextMenuItem>
                  <ContextMenuItem disabled={i === list.length - 1} onSelect={() => move(l.id, 1)}>
                    向后移动
                  </ContextMenuItem>
                </ContextMenuGroup>
              </ContextMenuContent>
            </ContextMenu>
            {editing && (
              <div className="field">
                <Button
                  variant="ghost"
                  size="sm"
                  className="quiet"
                  aria-label={'向前移动 ' + l.title}
                  disabled={!i}
                  onClick={() => move(l.id, -1)}
                >
                  ←
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="quiet"
                  aria-label={'向后移动 ' + l.title}
                  disabled={i === list.length - 1}
                  onClick={() => move(l.id, 1)}
                >
                  →
                </Button>
              </div>
            )}
          </div>
        ))}
      </div>
      {!list.length && (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Glyph name="links" />
            </EmptyMedia>
            <EmptyTitle>{q.trim() ? '没有匹配的快捷方式' : '添加常用网站、应用或文件夹'}</EmptyTitle>
            <EmptyDescription>
              {q.trim() ? '换个关键词，或按回车搜索网页' : '添加后点按打开，右键编辑或排序'}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </div>
  )
}
