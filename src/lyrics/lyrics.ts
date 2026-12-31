export interface TimedLyricLine {
  readonly timeMs: number
  readonly text: string
}

export type LyricsState =
  | { readonly kind: 'missing' }
  | {
      readonly kind: 'timed'
      readonly rawText: string
      readonly lines: ReadonlyArray<TimedLyricLine>
    }
  | { readonly kind: 'unsynced'; readonly rawText: string }

export const MISSING_LYRICS: LyricsState = { kind: 'missing' }

export interface LyricDisplay {
  readonly activeIndex: number
  readonly activeText: string | null
  readonly previousText: string | null
}

export const EMPTY_LYRIC_DISPLAY: LyricDisplay = {
  activeIndex: -1,
  activeText: null,
  previousText: null,
}

const LRC_TIMESTAMP_SOURCE = String.raw`\[(\d{1,3}):(\d{2})(?:\.(\d{2,3}))?\]`
const LRC_METADATA_TAG_PATTERN =
  /\[(?:ti|ar|al|au|by|offset|re|ve|length|la|id|tool|encoding|language|lyricist|composer|bpm|key):[^\]]*\]/gi
const LINE_BREAK_PATTERN = /\r\n?|\n/

interface OrderedTimedLine extends TimedLyricLine {
  readonly order: number
}

interface ClassifiedLyricLine {
  readonly timestamps: ReadonlyArray<number>
  readonly text: string
}

function timestampsInLine(line: string): number[] {
  const timestamps: number[] = []
  const pattern = new RegExp(LRC_TIMESTAMP_SOURCE, 'g')
  let match: RegExpExecArray | null
  while ((match = pattern.exec(line)) !== null) {
    const minutes = Number.parseInt(match[1], 10)
    const seconds = Number.parseInt(match[2], 10)
    if (seconds >= 60) {
      continue
    }

    const fraction = match[3] === undefined ? 0 : Number.parseInt(match[3].padEnd(3, '0'), 10)
    timestamps.push(minutes * 60_000 + seconds * 1000 + fraction)
  }
  return timestamps
}

function stripTimestamps(line: string): string {
  return line.replace(new RegExp(LRC_TIMESTAMP_SOURCE, 'g'), '').trim()
}

function classifyLyricLine(line: string): ClassifiedLyricLine {
  const withoutMetadata = line.replace(LRC_METADATA_TAG_PATTERN, '')
  return {
    timestamps: timestampsInLine(withoutMetadata),
    text: stripTimestamps(withoutMetadata),
  }
}

export function hasLrcTimestamps(text: string): boolean {
  return new RegExp(LRC_TIMESTAMP_SOURCE).test(text)
}

export type LyricsTextProblem = 'empty' | 'no-readable-content'

/**
 * Decide whether raw text is a valid replacement for lyrics. Plain text is a
 * valid unsynchronized document; blank input, LRC metadata alone, and
 * timestamp tags without any words are not.
 */
export function getLyricsTextProblem(rawText: string): LyricsTextProblem | null {
  if (rawText.trim().length === 0) {
    return 'empty'
  }

  for (const line of rawText.split(LINE_BREAK_PATTERN)) {
    if (classifyLyricLine(line).text.length > 0) {
      return null
    }
  }

  return 'no-readable-content'
}

/**
 * Parse raw lyric text into the session's three-state lyrics model.
 * `[mm:ss.xx]` and `[mm:ss.xxx]` tags may appear anywhere in a line; each
 * timestamp repeats the cleaned line text. Entries are sorted by time and stay
 * in source order for equal times.
 */
export function parseLyrics(rawText: string | undefined, keepBlankLines = false): LyricsState {
  if (rawText === undefined || rawText.trim().length === 0) {
    return { kind: 'missing' }
  }

  const entries: OrderedTimedLine[] = []
  let order = 0
  for (const line of rawText.split(LINE_BREAK_PATTERN)) {
    const { timestamps, text } = classifyLyricLine(line)
    if (timestamps.length === 0 || (!keepBlankLines && text.length === 0)) {
      continue
    }

    for (const timeMs of timestamps) {
      entries.push({ timeMs, text, order })
      order += 1
    }
  }

  if (entries.length === 0) {
    return { kind: 'unsynced', rawText }
  }

  entries.sort((left, right) => left.timeMs - right.timeMs || left.order - right.order)
  return {
    kind: 'timed',
    rawText,
    lines: entries.map(({ timeMs, text }) => ({ timeMs, text })),
  }
}

/**
 * Derive the highlighted line and its previous line solely from the current
 * playback position: the active line is the last entry with `timeMs <= t`.
 */
export function resolveLyricDisplay(lyrics: LyricsState, positionSeconds: number): LyricDisplay {
  if (lyrics.kind !== 'timed') {
    return EMPTY_LYRIC_DISPLAY
  }

  const positionSecondsValue = Number.isFinite(positionSeconds) ? Math.max(0, positionSeconds) : 0
  // Upper bound keeps the last of simultaneous entries, including after a backward seek.
  let start = 0
  let end = lyrics.lines.length
  while (start < end) {
    const middle = start + Math.floor((end - start) / 2)
    if (lyrics.lines[middle].timeMs / 1000 <= positionSecondsValue) start = middle + 1
    else end = middle
  }
  const activeIndex = start - 1

  if (activeIndex < 0) {
    return EMPTY_LYRIC_DISPLAY
  }

  const activeLine = lyrics.lines[activeIndex]
  const previousLine = activeIndex > 0 ? lyrics.lines[activeIndex - 1] : undefined
  return {
    activeIndex,
    activeText: activeLine.text,
    previousText: previousLine?.text ?? null,
  }
}
