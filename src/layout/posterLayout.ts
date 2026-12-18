export interface PosterLayoutSettings {
  readonly showTopMeta: boolean
  readonly showSubtitle: boolean
  readonly showLyrics: boolean
  readonly showGhostLine: boolean
}

export const DEFAULT_POSTER_LAYOUT: PosterLayoutSettings = {
  showTopMeta: true,
  showSubtitle: true,
  showLyrics: true,
  showGhostLine: false,
}

export type LayoutToggleKey = keyof PosterLayoutSettings

export function withLayoutVisibility(
  layout: PosterLayoutSettings,
  key: LayoutToggleKey,
  visible: boolean,
): PosterLayoutSettings {
  if (layout[key] === visible) {
    return layout
  }
  return { ...layout, [key]: visible }
}
