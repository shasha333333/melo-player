import type {
  AlignmentControls, AlignmentPorts, AlignmentSessionPort, AlignmentSource,
  AlignmentSnapshot as Snapshot, LineWindow, TimedRange, TimingCache,
} from './contracts'
import { planLines, validate } from './timeline'

export class AlignmentController implements AlignmentSessionPort, AlignmentControls {
  private source: AlignmentSource | null = null
  private windows: LineWindow[] = []
  private key = ''
  private cache: TimingCache = { revision: '', lines: {} }
  private revision = ''
  private compatibleRevisions: readonly string[] = []
  private task?: AbortController
  private now = 0
  private deferred?: LineWindow
  private listeners = new Set<() => void>()
  private report: string[] = []
  private state: Snapshot = {
    enabled: false, connected: false, canRefine: false, busy: false, locked: false,
    total: 0, done: 0, skipped: 0, failed: 0, volatile: false, message: '', timeline: new Map(),
  }

  constructor(private ports: AlignmentPorts, enabled = false) {
    this.state.enabled = enabled
  }

  snapshot = () => this.state
  diagnostics = () => {
    const { total, done, failed, skipped, busy } = this.state
    return ['Melo alignment / v1 · ms',
      'total=' + total + ' aligned=' + done + ' skipped=' + skipped + ' failed=' + failed +
        ' running=' + busy + ' offsetMs=' + (this.source?.offsetMs ?? 0),
      ...this.report].join('\n')
  }
  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }

  private update(patch: Partial<Snapshot>) {
    this.state = { ...this.state, ...patch }
    this.listeners.forEach(fn => fn())
  }

  private async perform(message: string, work: (signal: AbortSignal) => Promise<void>) {
    if (this.state.locked || !this.state.enabled || this.state.busy) return
    const task = this.task = new AbortController()
    this.update({ busy: true, message })
    try {
      await work(task.signal)
    } catch (error) {
      if (!task.signal.aborted) this.update({ message: error instanceof Error ? error.message : '对齐失败' })
    } finally {
      if (this.task === task) {
        this.task = undefined
        this.update({ busy: false })
      }
    }
  }

  stop = () => {
    if (!this.task) return
    this.task.abort()
    this.task = undefined
    this.update({ busy: false, message: '已停止' })
  }

  lock(active: boolean) {
    if (active) this.stop()
    this.update({ locked: active })
  }

  enable = (enabled: boolean) => {
    if (this.state.locked) return
    this.ports.preference(enabled)
    if (!enabled) {
      this.ports.engine.disconnect()
      this.revision = ''
      this.update({ connected: false, canRefine: false })
    }
    this.update({ enabled })
    this.select(this.source)
  }

  select(source: AlignmentSource | null) {
    this.stop()
    this.report = []
    this.source = source
    this.key = ''
    this.deferred = undefined
    this.cache = { revision: '', lines: {} }
    const plan = source && this.state.enabled ? planLines(source) : { windows: [], skipped: 0 }
    this.windows = plan.windows
    this.update({ timeline: new Map(), done: 0, total: this.windows.length, failed: 0,
      volatile: false, skipped: plan.skipped, message: !source ? '请先选用同步歌词' :
        this.windows.length ? '' : '没有可分析的普通歌词行' })
    if (source && this.windows.length) void this.perform('检查本曲缓存…', async signal => {
      await this.restore(source, signal)
      this.update({ message: this.state.done ? '已复用本曲结果' : '可生成逐字时间轴' })
    })
  }

  private async restore(source: AlignmentSource, signal: AbortSignal) {
    const key = await this.ports.identify(source, signal)
    signal.throwIfAborted()
    const saved = await this.ports.storage.read(key).catch(() => null)
    signal.throwIfAborted()
    this.key = key
    this.update({ volatile: saved === null })
    if (!saved?.lines || typeof saved.revision !== 'string') return
    this.cache.revision = saved.revision
    for (const line of this.windows) {
      const entry = saved.lines[line.timeMs]
      const base = validate(line, entry?.base)
      if (base) this.cache.lines[line.timeMs] = { base, refined: validate(line, entry.refined) }
    }
    this.publish()
  }

  position(ms: number, seek = false) {
    this.now = ms
    if (this.deferred && !this.state.locked && (seek || ms < this.deferred.start || ms >= this.deferred.end)) {
      this.deferred = undefined
      this.publish()
    }
  }

  private publish() {
    const timeline = new Map<number, TimedRange>()
    for (const line of this.windows) {
      const entry = this.cache.lines[line.timeMs]
      if (!entry) continue
      if (this.deferred === line) {
        const prior = this.state.timeline.get(line.timeMs)
        if (prior) timeline.set(line.timeMs, prior)
        continue
      }
      const spans = (entry.refined ?? entry.base).map(s => ({
        ...s, startMs: s.startMs + line.shift, endMs: s.endMs + line.shift,
      }))
      timeline.set(line.timeMs, { text: line.text, spans })
    }
    this.update({ timeline, done: Object.keys(this.cache.lines).length })
  }

  connect = (code: string) => this.perform('正在配对…', async signal => {
    this.update({ connected: false, canRefine: false })
    const info = await this.ports.engine.connect(code.trim(), signal)
    signal.throwIfAborted()
    this.revision = info.revision
    this.compatibleRevisions = info.compatibleRevisions ?? []
    this.update({ connected: true, canRefine: info.refine, message: '已连接本机引擎' })
  })

  clear = () => this.perform('清除中…', async signal => {
    if (!this.source) return
    const key = this.key || await this.ports.identify(this.source, signal)
    signal.throwIfAborted()
    this.deferred = undefined
    this.cache = { revision: '', lines: {} }
    this.update({ timeline: new Map(), done: 0, failed: 0 })
    this.report = []
    const ok = await this.ports.storage.clear(key.split(':')[0]).then(() => true, () => false)
    signal.throwIfAborted()
    this.update({ message: ok ? '已清除本曲结果' : '已清除内存结果，本地存储不可用' })
  })

  private async save(signal: AbortSignal) {
    signal.throwIfAborted()
    const ok = await this.ports.storage.write(this.key, this.cache).then(() => true, () => false)
    signal.throwIfAborted()
    this.update({ volatile: !ok })
  }

  private current() {
    return this.windows.find(w => w.start <= this.now && this.now < w.end)
  }

  undo = () => this.perform('恢复中…', async signal => {
    const line = this.current()
    const entry = line && this.cache.lines[line.timeMs]
    if (!entry?.refined) return this.update({ message: '当前行没有精修结果' })
    delete entry.refined
    this.deferred = undefined
    this.publish()
    await this.save(signal)
    this.update({ message: '已恢复基础对齐' })
  })

  generate = (mode: 'base' | 'refine' = 'base') => this.perform('准备音频…', async signal => {
    const refine = mode === 'refine'
    const source = this.source
    if (!source || !this.state.connected) return this.update({ message: '请先配对' })
    const target = this.current()
    if (!this.key) await this.restore(source, signal)
    signal.throwIfAborted()
    if (this.compatibleRevisions.includes(this.cache.revision)) this.cache.revision = this.revision
    if (this.cache.revision !== this.revision) {
      if (refine) return this.update({ message: '请先生成当前版本的时间轴' })
      this.cache = { revision: this.revision, lines: {} }
      this.publish()
    }
    const pending = refine ? this.windows.filter(w => w === target && this.cache.lines[w.timeMs])
      : this.windows.filter(w => !this.cache.lines[w.timeMs])
    if (!pending.length) return this.update({ message: refine ? '请定位到已有基础结果的行' : '本曲已完成' })
    this.report = ['mode=' + mode + ' queued=' + pending.length + ' cached=' + this.state.done]
    this.update({ failed: 0 })
    const audio = await this.ports.decode(source, signal)
    signal.throwIfAborted()
    while (pending.length) {
      const index = pending.findIndex(line => line.end > this.now)
      const [line] = pending.splice(Math.max(index, 0), 1)
      this.update({ message: refine ? '正在精修本句…' : '正在逐行对齐…' })
      const pcm = audio.slice(line.start * 16, line.end * 16)
      const prefix = 'lrcMs=' + line.timeMs + ' clipMs=' + (line.end - line.start) + ' '
      const raw = pcm.length === (line.end - line.start) * 16
        ? await this.ports.engine.align({ text: line.text, pcm, mode }, signal).catch(error => {
          if (!signal.aborted) this.report.push(prefix + 'transport_error')
          throw error
        }) : undefined
      signal.throwIfAborted()
      let failure = 'audio:short_clip'
      if (raw && 'rejection' in raw) failure = 'engine:' + raw.rejection
      const spans = raw && !('rejection' in raw)
        ? validate(line, raw, reason => { failure = 'browser:' + reason }) : undefined
      if (!spans) {
        this.report.push(prefix + failure)
        this.update({ failed: this.state.failed + 1 })
        continue
      }
      const estimated = spans.flatMap((span, i) => span.estimated ? [i + 1] : [])
      this.report.push(prefix + 'ok units=' + spans.length +
        (estimated.length ? ' estimatedUnits=' + estimated.join(',') : ''))
      if (refine) this.cache.lines[line.timeMs].refined = spans
      else this.cache.lines[line.timeMs] = { base: spans }
      if (line === this.current() && this.now > line.start) this.deferred = line
      this.publish()
      await this.save(signal)
    }
    this.update({ message: this.state.failed ? '部分行未通过校验，保留原计时' :
      this.deferred ? '已完成，重听本句时生效' : '对齐完成' })
  })
}
