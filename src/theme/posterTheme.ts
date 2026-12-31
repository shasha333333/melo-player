
import type { THEMES } from '../config/options'

export type ThemeStrategy = keyof typeof THEMES
export type Polarity = 'light-paper' | 'dark-gallery'
export type TitleFont = 'default' | 'editorial'

/** Poster title typography preset. */
export const TITLE_FONT: TitleFont = 'default'

export interface RgbColor {
  readonly r: number
  readonly g: number
  readonly b: number
}

export interface CoverAnalysis {
  readonly averageRgb: RgbColor
  readonly secondaryRgb?: RgbColor
  readonly highlightRgb?: RgbColor
  readonly shadowRgb?: RgbColor
  readonly luminance: number
}

export const THEME_TOKEN_NAMES = [
  '--bg-center',
  '--bg-edge',
  '--ink-primary',
  '--ink-secondary',
  '--ink-lyric',
  '--ink-lyric-prev',
  '--vignette-edge',
  '--cover-border',
  '--shadow-rgb',
  '--window-shadow-color',
  '--panel-bg',
  '--panel-border',
  '--panel-ink',
  '--spectrum-color',
] as const

export type ThemeTokenName = (typeof THEME_TOKEN_NAMES)[number]
export type ThemeTokens = Readonly<Record<ThemeTokenName, string>>

export interface ResolvedTheme {
  readonly strategy: ThemeStrategy
  readonly polarity: Polarity
  readonly tokens: ThemeTokens
}

/** Brightness at or above this Rec.601 value selects the light-paper polarity. */
export const FOLLOW_COVER_LUMINANCE_THRESHOLD = 0.54

/** Maximum chroma used for adaptive ambient background tinting. */
const AMBIENT_MAX_CHROMA = 0.085

/** Minimum source chroma required to introduce a noticeable hue. */
const AMBIENT_MIN_SOURCE_CHROMA = 0.005

/** Maximum difference between neutral and cover-derived background color. */
const AMBIENT_TINT_MIN = 0.25
const AMBIENT_TINT_MAX = 0.65

export function rec601Luminance({ r, g, b }: RgbColor): number {
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255
}

const LIGHT_PAPER_PALETTE: ThemeTokens = {
  '--bg-center': '#f4f2ec',
  '--bg-edge': '#eae6dc',
  '--ink-primary': '#2a2825',
  '--ink-secondary': '#7a756d',
  '--ink-lyric': 'rgba(42, 40, 37, 0.90)',
  '--ink-lyric-prev': 'rgba(122, 117, 109, 0.36)',
  '--vignette-edge': 'rgba(158, 148, 130, 0.26)',
  '--cover-border': 'rgba(42, 40, 37, 0.08)',
  '--shadow-rgb': '66, 58, 46',
  '--window-shadow-color': 'rgba(88, 78, 62, 1)',
  '--panel-bg': 'rgba(247, 245, 240, 0.90)',
  '--panel-border': 'rgba(42, 40, 37, 0.12)',
  '--panel-ink': '#2a2825',
  '--spectrum-color': 'rgba(42, 40, 37, 0.26)',
}

const DARK_GALLERY_PALETTE: ThemeTokens = {
  '--bg-center': '#161513',
  '--bg-edge': '#0a0908',
  '--ink-primary': '#ece7dc',
  '--ink-secondary': '#9c9588',
  '--ink-lyric': 'rgba(242, 237, 226, 0.90)',
  '--ink-lyric-prev': 'rgba(156, 149, 136, 0.34)',
  '--vignette-edge': 'rgba(0, 0, 0, 0.68)',
  '--cover-border': 'rgba(255, 255, 255, 0.12)',
  '--shadow-rgb': '0, 0, 0',
  '--window-shadow-color': 'rgba(236, 226, 206, 1)',
  '--panel-bg': 'rgba(20, 19, 17, 0.90)',
  '--panel-border': 'rgba(255, 255, 255, 0.12)',
  '--panel-ink': '#ece7dc',
  '--spectrum-color': 'rgba(236, 231, 220, 0.26)',
}

interface OklchColor {
  readonly l: number
  readonly c: number
  readonly h: number
}

interface AmbientTint {
  readonly hue: number
  readonly chroma: number
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function srgbToLinear(value: number): number {
  const channel = clamp(value, 0, 255) / 255

  return channel <= 0.04045
    ? channel / 12.92
    : ((channel + 0.055) / 1.055) ** 2.4
}

function linearToSrgb(value: number): number {
  const channel = clamp(value, 0, 1)

  return channel <= 0.0031308
    ? channel * 12.92
    : 1.055 * channel ** (1 / 2.4) - 0.055
}

/** Convert sRGB into OKLCH. */
function rgbToOklch({ r, g, b }: RgbColor): OklchColor {
  const red = srgbToLinear(r)
  const green = srgbToLinear(g)
  const blue = srgbToLinear(b)

  const l = Math.cbrt(
    0.4122214708 * red +
      0.5363325363 * green +
      0.0514459929 * blue,
  )

  const m = Math.cbrt(
    0.2119034982 * red +
      0.6806995451 * green +
      0.1073969566 * blue,
  )

  const s = Math.cbrt(
    0.0883024619 * red +
      0.2817188376 * green +
      0.6299787005 * blue,
  )

  const labL = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  const labA = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const labB = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s

  return {
    l: labL,
    c: Math.hypot(labA, labB),
    h: Math.atan2(labB, labA),
  }
}

/** Convert OKLCH into a CSS hexadecimal sRGB color. */
function oklchToHex({ l, c, h }: OklchColor): string {
  const a = c * Math.cos(h)
  const b = c * Math.sin(h)

  const labL = l + 0.3963377774 * a + 0.2158037573 * b
  const labM = l - 0.1055613458 * a - 0.0638541728 * b
  const labS = l - 0.0894841775 * a - 1.291485548 * b

  const l3 = labL ** 3
  const m3 = labM ** 3
  const s3 = labS ** 3

  const red = linearToSrgb(
    4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
  )

  const green = linearToSrgb(
    -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
  )

  const blue = linearToSrgb(
    -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3,
  )

  const toHex = (value: number) =>
    Math.round(clamp(value, 0, 1) * 255)
      .toString(16)
      .padStart(2, '0')

  return `#${toHex(red)}${toHex(green)}${toHex(blue)}`
}

/** Calculate adaptive ambient tint parameters from cover colors. */
function analyzeAmbientTint(cover: CoverAnalysis): AmbientTint | null {
  const { r, g, b } = cover.averageRgb

  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)

  const saturation = max === 0 ? 0 : (max - min) / max
  const source = rgbToOklch(cover.averageRgb)

  if (source.c < AMBIENT_MIN_SOURCE_CHROMA) {
    return null
  }

  const strength =
    AMBIENT_TINT_MIN +
    (AMBIENT_TINT_MAX - AMBIENT_TINT_MIN) * (1 - saturation)

  return {
    hue: source.h,
    chroma: clamp(
      source.c * strength,
      0,
      AMBIENT_MAX_CHROMA,
    ),
  }
}

/** Generate a subtle cover-derived light paper background. */
function deriveLightPaperTokens(cover: CoverAnalysis): ThemeTokens {
  const tint = analyzeAmbientTint(cover)

  if (tint === null) {
    return LIGHT_PAPER_PALETTE
  }

  return {
    ...LIGHT_PAPER_PALETTE,
    '--bg-center': oklchToHex({
      l: 0.925,
      c: tint.chroma,
      h: tint.hue,
    }),
    '--bg-edge': oklchToHex({
      l: 0.885,
      c: tint.chroma * 0.55,
      h: tint.hue,
    }),
  }
}

/** Generate a subtle cover-derived dark gallery background. */
function deriveDarkGalleryTokens(cover: CoverAnalysis): ThemeTokens {
  const tint = analyzeAmbientTint(cover)

  if (tint === null) {
    return DARK_GALLERY_PALETTE
  }

  return {
    ...DARK_GALLERY_PALETTE,
    '--bg-center': oklchToHex({
      l: 0.235,
      c: tint.chroma,
      h: tint.hue,
    }),
    '--bg-edge': oklchToHex({
      l: 0.155,
      c: tint.chroma * 0.55,
      h: tint.hue,
    }),
  }
}

export function resolveTheme(
  strategy: ThemeStrategy,
  cover: CoverAnalysis | null,
): ResolvedTheme {
  if (strategy === 'light-paper') {
    return {
      strategy,
      polarity: 'light-paper',
      tokens: LIGHT_PAPER_PALETTE,
    }
  }

  if (strategy === 'dark-gallery') {
    return {
      strategy,
      polarity: 'dark-gallery',
      tokens: DARK_GALLERY_PALETTE,
    }
  }

  if (cover === null) {
    return {
      strategy,
      polarity: 'light-paper',
      tokens: LIGHT_PAPER_PALETTE,
    }
  }

  if (cover.luminance >= FOLLOW_COVER_LUMINANCE_THRESHOLD) {
    return {
      strategy,
      polarity: 'light-paper',
      tokens: deriveLightPaperTokens(cover),
    }
  }

  return {
    strategy,
    polarity: 'dark-gallery',
    tokens: deriveDarkGalleryTokens(cover),
  }
}
