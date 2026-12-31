import { openMeter, type Meter } from './meters'
import type { SoundBuffer, SoundFactory, SoundPath } from './studio'

interface Bus {
  ctx: AudioContext
  source: AudioNode
  dry: GainNode
  output: GainNode
  position: () => number
}

interface Effect {
  factory: SoundFactory
  amount: number
  wet: GainNode
  path: SoundPath
}

function fade(node: GainNode, value: number, immediate = false) {
  const now = node.context.currentTime
  if (immediate) {
    node.gain.cancelScheduledValues(now)
    node.gain.setValueAtTime(value, now)
    return
  }
  if (typeof node.gain.cancelAndHoldAtTime === 'function') {
    node.gain.cancelAndHoldAtTime(now)
  } else {
    const current = node.gain.value
    node.gain.cancelScheduledValues(now)
    node.gain.setValueAtTime(current, now)
  }
  node.gain.setTargetAtTime(value, now, 0.025)
}

function disconnect(effect: Effect) {
  effect.wet.disconnect()
  effect.path.dispose()
}

/** Optional returns from the player's single source. The dry path is never disconnected. */
export class AtmosphereAudio {
  private bypassed = false
  private readonly listeners = new Set<() => void>()

  readonly isBypassed = () => this.bypassed
  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  private revision = 0
  private bus: Bus | null = null
  private effect: Effect | null = null
  private prepared: { factory: SoundFactory; amount: number } | null = null
  private tail: { effect: Effect; timer: number } | null = null
  private bufferOwner: SoundFactory | null = null
  private readonly buffers = new Map<string, AudioBuffer>()

  private readonly buffer: SoundBuffer = (name, generate) => {
    const existing = this.buffers.get(name)
    if (existing) return existing
    const generated = generate()
    this.buffers.set(name, generated)
    return generated
  }

  private selectBuffers(factory: SoundFactory | null) {
    if (this.bufferOwner === factory) return
    this.buffers.clear()
    this.bufferOwner = factory
  }

  /** A small forward seek is indistinguishable from a clock tick by elapsed time alone. */
  get positionRevision() { return this.revision }

  markPositionChange() {
    const revision = ++this.revision
    const effect = this.effect
    if (!effect?.path.resetOnSeek) return
    // Coalesce synchronous seeks. Reset, pause or a new effect invalidates this request.
    queueMicrotask(() => {
      if (revision !== this.revision || this.effect !== effect) return
      this.release(effect)
      this.effect = null
      this.route(effect.factory, effect.amount)
    })
  }

  attach(ctx: AudioContext, source: AudioNode, position: () => number): AudioNode {
    const dry = ctx.createGain()
    const output = ctx.createGain()
    source.connect(dry).connect(output)
    this.bus = { ctx, source, dry, output, position }
    return output
  }

  private release(effect: Effect) {
    // Keep only the most recent crossfade alongside the current signal path.
    this.clearTail()
    fade(effect.wet, 0)
    const timer = window.setTimeout(() => {
      if (this.tail?.effect !== effect) return
      this.tail = null
      disconnect(effect)
    }, 240)
    this.tail = { effect, timer }
  }

  setSound(factory: SoundFactory | null, amount: number, playing = true, prepare = false) {
    this.selectBuffers(amount > 0 ? factory : null)
    this.prepared = prepare && factory && amount > 0 ? { factory, amount } : null
    this.route(playing && amount > 0 ? factory : null, amount)
  }

  /** Set the mix before the first audio quantum. Never start free-running noise here. */
  preparePlayback() {
    if (!this.prepared || this.effect) return
    this.clearTail()
    this.route(this.prepared.factory, this.prepared.amount, true)
  }

  private route(factory: SoundFactory | null, amount: number, immediate = false) {
    const bypassed = !this.connect(factory, amount, immediate)
    if (bypassed === this.bypassed) return
    this.bypassed = bypassed
    for (const notify of this.listeners) notify()
  }

  private connect(factory: SoundFactory | null, amount: number, immediate: boolean) {
    const bus = this.bus
    if (!bus || bus.ctx.state === 'closed') return !factory
    if (!factory && !this.effect) return true
    if (this.effect?.factory !== factory) {
      if (this.effect) this.release(this.effect)
      this.effect = null
      if (factory) {
        let wet: GainNode | null = null
        let path: SoundPath | null = null
        try {
          wet = bus.ctx.createGain()
          wet.gain.value = 0
          this.selectBuffers(factory)
          path = factory(bus.ctx, bus.source, wet, bus.position(), this.buffer)
          wet.connect(bus.output)
          this.effect = { factory, path, wet, amount }
        } catch {
          wet?.disconnect()
          path?.dispose()
        }
      }
    }
    if (this.effect) {
      this.effect.amount = amount
      fade(this.effect.wet, amount, immediate)
      fade(bus.dry, 1 - amount * (1 - this.effect.path.dry), immediate)
    } else {
      fade(bus.dry, 1, immediate)
    }
    return !factory || !!this.effect
  }

  openMeter(stereo: boolean): Meter | null {
    return this.bus ? openMeter(this.bus.ctx, this.bus.source, stereo) : null
  }

  private clearTail() {
    if (!this.tail) return
    const { effect, timer } = this.tail
    this.tail = null
    window.clearTimeout(timer)
    disconnect(effect)
  }

  /** Called after the media element stops. Do not carry a noise bed or impulse into another song. */
  reset() {
    this.revision++
    this.selectBuffers(null)
    this.clearTail()
    if (this.effect) {
      disconnect(this.effect)
      this.effect = null
    }
    if (this.bus) {
      const { ctx, dry } = this.bus
      dry.gain.cancelScheduledValues(ctx.currentTime)
      dry.gain.setValueAtTime(1, ctx.currentTime)
    }
  }
}
