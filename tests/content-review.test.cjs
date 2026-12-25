const test = require('node:test')
const assert = require('node:assert/strict')
const { webURL } = require('../dist/main/workspace/links')
const { translate } = require('../dist/main/workspace/translate')

test('web shortcuts require a complete HTTP(S) URL and never expose invalid input in errors', () => {
  for (const input of [
    'https:private',
    'https:///private',
    'https://private:pw@example.com',
    'https://example.com\\private',
    'https://exam\nple.com/private',
    'file:///private',
    'https://private:99999',
  ]) {
    assert.throws(
      () => webURL(input),
      (error) => !error.message.includes('private'),
    )
  }
  assert.equal(webURL('  HTTPS://example.com/a b?c=d#e  '), 'https://example.com/a%20b?c=d#e')
})

test('translation rejects empty responses for both services', async () => {
  for (const local of [false, true]) {
    const request = async () =>
      Response.json({ responseStatus: 200, responseData: { translatedText: '\t ' }, translatedText: '' })
    await assert.rejects(translate('Hello', 'auto', request, local), /翻译服务不可用/)
  }
})

test('auto-translation recognizes Han characters outside the BMP and enforces a UTF-8 byte limit', async () => {
  const request = async (url) => {
    assert.equal(new URL(url).searchParams.get('langpair'), 'zh-CN|en')
    return Response.json({ responseStatus: 200, responseData: { translatedText: 'test' } })
  }
  assert.equal(await translate('𠮷'.repeat(125), 'auto', request), 'test')
  await assert.rejects(translate('𠮷'.repeat(126), 'auto', request), /500/)
})
