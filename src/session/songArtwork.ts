import type { CoverAnalysis, CoverAnalyzer, CoverArtwork } from './ports'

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
  link: string | null,
): Promise<DisplayArtwork> {
  let coverAnalysis: CoverAnalysis | null = null
  if (embedded) {
    try { coverAnalysis = await analyzer.analyze(embedded) }
    catch { /* The poster can display an image even when the palette is unavailable. */ }
  }
  return {
    cover: embedded, coverAnalysis, coverLink: link,
    ...(link ? { coverStorage: 'saved' as const } : {}),
    coverColorUnavailable: !!embedded && !coverAnalysis,
  }
}
