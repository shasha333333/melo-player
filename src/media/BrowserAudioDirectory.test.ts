import { afterEach, describe, expect, it, vi } from 'vitest'

import type { LyricsFileReader } from '../session/ports'
import { BrowserAudioDirectory } from './BrowserAudioDirectory'

const lyricsFileReader: LyricsFileReader = {
  read: vi.fn(async () => ({ ok: false as const, reason: 'unreadable' as const })),
}

describe('BrowserAudioDirectory.listAudioFiles', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('lists only top-level supported audio files in natural file-name order', async () => {
    const files = [
      new File(['audio'], 'track 10.mp3'),
      new File(['audio'], 'notes.lrc'),
      new File(['audio'], 'track 2.mp3'),
      new File(['audio'], 'Alpha.FLAC'),
      new File(['audio'], 'Untitled.opus'),
    ]
    const nestedValues = vi.fn()
    const entries = [
      ...files.map((file) => ({
        kind: 'file' as const,
        name: file.name,
        getFile: async () => file,
      })),
      { kind: 'directory' as const, name: 'Nested', values: nestedValues },
    ]
    const handle = {
      kind: 'directory' as const,
      name: 'Test Music',
      queryPermission: async () => 'granted' as const,
      requestPermission: async () => 'granted' as const,
      async *values() {
        for (const entry of entries) {
          yield entry
        }
      },
    }
    vi.stubGlobal('window', {
      isSecureContext: true,
      showDirectoryPicker: async () => handle,
    })

    const directory = new BrowserAudioDirectory(lyricsFileReader)
    expect((await directory.chooseDirectory()).kind).toBe('ready')

    const listing = await directory.listAudioFiles()
    expect(listing.ok).toBe(true)
    if (listing.ok) {
      expect(listing.files.map((file) => file.name)).toEqual([
        'Alpha.FLAC',
        'track 2.mp3',
        'track 10.mp3',
        'Untitled.opus',
      ])
    }
    expect(nestedValues).not.toHaveBeenCalled()
  })

  it('reports an unavailable listing without a directory or after permission is lost', async () => {
    expect(await new BrowserAudioDirectory(lyricsFileReader).listAudioFiles()).toEqual({
      ok: false,
    })

    let permission: PermissionState = 'granted'
    const handle = {
      kind: 'directory' as const,
      name: 'Test Music',
      queryPermission: async () => permission,
      requestPermission: async () => 'granted' as const,
      async *values() {},
    }
    vi.stubGlobal('window', {
      isSecureContext: true,
      showDirectoryPicker: async () => handle,
    })
    const directory = new BrowserAudioDirectory(lyricsFileReader)
    await directory.chooseDirectory()

    permission = 'prompt'
    expect(await directory.listAudioFiles()).toEqual({ ok: false })
  })
})

describe('BrowserAudioDirectory.getAudioFile', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('finds a remembered audio file and distinguishes missing files or unavailable permission', async () => {
    const audioFile = new File(['audio'], 'Artist - Song.mp3')
    let permission: PermissionState = 'granted'
    const handle = {
      kind: 'directory' as const,
      name: 'Test Music',
      queryPermission: async () => permission,
      requestPermission: async () => 'granted' as const,
      getFileHandle: async (name: string) => {
        if (name === audioFile.name) {
          return { getFile: async () => audioFile }
        }
        throw new DOMException('The file does not exist.', 'NotFoundError')
      },
    }
    vi.stubGlobal('window', {
      isSecureContext: true,
      showDirectoryPicker: async () => handle,
    })
    const directory = new BrowserAudioDirectory(lyricsFileReader)
    expect(await directory.getAudioFile(audioFile.name)).toEqual({ kind: 'unavailable' })
    await directory.chooseDirectory()

    const found = await directory.getAudioFile(audioFile.name)
    expect(found.kind).toBe('found')
    if (found.kind === 'found') {
      expect(found.file.name).toBe(audioFile.name)
    }
    expect(await directory.getAudioFile('missing.mp3')).toEqual({ kind: 'missing' })
    expect(await directory.getAudioFile('notes.txt')).toEqual({ kind: 'missing' })

    permission = 'prompt'
    expect(await directory.getAudioFile(audioFile.name)).toEqual({ kind: 'unavailable' })
  })
})
