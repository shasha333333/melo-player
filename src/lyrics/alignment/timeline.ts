import { readLine } from '../inlineStamps'
import type { AlignmentSource, LineWindow, Span } from './contracts'

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
const sung = /[\p{L}\p{N}]/u
const credit = /^(?:作[词詞曲]|[词詞曲]|编曲|編曲|制作人|製作人|演唱|歌手|混音|母带|母帶|和声|和聲|lyrics by|composed by|produced by)\s*[:：/／-]/i

export function planLines({ lyrics, durationMs, offsetMs }: AlignmentSource) {
  const windows: LineWindow[] = []
  const lines = lyrics.lines.filter((line, i, all) => line.timeMs !== all[i - 1]?.timeMs)
  for (const [i, raw] of lines.entries()) {
    const until = lines[i + 1]?.timeMs ?? durationMs
    const { line: { text, timeMs }, stamps } = readLine(raw, until)
    const start = Math.max(0, timeMs + offsetMs)
    const end = Math.min(durationMs, lines[i + 1] ? until + offsetMs : durationMs)
    if (stamps.length || credit.test(text) || !sung.test(text) || text.length > 512 ||
      end - start < 200 || end - start > 15000) continue
    windows.push({ timeMs, text, start, end, shift: start - timeMs - offsetMs })
  }
  return { windows, skipped: lines.length - windows.length }
}

// Validate cached and live data identically. Offsets always refer to the untouched UTF-16 string.
export function validate(line: LineWindow, input: unknown, reject?: (reason: string) => void): readonly Span[] | undefined {
  if (!Array.isArray(input) || !input.length || input.length > line.text.length) {
    reject?.('invalid_count')
    return
  }
  const boundaries = new Set(Array.from(segmenter.segment(line.text), s => s.index))
  boundaries.add(line.text.length)
  let index = 0
  let time = 0
  const spans: Span[] = []
  for (const item of input) {
    if (!item || typeof item !== 'object') {
      reject?.('invalid_span')
      return
    }
    const { from, to, startMs, endMs } = item
    const reason = ![from, to, startMs, endMs].every(Number.isSafeInteger) ? 'invalid_number'
      : !boundaries.has(from) || !boundaries.has(to) ? 'grapheme_boundary'
      : from < index || to <= from ? 'text_range'
      : startMs < time ? 'overlap'
      : endMs <= startMs ? 'invalid_duration'
      : endMs > line.end - line.start ? 'past_end'
      : sung.test(line.text.slice(index, from)) || !sung.test(line.text.slice(from, to)) ? 'word_mismatch' : ''
    if (reason) {
      reject?.(reason + ' unit=' + (spans.length + 1))
      return
    }
    spans.push({ from, to, startMs, endMs, ...(item.estimated === true ? { estimated: true } : {}) })
    index = to
    time = endMs
  }
  if (!sung.test(line.text.slice(index))) return spans
  reject?.('incomplete')
}

export function rangeTiming(parts: string[], spans: readonly Span[]) {
  const starts = new Float32Array(parts.length).fill(NaN)
  const widths = new Float32Array(parts.length)
  let offset = 0
  for (const [i, part] of parts.entries()) {
    const end = offset + part.length
    const matching = spans.filter(s => s.from < end && s.to > offset)
    if (matching.length) {
      const first = matching[0]
      const last = matching[matching.length - 1]
      starts[i] = first.startMs / 1000
      widths[i] = (last.endMs - first.startMs) / 1000
    }
    offset = end
  }
  return { starts, widths }
}
