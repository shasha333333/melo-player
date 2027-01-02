import type { AlignmentEngine, AlignmentRequest, Span } from '../../lyrics/alignment/contracts'

const endpoint = 'http://127.0.0.1:4198/v1/'

// Never include raw service responses, credentials or lyric text in a shareable log.
function rejected(data: unknown) {
  const reasons = ['word_mismatch', 'overlap', 'zero_duration', 'reversed', 'past_end',
    'incomplete', 'invalid_audio', 'no_separator', 'invalid_input']
  if (!data || typeof data !== 'object') return 'HTTP 422（旧引擎未返回原因，请重启引擎）'
  const fields = data as Record<string, unknown>
  const reason = fields.reason
  if (typeof reason !== 'string' || !reasons.includes(reason)) return 'HTTP 422'
  return [reason, ...['unit', 'startMs', 'endMs', 'previousEndMs']
    .filter(key => Number.isSafeInteger(fields[key])).map(key => key + '=' + fields[key])].join(' ')
}

export class LocalAlignmentEngine implements AlignmentEngine {
  private code = ''
  private revision = ''
  private cold = true

  disconnect() {
    this.code = ''
    this.revision = ''
    this.cold = true
  }

  private async request(path: string, code: string, signal: AbortSignal, body?: FormData) {
    const timeout = AbortSignal.timeout(!body ? 4000 : this.cold ? 60000 : 20000)
    try {
      return await fetch(endpoint + path, {
        method: body ? 'POST' : 'GET', body, redirect: 'error', cache: 'no-store',
        credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.any([signal, timeout]),
        headers: { Authorization: 'Bearer ' + code },
      })
    } catch {
      throw new Error(timeout.aborted ? '本机引擎超时，请重试' : '连接失败，请启动本机对齐引擎后重新配对')
    }
  }

  async connect(code: string, signal: AbortSignal) {
    this.disconnect()
    const response = await this.request('capabilities', code, signal)
    if (!response.ok) throw new Error('配对失败，请检查配对码和页面地址')
    const data = await response.json()
    if (data.version !== 1 || typeof data.revision !== 'string' || data.maxMs !== 15000)
      throw new Error('引擎协议不兼容')
    if (!data.ready) throw new Error('本机未安装模型')
    signal.throwIfAborted()
    this.code = code
    this.revision = data.revision
    const compatibleRevisions = Array.isArray(data.compatibleRevisions)
      ? data.compatibleRevisions.filter((value: unknown) => typeof value === 'string') : []
    return { revision: this.revision, compatibleRevisions, refine: data.refine === true }
  }

  async align({ text, pcm, mode }: AlignmentRequest, signal: AbortSignal): Promise<readonly Span[] | { rejection: string }> {
    const requestId = crypto.randomUUID()
    const form = new FormData()
    form.set('metadata', JSON.stringify({ requestId, text, sampleRate: 16000, refine: mode === 'refine' }))
    form.set('pcm', new Blob([pcm.slice()]), 'line.f32')
    let response = await this.request('align', this.code, signal, form)
    if (response.status === 429) {
      await new Promise(resolve => setTimeout(resolve, 800))
      signal.throwIfAborted()
      response = await this.request('align', this.code, signal, form)
    }
    if (response.status === 422) return { rejection: rejected(await response.json().catch(() => null)) }
    if (response.status === 403) throw new Error('配对已失效，请重新配对')
    if (response.status === 429) throw new Error('本机引擎忙，请稍后继续')
    if (!response.ok) throw new Error('本机推理失败，请检查引擎后重试')
    const data = await response.json()
    if (data.requestId !== requestId || data.engineRevision !== this.revision)
      throw new Error('引擎版本已变化，请重新配对')
    this.cold = false
    return Array.isArray(data.spans) ? data.spans : { rejection: 'missing_spans' }
  }
}
