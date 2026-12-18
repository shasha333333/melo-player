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
  switch (key) {
    case 'showTopMeta':
      return layout.showTopMeta === visible ? layout : { ...layout, showTopMeta: visible }
    case 'showSubtitle':
      return layout.showSubtitle === visible ? layout : { ...layout, showSubtitle: visible }
    case 'showLyrics':
      return layout.showLyrics === visible ? layout : { ...layout, showLyrics: visible }
    case 'showGhostLine':
      return layout.showGhostLine === visible ? layout : { ...layout, showGhostLine: visible }
  }
}
