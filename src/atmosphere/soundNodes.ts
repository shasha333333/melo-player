import type { SoundPath } from './studio'

/** A patch owns only the nodes it allocates. It never disconnects the player's other outputs. */
export class SoundNodes {
  readonly context: AudioContext
  readonly input: GainNode
  private readonly nodes = new Set<AudioNode>()
  private readonly generators = new Set<AudioScheduledSourceNode>()
  private source: AudioNode | null = null

  constructor(context: AudioContext) {
    this.context = context
    this.input = this.own(context.createGain())
  }

  own<T extends AudioNode>(node: T): T {
    this.nodes.add(node)
    return node
  }

  start(node: AudioScheduledSourceNode) {
    this.generators.add(node)
    node.start()
  }

  startLoop(node: AudioBufferSourceNode, position: number) {
    if (!node.buffer) throw new Error('Empty sound bed')
    this.generators.add(node)
    node.loop = true
    node.start(0, Math.max(0, position) % node.buffer.duration)
  }

  filter(type: BiquadFilterType, frequency: number, db = 0, q?: number) {
    const node = this.own(this.context.createBiquadFilter())
    node.type = type
    node.frequency.value = Math.min(frequency, this.context.sampleRate * 0.46)
    node.gain.value = db
    node.Q.value = q ?? (type === 'highpass' || type === 'lowpass' ? -3 : 1)
    return node
  }

  shape(fn: (x: number) => number) {
    const node = this.own(this.context.createWaveShaper())
    const curve = new Float32Array(8193)
    for (let i = 0; i < curve.length; i++) curve[i] = fn(i / 4096 - 1)
    node.curve = curve
    return node
  }

  mount(source: AudioNode | null, dry: number): SoundPath {
    source?.connect(this.input)
    this.source = source
    return { dry, dispose: () => this.dispose() }
  }

  dispose() {
    if (this.source) {
      try { this.source.disconnect(this.input) } catch { /* graph already detached */ }
      this.source = null
    }
    for (const generator of this.generators) {
      try { generator.stop() } catch { /* already stopped */ }
    }
    this.generators.clear()
    for (const node of this.nodes) node.disconnect()
    this.nodes.clear()
  }
}
