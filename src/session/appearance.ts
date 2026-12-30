import { decodePreferences, type Preferences } from '../atmosphere/preferences'
import { DEFAULT_POSTER_LAYOUT, type PosterLayoutSettings } from '../layout/posterLayout'
import { DEFAULT_POSTER_MOTION, type PosterMotionSettings } from '../motion/posterMotion'
import { resolveTheme, type ThemeStrategy, type CoverAnalysis } from '../theme/posterTheme'
import type { AppearanceStorageSnapshot, AppearanceStorageLoadResult } from './ports'

export interface PresetDraft {
  readonly theme: { readonly strategy: ThemeStrategy }
  readonly layout: PosterLayoutSettings
  readonly motion: PosterMotionSettings
}

export interface Preset extends PresetDraft {
  readonly mix?: Preferences
  readonly id: string
  readonly name: string
  readonly builtIn: boolean
}

export const BUILTIN_DEFAULT_PRESET: Preset = {
  id: 'builtin-default',
  name: '内置默认',
  builtIn: true,
  theme: { strategy: 'follow-cover' },
  layout: DEFAULT_POSTER_LAYOUT,
  motion: DEFAULT_POSTER_MOTION,
}

export function clonePresetDraft(
  themeStrategy: ThemeStrategy,
  layout: PosterLayoutSettings,
  motion: PosterMotionSettings,
): PresetDraft {
  return {
    theme: { strategy: themeStrategy },
    layout: { ...layout },
    motion: {
      windowShadow: { ...motion.windowShadow },
      coverShadowBreath: { ...motion.coverShadowBreath },
      paperGrain: { ...motion.paperGrain },
      embossedSheen: { ...motion.embossedSheen },
    },
  }
}

export function copyDraft(preset: PresetDraft): PresetDraft {
  return clonePresetDraft(preset.theme.strategy, preset.layout, preset.motion)
}

export function samePresetName(left: string, right: string): boolean {
  return left.trim() === right.trim()
}

/** 同一份规则用于新建与改名。改名时只排除原预设本身。 */
export function presetNameProblem(presets: readonly Preset[], name: string, exceptId?: string) {
  const normalized = name.trim()
  if (!normalized) return '预设名称不能为空。'
  if (presets.some((preset) => preset.id !== exceptId && samePresetName(preset.name, normalized))) {
    return `预设名称「${normalized}」已存在，请换一个名称。`
  }
  return null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isFiniteInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

function isPresetDraft(value: unknown): value is PresetDraft {
  if (
    !isRecord(value) ||
    !isRecord(value.theme) ||
    !isRecord(value.layout) ||
    !isRecord(value.motion)
  ) {
    return false
  }

  const theme = value.theme
  if (
    theme.strategy !== 'follow-cover' &&
    theme.strategy !== 'light-paper' &&
    theme.strategy !== 'dark-gallery'
  ) {
    return false
  }

  const layout = value.layout
  if (
    typeof layout.showTopMeta !== 'boolean' ||
    typeof layout.showSubtitle !== 'boolean' ||
    typeof layout.showLyrics !== 'boolean' ||
    typeof layout.showGhostLine !== 'boolean'
  ) {
    return false
  }

  const motion = value.motion
  if (
    !isRecord(motion.windowShadow) ||
    !isRecord(motion.coverShadowBreath) ||
    !isRecord(motion.paperGrain) ||
    !isRecord(motion.embossedSheen)
  ) {
    return false
  }
  const windowShadow = motion.windowShadow
  const coverShadowBreath = motion.coverShadowBreath
  const paperGrain = motion.paperGrain
  const embossedSheen = motion.embossedSheen

  return (
    typeof windowShadow.enabled === 'boolean' &&
    isFiniteInRange(windowShadow.opacity, 0.02, 0.26) &&
    typeof windowShadow.cycleSeconds === 'number' &&
    Number.isFinite(windowShadow.cycleSeconds) &&
    windowShadow.cycleSeconds > 0 &&
    typeof coverShadowBreath.enabled === 'boolean' &&
    isFiniteInRange(coverShadowBreath.amplitude, 0.2, 1.8) &&
    typeof coverShadowBreath.cycleSeconds === 'number' &&
    Number.isFinite(coverShadowBreath.cycleSeconds) &&
    coverShadowBreath.cycleSeconds > 0 &&
    typeof paperGrain.enabled === 'boolean' &&
    typeof paperGrain.fps === 'number' &&
    Number.isFinite(paperGrain.fps) &&
    paperGrain.fps > 0 &&
    isFiniteInRange(paperGrain.opacity, 0.01, 0.14) &&
    typeof embossedSheen.enabled === 'boolean' &&
    typeof embossedSheen.periodSeconds === 'number' &&
    Number.isFinite(embossedSheen.periodSeconds) &&
    embossedSheen.periodSeconds > 0 &&
    typeof embossedSheen.durationSeconds === 'number' &&
    Number.isFinite(embossedSheen.durationSeconds) &&
    embossedSheen.durationSeconds > 0 &&
    isFiniteInRange(embossedSheen.opacity, 0, 1)
  )
}

interface Appearance {
  readonly presets: readonly Preset[]
  readonly workingAppearance: PresetDraft
  readonly associatedPresetId: string | null
}

export function applyAppearance(draft: PresetDraft, cover: CoverAnalysis | null) {
  const { layout, motion } = copyDraft(draft)
  return {
    theme: resolveTheme(draft.theme.strategy, cover),
    layout,
    motion,
    workingAppearance: draft,
  }
}

export function serializeAppearance(state: Appearance): AppearanceStorageSnapshot {
  return {
    schemaVersion: 1,
    presets: state.presets
      .filter((p) => !p.builtIn)
      .map((p) => ({
        id: p.id,
        name: p.name,
        builtIn: false,
        ...copyDraft(p),
        ...(p.mix && { mix: p.mix }),
      })),
    workingAppearance: copyDraft(state.workingAppearance),
    associatedPresetId: state.associatedPresetId,
  }
}

export function restoreAppearance(loaded: AppearanceStorageLoadResult): {
  appearance?: Appearance
  message: string | null
} {
  if (!loaded.ok) {
    return {
      message: '无法读取本机预设数据，已继续使用内置默认外观。',
    }
  }
  if (loaded.snapshot === null) {
    return { message: null }
  }
  if (!isRecord(loaded.snapshot) || loaded.snapshot.schemaVersion !== 1) {
    return {
      message: '本地预设数据格式无效，已恢复内置默认外观。',
    }
  }

  const validPresets: Preset[] = []
  const presetIds = new Set<string>()
  const presetNames = new Set<string>()
  let ignoredPresetCount = 0
  if (Array.isArray(loaded.snapshot.presets)) {
    for (const candidate of loaded.snapshot.presets) {
      if (
        !isRecord(candidate) ||
        candidate.builtIn !== false ||
        typeof candidate.id !== 'string' ||
        candidate.id.trim().length === 0 ||
        typeof candidate.name !== 'string' ||
        candidate.name.trim().length === 0 ||
        !isPresetDraft(candidate)
      ) {
        ++ignoredPresetCount
        continue
      }
      if (presetIds.has(candidate.id) || presetNames.has(candidate.name.trim())) {
        ++ignoredPresetCount
        continue
      }
      presetIds.add(candidate.id)
      presetNames.add(candidate.name.trim())
      validPresets.push({
        id: candidate.id,
        name: candidate.name.trim(),
        builtIn: false,
        ...copyDraft(candidate),
        ...(isRecord(candidate.mix) && {
          mix: decodePreferences(JSON.stringify({ ...candidate.mix, version: 4 })),
        }),
      })
    }
  } else {
    ignoredPresetCount = 1
  }

  const working = loaded.snapshot.workingAppearance
  const valid = isPresetDraft(working)
  const draft = valid ? copyDraft(working) : copyDraft(BUILTIN_DEFAULT_PRESET)

  const associatedCandidate =
    typeof loaded.snapshot.associatedPresetId === 'string'
      ? loaded.snapshot.associatedPresetId
      : null
  const associatedPresetId =
    associatedCandidate === BUILTIN_DEFAULT_PRESET.id
      ? BUILTIN_DEFAULT_PRESET.id
      : validPresets.some((preset) => preset.id === associatedCandidate)
        ? associatedCandidate
        : null

  const message = !valid
    ? ignoredPresetCount > 0
      ? '部分本地预设无效，已跳过；无效工作外观已恢复内置默认。'
      : '无效工作外观已恢复内置默认，有效预设已保留。'
    : ignoredPresetCount > 0
      ? `已跳过 ${ignoredPresetCount} 个无效本地预设，其余预设已保留。`
      : null
  return {
    appearance: {
      presets: [BUILTIN_DEFAULT_PRESET, ...validPresets],
      workingAppearance: draft,
      associatedPresetId,
    },
    message,
  }
}
