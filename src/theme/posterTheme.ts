export type ThemeStrategy = 'follow-cover' | 'light-paper' | 'dark-gallery'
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

function deriveLightPaperTokens({ r, g, b }: RgbColor): ThemeTokens {
  return {
    ...LIGHT_PAPER_PALETTE,
    '--bg-center': `rgb(${Math.min(250, r + 14)}, ${Math.min(248, g + 14)}, ${Math.min(244, b + 12)})`,
    '--bg-edge': `rgb(${Math.max(185, r - 14)}, ${Math.max(180, g - 14)}, ${Math.max(172, b - 14)})`,
  }
}

function deriveDarkGalleryTokens({ r, g, b }: RgbColor): ThemeTokens {
  return {
    ...DARK_GALLERY_PALETTE,
    '--bg-center': `rgb(${Math.max(18, Math.round(r * 0.45))}, ${Math.max(18, Math.round(g * 0.45))}, ${Math.max(20, Math.round(b * 0.45))})`,
    '--bg-edge': `rgb(${Math.max(8, Math.round(r * 0.18))}, ${Math.max(8, Math.round(g * 0.18))}, ${Math.max(10, Math.round(b * 0.18))})`,
  }
}

export function resolveTheme(strategy: ThemeStrategy, cover: CoverAnalysis | null): ResolvedTheme {
  if (strategy === 'light-paper') {
    return { strategy, polarity: 'light-paper', tokens: LIGHT_PAPER_PALETTE }
  }

  if (strategy === 'dark-gallery') {
    return { strategy, polarity: 'dark-gallery', tokens: DARK_GALLERY_PALETTE }
  }

  if (cover === null) {
    return { strategy, polarity: 'light-paper', tokens: LIGHT_PAPER_PALETTE }
  }

  if (cover.luminance >= FOLLOW_COVER_LUMINANCE_THRESHOLD) {
    return {
      strategy,
      polarity: 'light-paper',
      tokens: deriveLightPaperTokens(cover.averageRgb),
    }
  }

  return {
    strategy,
    polarity: 'dark-gallery',
    tokens: deriveDarkGalleryTokens(cover.averageRgb),
  }
}
