import { describe, expect, it, vi } from 'vitest'

import {
  BrowserLastPlayedStorage,
  LAST_PLAYED_STORAGE_KEY,
  parseLastPlayedRecord,
} from './BrowserLastPlayedStorage'

function createMemoryStorage() {
  const values = new Map<string, string>()
  return {
    getItem: vi.fn((key: string) => values.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      values.set(key, value)
    }),
    removeItem: vi.fn((key: string) => {
      values.delete(key)
    }),
  } as unknown as Storage
}

describe('BrowserLastPlayedStorage', () => {
  it('round-trips the last played file name and clears it', () => {
    const storage = createMemoryStorage()
    const lastPlayed = new BrowserLastPlayedStorage(storage)

    expect(lastPlayed.load()).toBeNull()
    lastPlayed.save('Artist - Song.flac')
    expect(JSON.parse(localStorageValue(storage))).toEqual({
      schemaVersion: 1,
      fileName: 'Artist - Song.flac',
    })
    expect(lastPlayed.load()).toEqual({ fileName: 'Artist - Song.flac' })
    lastPlayed.clear()
    expect(lastPlayed.load()).toBeNull()
  })

  it('ignores malformed, outdated or empty records', () => {
    expect(parseLastPlayedRecord(null)).toBeNull()
    expect(parseLastPlayedRecord('{')).toBeNull()
    expect(parseLastPlayedRecord('[]')).toBeNull()
    expect(parseLastPlayedRecord(JSON.stringify({ schemaVersion: 2, fileName: 'song.mp3' }))).toBeNull()
    expect(parseLastPlayedRecord(JSON.stringify({ schemaVersion: 1, fileName: '' }))).toBeNull()
    expect(parseLastPlayedRecord(JSON.stringify({ schemaVersion: 1 }))).toBeNull()
  })

  it('stays best-effort when storage throws or is unavailable', () => {
    const failing = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
      removeItem: () => {
        throw new Error('denied')
      },
    } as unknown as Storage
    const storage = new BrowserLastPlayedStorage(failing)
    expect(storage.load()).toBeNull()
    expect(() => storage.save('song.mp3')).not.toThrow()
    expect(() => storage.clear()).not.toThrow()

    const unavailable = new BrowserLastPlayedStorage()
    expect(unavailable.load()).toBeNull()
    expect(() => unavailable.save('song.mp3')).not.toThrow()
  })
})

function localStorageValue(storage: Storage): string {
  const value = storage.getItem(LAST_PLAYED_STORAGE_KEY)
  if (value === null) {
    throw new Error('last played record was not saved')
  }
  return value
}
