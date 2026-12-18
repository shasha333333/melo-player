import type { Polarity } from '../theme/posterTheme'

export type MotionLayerId = 'windowShadow' | 'coverShadowBreath' | 'paperGrain' | 'embossedSheen'

export interface WindowShadowSettings {
  readonly enabled: boolean
  readonly opacity: number
  readonly cycleSeconds: number
}

export interface CoverShadowBreathSettings {
  readonly enabled: boolean
  readonly amplitude: number
  readonly cycleSeconds: number
}

export interface PaperGrainSettings {
  readonly enabled: boolean
  readonly fps: number
  readonly opacity: number
}

export interface EmbossedSheenSettings {
  readonly enabled: boolean
  readonly periodSeconds: number
  readonly durationSeconds: number
  readonly opacity: number
}

export interface PosterMotionSettings {
  readonly windowShadow: WindowShadowSettings
  readonly coverShadowBreath: CoverShadowBreathSettings
  readonly paperGrain: PaperGrainSettings
  readonly embossedSheen: EmbossedSheenSettings
}

export const DEFAULT_POSTER_MOTION: PosterMotionSettings = {
  windowShadow: { enabled: true, opacity: 0.07, cycleSeconds: 28 },
  coverShadowBreath: { enabled: true, amplitude: 1.38, cycleSeconds: 6.8 },
  paperGrain: { enabled: true, fps: 10, opacity: 0.03 },
  embossedSheen: { enabled: false, periodSeconds: 9.5, durationSeconds: 2.8, opacity: 0.85 },
}

/** Prototype slider ranges in whole percent; config values are percent / 100. */
export const MOTION_SLIDER_RANGES = {
  windowShadowOpacity: { min: 2, max: 26 },
  coverShadowBreathAmplitude: { min: 20, max: 180 },
  paperGrainOpacity: { min: 1, max: 14 },
} as const

export type MotionSliderKey = keyof typeof MOTION_SLIDER_RANGES

export function motionPercent(value: number): number {
  return Math.round(value * 100)
}

export function clampMotionLevel(key: MotionSliderKey, value: number): number {
  const range = MOTION_SLIDER_RANGES[key]
  return Math.min(range.max / 100, Math.max(range.min / 100, value))
}

export function withMotionLayerEnabled(
  motion: PosterMotionSettings,
  layer: MotionLayerId,
  enabled: boolean,
): PosterMotionSettings {
  switch (layer) {
    case 'windowShadow':
      return { ...motion, windowShadow: { ...motion.windowShadow, enabled } }
    case 'coverShadowBreath':
      return { ...motion, coverShadowBreath: { ...motion.coverShadowBreath, enabled } }
    case 'paperGrain':
      return { ...motion, paperGrain: { ...motion.paperGrain, enabled } }
    case 'embossedSheen':
      return { ...motion, embossedSheen: { ...motion.embossedSheen, enabled } }
  }
}

export function withMotionLevel(
  motion: PosterMotionSettings,
  key: MotionSliderKey,
  value: number,
): PosterMotionSettings {
  if (!Number.isFinite(value)) {
    return motion
  }

  const clamped = clampMotionLevel(key, value)
  switch (key) {
    case 'windowShadowOpacity':
      return clamped === motion.windowShadow.opacity
        ? motion
        : { ...motion, windowShadow: { ...motion.windowShadow, opacity: clamped } }
    case 'coverShadowBreathAmplitude':
      return clamped === motion.coverShadowBreath.amplitude
        ? motion
        : {
            ...motion,
            coverShadowBreath: { ...motion.coverShadowBreath, amplitude: clamped },
          }
    case 'paperGrainOpacity':
      return clamped === motion.paperGrain.opacity
        ? motion
        : { ...motion, paperGrain: { ...motion.paperGrain, opacity: clamped } }
  }
}

export interface WindowShadowFrame {
  readonly opacity: number
  readonly translateXPercent: number
  readonly translateYPercent: number
  readonly scale: number
}

export interface CoverShadowBreathFrame {
  readonly lift: number
  readonly boxShadow: string
}

export interface PaperGrainFrame {
  readonly opacity: number
  readonly tick: number | null
}

export interface EmbossedSheenFrame {
  readonly opacity: number
  readonly translateXPercent: number | null
}

export interface PosterMotionFrame {
  readonly timeSeconds: number
  readonly energy: number
  readonly windowShadow: WindowShadowFrame
  readonly coverShadowBreath: CoverShadowBreathFrame
  readonly paperGrain: PaperGrainFrame
  readonly embossedSheen: EmbossedSheenFrame
}

export interface MotionFrameInput {
  readonly timeSeconds: number
  readonly energy: number
  readonly polarity: Polarity
  readonly shadowRgb: string
  readonly reducedMotion: boolean
}

function resolveWindowShadow(
  settings: WindowShadowSettings,
  timeSeconds: number,
): WindowShadowFrame {
  if (!settings.enabled) {
    return { opacity: 0, translateXPercent: 0, translateYPercent: 0, scale: 1 }
  }

  const phase = (timeSeconds / settings.cycleSeconds) * Math.PI * 2
  const translateXPercent = Math.sin(phase) * 3.8
  const translateYPercent = Math.cos(phase * 0.85) * 2.2
  const scale = 1.0 + Math.sin(phase * 0.6) * 0.04
  const opacityModifier = 0.78 + Math.sin(phase * 1.1) * 0.22

  return {
    opacity: settings.opacity * opacityModifier,
    translateXPercent,
    translateYPercent,
    scale,
  }
}

function resolveCoverShadowBreath(
  settings: CoverShadowBreathSettings,
  timeSeconds: number,
  energy: number,
  polarity: Polarity,
  shadowRgb: string,
): CoverShadowBreathFrame {
  const isDark = polarity === 'dark-gallery'

  if (!settings.enabled) {
    const boxShadow = isDark
      ? `0 28px 64px rgba(${shadowRgb}, 0.62), 0 6px 18px rgba(${shadowRgb}, 0.35)`
      : `0 26px 56px rgba(${shadowRgb}, 0.14), 0 6px 16px rgba(${shadowRgb}, 0.07)`
    return { lift: 0, boxShadow }
  }

  const breath = Math.sin((timeSeconds / settings.cycleSeconds) * Math.PI * 2) * 0.5 + 0.5
  const lift = (breath * 0.75 + energy * 0.9) * settings.amplitude

  const y1 = 22 + lift * 18
  const b1 = 50 + lift * 36
  const a1 = isDark ? 0.58 + lift * 0.18 : 0.12 + lift * 0.09
  const y2 = 6 + lift * 5
  const b2 = 16 + lift * 12
  const a2 = isDark ? 0.32 : 0.06 + lift * 0.04

  return {
    lift,
    boxShadow: `0 ${y1.toFixed(1)}px ${b1.toFixed(1)}px rgba(${shadowRgb}, ${a1.toFixed(3)}), 0 ${y2.toFixed(1)}px ${b2.toFixed(1)}px rgba(${shadowRgb}, ${a2.toFixed(3)})`,
  }
}

function resolvePaperGrain(settings: PaperGrainSettings, timeSeconds: number): PaperGrainFrame {
  if (!settings.enabled) {
    return { opacity: 0, tick: null }
  }

  return { opacity: settings.opacity, tick: Math.floor(timeSeconds * settings.fps) }
}

function resolveEmbossedSheen(
  settings: EmbossedSheenSettings,
  timeSeconds: number,
): EmbossedSheenFrame {
  if (!settings.enabled) {
    return { opacity: 0, translateXPercent: null }
  }

  const offsetSeconds = timeSeconds % settings.periodSeconds
  if (offsetSeconds > settings.durationSeconds) {
    return { opacity: 0, translateXPercent: null }
  }

  const progress = offsetSeconds / settings.durationSeconds
  const eased = progress < 0.5 ? 2 * progress * progress : 1 - Math.pow(-2 * progress + 2, 2) / 2
  const translateXPercent = -115 + eased * 230
  const fade = Math.sin(progress * Math.PI)

  return { opacity: fade * settings.opacity, translateXPercent }
}

export function resolveMotionFrame(
  motion: PosterMotionSettings,
  input: MotionFrameInput,
): PosterMotionFrame {
  const effectiveMotion: PosterMotionSettings = input.reducedMotion
    ? {
        windowShadow: { ...motion.windowShadow, enabled: false },
        coverShadowBreath: { ...motion.coverShadowBreath, enabled: false },
        paperGrain: { ...motion.paperGrain, enabled: false },
        embossedSheen: { ...motion.embossedSheen, enabled: false },
      }
    : motion

  return {
    timeSeconds: input.timeSeconds,
    energy: input.energy,
    windowShadow: resolveWindowShadow(effectiveMotion.windowShadow, input.timeSeconds),
    coverShadowBreath: resolveCoverShadowBreath(
      effectiveMotion.coverShadowBreath,
      input.timeSeconds,
      input.energy,
      input.polarity,
      input.shadowRgb,
    ),
    paperGrain: resolvePaperGrain(effectiveMotion.paperGrain, input.timeSeconds),
    embossedSheen: resolveEmbossedSheen(effectiveMotion.embossedSheen, input.timeSeconds),
  }
}
