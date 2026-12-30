import type { CoverAnalysis, CoverAnalyzer, CoverArtwork, RememberedCover } from './ports'

export type CoverStorage = 'saving' | 'saved' | 'clearing' | 'save-error' | 'clear-error' | null

export interface DisplayArtwork {
  readonly cover: CoverArtwork | null
  readonly coverAnalysis: CoverAnalysis | null
  readonly coverColorUnavailable: boolean
  readonly coverLink: string | null
  readonly coverStorage?: CoverStorage
}

export async function resolveArtwork(
  analyzer: CoverAnalyzer,
  embedded: CoverArtwork | null,
  remembered: RememberedCover | null,
): Promise<DisplayArtwork> {
  if (remembered) {
    try {
      const coverAnalysis = await analyzer.analyze(remembered.cover)
      return {
        cover: remembered.cover, coverAnalysis,
        coverLink: remembered.url, coverStorage: 'saved', coverColorUnavailable: false,
      }
    } catch {
      // A corrupt local override must never hide a usable embedded image.
    }
  }
  let coverAnalysis: CoverAnalysis | null = null
  if (embedded) {
    try { coverAnalysis = await analyzer.analyze(embedded) }
    catch { /* The poster can display an image even when the palette is unavailable. */ }
  }
  return {
    cover: embedded, coverAnalysis, coverLink: null,
    coverColorUnavailable: !!embedded && !coverAnalysis,
  }
}
