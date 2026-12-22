import { describe, expect, it } from 'vitest'

import {
  createDirectorySongQueue,
  isSupportedAudioFileName,
  nextQueueIndexAfterEnd,
  parseSongTitle,
  sortAudioFilesNaturally,
} from './songQueue'

describe('parseSongTitle', () => {
  it('takes the song name after the first spaced artist separator', () => {
    expect(parseSongTitle('Avril Lavigne - Complicated.flac')).toBe('Complicated')
    expect(parseSongTitle('Artist - Love - Hate.flac')).toBe('Love - Hate')
    expect(parseSongTitle('Twenty-One Pilots - Stressed Out.flac')).toBe('Stressed Out')
    expect(parseSongTitle('Artist-Title.flac')).toBe('Artist-Title')
  })

  it('accepts the supported dashes and strips only the last extension', () => {
    expect(parseSongTitle('Artist – En Dash.mp3')).toBe('En Dash')
    expect(parseSongTitle('Artist — Em Dash.mp3')).toBe('Em Dash')
    expect(parseSongTitle('Artist − Minus.mp3')).toBe('Minus')
    expect(parseSongTitle('Artist － Fullwidth.mp3')).toBe('Fullwidth')
    expect(parseSongTitle('Artist - Track.v2.flac')).toBe('Track.v2')
  })

  it('falls back to the trimmed stem when the rule does not match or the title is empty', () => {
    expect(parseSongTitle('  Plain Song Name.mp3  ')).toBe('Plain Song Name')
    expect(parseSongTitle('Artist - .flac')).toBe('Artist -')
    expect(parseSongTitle('.mp3')).toBe('.mp3')
  })
})

describe('queue play mode strategy', () => {
  it('advances sequential queues to the next entry and stops at the last entry', () => {
    expect(nextQueueIndexAfterEnd('sequential', 0, 3)).toBe(1)
    expect(nextQueueIndexAfterEnd('sequential', 1, 3)).toBe(2)
    expect(nextQueueIndexAfterEnd('sequential', 2, 3)).toBeNull()
    expect(nextQueueIndexAfterEnd('sequential', -1, 3)).toBeNull()
    expect(nextQueueIndexAfterEnd('shuffle', 0, 3)).toBeNull()
    expect(nextQueueIndexAfterEnd('repeat-one', 0, 3)).toBeNull()
  })
})

describe('directory audio queue', () => {
  it('accepts only the supported audio extensions, ignoring case', () => {
    expect(isSupportedAudioFileName('song.mp3')).toBe(true)
    expect(isSupportedAudioFileName('song.FLAC')).toBe(true)
    expect(isSupportedAudioFileName('song.m4a')).toBe(true)
    expect(isSupportedAudioFileName('song.opus')).toBe(true)
    expect(isSupportedAudioFileName('song.lrc')).toBe(false)
    expect(isSupportedAudioFileName('cover.jpg')).toBe(false)
    expect(isSupportedAudioFileName('song')).toBe(false)
  })

  it('sorts audio files naturally by file name', () => {
    const files = ['track 10.mp3', 'track 2.mp3', 'alpha.flac', 'track 1.mp3'].map(
      (name) => new File(['synthetic'], name),
    )

    expect(sortAudioFilesNaturally(files).map((file) => file.name)).toEqual([
      'alpha.flac',
      'track 1.mp3',
      'track 2.mp3',
      'track 10.mp3',
    ])
  })

  it('builds a directory queue with parsed song names and the selected index', () => {
    expect(
      createDirectorySongQueue(['Avril Lavigne - Complicated.flac', '02 track.mp3'], 1),
    ).toEqual({
      entries: [
        { fileName: 'Avril Lavigne - Complicated.flac', title: 'Complicated' },
        { fileName: '02 track.mp3', title: '02 track' },
      ],
      currentIndex: 1,
      loadingIndex: null,
      origin: 'directory',
      notice: null,
      mode: 'sequential',
    })
  })
})
