import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
export async function selectedText() {
  const mac = process.platform === 'darwin'
  const args = mac
    ? [
        '-e',
        'tell application "System Events" to tell first application process whose frontmost is true to return value of attribute "AXSelectedText" of (value of attribute "AXFocusedUIElement")',
      ]
    : [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        [
          '[Console]::OutputEncoding=[Text.Encoding]::UTF8',
          'Add-Type -AssemblyName UIAutomationClient',
          '$el=[Windows.Automation.AutomationElement]::FocusedElement',
          'if (!$el.Current.IsPassword) {$el.GetCurrentPattern([Windows.Automation.TextPattern]::Pattern).GetSelection()[0].GetText(2000)}',
        ].join(';'),
      ]
  try {
    const { stdout } = await promisify(execFile)(mac ? '/usr/bin/osascript' : 'powershell.exe', args, {
      timeout: 2500,
      windowsHide: true,
      maxBuffer: 16384,
    })
    return stdout.trim() === 'missing value' ? '' : stdout.trim()
  } catch {
    return ''
  }
}
export async function translate(text: string, lang: string, request = fetch, local = false) {
  if (!text.trim() || Buffer.byteLength(text) > 500) throw Error('请输入 1 至 500 字节的文字')
  const target = lang === 'auto' ? (/\p{Script=Han}/u.test(text) ? 'en' : 'zh-CN') : lang
  if (!['en', 'zh-CN'].includes(target)) throw Error('请选择中英文')
  if (local) {
    try {
      const r = await request('http://127.0.0.1:5000/translate', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(12000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          q: text,
          source: target === 'en' ? 'zh' : 'en',
          target: target === 'en' ? 'en' : 'zh',
          format: 'text',
        }),
      })
      const data = await r.json()
      if (r.ok && typeof data.translatedText === 'string' && data.translatedText.trim())
        return data.translatedText as string
    } catch {
      /* Keep local input local even when the service is offline. */
    }
    throw Error('本机翻译服务不可用，请检查 LibreTranslate 和语言包')
  }
  const query = new URLSearchParams({ q: text, langpair: (target === 'en' ? 'zh-CN' : 'en') + '|' + target })
  try {
    const r = await request('https://api.mymemory.translated.net/get?' + query, {
      signal: AbortSignal.timeout(12000),
      redirect: 'error',
    })
    const data = await r.json()
    if (
      r.ok &&
      Number(data.responseStatus) === 200 &&
      typeof data.responseData?.translatedText === 'string' &&
      data.responseData.translatedText.trim()
    )
      return data.responseData.translatedText as string
  } catch {
    /* Do not log the query or return it as part of an error. */
  }
  throw Error('翻译服务不可用或已达额度，请稍后重试')
}
