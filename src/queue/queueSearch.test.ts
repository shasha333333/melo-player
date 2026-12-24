import { describe, expect, it } from 'vitest'

import { matchEntry, toTokens } from './queueSearch'

const yellow = {
  fileName: 'The Beatles - Yellow Submarine.flac',
  title: 'Yellow Submarine',
}

const search = (query: string, entry = yellow) => {
  const hits = matchEntry(entry, toTokens(query))
  return hits === null ? null : [...hits].sort((a, b) => a - b)
}

describe('queueSearch', () => {
  it('按空白拆分关键词并忽略大小写', () => {
    expect(toTokens('  Yellow   SUB ')).toEqual(['yellow', 'sub'])
    expect(toTokens('   ')).toEqual([])
  })

  it('空关键词匹配且不高亮', () => {
    expect(search('')).toEqual([])
  })

  it('连续匹配优先于跳字匹配', () => {
    expect(search('sub')).toEqual([7, 8, 9])
  })

  it('支持跳字匹配', () => {
    expect(search('ylsub')).toEqual([0, 2, 7, 8, 9])
  })

  it('仅命中文件名时匹配但不高亮', () => {
    expect(search('beatles')).toEqual([])
  })

  it('多关键词须全部命中，顺序不限', () => {
    expect(search('submarine beatles')).toEqual([7, 8, 9, 10, 11, 12, 13, 14, 15])
    expect(search('submarine zzz')).toBeNull()
  })

  it('不匹配扩展名', () => {
    expect(search('flac')).toBeNull()
  })

  it('支持中文跨歌名与文件名匹配', () => {
    const entry = { fileName: '周杰伦 - 晴天.flac', title: '晴天' }
    expect(search('周 晴', entry)).toEqual([0])
  })
})