import { clamp, fract, random } from './painting'
import type { Meter } from './meters'
import type { Frame, Signals, VerseProps } from './studio'
import { verseTiming } from './verseTiming'

const silence: Signals = {
  bass: 0, mid: 0, high: 0, level: 0, phase: 0, pan: 0, left: 0, right: 0, wave: null,
}

function fallback(t: number, bpm: number, offset: number, energy: number): Signals {
  const beat = t * bpm / 60 + offset
  const kick = Math.exp(-fract(beat) * 6.2)
  const hat = Math.exp(-fract(2 * beat + 0.35) * 5.1)
  const phrase = 0.5 + 0.5 * Math.sin(t * 0.32 + offset * 5.9)
  const bass = energy > 0 ? energy : 0.17 + 0.32 * kick + 0.19 * phrase
  const level = 0.21 + 0.44 * bass + 0.146 * phrase
  const pan = 0.14 * Math.sin(t * 0.57 + offset)
  return {
    bass, mid: 0.17 + phrase * 0.38, high: 0.12 + hat * 0.31,
    level, phase: 0.28 + 0.17 * Math.sin(t * 0.41 + offset), pan,
    left: level * (1 - pan) * 0.217, right: level * (1 + pan) * 0.217, wave: null,
  }
}

export interface Tick {
  positionRevision: number
  playing: boolean
  verse: VerseProps
  strength: number
  energy: number
}

export class FrameClock {
  private last: Frame | null = null
  private beatAt = -1
  private count = 0
  private revision = -1
  private slowLevel = 0
  private readonly bpm: number
  private readonly offset: number

  constructor(seed: number) {
    const rnd = random(seed)
    this.bpm = 74 + Math.round(36 * rnd())
    this.offset = rnd()
  }

  next(input: Tick, meter: Meter | null, fps: number, force = false): Frame | null {
    const { verse, strength } = input
    const still = verse.reducedMotion
    const playing = input.playing && !still
    const t = still ? 0 : verse.seconds
    const last = this.last
    const dt = last ? t - last.t : 0
    const lineChanged = !still && last?.lyricIndex !== verse.display.activeIndex
    const relocated = !still && input.positionRevision !== this.revision
    this.revision = input.positionRevision
    if (last && !relocated && !lineChanged) {
      // The audio clock can advance a few ms between the previous sample and pause.
      // Keep that last exposure, including its waveform and beat phase, through a resize.
      const hold = !playing && last.playing && dt >= 0 && dt < 0.1
      if (dt === 0 || hold) {
        if (hold) this.last = { ...last, t, playing: false, dt: 0 }
        return force ? { ...last, t, playing, strength, jump: true, dt: 0 } : null
      }
      if (!force && playing && Math.floor(t * fps) === Math.floor(last.t * fps)) return null
    }
    const discontinuity = !last || relocated || dt < 0 || dt > 0.23
    const jump = discontinuity || force
    const measured = playing ? meter?.read() : silence
    const signal = measured ?? fallback(t, this.bpm, this.offset, input.energy)
    const smooth = (v: number, target: number, seconds: number) =>
      discontinuity ? target : target + (v - target) * Math.exp(-dt / seconds)
    const previousBass = last?.bass ?? signal.bass
    const onset = Math.max(0, signal.bass - previousBass) +
      0.23 * Math.max(0, signal.level - (last?.level ?? 0))
    const impact = discontinuity ? 0 : Math.max(
      (last?.impact ?? 0) * Math.exp(-dt / 0.215), clamp(onset * 2.7),
    )
    const nominal = t * this.bpm / 60 + this.offset
    if (discontinuity) {
      // Anchor to the requested position. Resizing a canvas does not restart the beat counter.
      this.beatAt = t - 1
      this.count = Math.floor(nominal)
    } else if (playing && last?.playing && onset > 0.087 && t - this.beatAt > 0.285) {
      this.beatAt = t
      this.count += 1
    }
    const beat = measured
      ? this.count - Math.exp(-Math.max(0, t - this.beatAt) * 14)
      : Math.floor(nominal) - Math.exp(-fract(nominal) * 8)
    this.slowLevel = smooth(this.slowLevel, signal.level, signal.level > this.slowLevel ? 1.37 : 3.3)
    const lyric = verseTiming(verse)
    const frame: Frame = {
      t, dt: jump ? 0 : dt, jump, playing, strength, synthetic: !measured,
      progress: clamp(t / Math.max(0.001, verse.duration)),
      bass: smooth(previousBass, signal.bass, signal.bass > previousBass ? 0.096 : 0.36),
      mid: smooth(last?.mid ?? 0, signal.mid, 0.17),
      high: smooth(last?.high ?? 0, signal.high, 0.127),
      level: smooth(last?.level ?? 0, signal.level, 0.14),
      phase: smooth(last?.phase ?? 0, signal.phase, 0.49),
      pan: smooth(last?.pan ?? 0, signal.pan, 0.43),
      left: signal.left, right: signal.right, wave: signal.wave,
      impact, beat, chorus: this.slowLevel,
      lyricIndex: still ? -1 : verse.display.activeIndex,
      lyricProgress: still ? 0 : lyric.progress,
      lyricAge: still ? 0 : lyric.age,
    }
    this.last = frame
    return frame
  }
}
