import { Choice, Confirm } from '@/components/shared/controls'
import { ArrowLeftRight } from 'lucide-react'
import { Spinner } from '@/components/ui/spinner'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { SheetCard } from '@/components/shared/controls'
import { useState, useEffect, useRef } from 'react'
import type { Snapshot } from '../../main/contracts'
import { send, flash } from '../shell/controls'
import { saveText } from './Notes'
export function Translate({ s }: { s: Snapshot }) {
  const [text, set] = useState(''),
    [lang, choose] = useState('auto'),
    [busy, wait] = useState(false)
  const [error, fail] = useState(false)
  const local = s.work.prefs.localTranslation
  const input = s.runtime.translationInput
  const revision = useRef(0)
  function update(value: string) {
    revision.current++
    fail(false)
    set(value)
  }
  function fill(value: string) {
    if (value.trim()) update(value)
    else flash('没有可填入的文字')
  }
  useEffect(() => {
    if (input !== undefined) {
      fill(input)
      void send({ op: 'input' })
    }
  }, [input])
  const bytes = new TextEncoder().encode(text).length
  return (
    <div className="scroll stack">
      <div className="spread">
        <small>{s.runtime.translationKey || '快捷键被占用'} · 选中文字或剪贴板</small>
        <Button
          variant="outline"
          size="sm"
          className="chip"
          disabled={busy}
          onClick={async () => {
            const current = revision.current
            const value = await send({ op: 'fromClipboard' })
            if (value !== null && current === revision.current) fill(value)
          }}
        >
          从剪贴板填入
        </Button>
      </div>
      <Textarea
        className="min-h-28 max-h-48"
        aria-label="翻译原文"
        aria-invalid={bytes > 500}
        aria-describedby="translation-size"
        autoFocus
        value={text}
        placeholder="输入中文或英文"
        onChange={(e) => update(e.target.value)}
      />
      <div className="spread">
        <Choice
          label="翻译方向"
          value={lang}
          items={{ auto: '中英自动互译', 'zh-CN': '英语 → 中文', en: '中文 → 英语' }}
          onChange={(v) => {
            fail(false)
            choose(v)
          }}
          disabled={busy}
        />
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="交换语言"
          disabled={busy}
          onClick={() => {
            const pair = s.work.translations[0]
            fail(false)
            if (pair && text.trim() && pair.original.trim() === text.trim()) update(pair.result)
            else if (pair && text.trim() && pair.result.trim() === text.trim()) update(pair.original)
            const target = lang === 'auto' ? (/\p{Script=Han}/u.test(text) ? 'en' : 'zh-CN') : lang
            choose(target === 'en' ? 'zh-CN' : 'en')
          }}
        >
          <ArrowLeftRight />
        </Button>
        <small id="translation-size" className={bytes > 500 ? 'late' : ''}>
          {bytes > 500 ? '超出 ' + (bytes - 500) + ' 字节' : bytes + ' / 500 字节'}
        </small>
        <Button
          className="primary-action"
          disabled={busy || !text.trim() || bytes > 500}
          onClick={async () => {
            wait(true)
            fail(false)
            const current = revision.current
            const result = await send({ op: 'translate', text, lang, local })
            if (current === revision.current) fail(result === null)
            wait(false)
          }}
        >
          {busy && <Spinner />}
          {busy ? '翻译中…' : '翻译'}
        </Button>
      </div>
      <div className="field">
        <Choice
          label="翻译服务"
          value={local ? 'local' : 'online'}
          onChange={(v) => {
            fail(false)
            void send({ op: 'prefs', patch: { localTranslation: v === 'local' } })
          }}
          items={{ online: 'MyMemory', local: '本机 LibreTranslate' }}
          disabled={busy}
        />
        <small>
          {local
            ? '需本机 127.0.0.1:5000 已运行服务，失败时不会转发。'
            : '点击翻译会把原文发送至 MyMemory，请勿输入敏感内容。'}
        </small>
      </div>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>翻译失败，请检查服务后重试。</AlertDescription>
        </Alert>
      )}
      {!!s.work.translations.length && (
        <div className="spread">
          <strong>最近翻译</strong>
          <Confirm title="清空翻译历史？" action="清空" onConfirm={() => send({ op: 'clearTranslations' })}>
            <Button size="sm" variant="ghost" disabled={busy}>
              清空
            </Button>
          </Confirm>
        </div>
      )}
      {s.work.translations.map(({ original, result }, i) => (
        <SheetCard className="card" key={i}>
          <small className="note-text">{original}</small>
          <div className="note-text mt-2">{result}</div>
          <div className="bar">
            <Button
              variant="ghost"
              size="sm"
              className="quiet"
              onClick={async () => {
                if ((await send({ op: 'write', text: result })) !== null) flash('已复制')
              }}
            >
              复制译文
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="quiet"
              onClick={() => saveText(original + '\n' + result)}
            >
              存入笔记
            </Button>
          </div>
        </SheetCard>
      ))}
    </div>
  )
}
