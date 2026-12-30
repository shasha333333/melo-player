import { graphemes } from '../atmosphere/verseTiming'
import { COVER_LAYOUT_DEFAULTS, type CoverLayout } from './coverLayout'

export interface TitleLayout {
  readonly fontSize: number
  readonly lines: readonly string[]
}

const MIN_FONT_SIZE = 40
const LINE_HEIGHT = 1.2
export const SERIF = "'Cinzel', 'Noto Serif SC', 'Songti SC', 'SimSun', serif"
export const SANS = "'Noto Sans SC', 'Microsoft YaHei', sans-serif"

export function family(layout: CoverLayout) {
  return layout.typeface === 'sans' ? SANS : SERIF
}

type Measure = (text: string, fontSize: number) => number

/** 西文按词、中日韩按字切分 */
function tokenize(title: string): string[] {
  return (
    title
      .trim()
      .match(
        /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]|\s+|[^\s\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]+/g,
      ) ?? []
  )
}

function wrap(title: string, fontSize: number, measure: Measure, maxWidth: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const token of tokenize(title)) {
    if (lines.length >= 2) return [...lines, token]
    const next = line + token
    if (line !== '' && measure(next.trimEnd(), fontSize) > maxWidth) {
      lines.push(line.trimEnd())
      line = token.trimStart()
    } else {
      line = next
    }
  }
  if (line.trim() !== '') {
    lines.push(line.trimEnd())
  }
  return lines
}

/** 从大到小找第一个放得下的字号；仍放不下则在最小字号截断加省略号。 */
export function layoutTitle(
  title: string,
  measure: Measure,
  maxSize: number = COVER_LAYOUT_DEFAULTS.titleSize,
  maxWidth: number = 1240,
  maxHeight: number = 160,
): TitleLayout {
  const maxLines = (size: number): number => Math.min(2, Math.floor(maxHeight / (size * LINE_HEIGHT)))
  const fits = (lines: readonly string[], size: number): boolean =>
    lines.length <= maxLines(size) && lines.every((line) => measure(line, size) <= maxWidth)

  for (let size = maxSize; size >= MIN_FONT_SIZE; size -= 2) {
    if (maxLines(size) < 1) continue
    const lines = wrap(title, size, measure, maxWidth)
    if (fits(lines, size)) {
      return { fontSize: size, lines }
    }
  }

  const lines = wrap(title, MIN_FONT_SIZE, measure, maxWidth).slice(0, 2)
  const clipped = lines.map((line, index) => {
    const isLast = index === lines.length - 1
    const characters = graphemes(line).slice(0, 180)
    let text = characters.join('')
    while (text !== '' && measure(isLast ? `${text}…` : text, MIN_FONT_SIZE) > maxWidth) {
      characters.pop()
      text = characters.join('')
    }
    return isLast ? `${text}…` : text
  })
  return { fontSize: MIN_FONT_SIZE, lines: clipped }
}


/** Prefer a Chinese word boundary close to the middle of a two-line or two-column title. */
export function splitTitle(text: string, limit: number) {
  const chars = graphemes(text)
  const half = Math.ceil(chars.length / 2)
  if (typeof Intl.Segmenter === 'function') {
    const words = new Intl.Segmenter('zh', { granularity: 'word' }).segment(text)
    const boundaries = Array.from(words, (word) => word.index)
      .filter((index) => index > 0 && index <= limit && text.length - index <= limit)
      .sort((a, b) => Math.abs(a - text.length / 2) - Math.abs(b - text.length / 2))
    if (boundaries.length) {
      const index = boundaries[0]
      return [text.slice(0, index), text.slice(index)]
    }
  }
  return [chars.slice(0, half).join(''), chars.slice(half).join('')]
}
