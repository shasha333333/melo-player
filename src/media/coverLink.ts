import { COVER_LINK_LIMIT, COVER_TYPES, identifyCover } from './coverFormats'

const TOO_LARGE = '图片过大，请使用不超过 10 MB 的图片。'

function imageUrl(text: string) {
  const value = text.trim()
  if (!value) throw new Error('请先粘贴图片直链。')
  let url: URL
  try { url = new URL(value) }
  catch { throw new Error('图片链接格式无效，请检查后重试。') }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('仅支持 HTTP 或 HTTPS 图片链接。')
  }
  if (url.username || url.password) throw new Error('请使用不含用户名和密码的图片直链。')
  url.hash = ''
  return url.href
}

/** Enforce the same bound for chunked transfers, before the complete body reaches memory. */
async function imageBytes(response: Response) {
  const declared = Number(response.headers.get('content-length') ?? 0)
  if (declared > COVER_LINK_LIMIT) {
    await response.body?.cancel().catch(() => {})
    throw new Error(TOO_LARGE)
  }
  const reader = response.body?.getReader()
  if (!reader) throw new Error('获取到的图片为空。')
  let total = 0
  const parts: BlobPart[] = []
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > COVER_LINK_LIMIT) {
        await reader.cancel().catch(() => {})
        throw new Error(TOO_LARGE)
      }
      parts.push(value.slice())
    }
  } finally {
    reader.releaseLock()
  }
  if (!total) throw new Error('获取到的图片为空。')
  return parts
}

export async function readCoverLink(text: string, signal: AbortSignal) {
  const url = imageUrl(text)
  const timeout = AbortSignal.timeout(20000)
  let response: Response
  try {
    response = await fetch(url, {
      mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer',
      signal: AbortSignal.any([signal, timeout]),
    })
  } catch {
    if (timeout.aborted) throw new Error('图片加载超时，请重试或选择本地图片。')
    throw new Error('图片获取失败：网络连接失败，或图片服务器未开放跨域访问（CORS）。')
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {})
    throw new Error(`图片获取失败（HTTP ${response.status}）。`)
  }
  const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? ''
  // Some CDNs use octet-stream, image/jpg or an empty type. Trust the image signature.
  if (type === 'text/html' || type === 'image/svg+xml' || type === 'application/json') {
    await response.body?.cancel().catch(() => {})
    throw new Error('链接返回的内容不是受支持的图片，请使用 PNG、JPEG 或 WebP 直链。')
  }
  let parts: BlobPart[]
  try {
    parts = await imageBytes(response)
  } catch (error) {
    if (timeout.aborted) throw new Error('图片加载超时，请重试或选择本地图片。', { cause: error })
    if (error instanceof TypeError) throw new Error('读取图片时连接中断，请重试。', { cause: error })
    throw error
  }
  const body = new Blob(parts)
  const format = identifyCover(new Uint8Array(await body.slice(0, 12).arrayBuffer()))
  signal.throwIfAborted()
  if (!format) throw new Error('图片格式无法识别，请使用 PNG、JPEG 或 WebP 直链。')
  return { url, file: new File([body], `remote-cover.${COVER_TYPES[format]}`, { type: format }) }
}
