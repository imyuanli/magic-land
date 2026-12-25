import { Segments, Choice } from '@/components/shared/controls'
import { Switch } from '@/components/ui/switch'
import { Checkbox } from '@/components/ui/checkbox'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Field, FieldLabel } from '@/components/ui/field'
import { Button } from '@/components/ui/button'
import { SheetCard } from '@/components/shared/controls'
import { useRef, useState } from 'react'
import { ChevronUp, ChevronDown } from 'lucide-react'
import type { Snapshot } from '../../main/contracts'
import { cards, type Page, type Preferences } from '../../main/workspace/model'
import { send, flash, names } from '../shell/controls'
const patch = (patch: Partial<Preferences>) => send({ op: 'prefs', patch })
const flip = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((k) => k !== v) : [...list, v])
function move<T>(list: T[], i: number, offset: number) {
  const next = [...list]
  next.splice(i + offset, 0, ...next.splice(i, 1))
  return next
}
function Toggle({
  title,
  on,
  change,
  disabled,
}: {
  title: string
  on: boolean
  change: (v: boolean) => void
  disabled?: boolean
}) {
  return (
    <Field orientation="horizontal" className="row">
      <FieldLabel htmlFor={title}>{title}</FieldLabel>
      <Switch disabled={disabled} id={title} aria-label={title} checked={on} onCheckedChange={change} />
    </Field>
  )
}
function Sort({
  i,
  count,
  change,
  name,
}: {
  i: number
  count: number
  name: string
  change: (offset: number) => void
}) {
  return (
    <div className="field">
      <Button
        variant="ghost"
        size="icon-sm"
        className="quiet"
        aria-label={'上移 ' + name}
        disabled={!i}
        onClick={() => change(-1)}
      >
        <ChevronUp />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        className="quiet"
        aria-label={'下移 ' + name}
        disabled={i === count - 1}
        onClick={() => change(1)}
      >
        <ChevronDown />
      </Button>
    </div>
  )
}
export function Settings({ s }: { s: Snapshot }) {
  const [tab, select] = useState(s.target === '概览' ? '概览' : '通用')
  const scroller = useRef<HTMLDivElement>(null)
  const mac = navigator.platform.startsWith('Mac')
  const p = s.work.prefs
  return (
    <div className="scroll stack" ref={scroller}>
      <div className="settings-nav">
        <Segments
          label="设置分类"
          items={['通用', '外观', '灵动岛', '概览', 'Dock', '通知', 'AI', '数据']}
          value={tab}
          onChange={(v) => {
            select(v)
            scroller.current?.scrollTo(0, 0)
          }}
        />
      </div>
      {tab === '外观' && (
        <SheetCard>
          <RadioGroup
            aria-label="外观主题"
            value={p.theme}
            onValueChange={(v) => patch({ theme: v as Preferences['theme'] })}
          >
            {Object.entries({ dark: '深色', light: '浅色', system: '跟随系统' }).map(([key, label]) => (
              <label className="row" key={key}>
                <RadioGroupItem value={key} />
                {label}
              </label>
            ))}
          </RadioGroup>
          <Toggle title="渐变材质" on={p.glass} change={(glass) => patch({ glass })} />
        </SheetCard>
      )}
      {tab === '灵动岛' && (
        <SheetCard>
          <Toggle
            title="显示今日待办与到期时间"
            on={p.compactTasks}
            change={(compactTasks) => patch({ compactTasks })}
          />
          <Toggle title="显示 AI 状态与额度" on={p.compactAI} change={(compactAI) => patch({ compactAI })} />
          <p>待办含今日、逾期和未设日期的任务。开启本机 AI 监控后，右侧可显示运行数量与有效额度。</p>
        </SheetCard>
      )}
      {tab === 'AI' && (
        <SheetCard>
          <Toggle title="本机 AI 监控" on={p.ai} change={(ai) => patch({ ai })} />
          <div className="row">
            Codex 额度周期
            <Choice
              label="额度周期"
              items={{ '5 小时': '5 小时', 每周: '每周' }}
              value={p.quotaWindow}
              onChange={(v) => patch({ quotaWindow: v as Preferences['quotaWindow'] })}
            />
          </div>
          <p>从本机 Codex、Claude Code 日志读取活动和用量。未上报或过期的额度不会显示在灵动岛上。</p>
        </SheetCard>
      )}
      {tab === '通用' && (
        <SheetCard>
          <div className="row">
            启动页面
            <Choice
              label="启动页面"
              value={p.start}
              onChange={(v) => patch({ start: v as Page })}
              items={Object.fromEntries(
                p.order.filter((k) => !p.hidden.includes(k)).map((k) => [k, names[k]]),
              )}
            />
          </div>
          <div className="row">
            快捷键唤出位置
            <Choice
              label="唤出位置"
              value={p.screen}
              onChange={(v) => patch({ screen: v as Preferences['screen'] })}
              items={{ cursor: '鼠标所在屏幕', primary: '主屏幕' }}
            />
          </div>
          <div className="row">
            工作台快捷键
            <Choice
              label="工作台快捷键"
              value={p.shortcut}
              onChange={(shortcut) => patch({ shortcut })}
              items={Object.fromEntries(
                ['Space', 'M', 'L', 'K', 'U'].map((k) => [
                  'CommandOrControl+Shift+' + k,
                  mac ? '⇧ ⌘ ' + (k === 'Space' ? '空格' : k) : 'Ctrl + Shift + ' + k,
                ]),
              )}
            />
          </div>
          <small>
            实际快捷键　{s.shortcut || '未注册，快捷键冲突'}　翻译　
            {s.runtime.translationKey || '未注册，快捷键冲突'}
          </small>
          <Toggle
            disabled={!s.packaged}
            title="登录时启动"
            on={p.login}
            change={(login) => patch({ login })}
          />
          {!s.packaged && <small>安装版可设置登录时启动</small>}
          <Toggle title="避让全屏应用" on={p.fullscreen} change={(fullscreen) => patch({ fullscreen })} />
        </SheetCard>
      )}
      {tab === 'Dock' && (
        <SheetCard className="card">
          <p>勾选要显示的入口，概览和设置始终保留。</p>
          {p.order.map((k, i) => (
            <div className="row" key={k}>
              <label className="field grow">
                <Checkbox
                  disabled={k === 'home' || k === 'settings'}
                  checked={!p.hidden.includes(k)}
                  onCheckedChange={() => patch({ hidden: flip(p.hidden, k) })}
                />
                {names[k]}
              </label>
              <Sort
                name={names[k]}
                i={i}
                count={p.order.length}
                change={(d) => patch({ order: move(p.order, i, d) })}
              />
            </div>
          ))}
        </SheetCard>
      )}
      {tab === '概览' && (
        <SheetCard className="card">
          {[...new Set([...p.cards, ...cards])].map((k, i) => (
            <div className="row" key={k}>
              <label className="field grow">
                <Checkbox
                  checked={p.cards.includes(k)}
                  onCheckedChange={() => patch({ cards: flip(p.cards, k) })}
                />
                {k === 'timer' ? '计时器' : names[k as Page]}
              </label>
              {p.cards.includes(k) && (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="chip"
                    aria-pressed={p.large.includes(k)}
                    onClick={() => patch({ large: flip(p.large, k) })}
                  >
                    占整行
                  </Button>
                  <Sort
                    name={k === 'timer' ? '计时器' : names[k as Page]}
                    i={i}
                    count={p.cards.length}
                    change={(d) => patch({ cards: move(p.cards, i, d) })}
                  />
                </>
              )}
            </div>
          ))}
        </SheetCard>
      )}
      {tab === '通知' && (
        <SheetCard className="card">
          <Toggle title="勿扰，仅存入通知列表" on={p.dnd} change={(dnd) => patch({ dnd })} />
          <Toggle title="收起时同时发送系统通知" on={p.system} change={(system) => patch({ system })} />
          {Object.entries({ tasks: '待办提醒', ai: 'AI 任务完成', timer: '计时结束' }).map(([k, v]) => (
            <Toggle
              key={k}
              title={v}
              on={!p.muted.includes(k)}
              change={() => patch({ muted: flip(p.muted, k) })}
            />
          ))}
          <p>提醒需要 Magicland 在后台运行。退出期间错过的提醒会在下次启动时补发。</p>
        </SheetCard>
      )}
      {tab === '数据' && (
        <SheetCard className="card stack">
          <strong>本机加密备份</strong>
          <p>
            适用于当前系统账户。包含工作台内容和偏好，剪贴板历史独立保存。本机应用和文件夹需在目标环境重新选择。
          </p>
          <div className="bar">
            {(['backup', 'restore'] as const).map((op) => (
              <Button
                variant="ghost"
                size="sm"
                key={op}
                className="chip"
                onClick={async () => {
                  const message = await send({ op })
                  if (message) flash(message)
                }}
              >
                {op === 'backup' ? '导出备份' : '恢复备份'}
              </Button>
            ))}
          </div>
        </SheetCard>
      )}
    </div>
  )
}
