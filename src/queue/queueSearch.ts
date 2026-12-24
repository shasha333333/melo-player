import type { SongQueueEntry } from './songQueue'

function matchToken(text: string, token: string): number[] | null {
  const start = text.indexOf(token) // 连续匹配优先，高亮更自然
  if (start !== -1) {
    return Array.from({ length: token.length }, (_, i) => start + i)
  }

  const hits: number[] = []
  let from = 0
  for (const char of token) {
    const at = text.indexOf(char, from)
    if (at === -1) {
      return null
    }
    hits.push(at)
    from = at + char.length
  }
  return hits
}

export function toTokens(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(Boolean)
}

/** 不匹配返回 null；匹配返回标题中要高亮的下标 */
export function matchEntry(entry: SongQueueEntry, tokens: string[]): Set<number> | null {
  const title = entry.title.toLowerCase()
  const stem = entry.fileName.replace(/\.[^.]+$/, '').toLowerCase()
  const highlights = new Set<number>()
  for (const token of tokens) {
    const inTitle = matchToken(title, token)
    if (inTitle) {
      inTitle.forEach((i) => highlights.add(i))
    } else if (!matchToken(stem, token)) {
      return null
    }
  }
  return highlights
}