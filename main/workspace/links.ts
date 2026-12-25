export function webURL(value: string) {
  const input = value.trim()
  if (!/^https?:\/\/[^/\\\s]/i.test(input) || /[\\\r\n\t]/.test(input) || !URL.canParse(input))
    throw Error('请输入完整的 HTTP(S) 地址')
  const url = new URL(input)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)
    throw Error('仅支持不含账号密码的 HTTP(S) 地址')
  return url.href
}
