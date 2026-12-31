import { describe, expect, it, vi } from 'vitest'

import { searchCover } from '../media/searchCover'
import { ObsRecordingFlow } from '../recording/obsRecordingFlow'
import {
  MeloPlayerSession,
  type MeloPlayerSessionPorts,
  type MeloPlayerSessionState,
} from './MeloPlayerSession'
import type {
  AudioEngine,
  AudioEngineEvent,
  AudioDirectoryLister,
  AudioTagSnapshot,
  AppearanceStorage,
  AppearanceStorageSnapshot,
  CoverAnalysis,
  CoverAnalyzer,
  CoverArtwork,
  CoverFileReadResult,
  CoverFileReader,
  CoverMemory,
  EmbeddedLyrics,
  InspectedAudio,
  LyricsFileReadResult,
  LyricsFileReader,
  LyricsSidecarStorage,
  MediaInspector,
  ReducedMotionPreference,
} from './ports'

const DEFAULT_DURATION_SECONDS = 3.5

function createAudioFile(name = 'synthetic-dawn.mp3'): File {
  return new File(['synthetic test bytes'], name, { type: 'audio/mpeg' })
}

function createInspectorReturning(result: Promise<InspectedAudio>): MediaInspector {
  return { inspect: vi.fn(() => result) }
}

function createInspectedAudio(
  overrides: Partial<AudioTagSnapshot> = {},
  cover?: CoverArtwork,
  lyrics?: EmbeddedLyrics,
): InspectedAudio {
  return {
    tags: {
      title: 'Synthetic Dawn',
      artist: 'Test Artist',
      album: 'Synthetic Album',
      year: '2026',
      ...overrides,
    },
    ...(cover === undefined ? {} : { cover }),
    ...(lyrics === undefined ? {} : { lyrics }),
  }
}

function createFakeCoverAnalyzer(result: CoverAnalysis | Error) {
  const analyze = vi.fn<CoverAnalyzer['analyze']>(async () => {
    if (result instanceof Error) {
      throw result
    }
    return result
  })

  return {
    coverAnalyzer: { analyze } satisfies CoverAnalyzer,
    analyze,
  }
}

function createDefaultCoverAnalyzer(): CoverAnalyzer {
  return createFakeCoverAnalyzer({
    averageRgb: { r: 138, g: 138, b: 138 },
    luminance: 0.541,
  }).coverAnalyzer
}

function createFakeReducedMotionPreference(initial = false) {
  let reduced = initial
  const listeners = new Set<() => void>()
  const preference: ReducedMotionPreference = {
    prefersReducedMotion: vi.fn(() => reduced),
    subscribe: vi.fn((listener: () => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    }),
  }

  return {
    preference,
    setReducedMotion(value: boolean) {
      reduced = value
      for (const listener of [...listeners]) {
        listener()
      }
    },
  }
}

function createDefaultReducedMotionPreference(): ReducedMotionPreference {
  return {
    prefersReducedMotion: () => false,
    subscribe: () => () => {},
  }
}

function createInertLyricsFileReader(): LyricsFileReader {
  return {
    read: vi.fn<LyricsFileReader['read']>(async () => ({ ok: false, reason: 'unreadable' })),
  }
}

function createLyricsFileReaderReturning(result: LyricsFileReadResult): LyricsFileReader {
  return {
    read: vi.fn<LyricsFileReader['read']>(async () => result),
  }
}

function createFakeAudioEngine(options: { durationSeconds?: number } = {}) {
  let currentTime = 0
  let ended = false
  let energy = 0
  const durationSeconds = options.durationSeconds ?? DEFAULT_DURATION_SECONDS
  const listeners = new Set<(event: AudioEngineEvent) => void>()

  const audioEngine: AudioEngine = {
    load: vi.fn(async () => {
      currentTime = 0
      ended = false
      return { durationSeconds }
    }),
    unload: vi.fn(),
    play: vi.fn(async () => {
      ended = false
    }),
    pause: vi.fn(() => {}),
    restart: vi.fn(() => {
      currentTime = 0
      ended = false
    }),
    seek: vi.fn((seconds: number) => {
      currentTime = seconds
      ended = seconds >= durationSeconds
    }),
    getCurrentTime: vi.fn(() => currentTime),
    isEnded: vi.fn(() => ended),
    getEnergy: vi.fn(() => energy),
    subscribe: vi.fn((listener: (event: AudioEngineEvent) => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    }),
  }

  return {
    audioEngine,
    durationSeconds,
    setCurrentTime(seconds: number) {
      currentTime = seconds
    },
    setEnded(value: boolean) {
      ended = value
    },
    setEnergy(value: number) {
      energy = value
    },
    emit(event: AudioEngineEvent) {
      if (event.type === 'ended') {
        ended = true
      }
      for (const listener of [...listeners]) {
        listener(event)
      }
    },
  }
}

function createSession(overrides: Partial<MeloPlayerSessionPorts> = {}): MeloPlayerSession {
  return new MeloPlayerSession({
    mediaInspector: createInspectorReturning(Promise.resolve(createInspectedAudio())),
    audioEngine: createFakeAudioEngine().audioEngine,
    coverAnalyzer: createDefaultCoverAnalyzer(),
    reducedMotion: createDefaultReducedMotionPreference(),
    lyricsFileReader: createInertLyricsFileReader(),
    ...overrides,
  })
}

describe('automatic cover import', () => {
  it('exhausts album results before song search and remembers only the working URL', async () => {
    const fetchImage = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({
        results: ['bad', 'bad', 'broken'].map(id => ({
          artworkUrl100: `https://is1.mzstatic.com/${id}/100x100bb.jpg`,
        })),
      }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response('bad signature'))
      .mockResolvedValueOnce(Response.json({
        results: [{ artworkUrl100: 'https://is1.mzstatic.com/a/100x100bb.jpg' }],
      }))
      .mockResolvedValueOnce(new Response(new Uint8Array([255, 216, 255])))
    try {
      const write = vi.fn<CoverMemory['write']>().mockResolvedValue(undefined)
      const file = createAudioFile()
      const session = createSession({
        mediaInspector: createInspectorReturning(Promise.resolve(createInspectedAudio({}, {
          data: new Uint8Array([1]),
        }))),
        searchCover,
        coverMemory: { load: async () => write.mock.calls[0]?.[1] ?? null, write },
      })
      await session.selectAudioFile(file)
      await vi.waitFor(() => expect(session.getSnapshot().song?.coverStorage).toBe('saved'))
      expect(new URL(String(fetchImage.mock.calls[0][0])).searchParams.get('term'))
        .toBe('Synthetic Album Test Artist')
      expect(fetchImage.mock.calls.map(([url]) => String(url))).toEqual([
        expect.stringContaining('entity=album'),
        'https://is1.mzstatic.com/bad/1200x1200bb.jpg',
        'https://is1.mzstatic.com/broken/1200x1200bb.jpg',
        expect.stringContaining('term=Synthetic+Dawn+Test+Artist&entity=song'),
        'https://is1.mzstatic.com/a/1200x1200bb.jpg',
      ])
      const url = 'https://is1.mzstatic.com/a/1200x1200bb.jpg'
      expect(session.getSnapshot().song?.coverLink).toBe(url)
      expect(write).toHaveBeenCalledWith(file, url)
      fetchImage.mockResolvedValueOnce(new Response(new Uint8Array([255, 216, 255, 1])))
      await session.selectAudioFile(file)
      await vi.waitFor(() => expect(session.getSnapshot().song?.cover?.data.length).toBe(4))
      expect(fetchImage).toHaveBeenCalledTimes(6)
      expect(fetchImage.mock.calls[5][0]).toBe(url)
      expect(write).toHaveBeenCalledTimes(1)
    } finally {
      fetchImage.mockRestore()
    }
  })

  it('cancels pending searches on song changes and manual replacement', async () => {
    const signals: AbortSignal[] = []
    const manual = { data: new Uint8Array([1]) }
    const session = createSession({
      searchCover: async function* (_, signal) {
        signals.push(signal)
        await new Promise(resolve => signal.addEventListener('abort', resolve))
        yield { url: 'https://example.com/stale.jpg', cover: manual }
      },
      coverFileReader: { read: async () => ({ ok: true, cover: manual }) },
    })
    await session.selectAudioFile(createAudioFile())
    await session.selectAudioFile(createAudioFile('next.mp3'))
    expect(signals[0].aborted).toBe(true)
    await session.replaceCover(new File(['image'], 'manual.png'))
    expect(signals[1].aborted).toBe(true)
    expect(session.getSnapshot().song?.cover).toBe(manual)
  })
})

function createMemoryAppearanceStorage(initial: unknown | null = null) {
  let snapshot: unknown | null = initial
  let writable = true
  const storage: AppearanceStorage = {
    load: vi.fn(() => {
      return snapshot === null
        ? { ok: true as const, snapshot: null }
        : { ok: true as const, snapshot }
    }),
    save: vi.fn((next: AppearanceStorageSnapshot) => {
      if (!writable) {
        return { ok: false as const, reason: 'unwritable' as const }
      }
      snapshot = next
      return { ok: true as const }
    }),
  }
  return {
    storage,
    setWritable(value: boolean) {
      writable = value
    },
  }
}

describe('MeloPlayerSession', () => {
  it('starts on the start screen with no loading, error or song', () => {
    const session = createSession({
      mediaInspector: createInspectorReturning(new Promise(() => {})),
    })

    expect(session.getSnapshot()).toEqual({
      screen: 'start',
      loadingFileName: null,
      errorMessage: null,
      song: null,
      queue: {
        entries: [],
        currentIndex: -1,
        loadingIndex: null,
        origin: 'single',
        notice: null,
        mode: 'sequential',
      },
      theme: {
        strategy: 'follow-cover',
        polarity: 'light-paper',
        tokens: LIGHT_PAPER_PALETTE,
      },
      motion: DEFAULT_MOTION_SETTINGS_LITERAL,
      presets: [
        {
          id: 'builtin-default',
          name: '内置默认',
          builtIn: true,
          theme: { strategy: 'follow-cover' },
          layout: DEFAULT_LAYOUT_LITERAL,
          motion: DEFAULT_MOTION_SETTINGS_LITERAL,
        },
      ],
      workingAppearance: {
        theme: { strategy: 'follow-cover' },
        layout: DEFAULT_LAYOUT_LITERAL,
        motion: DEFAULT_MOTION_SETTINGS_LITERAL,
      },
      associatedPresetId: 'builtin-default',
      presetNotice: null,
      presetError: null,
      energy: 0,
      motionFrame: INITIAL_MOTION_FRAME_LITERAL,
      layout: DEFAULT_LAYOUT_LITERAL,
      reducedMotion: false,
      ghostLineFrame: { visible: false, points: [] },
      lyrics: { kind: 'missing' },
      lyricDisplay: { activeIndex: -1, activeText: null, previousText: null },
      lyricsError: null,
      coverError: null,
    })
  })

  it('shows loading while inspecting the chosen audio then enters the paused poster stage with tag info', async () => {
    let resolveInspection!: (value: InspectedAudio) => void
    const inspection = new Promise<InspectedAudio>((resolve) => {
      resolveInspection = resolve
    })
    const mediaInspector = createInspectorReturning(inspection)
    const audio = createFakeAudioEngine()
    const session = new MeloPlayerSession({
      mediaInspector,
      audioEngine: audio.audioEngine,
      coverAnalyzer: createDefaultCoverAnalyzer(),
      reducedMotion: createDefaultReducedMotionPreference(),
      lyricsFileReader: createInertLyricsFileReader(),
    })
    const snapshots: MeloPlayerSessionState[] = []
    const unsubscribe = session.subscribe(() => snapshots.push(session.getSnapshot()))
    const file = createAudioFile()

    const pending = session.selectAudioFile(file)

    expect(mediaInspector.inspect).toHaveBeenCalledWith(file)
    expect(session.getSnapshot()).toMatchObject({
      screen: 'start',
      loadingFileName: 'synthetic-dawn.mp3',
      errorMessage: null,
      song: null,
      queue: {
        entries: [],
        currentIndex: -1,
        loadingIndex: null,
        origin: 'single',
        notice: null,
        mode: 'sequential',
      },
    })

    resolveInspection(createInspectedAudio())
    await pending
    unsubscribe()

    expect(audio.audioEngine.load).toHaveBeenCalledWith(file)
    expect(session.getSnapshot()).toMatchObject({
      screen: 'poster',
      loadingFileName: null,
      errorMessage: null,
      theme: { strategy: 'follow-cover', polarity: 'light-paper' },
    })
    expect(session.getSnapshot().queue).toEqual({
      entries: [{ fileName: 'synthetic-dawn.mp3', title: 'synthetic-dawn' }],
      currentIndex: 0,
      loadingIndex: null,
      origin: 'single',
      notice: null,
      mode: 'sequential',
    })
    expect(session.getSnapshot().song).toEqual({
      fileName: 'synthetic-dawn.mp3',
      trackInfo: {
        title: 'Synthetic Dawn',
        artist: 'Test Artist',
        album: 'Synthetic Album',
        year: '2026',
      },
      poster: {
        title: 'Synthetic Dawn',
        artist: 'Test Artist',
        year: '2026',
        subtitle: 'Synthetic Album',
      },
      playback: {
        status: 'ready',
        positionSeconds: 0,
        durationSeconds: audio.durationSeconds,
      },
      cover: null,
      coverAnalysis: null,
      coverLink: null,
      coverColorUnavailable: false,
    })
    expect(snapshots.length).toBeGreaterThanOrEqual(2)
  })

  it('falls back to the filename without its extension when the title tag is missing or blank', async () => {
    const session = createSession({
      mediaInspector: createInspectorReturning(
        Promise.resolve(
          createInspectedAudio({
            title: '   ',
            artist: '  ',
            album: '',
            year: undefined,
          }),
        ),
      ),
    })

    await session.selectAudioFile(createAudioFile('late.night.take.flac'))

    expect(session.getSnapshot()).toMatchObject({
      screen: 'poster',
      song: {
        fileName: 'late.night.take.flac',
        trackInfo: { title: 'late.night.take' },
        poster: { title: 'late.night.take' },
      },
    })
    expect(session.getSnapshot().song?.poster).not.toHaveProperty('artist')
    expect(session.getSnapshot().song?.poster).not.toHaveProperty('year')
    expect(session.getSnapshot().song?.poster).not.toHaveProperty('subtitle')
    expect(session.getSnapshot().song?.poster).not.toHaveProperty('serial')
  })

  it('renders only the song identity fields that are actually present', async () => {
    const session = createSession({
      mediaInspector: createInspectorReturning(
        Promise.resolve(
          createInspectedAudio({
            title: '  Only Year  ',
            artist: undefined,
            album: undefined,
            year: ' 1999 ',
          }),
        ),
      ),
    })

    await session.selectAudioFile(createAudioFile('only-year.mp3'))

    expect(session.getSnapshot().song).toMatchObject({
      trackInfo: { title: 'Only Year', year: '1999' },
      poster: { title: 'Only Year', year: '1999' },
    })
    expect(session.getSnapshot().song?.poster).not.toHaveProperty('artist')
    expect(session.getSnapshot().song?.poster).not.toHaveProperty('subtitle')
  })

  it('reports a readable error on the start screen when inspection fails and lets the user retry', async () => {
    const mediaInspector: MediaInspector = {
      inspect: vi
        .fn()
        .mockRejectedValueOnce(new Error('unsupported audio container'))
        .mockResolvedValueOnce(createInspectedAudio()),
    }
    const audio = createFakeAudioEngine()
    const session = new MeloPlayerSession({
      mediaInspector,
      audioEngine: audio.audioEngine,
      coverAnalyzer: createDefaultCoverAnalyzer(),
      reducedMotion: createDefaultReducedMotionPreference(),
      lyricsFileReader: createInertLyricsFileReader(),
    })

    await session.selectAudioFile(createAudioFile('broken.mp3'))

    expect(session.getSnapshot()).toMatchObject({
      screen: 'start',
      loadingFileName: null,
      song: null,
    })
    expect(session.getSnapshot().errorMessage).toContain('broken.mp3')
    expect(session.getSnapshot().errorMessage).not.toContain('unsupported audio container')
    expect(audio.audioEngine.load).not.toHaveBeenCalled()

    await session.selectAudioFile(createAudioFile('synthetic-dawn.mp3'))

    expect(session.getSnapshot()).toMatchObject({
      screen: 'poster',
      errorMessage: null,
      song: { poster: { title: 'Synthetic Dawn' } },
    })
  })

  it('reports an error on the start screen when the browser audio engine cannot load the file', async () => {
    const audio = createFakeAudioEngine()
    vi.mocked(audio.audioEngine.load).mockRejectedValueOnce(new Error('unsupported audio'))
    const session = new MeloPlayerSession({
      mediaInspector: createInspectorReturning(Promise.resolve(createInspectedAudio())),
      audioEngine: audio.audioEngine,
      coverAnalyzer: createDefaultCoverAnalyzer(),
      reducedMotion: createDefaultReducedMotionPreference(),
      lyricsFileReader: createInertLyricsFileReader(),
    })

    await session.selectAudioFile(createAudioFile('unplayable.mp3'))

    expect(session.getSnapshot()).toMatchObject({
      screen: 'start',
      loadingFileName: null,
      song: null,
    })
    expect(session.getSnapshot().errorMessage).toContain('unplayable.mp3')
  })

  it('keeps the most recently selected song when an earlier inspection finishes late', async () => {
    let resolveFirst!: (value: InspectedAudio) => void
    const firstInspection = new Promise<InspectedAudio>((resolve) => {
      resolveFirst = resolve
    })
    const secondInspection = Promise.resolve(createInspectedAudio({ title: 'Second Song' }))
    const inspect = vi
      .fn<MediaInspector['inspect']>()
      .mockReturnValueOnce(firstInspection)
      .mockReturnValueOnce(secondInspection)
    const audio = createFakeAudioEngine()
    const session = new MeloPlayerSession({
      mediaInspector: { inspect },
      audioEngine: audio.audioEngine,
      coverAnalyzer: createDefaultCoverAnalyzer(),
      reducedMotion: createDefaultReducedMotionPreference(),
      lyricsFileReader: createInertLyricsFileReader(),
    })

    const firstSelection = session.selectAudioFile(createAudioFile('first.mp3'))
    await session.selectAudioFile(createAudioFile('second.mp3'))
    resolveFirst(createInspectedAudio({ title: 'First Song' }))
    await firstSelection

    expect(session.getSnapshot()).toMatchObject({
      screen: 'poster',
      errorMessage: null,
      song: { fileName: 'second.mp3', poster: { title: 'Second Song' } },
    })
  })

  it('starts playing the loaded audio and samples elapsed position from the engine clock', async () => {
    const audio = createFakeAudioEngine()
    const session = createSession({ audioEngine: audio.audioEngine })
    await session.selectAudioFile(createAudioFile())

    await session.play()

    expect(audio.audioEngine.play).toHaveBeenCalledTimes(1)
    expect(audio.audioEngine.restart).not.toHaveBeenCalled()
    expect(session.getSnapshot().song?.playback).toEqual({
      status: 'playing',
      positionSeconds: 0,
      durationSeconds: audio.durationSeconds,
    })

    audio.setCurrentTime(1.75)
    session.samplePlaybackClock()

    expect(session.getSnapshot().song?.playback).toEqual({
      status: 'playing',
      positionSeconds: 1.75,
      durationSeconds: audio.durationSeconds,
    })
  })

  it('pauses at the sampled position, ignores clock samples while paused, and resumes without restarting', async () => {
    const audio = createFakeAudioEngine()
    const session = createSession({ audioEngine: audio.audioEngine })
    await session.selectAudioFile(createAudioFile())
    await session.play()
    audio.setCurrentTime(1.5)

    session.pause()

    expect(audio.audioEngine.pause).toHaveBeenCalledTimes(1)
    expect(session.getSnapshot().song?.playback).toEqual({
      status: 'paused',
      positionSeconds: 1.5,
      durationSeconds: audio.durationSeconds,
    })

    audio.setCurrentTime(2.7)
    session.samplePlaybackClock()
    expect(session.getSnapshot().song?.playback.positionSeconds).toBe(1.5)

    audio.setCurrentTime(1.5)
    await session.play()

    expect(audio.audioEngine.restart).not.toHaveBeenCalled()
    expect(audio.audioEngine.play).toHaveBeenCalledTimes(2)
    expect(session.getSnapshot().song?.playback.status).toBe('playing')

    audio.setCurrentTime(2.25)
    session.samplePlaybackClock()
    expect(session.getSnapshot().song?.playback.positionSeconds).toBe(2.25)
  })

  it('stops at the total duration when the audio ends, does not loop, and restarts from zero on replay', async () => {
    const audio = createFakeAudioEngine()
    const session = createSession({ audioEngine: audio.audioEngine })
    await session.selectAudioFile(createAudioFile())
    await session.play()
    audio.setCurrentTime(audio.durationSeconds)

    audio.emit({ type: 'ended' })

    expect(session.getSnapshot().song?.playback).toEqual({
      status: 'ended',
      positionSeconds: audio.durationSeconds,
      durationSeconds: audio.durationSeconds,
    })
    expect(audio.audioEngine.play).toHaveBeenCalledTimes(1)

    audio.setCurrentTime(999)
    session.samplePlaybackClock()
    expect(session.getSnapshot().song?.playback).toMatchObject({
      status: 'ended',
      positionSeconds: audio.durationSeconds,
    })

    await session.play()

    expect(audio.audioEngine.restart).toHaveBeenCalledTimes(1)
    expect(audio.audioEngine.play).toHaveBeenCalledTimes(2)
    expect(session.getSnapshot().song?.playback).toMatchObject({
      status: 'playing',
      positionSeconds: 0,
      durationSeconds: audio.durationSeconds,
    })
  })

  it('restarts from zero when replay is requested before playback has ended', async () => {
    const audio = createFakeAudioEngine()
    const session = createSession({ audioEngine: audio.audioEngine })
    await session.selectAudioFile(createAudioFile())

    await session.replay()
    expect(audio.audioEngine.restart).toHaveBeenCalledTimes(1)
    expect(session.getSnapshot().song?.playback).toMatchObject({
      status: 'playing',
      positionSeconds: 0,
    })

    audio.setCurrentTime(2)
    session.samplePlaybackClock()
    await session.replay()
    expect(audio.audioEngine.restart).toHaveBeenCalledTimes(2)
    expect(audio.audioEngine.play).toHaveBeenCalledTimes(2)
    expect(session.getSnapshot().song?.playback).toMatchObject({
      status: 'playing',
      positionSeconds: 0,
    })

    audio.setCurrentTime(1.5)
    session.pause()
    await session.replay()
    expect(audio.audioEngine.restart).toHaveBeenCalledTimes(3)
    expect(audio.audioEngine.play).toHaveBeenCalledTimes(3)
    expect(session.getSnapshot().song?.playback).toMatchObject({
      status: 'playing',
      positionSeconds: 0,
    })
  })

  it('clamps sampled elapsed time to the total duration', async () => {
    const audio = createFakeAudioEngine()
    const session = createSession({ audioEngine: audio.audioEngine })
    await session.selectAudioFile(createAudioFile())
    await session.play()
    audio.setCurrentTime(500)

    session.samplePlaybackClock()

    expect(session.getSnapshot().song?.playback.positionSeconds).toBe(audio.durationSeconds)
  })

  it('reports a visible playback error when the browser rejects play and clears it on a successful retry', async () => {
    const audio = createFakeAudioEngine()
    vi.mocked(audio.audioEngine.play).mockRejectedValueOnce(new Error('NotAllowedError'))
    const session = createSession({ audioEngine: audio.audioEngine })
    await session.selectAudioFile(createAudioFile())

    await session.play()

    expect(session.getSnapshot().song?.playback.status).toBe('error')
    expect(session.getSnapshot().errorMessage).toContain('synthetic-dawn.mp3')
    expect(session.getSnapshot().song?.playback.status).not.toBe('playing')

    await session.play()

    expect(session.getSnapshot().song?.playback.status).toBe('playing')
    expect(session.getSnapshot().errorMessage).toBeNull()
  })

  it('stops pretending to play and shows an error when the audio engine reports an error mid-playback', async () => {
    const audio = createFakeAudioEngine()
    const session = createSession({ audioEngine: audio.audioEngine })
    await session.selectAudioFile(createAudioFile())
    await session.play()
    audio.setCurrentTime(1.25)

    audio.emit({ type: 'error' })

    expect(audio.audioEngine.pause).toHaveBeenCalled()
    expect(session.getSnapshot().song?.playback).toMatchObject({
      status: 'error',
      positionSeconds: 1.25,
    })
    expect(session.getSnapshot().errorMessage).toContain('synthetic-dawn.mp3')
  })

  it('settles into the ended state when pause is requested after the audio already reached its end', async () => {
    const audio = createFakeAudioEngine()
    const session = createSession({ audioEngine: audio.audioEngine })
    await session.selectAudioFile(createAudioFile())
    await session.play()
    audio.setCurrentTime(audio.durationSeconds)
    audio.setEnded(true)

    session.pause()

    expect(session.getSnapshot().song?.playback).toEqual({
      status: 'ended',
      positionSeconds: audio.durationSeconds,
      durationSeconds: audio.durationSeconds,
    })
  })

  it('reloads the retained file so a retry after a media error can recover', async () => {
    const audio = createFakeAudioEngine()
    const session = createSession({ audioEngine: audio.audioEngine })
    const file = createAudioFile()
    await session.selectAudioFile(file)
    await session.play()
    audio.emit({ type: 'error' })
    expect(session.getSnapshot().song?.playback.status).toBe('error')

    await session.play()

    expect(audio.audioEngine.load).toHaveBeenCalledTimes(2)
    expect(audio.audioEngine.load).toHaveBeenLastCalledWith(file)
    expect(session.getSnapshot().song?.playback.status).toBe('playing')
    expect(session.getSnapshot().errorMessage).toBeNull()
  })

  it('seeks the loaded audio while playing and keeps playing from the committed position', async () => {
    const audio = createFakeAudioEngine()
    const session = createSession({ audioEngine: audio.audioEngine })
    await session.selectAudioFile(createAudioFile())
    await session.play()
    audio.setCurrentTime(1.5)
    session.samplePlaybackClock()

    session.seekTo(2.25)

    expect(audio.audioEngine.seek).toHaveBeenCalledWith(2.25)
    expect(session.getSnapshot().song?.playback).toEqual({
      status: 'playing',
      positionSeconds: 2.25,
      durationSeconds: audio.durationSeconds,
    })

    audio.setCurrentTime(2.5)
    session.samplePlaybackClock()
    expect(session.getSnapshot().song?.playback.positionSeconds).toBe(2.5)
  })

  it('keeps paused playback paused at the clamped seek target and settles at the end', async () => {
    const audio = createFakeAudioEngine()
    const session = createSession({ audioEngine: audio.audioEngine })
    await session.selectAudioFile(createAudioFile())
    await session.play()
    audio.setCurrentTime(1)
    session.pause()

    session.seekTo(2.5)
    expect(session.getSnapshot().song?.playback).toMatchObject({
      status: 'paused',
      positionSeconds: 2.5,
    })

    session.seekTo(-4)
    expect(session.getSnapshot().song?.playback).toMatchObject({
      status: 'paused',
      positionSeconds: 0,
    })

    session.seekTo(999)
    expect(audio.audioEngine.seek).toHaveBeenLastCalledWith(audio.durationSeconds)
    expect(session.getSnapshot().song?.playback).toMatchObject({
      status: 'ended',
      positionSeconds: audio.durationSeconds,
    })
    expect(audio.audioEngine.play).toHaveBeenCalledTimes(1)
  })

  it('turns a seek from ready, ended or error into paused at the target without autoplay', async () => {
    const readyAudio = createFakeAudioEngine()
    const readySession = createSession({ audioEngine: readyAudio.audioEngine })
    await readySession.selectAudioFile(createAudioFile())
    readySession.seekTo(0)
    expect(readySession.getSnapshot().song?.playback.status).toBe('ready')
    readySession.seekTo(1.25)
    expect(readySession.getSnapshot().song?.playback).toMatchObject({
      status: 'paused',
      positionSeconds: 1.25,
    })
    expect(readyAudio.audioEngine.play).not.toHaveBeenCalled()

    const endedAudio = createFakeAudioEngine()
    const endedSession = createSession({ audioEngine: endedAudio.audioEngine })
    await endedSession.selectAudioFile(createAudioFile())
    await endedSession.play()
    endedAudio.setCurrentTime(endedAudio.durationSeconds)
    endedAudio.emit({ type: 'ended' })
    endedSession.seekTo(1.5)
    expect(endedSession.getSnapshot().song?.playback).toMatchObject({
      status: 'paused',
      positionSeconds: 1.5,
    })
    endedSession.seekTo(endedAudio.durationSeconds)
    expect(endedSession.getSnapshot().song?.playback).toMatchObject({
      status: 'ended',
      positionSeconds: endedAudio.durationSeconds,
    })

    const errorAudio = createFakeAudioEngine()
    const errorSession = createSession({ audioEngine: errorAudio.audioEngine })
    await errorSession.selectAudioFile(createAudioFile())
    await errorSession.play()
    errorAudio.setCurrentTime(1)
    errorAudio.emit({ type: 'error' })
    expect(errorSession.getSnapshot().song?.playback.status).toBe('error')
    errorSession.seekTo(1.25)
    expect(errorSession.getSnapshot().song?.playback).toMatchObject({
      status: 'paused',
      positionSeconds: 1.25,
    })
    expect(errorSession.getSnapshot().errorMessage).toBeNull()
    expect(errorAudio.audioEngine.play).toHaveBeenCalledTimes(1)
  })

  describe('directory queue and switching', () => {
    function createDeferred<T>() {
      let resolve!: (value: T) => void
      const promise = new Promise<T>((res) => {
        resolve = res
      })
      return { promise, resolve }
    }

    it('builds the directory queue in listing order and marks the selected file as current', async () => {
      const files = [
        createAudioFile('Alpha Song.mp3'),
        createAudioFile('Beta Song.mp3'),
        createAudioFile('Gamma Song.mp3'),
      ]
      const audio = createFakeAudioEngine()
      const audioDirectory: AudioDirectoryLister = {
        listAudioFiles: vi.fn(async () => ({ ok: true as const, files })),
      }
      const session = createSession({ audioEngine: audio.audioEngine, audioDirectory })

      await session.selectAudioFile(files[1], 'directory')

      expect(audioDirectory.listAudioFiles).toHaveBeenCalledTimes(1)
      expect(session.getSnapshot().screen).toBe('poster')
      expect(session.getSnapshot().queue).toEqual({
        entries: [
          { fileName: 'Alpha Song.mp3', title: 'Alpha Song' },
          { fileName: 'Beta Song.mp3', title: 'Beta Song' },
          { fileName: 'Gamma Song.mp3', title: 'Gamma Song' },
        ],
        currentIndex: 1,
        loadingIndex: null,
        origin: 'directory',
        notice: null,
        mode: 'sequential',
      })

      const loadCalls = vi.mocked(audio.audioEngine.load).mock.calls.length
      await session.selectQueueEntry(1)
      expect(audio.audioEngine.load).toHaveBeenCalledTimes(loadCalls)
      expect(session.getSnapshot().song?.fileName).toBe(files[1].name)
    })

    it('falls back to a single-song queue when the directory cannot be listed', async () => {
      const file = createAudioFile('Alpha Song.mp3')
      const audio = createFakeAudioEngine()
      const session = createSession({
        audioEngine: audio.audioEngine,
        audioDirectory: { listAudioFiles: vi.fn(async () => ({ ok: false as const })) },
      })

      await session.selectAudioFile(file, 'directory')

      expect(session.getSnapshot().screen).toBe('poster')
      expect(session.getSnapshot().song?.fileName).toBe(file.name)
      expect(session.getSnapshot().queue).toEqual({
        entries: [{ fileName: file.name, title: 'Alpha Song' }],
        currentIndex: 0,
        loadingIndex: null,
        origin: 'single',
        notice: '无法读取音乐文件夹，仅显示当前歌曲。',
        mode: 'sequential',
      })
    })

    it('pauses the playing song while the target loads, then swaps atomically and autoplays from zero', async () => {
      const alpha = createAudioFile('Alpha Song.mp3')
      const beta = createAudioFile('Beta Song.mp3')
      const files = [alpha, beta]
      const audio = createFakeAudioEngine()
      const betaInspection = createDeferred<InspectedAudio>()
      const mediaInspector: MediaInspector = {
        inspect: vi.fn((file: File) =>
          file.name === beta.name
            ? betaInspection.promise
            : Promise.resolve(createInspectedAudio({ title: 'Alpha Title' })),
        ),
      }
      const session = createSession({
        audioEngine: audio.audioEngine,
        mediaInspector,
        audioDirectory: { listAudioFiles: vi.fn(async () => ({ ok: true as const, files })) },
      })
      await session.selectAudioFile(alpha, 'directory')
      session.setThemeStrategy('dark-gallery')
      await session.play()
      audio.setCurrentTime(1.25)
      session.samplePlaybackClock()

      const switching = session.selectQueueEntry(1)

      expect(session.getSnapshot().queue).toMatchObject({ currentIndex: 0, loadingIndex: 1 })
      expect(session.getSnapshot().song).toMatchObject({
        fileName: alpha.name,
        playback: { status: 'paused', positionSeconds: 1.25 },
      })
      expect(audio.audioEngine.pause).toHaveBeenCalledTimes(1)

      betaInspection.resolve(createInspectedAudio({ title: 'Beta Title' }))
      await switching

      expect(session.getSnapshot().song).toMatchObject({
        fileName: beta.name,
        poster: { title: 'Beta Title' },
        playback: { status: 'playing', positionSeconds: 0 },
      })
      expect(session.getSnapshot().queue).toMatchObject({ currentIndex: 1, loadingIndex: null })
      expect(session.getSnapshot().theme.strategy).toBe('dark-gallery')
      expect(audio.audioEngine.load).toHaveBeenLastCalledWith(beta)
      expect(audio.audioEngine.play).toHaveBeenCalledTimes(2)
    })

    it('keeps the new song paused at zero when the previous song was ready, paused, ended or errored', async () => {
      for (const previous of ['ready', 'paused', 'ended', 'error'] as const) {
        const alpha = createAudioFile('Alpha Song.mp3')
        const beta = createAudioFile('Beta Song.mp3')
        const files = [alpha, beta]
        const audio = createFakeAudioEngine()
        const session = createSession({
          audioEngine: audio.audioEngine,
          audioDirectory: { listAudioFiles: vi.fn(async () => ({ ok: true as const, files })) },
        })
        await session.selectAudioFile(alpha, 'directory')
        if (previous !== 'ready') {
          await session.play()
          if (previous === 'paused') {
            audio.setCurrentTime(0.5)
            session.pause()
          } else if (previous === 'ended') {
            session.setRecordingActive(true)
            audio.setCurrentTime(audio.durationSeconds)
            audio.emit({ type: 'ended' })
            session.setRecordingActive(false)
          } else {
            audio.emit({ type: 'error' })
          }
        }
        const playCalls = vi.mocked(audio.audioEngine.play).mock.calls.length

        await session.selectQueueEntry(1)

        expect(session.getSnapshot().song).toMatchObject({
          fileName: beta.name,
          playback: { status: 'paused', positionSeconds: 0 },
        })
        expect(session.getSnapshot().queue.currentIndex).toBe(1)
        expect(audio.audioEngine.play).toHaveBeenCalledTimes(playCalls)
        expect(session.getSnapshot().errorMessage).toBeNull()
      }
    })

    it('lets the latest of overlapping switches win and ignores stale loads', async () => {
      const alpha = createAudioFile('Alpha Song.mp3')
      const beta = createAudioFile('Beta Song.mp3')
      const gamma = createAudioFile('Gamma Song.mp3')
      const files = [alpha, beta, gamma]
      const audio = createFakeAudioEngine()
      const betaInspection = createDeferred<InspectedAudio>()
      const gammaInspection = createDeferred<InspectedAudio>()
      const mediaInspector: MediaInspector = {
        inspect: vi.fn((file: File) => {
          if (file.name === beta.name) {
            return betaInspection.promise
          }
          if (file.name === gamma.name) {
            return gammaInspection.promise
          }
          return Promise.resolve(createInspectedAudio({ title: 'Alpha' }))
        }),
      }
      const session = createSession({
        audioEngine: audio.audioEngine,
        mediaInspector,
        audioDirectory: { listAudioFiles: vi.fn(async () => ({ ok: true as const, files })) },
      })
      await session.selectAudioFile(alpha, 'directory')

      const firstSwitch = session.selectQueueEntry(1)
      const secondSwitch = session.selectQueueEntry(2)
      expect(session.getSnapshot().queue).toMatchObject({ currentIndex: 0, loadingIndex: 2 })

      gammaInspection.resolve(createInspectedAudio({ title: 'Gamma' }))
      await secondSwitch
      expect(session.getSnapshot().song?.fileName).toBe(gamma.name)
      expect(session.getSnapshot().queue).toMatchObject({ currentIndex: 2, loadingIndex: null })

      betaInspection.resolve(createInspectedAudio({ title: 'Beta' }))
      await firstSwitch
      expect(session.getSnapshot().song?.fileName).toBe(gamma.name)
      expect(session.getSnapshot().queue).toMatchObject({ currentIndex: 2, loadingIndex: null })
      expect(audio.audioEngine.load).not.toHaveBeenCalledWith(beta)
    })

    it('keeps the old song stopped on a failed target, then retries that target on the next selection', async () => {
      const alpha = createAudioFile('Alpha Song.mp3')
      const beta = createAudioFile('Beta Song.mp3')
      const files = [alpha, beta]
      const audio = createFakeAudioEngine()
      let betaAttempts = 0
      const mediaInspector: MediaInspector = {
        inspect: vi.fn((file: File) => {
          if (file.name === beta.name) {
            betaAttempts += 1
            if (betaAttempts === 1) {
              return Promise.reject(new Error('unreadable target'))
            }
          }
          return Promise.resolve(
            createInspectedAudio({ title: file.name === beta.name ? 'Beta' : 'Alpha' }),
          )
        }),
      }
      const session = createSession({
        audioEngine: audio.audioEngine,
        mediaInspector,
        audioDirectory: { listAudioFiles: vi.fn(async () => ({ ok: true as const, files })) },
      })
      await session.selectAudioFile(alpha, 'directory')
      await session.play()
      audio.setCurrentTime(1.5)
      session.samplePlaybackClock()

      await session.selectQueueEntry(1)

      expect(session.getSnapshot().song).toMatchObject({
        fileName: alpha.name,
        playback: { status: 'paused', positionSeconds: 1.5 },
      })
      expect(session.getSnapshot().errorMessage).toContain(beta.name)
      expect(session.getSnapshot().queue).toMatchObject({ currentIndex: 0, loadingIndex: null })

      await session.selectQueueEntry(1)

      expect(session.getSnapshot().song).toMatchObject({
        fileName: beta.name,
        playback: { status: 'paused', positionSeconds: 0 },
      })
      expect(session.getSnapshot().errorMessage).toBeNull()
      expect(session.getSnapshot().queue).toMatchObject({ currentIndex: 1, loadingIndex: null })
      expect(betaAttempts).toBe(2)
      expect(audio.audioEngine.play).toHaveBeenCalledTimes(1)
    })

    it('retries loading the current queue entry when that song is in error', async () => {
      const alpha = createAudioFile('Alpha Song.mp3')
      const audio = createFakeAudioEngine()
      const inspect = vi.fn(async () => createInspectedAudio({ title: 'Alpha' }))
      const session = createSession({
        audioEngine: audio.audioEngine,
        mediaInspector: { inspect },
        audioDirectory: {
          listAudioFiles: vi.fn(async () => ({ ok: true as const, files: [alpha] })),
        },
      })
      await session.selectAudioFile(alpha, 'directory')
      vi.mocked(audio.audioEngine.play).mockRejectedValueOnce(new Error('NotAllowedError'))
      await session.play()
      expect(session.getSnapshot().song?.playback.status).toBe('error')
      const inspectCalls = inspect.mock.calls.length

      await session.selectQueueEntry(0)

      expect(inspect.mock.calls.length).toBe(inspectCalls + 1)
      expect(session.getSnapshot().song?.playback).toMatchObject({
        status: 'paused',
        positionSeconds: 0,
      })
      expect(session.getSnapshot().errorMessage).toBeNull()
      expect(session.getSnapshot().queue).toMatchObject({ currentIndex: 0, loadingIndex: null })
    })
  })

  describe('queue auto advance and recording exception', () => {
    it('auto-advances at natural end and stops at the last entry without looping', async () => {
      const alpha = createAudioFile('Alpha Song.mp3')
      const beta = createAudioFile('Beta Song.mp3')
      const gamma = createAudioFile('Gamma Song.mp3')
      const files = [alpha, beta, gamma]
      const audio = createFakeAudioEngine()
      const session = createSession({
        audioEngine: audio.audioEngine,
        audioDirectory: { listAudioFiles: vi.fn(async () => ({ ok: true as const, files })) },
      })
      await session.selectAudioFile(alpha, 'directory')
      await session.play()

      audio.setCurrentTime(audio.durationSeconds)
      audio.emit({ type: 'ended' })
      await vi.waitFor(() => {
        expect(session.getSnapshot().song?.fileName).toBe(beta.name)
        expect(session.getSnapshot().song?.playback.status).toBe('playing')
      })
      expect(session.getSnapshot().queue).toMatchObject({ currentIndex: 1, loadingIndex: null })

      audio.setCurrentTime(audio.durationSeconds)
      audio.setEnded(true)
      session.samplePlaybackClock()
      await vi.waitFor(() => {
        expect(session.getSnapshot().song?.fileName).toBe(gamma.name)
        expect(session.getSnapshot().song?.playback.status).toBe('playing')
      })
      expect(session.getSnapshot().queue).toMatchObject({ currentIndex: 2, loadingIndex: null })

      audio.setCurrentTime(audio.durationSeconds)
      audio.emit({ type: 'ended' })

      expect(session.getSnapshot().song).toMatchObject({
        fileName: gamma.name,
        playback: { status: 'ended', positionSeconds: audio.durationSeconds },
      })
      expect(session.getSnapshot().queue).toMatchObject({ currentIndex: 2, loadingIndex: null })
      expect(audio.audioEngine.play).toHaveBeenCalledTimes(3)
    })

    it('suppresses auto-advance while recording is active, then resumes after replay once recording ends', async () => {
      const alpha = createAudioFile('Alpha Song.mp3')
      const beta = createAudioFile('Beta Song.mp3')
      const files = [alpha, beta]
      const audio = createFakeAudioEngine()
      const session = createSession({
        audioEngine: audio.audioEngine,
        audioDirectory: { listAudioFiles: vi.fn(async () => ({ ok: true as const, files })) },
      })
      await session.selectAudioFile(alpha, 'directory')
      session.setRecordingActive(true)
      await session.replay()

      audio.setCurrentTime(audio.durationSeconds)
      audio.emit({ type: 'ended' })
      await new Promise((resolve) => setTimeout(resolve, 0))

      expect(session.getSnapshot().song).toMatchObject({
        fileName: alpha.name,
        playback: { status: 'ended', positionSeconds: audio.durationSeconds },
      })
      expect(session.getSnapshot().queue).toMatchObject({ currentIndex: 0, loadingIndex: null })
      expect(audio.audioEngine.load).toHaveBeenCalledTimes(1)

      session.setRecordingActive(false)
      await session.replay()
      expect(session.getSnapshot().song).toMatchObject({
        fileName: alpha.name,
        playback: { status: 'playing', positionSeconds: 0 },
      })

      audio.setCurrentTime(audio.durationSeconds)
      audio.emit({ type: 'ended' })
      await vi.waitFor(() => {
        expect(session.getSnapshot().song?.fileName).toBe(beta.name)
        expect(session.getSnapshot().song?.playback.status).toBe('playing')
      })
      expect(session.getSnapshot().queue).toMatchObject({ currentIndex: 1, loadingIndex: null })
    })

    it('stops with an error instead of skipping when the next track fails to load, and allows a manual retry', async () => {
      const alpha = createAudioFile('Alpha Song.mp3')
      const beta = createAudioFile('Beta Song.mp3')
      const files = [alpha, beta]
      const audio = createFakeAudioEngine()
      let betaAttempts = 0
      const mediaInspector: MediaInspector = {
        inspect: vi.fn(async (file: File) => {
          if (file.name === beta.name) {
            betaAttempts += 1
            if (betaAttempts === 1) {
              throw new Error('unreadable next track')
            }
          }
          return createInspectedAudio()
        }),
      }
      const session = createSession({
        audioEngine: audio.audioEngine,
        mediaInspector,
        audioDirectory: { listAudioFiles: vi.fn(async () => ({ ok: true as const, files })) },
      })
      await session.selectAudioFile(alpha, 'directory')
      await session.play()

      audio.setCurrentTime(audio.durationSeconds)
      audio.emit({ type: 'ended' })
      await vi.waitFor(() => {
        expect(session.getSnapshot().errorMessage).toContain(beta.name)
      })

      expect(session.getSnapshot().song).toMatchObject({
        fileName: alpha.name,
        playback: { status: 'ended', positionSeconds: audio.durationSeconds },
      })
      expect(session.getSnapshot().queue).toMatchObject({ currentIndex: 0, loadingIndex: null })

      await session.selectQueueEntry(1)

      expect(session.getSnapshot().song).toMatchObject({
        fileName: beta.name,
        playback: { status: 'paused', positionSeconds: 0 },
      })
      expect(session.getSnapshot().errorMessage).toBeNull()
      expect(session.getSnapshot().queue).toMatchObject({ currentIndex: 1, loadingIndex: null })
      expect(betaAttempts).toBe(2)
    })

    it('works with the OBS recording flow: suppresses during recording, then auto-advances after replay', async () => {
      const alpha = createAudioFile('Alpha Song.mp3')
      const beta = createAudioFile('Beta Song.mp3')
      const files = [alpha, beta]
      const audio = createFakeAudioEngine()
      const session = createSession({
        audioEngine: audio.audioEngine,
        audioDirectory: { listAudioFiles: vi.fn(async () => ({ ok: true as const, files })) },
      })
      await session.selectAudioFile(alpha, 'directory')
      const backend = {
        preflight: vi.fn(async () => {}),
        start: vi.fn(async () => {}),
        stop: vi.fn(async () => ({ outputPath: 'D:/Recordings/full.mp4' })),
        cancel: vi.fn(async () => ({ outputPath: 'D:/Recordings/partial.mp4' })),
        dispose: vi.fn(),
      }
      const flow = new ObsRecordingFlow({
        outputName: () => 'test',
        createBackend: () => backend,
        playback: {
          replay: async () => {
            await session.replay()
            return session.getSnapshot().song?.playback.status ?? null
          },
          getStatus: () => session.getSnapshot().song?.playback.status ?? null,
          subscribe: (listener) => session.subscribe(listener),
        },
        enterStageMode: async () => {
          session.setRecordingActive(true)
        },
        leaveStageMode: async () => {
          session.setRecordingActive(false)
        },
        captureRecordingMarker: () => null,
      })

      await flow.start()
      expect(flow.getSnapshot().phase).toBe('recording')
      expect(session.getSnapshot().song?.playback.status).toBe('playing')

      audio.setCurrentTime(audio.durationSeconds)
      audio.emit({ type: 'ended' })
      await vi.waitFor(() => {
        expect(flow.getSnapshot().phase).toBe('idle')
      })

      expect(session.getSnapshot().song).toMatchObject({
        fileName: alpha.name,
        playback: { status: 'ended' },
      })
      expect(session.getSnapshot().queue).toMatchObject({ currentIndex: 0, loadingIndex: null })
      expect(backend.stop).toHaveBeenCalledTimes(1)
      expect(audio.audioEngine.load).toHaveBeenCalledTimes(1)

      await session.replay()
      audio.setCurrentTime(audio.durationSeconds)
      audio.emit({ type: 'ended' })
      await vi.waitFor(() => {
        expect(session.getSnapshot().song?.fileName).toBe(beta.name)
        expect(session.getSnapshot().song?.playback.status).toBe('playing')
      })
      expect(session.getSnapshot().queue).toMatchObject({ currentIndex: 1, loadingIndex: null })
    })
  })
})

const LIGHT_PAPER_PALETTE = {
  '--bg-center': '#f4f2ec',
  '--bg-edge': '#eae6dc',
  '--ink-primary': '#2a2825',
  '--ink-secondary': '#7a756d',
  '--ink-lyric': 'rgba(42, 40, 37, 0.90)',
  '--ink-lyric-prev': 'rgba(122, 117, 109, 0.36)',
  '--vignette-edge': 'rgba(158, 148, 130, 0.26)',
  '--cover-border': 'rgba(42, 40, 37, 0.08)',
  '--shadow-rgb': '66, 58, 46',
  '--window-shadow-color': 'rgba(88, 78, 62, 1)',
  '--panel-bg': 'rgba(247, 245, 240, 0.90)',
  '--panel-border': 'rgba(42, 40, 37, 0.12)',
  '--panel-ink': '#2a2825',
  '--spectrum-color': 'rgba(42, 40, 37, 0.26)',
}

const DARK_GALLERY_PALETTE = {
  '--bg-center': '#161513',
  '--bg-edge': '#0a0908',
  '--ink-primary': '#ece7dc',
  '--ink-secondary': '#9c9588',
  '--ink-lyric': 'rgba(242, 237, 226, 0.90)',
  '--ink-lyric-prev': 'rgba(156, 149, 136, 0.34)',
  '--vignette-edge': 'rgba(0, 0, 0, 0.68)',
  '--cover-border': 'rgba(255, 255, 255, 0.12)',
  '--shadow-rgb': '0, 0, 0',
  '--window-shadow-color': 'rgba(236, 226, 206, 1)',
  '--panel-bg': 'rgba(20, 19, 17, 0.90)',
  '--panel-border': 'rgba(255, 255, 255, 0.12)',
  '--panel-ink': '#ece7dc',
  '--spectrum-color': 'rgba(236, 231, 220, 0.26)',
}

const EMBEDDED_COVER: CoverArtwork = {
  data: new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
  mimeType: 'image/png',
}

const SECOND_EMBEDDED_COVER: CoverArtwork = {
  data: new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]),
  mimeType: 'image/png',
}

const LIGHT_TONE: CoverAnalysis = {
  averageRgb: { r: 200, g: 180, b: 160 },
  luminance: 0.72,
}

const DARK_TONE: CoverAnalysis = {
  averageRgb: { r: 60, g: 80, b: 100 },
  luminance: 0.3,
}

// Expected OKLCH tints for LIGHT_TONE and DARK_TONE, independent of the resolver.
const LIGHT_TINT = {
  ...LIGHT_PAPER_PALETTE,
  '--bg-center': '#f0e4d8',
  '--bg-edge': '#ded8d1',
}

const DARK_TINT = {
  ...DARK_GALLERY_PALETTE,
  '--bg-center': '#171f27',
  '--bg-edge': '#090d11',
}

describe('MeloPlayerSession theme and cover', () => {
  function createThemedSession(analysis: CoverAnalysis | Error, cover = EMBEDDED_COVER) {
    const analyzer = createFakeCoverAnalyzer(analysis)
    const audio = createFakeAudioEngine()
    const session = new MeloPlayerSession({
      mediaInspector: createInspectorReturning(Promise.resolve(createInspectedAudio({}, cover))),
      audioEngine: audio.audioEngine,
      coverAnalyzer: analyzer.coverAnalyzer,
      reducedMotion: createDefaultReducedMotionPreference(),
      lyricsFileReader: createInertLyricsFileReader(),
    })

    return { session, analyzer }
  }

  it('starts in follow-cover with the built-in light-paper palette before any cover exists', () => {
    const session = createSession()

    expect(session.getSnapshot().theme).toEqual({
      strategy: 'follow-cover',
      polarity: 'light-paper',
      tokens: LIGHT_PAPER_PALETTE,
    })
  })

  it('shows the embedded cover and derives light-paper tinting from a light cover average', async () => {
    const { session, analyzer } = createThemedSession(LIGHT_TONE)

    await session.selectAudioFile(createAudioFile())

    expect(analyzer.analyze).toHaveBeenCalledWith(EMBEDDED_COVER)
    expect(session.getSnapshot().song?.cover).toBe(EMBEDDED_COVER)
    expect(session.getSnapshot().song?.coverColorUnavailable).toBe(false)
    expect(session.getSnapshot().theme).toEqual({
      strategy: 'follow-cover',
      polarity: 'light-paper',
      tokens: LIGHT_TINT,
    })
  })

  it('chooses dark-gallery below the luminance threshold and applies the dark palette with tinted backgrounds and unchanged shadows', async () => {
    const { session } = createThemedSession(DARK_TONE)

    await session.selectAudioFile(createAudioFile())

    expect(session.getSnapshot().song?.cover).toBe(EMBEDDED_COVER)
    expect(session.getSnapshot().theme).toEqual({
      strategy: 'follow-cover',
      polarity: 'dark-gallery',
      tokens: DARK_TINT,
    })
  })

  it.each([
    {
      label: 'exactly 0.54 is light-paper',
      tone: { averageRgb: { r: 138, g: 138, b: 138 }, luminance: 0.54 },
      polarity: 'light-paper',
    },
    {
      label: 'just below 0.54 is dark-gallery',
      tone: { averageRgb: { r: 138, g: 138, b: 138 }, luminance: 0.5399 },
      polarity: 'dark-gallery',
    },
    {
      label: 'a light gray average is light-paper',
      tone: { averageRgb: { r: 138, g: 138, b: 138 }, luminance: 138 / 255 },
      polarity: 'light-paper',
    },
    {
      label: 'a slightly darker gray average is dark-gallery',
      tone: { averageRgb: { r: 137, g: 137, b: 137 }, luminance: 137 / 255 },
      polarity: 'dark-gallery',
    },
  ])('uses the Rec.601 luminance threshold: $label', async ({ tone, polarity }) => {
    const { session } = createThemedSession(tone)

    await session.selectAudioFile(createAudioFile())

    expect(session.getSnapshot().theme.polarity).toBe(polarity)
  })

  it('keeps the neutral light-paper palette for a pure white cover', async () => {
    const { session } = createThemedSession({
      averageRgb: { r: 255, g: 255, b: 255 },
      luminance: 1,
    })

    await session.selectAudioFile(createAudioFile())

    expect(session.getSnapshot().theme).toEqual({
      strategy: 'follow-cover',
      polarity: 'light-paper',
      tokens: LIGHT_PAPER_PALETTE,
    })
  })

  it('keeps the neutral dark-gallery palette for a pure black cover', async () => {
    const { session } = createThemedSession({
      averageRgb: { r: 0, g: 0, b: 0 },
      luminance: 0,
    })

    await session.selectAudioFile(createAudioFile())

    expect(session.getSnapshot().theme).toEqual({
      strategy: 'follow-cover',
      polarity: 'dark-gallery',
      tokens: DARK_GALLERY_PALETTE,
    })
  })

  it('falls back to the built-in light-paper palette when follow-cover has no cover', async () => {
    const analyzer = createFakeCoverAnalyzer(LIGHT_TONE)
    const session = createSession({ coverAnalyzer: analyzer.coverAnalyzer })

    await session.selectAudioFile(createAudioFile())

    expect(analyzer.analyze).not.toHaveBeenCalled()
    expect(session.getSnapshot().song?.cover).toBeNull()
    expect(session.getSnapshot().song?.coverColorUnavailable).toBe(false)
    expect(session.getSnapshot().theme).toEqual({
      strategy: 'follow-cover',
      polarity: 'light-paper',
      tokens: LIGHT_PAPER_PALETTE,
    })
  })

  it('keeps the embedded cover when colour sampling fails and falls back to the default light-paper palette', async () => {
    const { session } = createThemedSession(new Error('cover image could not be decoded'))

    await session.selectAudioFile(createAudioFile())

    expect(session.getSnapshot().screen).toBe('poster')
    expect(session.getSnapshot().song?.cover).toBe(EMBEDDED_COVER)
    expect(session.getSnapshot().song?.coverColorUnavailable).toBe(true)
    expect(session.getSnapshot().theme).toEqual({
      strategy: 'follow-cover',
      polarity: 'light-paper',
      tokens: LIGHT_PAPER_PALETTE,
    })
  })

  it('uses fixed manual palettes, keeps a manual choice for later songs, and re-derives immediately when returning to follow-cover', async () => {
    const inspect = vi
      .fn<MediaInspector['inspect']>()
      .mockResolvedValueOnce(createInspectedAudio({ title: 'First Song' }, EMBEDDED_COVER))
      .mockResolvedValueOnce(createInspectedAudio({ title: 'Second Song' }, EMBEDDED_COVER))
    let nextTone = DARK_TONE
    const analyze = vi.fn<CoverAnalyzer['analyze']>(async () => nextTone)
    const audio = createFakeAudioEngine()
    const session = new MeloPlayerSession({
      mediaInspector: { inspect },
      audioEngine: audio.audioEngine,
      coverAnalyzer: { analyze },
      reducedMotion: createDefaultReducedMotionPreference(),
      lyricsFileReader: createInertLyricsFileReader(),
    })

    await session.selectAudioFile(createAudioFile('first.mp3'))
    expect(session.getSnapshot().theme.polarity).toBe('dark-gallery')
    expect(session.getSnapshot().theme.tokens).toEqual(DARK_TINT)

    session.setThemeStrategy('light-paper')
    expect(session.getSnapshot().theme).toEqual({
      strategy: 'light-paper',
      polarity: 'light-paper',
      tokens: LIGHT_PAPER_PALETTE,
    })

    nextTone = LIGHT_TONE
    await session.selectAudioFile(createAudioFile('second.mp3'))
    expect(analyze).toHaveBeenCalledTimes(2)
    expect(session.getSnapshot().theme).toEqual({
      strategy: 'light-paper',
      polarity: 'light-paper',
      tokens: LIGHT_PAPER_PALETTE,
    })

    session.setThemeStrategy('follow-cover')
    expect(session.getSnapshot().theme).toEqual({
      strategy: 'follow-cover',
      polarity: 'light-paper',
      tokens: LIGHT_TINT,
    })

    session.setThemeStrategy('dark-gallery')
    expect(session.getSnapshot().theme).toEqual({
      strategy: 'dark-gallery',
      polarity: 'dark-gallery',
      tokens: DARK_GALLERY_PALETTE,
    })

    session.setThemeStrategy('follow-cover')
    expect(session.getSnapshot().theme.strategy).toBe('follow-cover')
    expect(session.getSnapshot().theme.polarity).toBe('light-paper')
    expect(session.getSnapshot().theme.tokens).toEqual(LIGHT_TINT)
  })

  it('re-derives the polarity from the new cover while follow-cover is active', async () => {
    const inspect = vi
      .fn<MediaInspector['inspect']>()
      .mockResolvedValueOnce(createInspectedAudio({ title: 'First Song' }, EMBEDDED_COVER))
      .mockResolvedValueOnce(createInspectedAudio({ title: 'Second Song' }, EMBEDDED_COVER))
    let nextTone = LIGHT_TONE
    const analyze = vi.fn<CoverAnalyzer['analyze']>(async () => nextTone)
    const audio = createFakeAudioEngine()
    const session = new MeloPlayerSession({
      mediaInspector: { inspect },
      audioEngine: audio.audioEngine,
      coverAnalyzer: { analyze },
      reducedMotion: createDefaultReducedMotionPreference(),
      lyricsFileReader: createInertLyricsFileReader(),
    })

    await session.selectAudioFile(createAudioFile('first.mp3'))
    expect(session.getSnapshot().theme.polarity).toBe('light-paper')
    expect(session.getSnapshot().theme.tokens).toEqual(LIGHT_TINT)

    nextTone = DARK_TONE
    await session.selectAudioFile(createAudioFile('second.mp3'))
    expect(session.getSnapshot().theme.strategy).toBe('follow-cover')
    expect(session.getSnapshot().theme.polarity).toBe('dark-gallery')
    expect(session.getSnapshot().theme.tokens).toEqual(DARK_TINT)
  })

  it('ignores late cover colour analysis from a superseded song selection', async () => {
    let resolveFirstAnalysis!: (analysis: CoverAnalysis) => void
    const firstAnalysis = new Promise<CoverAnalysis>((resolve) => {
      resolveFirstAnalysis = resolve
    })
    const inspect = vi
      .fn<MediaInspector['inspect']>()
      .mockResolvedValueOnce(createInspectedAudio({ title: 'First Song' }, EMBEDDED_COVER))
      .mockResolvedValueOnce(createInspectedAudio({ title: 'Second Song' }, SECOND_EMBEDDED_COVER))
    const analyze = vi
      .fn<CoverAnalyzer['analyze']>()
      .mockReturnValueOnce(firstAnalysis)
      .mockResolvedValueOnce(DARK_TONE)
    const audio = createFakeAudioEngine()
    const session = new MeloPlayerSession({
      mediaInspector: { inspect },
      audioEngine: audio.audioEngine,
      coverAnalyzer: { analyze },
      reducedMotion: createDefaultReducedMotionPreference(),
      lyricsFileReader: createInertLyricsFileReader(),
    })

    const firstSelection = session.selectAudioFile(createAudioFile('first.mp3'))
    await vi.waitFor(() => {
      expect(analyze).toHaveBeenCalledTimes(1)
    })
    await session.selectAudioFile(createAudioFile('second.mp3'))
    resolveFirstAnalysis(LIGHT_TONE)
    await firstSelection

    expect(session.getSnapshot().song?.fileName).toBe('second.mp3')
    expect(session.getSnapshot().song?.cover).toBe(SECOND_EMBEDDED_COVER)
    expect(session.getSnapshot().theme.strategy).toBe('follow-cover')
    expect(session.getSnapshot().theme.polarity).toBe('dark-gallery')
    expect(session.getSnapshot().theme.tokens).toEqual(DARK_TINT)
  })
})

describe('MeloPlayerSession cover replacement', () => {
  it('updates a missing cover, preserves song state while playing, and remembers new cover colours under a manual theme', async () => {
    const firstUpload: CoverArtwork = {
      data: new Uint8Array([1, 2, 3]),
      mimeType: 'image/png',
    }
    const secondUpload: CoverArtwork = {
      data: new Uint8Array([4, 5, 6]),
      mimeType: 'image/jpeg',
    }
    const reader: CoverFileReader = {
      read: vi
        .fn<CoverFileReader['read']>()
        .mockResolvedValueOnce({ ok: true, cover: firstUpload })
        .mockResolvedValueOnce({ ok: true, cover: secondUpload }),
    }
    const analyzer = vi
      .fn<CoverAnalyzer['analyze']>()
      .mockResolvedValueOnce(DARK_TONE)
      .mockResolvedValueOnce(LIGHT_TONE)
    const audio = createFakeAudioEngine()
    const session = createSession({
      mediaInspector: createInspectorReturning(
        Promise.resolve(
          createInspectedAudio({}, undefined, {
            rawText: '[00:00.00]First line\n[00:01.00]Second line',
            synchronized: true,
          }),
        ),
      ),
      audioEngine: audio.audioEngine,
      coverAnalyzer: { analyze: analyzer },
      coverFileReader: reader,
    })

    await session.selectAudioFile(createAudioFile())
    session.setTrackInfoField('title', 'Manual title')
    await session.play()
    audio.setCurrentTime(1.2)
    session.samplePlaybackClock()
    const before = session.getSnapshot()

    await session.replaceCover(new File(['first'], 'first.png', { type: 'image/png' }))
    const afterFirst = session.getSnapshot()

    expect(afterFirst.song?.cover).toBe(firstUpload)
    expect(afterFirst.song?.coverColorUnavailable).toBe(false)
    expect(afterFirst.theme.polarity).toBe('dark-gallery')
    expect(afterFirst.song?.trackInfo).toEqual(before.song?.trackInfo)
    expect(afterFirst.song?.playback).toEqual(before.song?.playback)
    expect(afterFirst.lyrics).toEqual(before.lyrics)
    expect(afterFirst.lyricDisplay).toEqual(before.lyricDisplay)
    expect(audio.audioEngine.pause).not.toHaveBeenCalled()
    expect(audio.audioEngine.play).toHaveBeenCalledTimes(1)

    session.setThemeStrategy('light-paper')
    await session.replaceCover(new File(['second'], 'second.jpg', { type: 'image/jpeg' }))
    expect(session.getSnapshot().theme.strategy).toBe('light-paper')
    expect(session.getSnapshot().theme.polarity).toBe('light-paper')

    session.setThemeStrategy('follow-cover')
    expect(session.getSnapshot().theme.polarity).toBe('light-paper')
    expect(session.getSnapshot().theme.tokens).toEqual(LIGHT_TINT)
    expect(session.getSnapshot().song?.cover).toBe(secondUpload)
  })

  it('rejects unsupported and undecodable covers without changing the existing song', async () => {
    const reader: CoverFileReader = {
      read: vi
        .fn<CoverFileReader['read']>()
        .mockResolvedValueOnce({ ok: false, reason: 'unsupported' })
        .mockResolvedValueOnce({ ok: true, cover: SECOND_EMBEDDED_COVER })
        .mockResolvedValueOnce({ ok: true, cover: SECOND_EMBEDDED_COVER }),
    }
    const analyzer = vi
      .fn<CoverAnalyzer['analyze']>()
      .mockResolvedValueOnce(LIGHT_TONE)
      .mockRejectedValueOnce(new Error('decode failed'))
      .mockResolvedValueOnce(DARK_TONE)
    const session = createSession({
      mediaInspector: createInspectorReturning(
        Promise.resolve(createInspectedAudio({}, EMBEDDED_COVER)),
      ),
      coverAnalyzer: { analyze: analyzer },
      coverFileReader: reader,
    })
    await session.selectAudioFile(createAudioFile())
    const original = session.getSnapshot()

    await session.replaceCover(new File(['bad'], 'invalid.gif', { type: 'image/gif' }))
    expect(session.getSnapshot().song).toBe(original.song)
    expect(session.getSnapshot().theme).toBe(original.theme)
    expect(session.getSnapshot().coverError).toContain('格式不受支持')

    await session.replaceCover(new File(['bad'], 'broken.png', { type: 'image/png' }))
    expect(session.getSnapshot().song).toBe(original.song)
    expect(session.getSnapshot().theme).toBe(original.theme)
    expect(session.getSnapshot().coverError).toContain('无法解码或取色')

    await session.replaceCover(new File(['good'], 'valid.png', { type: 'image/png' }))
    expect(session.getSnapshot().song?.cover).toBe(SECOND_EMBEDDED_COVER)
    expect(session.getSnapshot().coverError).toBeNull()
  })

  it('ignores stale cover reads after a newer cover choice or a new song selection', async () => {
    let resolveFirstRead!: (value: CoverFileReadResult) => void
    let resolveSecondRead!: (value: CoverFileReadResult) => void
    let resolveThirdRead!: (value: CoverFileReadResult) => void
    let resolveThirdAnalysis!: (value: CoverAnalysis) => void
    const firstCover: CoverArtwork = { data: new Uint8Array([1]), mimeType: 'image/png' }
    const secondCover: CoverArtwork = { data: new Uint8Array([2]), mimeType: 'image/png' }
    const thirdCover: CoverArtwork = { data: new Uint8Array([3]), mimeType: 'image/png' }
    const reader: CoverFileReader = {
      read: vi
        .fn<CoverFileReader['read']>()
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveFirstRead = resolve
            }),
        )
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveSecondRead = resolve
            }),
        )
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveThirdRead = resolve
            }),
        ),
    }
    const analyzer = vi
      .fn<CoverAnalyzer['analyze']>()
      .mockResolvedValueOnce(LIGHT_TONE)
      .mockResolvedValueOnce(DARK_TONE)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveThirdAnalysis = resolve
          }),
      )
    const inspector = vi
      .fn<MediaInspector['inspect']>()
      .mockResolvedValueOnce(createInspectedAudio({}, EMBEDDED_COVER))
      .mockResolvedValueOnce(createInspectedAudio())
    const session = createSession({
      mediaInspector: { inspect: inspector },
      coverAnalyzer: { analyze: analyzer },
      coverFileReader: reader,
    })
    await session.selectAudioFile(createAudioFile('first-song.mp3'))

    const firstReplacement = session.replaceCover(
      new File(['first'], 'first.png', { type: 'image/png' }),
    )
    const secondReplacement = session.replaceCover(
      new File(['second'], 'second.png', { type: 'image/png' }),
    )
    resolveSecondRead({ ok: true, cover: secondCover })
    await secondReplacement
    resolveFirstRead({ ok: true, cover: firstCover })
    await firstReplacement
    expect(session.getSnapshot().song?.cover).toBe(secondCover)

    const thirdReplacement = session.replaceCover(
      new File(['third'], 'third.png', { type: 'image/png' }),
    )
    resolveThirdRead({ ok: true, cover: thirdCover })
    await vi.waitFor(() => {
      expect(analyzer).toHaveBeenCalledTimes(3)
    })
    await session.selectAudioFile(createAudioFile('new-song.mp3'))
    resolveThirdAnalysis(DARK_TONE)
    await thirdReplacement

    expect(session.getSnapshot().song?.fileName).toBe('new-song.mp3')
    expect(session.getSnapshot().song?.cover).toBeNull()
    expect(session.getSnapshot().theme.polarity).toBe('light-paper')
    expect(session.getSnapshot().coverError).toBeNull()
  })
})

const DEFAULT_MOTION_SETTINGS_LITERAL = {
  windowShadow: { enabled: true, opacity: 0.09, cycleSeconds: 28 },
  coverShadowBreath: { enabled: true, amplitude: 1.0, cycleSeconds: 6.8 },
  paperGrain: { enabled: true, fps: 10, opacity: 0.05 },
  embossedSheen: { enabled: true, periodSeconds: 9.5, durationSeconds: 2.8, opacity: 0.85 },
}

const INITIAL_MOTION_FRAME_LITERAL = {
  timeSeconds: 0,
  energy: 0,
  windowShadow: {
    opacity: 0.0702,
    translateXPercent: 0,
    translateYPercent: 2.2,
    scale: 1,
  },
  coverShadowBreath: {
    lift: 0.375,
    boxShadow: '0 28.8px 63.5px rgba(66, 58, 46, 0.154), 0 7.9px 20.5px rgba(66, 58, 46, 0.075)',
  },
  paperGrain: { opacity: 0.05, tick: 0 },
  embossedSheen: { opacity: 0, translateXPercent: -115 },
}

describe('MeloPlayerSession motion layers and controls', () => {
  function createMotionSession() {
    const audio = createFakeAudioEngine({ durationSeconds: 10 })
    const session = new MeloPlayerSession({
      mediaInspector: createInspectorReturning(Promise.resolve(createInspectedAudio())),
      audioEngine: audio.audioEngine,
      coverAnalyzer: createDefaultCoverAnalyzer(),
      reducedMotion: createDefaultReducedMotionPreference(),
      lyricsFileReader: createInertLyricsFileReader(),
    })

    return { session, audio }
  }

  it('starts with the prototype motion defaults and a deterministic frame at t=0', () => {
    const session = createSession()

    expect(session.getSnapshot().motion).toEqual(DEFAULT_MOTION_SETTINGS_LITERAL)
    expect(session.getSnapshot().energy).toBe(0)
    expect(session.getSnapshot().motionFrame).toEqual(INITIAL_MOTION_FRAME_LITERAL)
  })

  it('drives all four layers from the audio clock while playing', async () => {
    const { session, audio } = createMotionSession()
    await session.selectAudioFile(createAudioFile())
    audio.setEnergy(0.8)
    await session.play()
    audio.setCurrentTime(1.7)
    session.samplePlaybackClock()
    const first = session.getSnapshot().motionFrame

    expect(first.timeSeconds).toBe(1.7)
    expect(first.energy).toBeCloseTo(0.8)
    expect(first.windowShadow.opacity).toBeCloseTo(0.07826691322070609)
    expect(first.windowShadow.translateXPercent).toBeCloseTo(1.4147159019273916)
    expect(first.windowShadow.translateYPercent).toBeCloseTo(2.0853527952945883)
    expect(first.windowShadow.scale).toBeCloseTo(1.009075765779835)
    expect(first.coverShadowBreath.lift).toBeCloseTo(1.47)
    expect(first.coverShadowBreath.boxShadow).toBe(
      '0 48.5px 102.9px rgba(66, 58, 46, 0.252), 0 13.4px 33.6px rgba(66, 58, 46, 0.119)',
    )
    expect(first.paperGrain).toEqual({ opacity: 0.05, tick: 17 })
    expect(first.embossedSheen.opacity).toBeGreaterThan(0)
    expect(first.embossedSheen.translateXPercent).not.toBeNull()

    audio.setEnergy(0)
    audio.setCurrentTime(7)
    session.samplePlaybackClock()
    const second = session.getSnapshot().motionFrame

    expect(second.timeSeconds).toBe(7)
    expect(second.windowShadow.translateXPercent).toBeCloseTo(3.8)
    expect(second.windowShadow.translateYPercent).toBeCloseTo(0.5135798004829921)
    expect(second.windowShadow.scale).toBeCloseTo(1.0323606797749978)
    expect(second.windowShadow.opacity).toBeCloseTo(0.08975622914378373)
    expect(second.coverShadowBreath.lift).toBeCloseTo(0.4439060691812139)
    expect(second.paperGrain.tick).toBe(70)
    expect(second.embossedSheen).toEqual({ opacity: 0, translateXPercent: null })
  })

  it('freezes every layer on pause and resumes from the same audio position', async () => {
    const { session, audio } = createMotionSession()
    await session.selectAudioFile(createAudioFile())
    audio.setEnergy(0.8)
    await session.play()
    audio.setCurrentTime(1.7)
    session.samplePlaybackClock()
    const frozen = session.getSnapshot().motionFrame
    expect(frozen.timeSeconds).toBe(1.7)

    session.pause()
    expect(session.getSnapshot().song?.playback.status).toBe('paused')
    expect(session.getSnapshot().motionFrame).toEqual(frozen)

    audio.setCurrentTime(5)
    audio.setEnergy(0.1)
    session.samplePlaybackClock()
    expect(session.getSnapshot().motionFrame).toEqual(frozen)

    audio.setCurrentTime(1.7)
    audio.setEnergy(0.8)
    await session.play()
    expect(session.getSnapshot().song?.playback.status).toBe('playing')
    expect(session.getSnapshot().motionFrame).toEqual(frozen)

    audio.setCurrentTime(1.8)
    audio.setEnergy(0.8)
    session.samplePlaybackClock()
    expect(session.getSnapshot().motionFrame.timeSeconds).toBe(1.8)
    expect(session.getSnapshot().motionFrame).not.toEqual(frozen)
  })

  it('samples energy only while audio is actually playing', async () => {
    const { session, audio } = createMotionSession()
    await session.selectAudioFile(createAudioFile())
    audio.setEnergy(0.9)
    expect(session.getSnapshot().energy).toBe(0)
    expect(audio.audioEngine.getEnergy).not.toHaveBeenCalled()
    expect(session.getSnapshot().motionFrame.coverShadowBreath.lift).toBeCloseTo(0.375)

    await session.play()
    expect(session.getSnapshot().energy).toBe(0)
    audio.setCurrentTime(1.7)
    session.samplePlaybackClock()
    expect(session.getSnapshot().energy).toBeCloseTo(0.9)
    expect(audio.audioEngine.getEnergy).toHaveBeenCalledTimes(1)
    expect(session.getSnapshot().motionFrame.coverShadowBreath.lift).toBeCloseTo(1.56)

    session.pause()
    const pausedFrame = session.getSnapshot().motionFrame
    expect(audio.audioEngine.getEnergy).toHaveBeenCalledTimes(1)
    audio.setEnergy(0.1)
    session.samplePlaybackClock()
    expect(audio.audioEngine.getEnergy).toHaveBeenCalledTimes(1)
    expect(session.getSnapshot().motionFrame).toEqual(pausedFrame)
  })

  it('toggles each layer between animated and prototype static/off states and re-enables immediately', async () => {
    const { session, audio } = createMotionSession()
    await session.selectAudioFile(createAudioFile())
    audio.setEnergy(0.8)
    await session.play()
    audio.setCurrentTime(1.7)
    session.samplePlaybackClock()
    const enabled = session.getSnapshot().motionFrame

    session.setMotionLayerEnabled('windowShadow', false)
    expect(session.getSnapshot().motionFrame.windowShadow).toEqual({
      opacity: 0,
      translateXPercent: 0,
      translateYPercent: 0,
      scale: 1,
    })
    session.setMotionLayerEnabled('windowShadow', true)
    expect(session.getSnapshot().motionFrame.windowShadow).toEqual(enabled.windowShadow)

    session.setMotionLayerEnabled('coverShadowBreath', false)
    expect(session.getSnapshot().motionFrame.coverShadowBreath).toEqual({
      lift: 0,
      boxShadow: '0 26px 56px rgba(66, 58, 46, 0.14), 0 6px 16px rgba(66, 58, 46, 0.07)',
    })
    session.setThemeStrategy('dark-gallery')
    expect(session.getSnapshot().motionFrame.coverShadowBreath.boxShadow).toBe(
      '0 28px 64px rgba(0, 0, 0, 0.62), 0 6px 18px rgba(0, 0, 0, 0.35)',
    )
    session.setThemeStrategy('light-paper')
    session.setMotionLayerEnabled('coverShadowBreath', true)
    expect(session.getSnapshot().motionFrame.coverShadowBreath).toEqual(enabled.coverShadowBreath)

    session.setMotionLayerEnabled('paperGrain', false)
    expect(session.getSnapshot().motionFrame.paperGrain).toEqual({ opacity: 0, tick: null })
    session.setMotionLayerEnabled('paperGrain', true)
    expect(session.getSnapshot().motionFrame.paperGrain).toEqual(enabled.paperGrain)

    session.setMotionLayerEnabled('embossedSheen', false)
    expect(session.getSnapshot().motionFrame.embossedSheen).toEqual({
      opacity: 0,
      translateXPercent: null,
    })
    session.setMotionLayerEnabled('embossedSheen', true)
    expect(session.getSnapshot().motionFrame.embossedSheen.opacity).toBeGreaterThan(0)
  })

  it('clamps the window shadow, breath amplitude and grain opacity controls to the prototype ranges', async () => {
    const { session } = createMotionSession()
    await session.selectAudioFile(createAudioFile())
    await session.play()

    session.setWindowShadowOpacity(0.01)
    expect(session.getSnapshot().motion.windowShadow.opacity).toBe(0.02)
    expect(session.getSnapshot().motionFrame.windowShadow.opacity).toBeCloseTo(0.0156)
    session.setWindowShadowOpacity(0.4)
    expect(session.getSnapshot().motion.windowShadow.opacity).toBe(0.26)
    expect(session.getSnapshot().motionFrame.windowShadow.opacity).toBeCloseTo(0.2028)
    session.setWindowShadowOpacity(0.12)
    expect(session.getSnapshot().motionFrame.windowShadow.opacity).toBeCloseTo(0.0936)

    session.setCoverShadowBreathAmplitude(0.05)
    expect(session.getSnapshot().motion.coverShadowBreath.amplitude).toBe(0.2)
    expect(session.getSnapshot().motionFrame.coverShadowBreath.lift).toBeCloseTo(0.075)
    session.setCoverShadowBreathAmplitude(9)
    expect(session.getSnapshot().motion.coverShadowBreath.amplitude).toBe(1.8)
    expect(session.getSnapshot().motionFrame.coverShadowBreath.lift).toBeCloseTo(0.675)
    session.setCoverShadowBreathAmplitude(1.5)
    expect(session.getSnapshot().motionFrame.coverShadowBreath.lift).toBeCloseTo(0.5625)

    session.setPaperGrainOpacity(0.001)
    expect(session.getSnapshot().motion.paperGrain.opacity).toBe(0.01)
    expect(session.getSnapshot().motionFrame.paperGrain.opacity).toBe(0.01)
    session.setPaperGrainOpacity(0.5)
    expect(session.getSnapshot().motion.paperGrain.opacity).toBe(0.14)
    session.setPaperGrainOpacity(0.08)
    expect(session.getSnapshot().motionFrame.paperGrain.opacity).toBe(0.08)
  })

  it('lets only cover shadow breath respond to real playback energy and re-derives shadows on polarity change', async () => {
    const { session, audio } = createMotionSession()
    await session.selectAudioFile(createAudioFile())
    await session.play()
    audio.setCurrentTime(1.7)
    audio.setEnergy(0)
    session.samplePlaybackClock()
    const quiet = session.getSnapshot().motionFrame
    expect(quiet.coverShadowBreath.lift).toBeCloseTo(0.75)

    audio.setEnergy(0.8)
    session.samplePlaybackClock()
    const loud = session.getSnapshot().motionFrame
    expect(loud.timeSeconds).toBe(1.7)
    expect(loud.energy).toBeCloseTo(0.8)
    expect(loud.coverShadowBreath.lift).toBeCloseTo(1.47)
    expect(loud.coverShadowBreath.boxShadow).toBe(
      '0 48.5px 102.9px rgba(66, 58, 46, 0.252), 0 13.4px 33.6px rgba(66, 58, 46, 0.119)',
    )
    expect(loud.windowShadow).toEqual(quiet.windowShadow)
    expect(loud.paperGrain).toEqual(quiet.paperGrain)
    expect(loud.embossedSheen).toEqual(quiet.embossedSheen)

    session.setThemeStrategy('dark-gallery')
    const dark = session.getSnapshot().motionFrame
    expect(dark.coverShadowBreath.boxShadow).toBe(
      '0 48.5px 102.9px rgba(0, 0, 0, 0.845), 0 13.4px 33.6px rgba(0, 0, 0, 0.320)',
    )
    expect(dark.windowShadow).toEqual(loud.windowShadow)

    audio.setEnergy(0)
    session.samplePlaybackClock()
    expect(session.getSnapshot().motionFrame.windowShadow).toEqual(loud.windowShadow)
    expect(session.getSnapshot().motionFrame.paperGrain).toEqual(loud.paperGrain)
    expect(session.getSnapshot().motionFrame.embossedSheen).toEqual(loud.embossedSheen)
    expect(session.getSnapshot().motionFrame.coverShadowBreath.lift).toBeCloseTo(0.75)
  })

  it('derives grain ticks from time and fps rather than refresh counts', async () => {
    const { session, audio } = createMotionSession()
    await session.selectAudioFile(createAudioFile())
    await session.play()

    for (const [timeSeconds, tick] of [
      [0.35, 3],
      [0.39, 3],
      [0.4, 4],
      [1.7, 17],
    ] as const) {
      audio.setCurrentTime(timeSeconds)
      session.samplePlaybackClock()
      expect(session.getSnapshot().motionFrame.paperGrain.tick).toBe(tick)
    }
  })

  it('produces identical layer parameters for identical clock and energy inputs', async () => {
    const { session, audio } = createMotionSession()
    await session.selectAudioFile(createAudioFile())
    await session.play()
    audio.setCurrentTime(3.3)
    audio.setEnergy(0.42)
    session.samplePlaybackClock()
    const first = session.getSnapshot().motionFrame

    audio.setCurrentTime(6.1)
    audio.setEnergy(0.77)
    session.samplePlaybackClock()
    expect(session.getSnapshot().motionFrame).not.toEqual(first)

    audio.setCurrentTime(3.3)
    audio.setEnergy(0.42)
    session.samplePlaybackClock()
    expect(session.getSnapshot().motionFrame).toEqual(first)
  })
})

const DEFAULT_LAYOUT_LITERAL = {
  showTopMeta: true,
  showSubtitle: true,
  showLyrics: true,
  showGhostLine: false,
}

describe('MeloPlayerSession layout, ghost line and reduced motion', () => {
  function createLayoutSession(reducedMotion = createFakeReducedMotionPreference(false)) {
    const audio = createFakeAudioEngine({ durationSeconds: 10 })
    const session = new MeloPlayerSession({
      mediaInspector: createInspectorReturning(Promise.resolve(createInspectedAudio())),
      audioEngine: audio.audioEngine,
      coverAnalyzer: createDefaultCoverAnalyzer(),
      reducedMotion: reducedMotion.preference,
      lyricsFileReader: createInertLyricsFileReader(),
    })

    return { session, audio, reducedMotion }
  }

  function visualLayers(session: MeloPlayerSession) {
    const snapshot = session.getSnapshot()
    return {
      windowShadow: snapshot.motionFrame.windowShadow,
      coverShadowBreath: snapshot.motionFrame.coverShadowBreath,
      paperGrain: snapshot.motionFrame.paperGrain,
      embossedSheen: snapshot.motionFrame.embossedSheen,
      ghostLineFrame: snapshot.ghostLineFrame,
    }
  }

  it('starts with every layout element shown except the ghost line', () => {
    const session = createSession()

    expect(session.getSnapshot().layout).toEqual(DEFAULT_LAYOUT_LITERAL)
    expect(session.getSnapshot().ghostLineFrame).toEqual({ visible: false, points: [] })
    expect(session.getSnapshot().reducedMotion).toBe(false)
  })

  it('toggles top meta, subtitle, lyrics and ghost line visibility independently', async () => {
    const { session } = createLayoutSession()
    await session.selectAudioFile(createAudioFile())

    session.setLayoutVisibility('showTopMeta', false)
    expect(session.getSnapshot().layout).toEqual({
      ...DEFAULT_LAYOUT_LITERAL,
      showTopMeta: false,
    })
    session.setLayoutVisibility('showTopMeta', true)
    expect(session.getSnapshot().layout).toEqual(DEFAULT_LAYOUT_LITERAL)

    session.setLayoutVisibility('showSubtitle', false)
    expect(session.getSnapshot().layout).toEqual({
      ...DEFAULT_LAYOUT_LITERAL,
      showSubtitle: false,
    })
    session.setLayoutVisibility('showLyrics', false)
    expect(session.getSnapshot().layout).toEqual({
      ...DEFAULT_LAYOUT_LITERAL,
      showSubtitle: false,
      showLyrics: false,
    })
    session.setLayoutVisibility('showGhostLine', true)
    expect(session.getSnapshot().layout).toEqual({
      ...DEFAULT_LAYOUT_LITERAL,
      showSubtitle: false,
      showLyrics: false,
      showGhostLine: true,
    })
    expect(session.getSnapshot().ghostLineFrame.visible).toBe(true)

    session.setLayoutVisibility('showGhostLine', false)
    expect(session.getSnapshot().layout).toEqual({
      ...DEFAULT_LAYOUT_LITERAL,
      showSubtitle: false,
      showLyrics: false,
    })
    expect(session.getSnapshot().ghostLineFrame).toEqual({ visible: false, points: [] })

    await session.selectAudioFile(createAudioFile('second.mp3'))
    expect(session.getSnapshot().layout).toMatchObject({
      showSubtitle: false,
      showLyrics: false,
      showGhostLine: false,
    })
  })

  it('keeps the ghost line hidden by default and draws the deterministic synthetic wave only when enabled', async () => {
    const { session, audio } = createLayoutSession()
    await session.selectAudioFile(createAudioFile())
    audio.setEnergy(0.8)
    await session.play()
    audio.setCurrentTime(1.7)
    session.samplePlaybackClock()
    expect(session.getSnapshot().ghostLineFrame).toEqual({ visible: false, points: [] })

    audio.setCurrentTime(0)
    audio.setEnergy(0)
    session.samplePlaybackClock()
    session.setLayoutVisibility('showGhostLine', true)
    const quiet = session.getSnapshot().ghostLineFrame
    expect(quiet.visible).toBe(true)
    expect(quiet.points).toHaveLength(85)
    expect(quiet.points[0]).toMatchObject({ x: 0 })
    expect(quiet.points[0]?.y).toBeCloseTo(0)
    expect(quiet.points[84]?.x).toBe(1)
    expect(quiet.points[84]?.y).toBeCloseTo(0)
    expect(quiet.points[21]).toMatchObject({ x: 0.25 })
    expect(quiet.points[21]?.y).toBeCloseTo(-0.003065358179502689)

    audio.setEnergy(0.8)
    session.samplePlaybackClock()
    const loud = session.getSnapshot().ghostLineFrame
    expect(loud.points[21]?.y).toBeCloseTo(-0.0076633954487567236)

    audio.setEnergy(0)
    audio.setCurrentTime(1.7)
    session.samplePlaybackClock()
    const later = session.getSnapshot().ghostLineFrame
    expect(later.points[21]?.y).toBeCloseTo(0.01598240149942845)
    expect(later.points[21]?.y).not.toBeCloseTo(quiet.points[21]?.y ?? 0)
  })

  it('freezes the ghost line and motion frame on pause and resumes from the same position', async () => {
    const { session, audio } = createLayoutSession()
    await session.selectAudioFile(createAudioFile())
    session.setLayoutVisibility('showGhostLine', true)
    audio.setEnergy(0.8)
    await session.play()
    audio.setCurrentTime(1.7)
    session.samplePlaybackClock()
    const frozenLayers = visualLayers(session)
    expect(frozenLayers.ghostLineFrame.visible).toBe(true)
    expect(frozenLayers.ghostLineFrame.points[21]?.y).toBeCloseTo(0.039956003748571126)

    session.pause()
    expect(visualLayers(session)).toEqual(frozenLayers)
    audio.setCurrentTime(5)
    audio.setEnergy(0.1)
    session.samplePlaybackClock()
    expect(visualLayers(session)).toEqual(frozenLayers)

    audio.setCurrentTime(1.7)
    audio.setEnergy(0.8)
    await session.play()
    expect(visualLayers(session)).toEqual(frozenLayers)
    audio.setCurrentTime(1.8)
    session.samplePlaybackClock()
    expect(visualLayers(session).ghostLineFrame).not.toEqual(frozenLayers.ghostLineFrame)
  })

  it('reads prefers-reduced-motion from its injected preference port at startup', () => {
    const reduced = createFakeReducedMotionPreference(true)
    const { session } = createLayoutSession(reduced)

    expect(session.getSnapshot().reducedMotion).toBe(true)
    expect(session.getSnapshot().motionFrame.windowShadow.opacity).toBe(0)
    expect(session.getSnapshot().motionFrame.paperGrain.tick).toBeNull()
  })

  it('staticizes decorative layers under prefers-reduced-motion while playback and timecode continue', async () => {
    const reduced = createFakeReducedMotionPreference(false)
    const { session, audio } = createLayoutSession(reduced)
    await session.selectAudioFile(createAudioFile())
    session.setLayoutVisibility('showGhostLine', true)
    audio.setEnergy(0.8)
    await session.play()
    audio.setCurrentTime(1.7)
    session.samplePlaybackClock()
    const moving = visualLayers(session)
    expect(moving.windowShadow.opacity).toBeGreaterThan(0)
    expect(moving.paperGrain.tick).not.toBeNull()
    expect(moving.ghostLineFrame.points[21]?.y).toBeCloseTo(0.039956003748571126)

    reduced.setReducedMotion(true)
    expect(session.getSnapshot().reducedMotion).toBe(true)
    const staticLayers = visualLayers(session)
    expect(staticLayers.windowShadow).toEqual({
      opacity: 0,
      translateXPercent: 0,
      translateYPercent: 0,
      scale: 1,
    })
    expect(staticLayers.coverShadowBreath).toEqual({
      lift: 0,
      boxShadow: '0 26px 56px rgba(66, 58, 46, 0.14), 0 6px 16px rgba(66, 58, 46, 0.07)',
    })
    expect(staticLayers.paperGrain).toEqual({ opacity: 0, tick: null })
    expect(staticLayers.embossedSheen).toEqual({ opacity: 0, translateXPercent: null })
    expect(staticLayers.ghostLineFrame.visible).toBe(true)
    expect(staticLayers.ghostLineFrame.points[21]?.y).toBeCloseTo(-0.003065358179502689)

    audio.setCurrentTime(3.6)
    audio.setEnergy(0.2)
    session.samplePlaybackClock()
    expect(session.getSnapshot().song?.playback).toMatchObject({
      status: 'playing',
      positionSeconds: 3.6,
    })
    expect(visualLayers(session)).toEqual(staticLayers)

    reduced.setReducedMotion(false)
    expect(session.getSnapshot().reducedMotion).toBe(false)
    expect(visualLayers(session).windowShadow.opacity).toBeGreaterThan(0)
    expect(visualLayers(session).paperGrain.tick).not.toBeNull()
    expect(visualLayers(session).ghostLineFrame).not.toEqual(staticLayers.ghostLineFrame)
  })
})

describe('MeloPlayerSession embedded lyrics and clock-driven lines', () => {
  const TIMED_RAW = [
    '[ti:Timed Test]',
    '[ar:Fixture Artisan]',
    '',
    '[00:05.00]Third by time',
    '[00:01.00][00:03.000]Repeated',
    '[00:02.50]Middle',
    '[00:01.000]Same time second',
    '[00:03.00]At end of repeat time',
    'Inline [00:06.00]lyric',
  ].join('\n')

  const TIMED_LINES = [
    { timeMs: 1000, text: 'Repeated' },
    { timeMs: 1000, text: 'Same time second' },
    { timeMs: 2500, text: 'Middle' },
    { timeMs: 3000, text: 'Repeated' },
    { timeMs: 3000, text: 'At end of repeat time' },
    { timeMs: 5000, text: 'Third by time' },
    { timeMs: 6000, text: 'Inline lyric' },
  ]

  const EMPTY_DISPLAY = { activeIndex: -1, activeText: null, previousText: null }

  function createLyricsSession(
    lyrics: EmbeddedLyrics | undefined,
    options: { reducedMotion?: boolean } = {},
  ) {
    const audio = createFakeAudioEngine({ durationSeconds: 10 })
    const session = new MeloPlayerSession({
      mediaInspector: createInspectorReturning(
        Promise.resolve(createInspectedAudio({}, undefined, lyrics)),
      ),
      audioEngine: audio.audioEngine,
      coverAnalyzer: createDefaultCoverAnalyzer(),
      reducedMotion: createFakeReducedMotionPreference(options.reducedMotion ?? false).preference,
      lyricsFileReader: createInertLyricsFileReader(),
    })

    return { session, audio }
  }

  it('parses centisecond and millisecond timestamps, splits multiple tags, sorts stably and keeps raw text', async () => {
    const { session } = createLyricsSession({ rawText: TIMED_RAW, synchronized: true })

    await session.selectAudioFile(createAudioFile('timed.flac'))

    expect(session.getSnapshot().lyrics).toEqual({
      kind: 'timed',
      rawText: TIMED_RAW,
      lines: TIMED_LINES,
    })
  })

  it('enters timed state from timestamped raw text even when the tag was marked unsynchronized', async () => {
    const { session } = createLyricsSession({ rawText: TIMED_RAW, synchronized: false })

    await session.selectAudioFile(createAudioFile('tagged-untimed.flac'))

    expect(session.getSnapshot().lyrics).toEqual({
      kind: 'timed',
      rawText: TIMED_RAW,
      lines: TIMED_LINES,
    })
  })

  it('extracts inline timestamps anywhere in a line and trims the remaining lyric text', async () => {
    const rawText = '  [00:00.50]  Hello [00:01.25]world  '
    const { session } = createLyricsSession({ rawText, synchronized: true })

    await session.selectAudioFile(createAudioFile('inline.flac'))

    expect(session.getSnapshot().lyrics).toEqual({
      kind: 'timed',
      rawText,
      lines: [
        { timeMs: 500, text: 'Hello world' },
        { timeMs: 1250, text: 'Hello world' },
      ],
    })
  })

  it('distinguishes unsynced and missing lyrics and clears old lines when the next song has none', async () => {
    const inspect = vi
      .fn<MediaInspector['inspect']>()
      .mockResolvedValueOnce(
        createInspectedAudio({ title: 'Timed' }, undefined, {
          rawText: TIMED_RAW,
          synchronized: true,
        }),
      )
      .mockResolvedValueOnce(
        createInspectedAudio({ title: 'Plain' }, undefined, {
          rawText: 'Plain line\nAnother plain line',
          synchronized: false,
        }),
      )
      .mockResolvedValueOnce(createInspectedAudio({ title: 'Silent' }))
    const audio = createFakeAudioEngine({ durationSeconds: 10 })
    const session = new MeloPlayerSession({
      mediaInspector: { inspect },
      audioEngine: audio.audioEngine,
      coverAnalyzer: createDefaultCoverAnalyzer(),
      reducedMotion: createDefaultReducedMotionPreference(),
      lyricsFileReader: createInertLyricsFileReader(),
    })

    await session.selectAudioFile(createAudioFile('first.flac'))
    await session.play()
    audio.setCurrentTime(1)
    session.samplePlaybackClock()
    expect(session.getSnapshot().lyricDisplay).toEqual({
      activeIndex: 1,
      activeText: 'Same time second',
      previousText: 'Repeated',
    })

    await session.selectAudioFile(createAudioFile('plain.flac'))
    expect(session.getSnapshot().lyrics).toEqual({
      kind: 'unsynced',
      rawText: 'Plain line\nAnother plain line',
    })
    expect(session.getSnapshot().lyricDisplay).toEqual(EMPTY_DISPLAY)

    await session.selectAudioFile(createAudioFile('silent.flac'))
    expect(session.getSnapshot().lyrics).toEqual({ kind: 'missing' })
    expect(session.getSnapshot().lyricDisplay).toEqual(EMPTY_DISPLAY)
  })

  it('treats blank lyric text as missing and keeps unsynced lines off the stage', async () => {
    const blank = createLyricsSession({ rawText: '   \n\t\n', synchronized: false })
    await blank.session.selectAudioFile(createAudioFile('blank.flac'))
    expect(blank.session.getSnapshot().lyrics).toEqual({ kind: 'missing' })
    expect(blank.session.getSnapshot().lyricDisplay).toEqual(EMPTY_DISPLAY)

    const plain = createLyricsSession({
      rawText: 'Just plain words\nNo timestamps here',
      synchronized: false,
    })
    await plain.session.selectAudioFile(createAudioFile('plain.flac'))
    await plain.session.play()
    plain.audio.setCurrentTime(2)
    plain.session.samplePlaybackClock()
    expect(plain.session.getSnapshot().lyrics).toEqual({
      kind: 'unsynced',
      rawText: 'Just plain words\nNo timestamps here',
    })
    expect(plain.session.getSnapshot().lyricDisplay).toEqual(EMPTY_DISPLAY)
  })

  it('derives the active and previous lines from the playback clock at every boundary', async () => {
    const { session, audio } = createLyricsSession({
      rawText: '[00:01.00]One\n[00:02.00]Two\n[00:03.00]Three',
      synchronized: true,
    })
    await session.selectAudioFile(createAudioFile('boundaries.flac'))
    expect(session.getSnapshot().lyricDisplay).toEqual(EMPTY_DISPLAY)
    await session.play()

    const at = (seconds: number) => {
      audio.setCurrentTime(seconds)
      session.samplePlaybackClock()
      return session.getSnapshot().lyricDisplay
    }

    expect(at(0)).toEqual(EMPTY_DISPLAY)
    expect(at(0.999)).toEqual(EMPTY_DISPLAY)
    expect(at(1)).toEqual({ activeIndex: 0, activeText: 'One', previousText: null })
    expect(at(1.999)).toEqual({ activeIndex: 0, activeText: 'One', previousText: null })
    expect(at(2)).toEqual({ activeIndex: 1, activeText: 'Two', previousText: 'One' })
    expect(at(2.5)).toEqual({ activeIndex: 1, activeText: 'Two', previousText: 'One' })
    expect(at(3)).toEqual({ activeIndex: 2, activeText: 'Three', previousText: 'Two' })
    expect(at(9.999)).toEqual({ activeIndex: 2, activeText: 'Three', previousText: 'Two' })

    audio.setCurrentTime(10)
    audio.emit({ type: 'ended' })
    expect(session.getSnapshot().lyricDisplay).toEqual({
      activeIndex: 2,
      activeText: 'Three',
      previousText: 'Two',
    })
  })

  it('freezes the active lyric while paused and resumes switching from the same position', async () => {
    const { session, audio } = createLyricsSession({
      rawText: '[00:01.00]One\n[00:02.00]Two\n[00:03.00]Three',
      synchronized: true,
    })
    await session.selectAudioFile(createAudioFile('pause.flac'))
    await session.play()
    audio.setCurrentTime(1.2)
    session.samplePlaybackClock()
    expect(session.getSnapshot().lyricDisplay.activeText).toBe('One')

    session.pause()
    expect(session.getSnapshot().lyricDisplay.activeText).toBe('One')
    audio.setCurrentTime(2.5)
    session.samplePlaybackClock()
    expect(session.getSnapshot().lyricDisplay).toEqual({
      activeIndex: 0,
      activeText: 'One',
      previousText: null,
    })

    audio.setCurrentTime(1.2)
    await session.play()
    expect(session.getSnapshot().lyricDisplay.activeText).toBe('One')
    audio.setCurrentTime(2.01)
    session.samplePlaybackClock()
    expect(session.getSnapshot().lyricDisplay).toEqual({
      activeIndex: 1,
      activeText: 'Two',
      previousText: 'One',
    })
  })

  it('activates millisecond timestamp lines exactly at their boundary', async () => {
    const { session, audio } = createLyricsSession({
      rawText: '[00:01.005]Precise boundary',
      synchronized: true,
    })
    await session.selectAudioFile(createAudioFile('millisecond-boundary.flac'))
    await session.play()

    audio.setCurrentTime(1.005 - 0.000001)
    session.samplePlaybackClock()
    expect(session.getSnapshot().lyricDisplay).toEqual(EMPTY_DISPLAY)

    audio.setCurrentTime(1.005)
    session.samplePlaybackClock()
    expect(session.getSnapshot().lyricDisplay).toEqual({
      activeIndex: 0,
      activeText: 'Precise boundary',
      previousText: null,
    })
  })

  it('still switches lyric lines by the clock when prefers-reduced-motion is active', async () => {
    const { session, audio } = createLyricsSession(
      {
        rawText: '[00:01.00]One\n[00:02.00]Two',
        synchronized: true,
      },
      { reducedMotion: true },
    )
    await session.selectAudioFile(createAudioFile('reduced.flac'))
    await session.play()
    audio.setCurrentTime(2.25)
    session.samplePlaybackClock()

    expect(session.getSnapshot().reducedMotion).toBe(true)
    expect(session.getSnapshot().song?.playback.positionSeconds).toBe(2.25)
    expect(session.getSnapshot().lyricDisplay).toEqual({
      activeIndex: 1,
      activeText: 'Two',
      previousText: 'One',
    })
  })
})

describe('MeloPlayerSession lyric editing and replacement', () => {
  const ORIGINAL_TIMED_RAW = [
    '[ti:Editable Lyrics]',
    '[00:01.00]Original first',
    '[00:02.00]Original second',
    '[00:05.00]Original last',
  ].join('\n')

  function createEditSession(
    lyrics: EmbeddedLyrics | undefined = undefined,
    lyricsFileReader: LyricsFileReader = createInertLyricsFileReader(),
  ) {
    const audio = createFakeAudioEngine({ durationSeconds: 10 })
    const session = new MeloPlayerSession({
      mediaInspector: createInspectorReturning(
        Promise.resolve(createInspectedAudio({ title: 'Editable Song' }, undefined, lyrics)),
      ),
      audioEngine: audio.audioEngine,
      coverAnalyzer: createDefaultCoverAnalyzer(),
      reducedMotion: createDefaultReducedMotionPreference(),
      lyricsFileReader,
    })

    return { session, audio }
  }

  it('reparses edited timed lyrics and moves the active line at the current playback position', async () => {
    const { session, audio } = createEditSession({
      rawText: ORIGINAL_TIMED_RAW,
      synchronized: true,
    })
    await session.selectAudioFile(createAudioFile('editable.flac'))
    await session.play()
    audio.setCurrentTime(2.4)
    session.samplePlaybackClock()
    expect(session.getSnapshot().lyricDisplay).toEqual({
      activeIndex: 1,
      activeText: 'Original second',
      previousText: 'Original first',
    })

    const editedRaw = [
      '[00:00.50]Edited opener',
      '[00:02.00]Edited current line',
      '[00:04.00]Edited future line',
    ].join('\n')
    session.applyLyricsText(editedRaw)

    expect(session.getSnapshot().lyrics).toEqual({
      kind: 'timed',
      rawText: editedRaw,
      lines: [
        { timeMs: 500, text: 'Edited opener' },
        { timeMs: 2000, text: 'Edited current line' },
        { timeMs: 4000, text: 'Edited future line' },
      ],
    })
    expect(session.getSnapshot().lyricDisplay).toEqual({
      activeIndex: 1,
      activeText: 'Edited current line',
      previousText: 'Edited opener',
    })
    expect(session.getSnapshot().lyricsError).toBeNull()
    expect(session.getSnapshot().song).toMatchObject({
      fileName: 'editable.flac',
      playback: { status: 'playing', positionSeconds: 2.4, durationSeconds: 10 },
    })
    expect(audio.audioEngine.play).toHaveBeenCalledTimes(1)
    expect(audio.audioEngine.pause).not.toHaveBeenCalled()
    expect(audio.audioEngine.restart).not.toHaveBeenCalled()
  })

  it('turns timed lyrics into unsynced when edited to plain text, clears the stage, and restores sync from timestamps', async () => {
    const { session, audio } = createEditSession({
      rawText: ORIGINAL_TIMED_RAW,
      synchronized: true,
    })
    await session.selectAudioFile(createAudioFile('editable.flac'))
    await session.play()
    audio.setCurrentTime(2.4)
    session.samplePlaybackClock()

    const plainText = 'Edited plain line\nAnother plain line'
    session.applyLyricsText(plainText)

    expect(session.getSnapshot().lyrics).toEqual({ kind: 'unsynced', rawText: plainText })
    expect(session.getSnapshot().lyricDisplay).toEqual({
      activeIndex: -1,
      activeText: null,
      previousText: null,
    })
    expect(session.getSnapshot().song?.playback).toEqual({
      status: 'playing',
      positionSeconds: 2.4,
      durationSeconds: 10,
    })

    const restoredRaw = '[00:00.00]Restored first\n[00:02.10]Restored second'
    session.applyLyricsText(restoredRaw)

    expect(session.getSnapshot().lyrics).toEqual({
      kind: 'timed',
      rawText: restoredRaw,
      lines: [
        { timeMs: 0, text: 'Restored first' },
        { timeMs: 2100, text: 'Restored second' },
      ],
    })
    expect(session.getSnapshot().lyricDisplay).toEqual({
      activeIndex: 1,
      activeText: 'Restored second',
      previousText: 'Restored first',
    })
    expect(session.getSnapshot().song?.playback.status).toBe('playing')
  })

  it('fills missing lyrics from the editor and turns them into timed lyrics immediately', async () => {
    const { session } = createEditSession()
    await session.selectAudioFile(createAudioFile('no-lyrics.flac'))
    expect(session.getSnapshot().lyrics).toEqual({ kind: 'missing' })
    expect(session.getSnapshot().lyricDisplay.activeText).toBeNull()

    session.applyLyricsText('[00:00.00]Added right at the start')

    expect(session.getSnapshot().lyrics).toEqual({
      kind: 'timed',
      rawText: '[00:00.00]Added right at the start',
      lines: [{ timeMs: 0, text: 'Added right at the start' }],
    })
    expect(session.getSnapshot().lyricsError).toBeNull()
    expect(session.getSnapshot().lyricDisplay).toEqual({
      activeIndex: 0,
      activeText: 'Added right at the start',
      previousText: null,
    })
  })

  it.each([
    ['empty text', ''],
    ['whitespace only', '  \n\t  '],
    ['metadata tags only', '[ti:Only A Title]\n[ar:Only An Artist]\n[language:zh]\n[offset:250]'],
    ['timestamp tags without words', '[00:01.00]\n[00:02.000]   '],
    [
      'metadata tags sharing lines with timestamps',
      '[ar:Only An Artist][00:01.00]\n[00:02.00][ti:Only A Title]',
    ],
  ])(
    'rejects %s and keeps the previous lyrics and playback state intact',
    async (_label, invalidRaw) => {
      const { session, audio } = createEditSession({
        rawText: ORIGINAL_TIMED_RAW,
        synchronized: true,
      })
      await session.selectAudioFile(createAudioFile('editable.flac'))
      await session.play()
      audio.setCurrentTime(2.4)
      session.samplePlaybackClock()
      const previousLyrics = session.getSnapshot().lyrics
      const previousSong = session.getSnapshot().song

      session.applyLyricsText(invalidRaw)

      expect(session.getSnapshot().lyrics).toBe(previousLyrics)
      expect(session.getSnapshot().song).toBe(previousSong)
      expect(session.getSnapshot().lyricDisplay).toEqual({
        activeIndex: 1,
        activeText: 'Original second',
        previousText: 'Original first',
      })
      expect(session.getSnapshot().lyricsError).toMatch(/歌词/)
      expect(session.getSnapshot().errorMessage).toBeNull()
    },
  )

  it('keeps readable plain words as unsynced when the document only has empty timestamp tags', async () => {
    const { session } = createEditSession({
      rawText: ORIGINAL_TIMED_RAW,
      synchronized: true,
    })
    await session.selectAudioFile(createAudioFile('editable.flac'))
    const rawText = '[00:01.00]\nThis line has no usable timestamp\n[00:02.00] '

    session.applyLyricsText(rawText)

    expect(session.getSnapshot().lyrics).toEqual({ kind: 'unsynced', rawText })
    expect(session.getSnapshot().lyricDisplay).toEqual({
      activeIndex: -1,
      activeText: null,
      previousText: null,
    })
    expect(session.getSnapshot().lyricsError).toBeNull()
  })

  it('clears the lyric error on an explicit dismiss or a valid edit without discarding the old lyrics', async () => {
    const { session } = createEditSession({
      rawText: ORIGINAL_TIMED_RAW,
      synchronized: true,
    })
    await session.selectAudioFile(createAudioFile('editable.flac'))
    session.applyLyricsText('   ')
    expect(session.getSnapshot().lyricsError).not.toBeNull()
    expect(session.getSnapshot().lyrics).toMatchObject({
      kind: 'timed',
      rawText: ORIGINAL_TIMED_RAW,
    })

    session.clearLyricsError()
    expect(session.getSnapshot().lyricsError).toBeNull()
    expect(session.getSnapshot().lyrics).toMatchObject({
      kind: 'timed',
      rawText: ORIGINAL_TIMED_RAW,
    })

    session.applyLyricsText('   ')
    session.applyLyricsText('A valid plain line\nAnd another')
    expect(session.getSnapshot().lyricsError).toBeNull()
    expect(session.getSnapshot().lyrics).toEqual({
      kind: 'unsynced',
      rawText: 'A valid plain line\nAnd another',
    })
  })

  it('ignores LRC metadata tags even when they share a line with timestamps', async () => {
    const rawText = [
      '[ar:Fixture Artisan][00:01.00]',
      '[00:02.00][ti:Synthetic Title]Real lyric',
      '[00:03.00]Another lyric [al:Synthetic Album]',
      '[00:04.00]Visit [https://example.com]',
      '[00:05.00][Chorus: sing together]',
    ].join('\n')
    const { session } = createEditSession({ rawText, synchronized: true })

    await session.selectAudioFile(createAudioFile('mixed-metadata.flac'))

    expect(session.getSnapshot().lyrics).toEqual({
      kind: 'timed',
      rawText,
      lines: [
        { timeMs: 2000, text: 'Real lyric' },
        { timeMs: 3000, text: 'Another lyric' },
        { timeMs: 4000, text: 'Visit [https://example.com]' },
        { timeMs: 5000, text: '[Chorus: sing together]' },
      ],
    })
  })

  it('atomically replaces lyrics from a readable .lrc file without touching the song or playback', async () => {
    const uploadedText = [
      '[00:00.00]Uploaded opener',
      '[00:02.00]Uploaded current line',
      '[00:06.00]Uploaded future line',
    ].join('\n')
    const lyricsFileReader = createLyricsFileReaderReturning({ ok: true, text: uploadedText })
    const { session, audio } = createEditSession(
      {
        rawText: ORIGINAL_TIMED_RAW,
        synchronized: true,
      },
      lyricsFileReader,
    )
    await session.selectAudioFile(createAudioFile('editable.flac'))
    await session.play()
    audio.setCurrentTime(2.4)
    session.samplePlaybackClock()
    const previousSong = session.getSnapshot().song
    const file = new File(['reader-owned contents'], 'edited-lyrics.lrc', { type: 'text/plain' })

    await session.replaceLyricsFile(file)

    expect(lyricsFileReader.read).toHaveBeenCalledWith(file)
    expect(session.getSnapshot().lyrics).toEqual({
      kind: 'timed',
      rawText: uploadedText,
      lines: [
        { timeMs: 0, text: 'Uploaded opener' },
        { timeMs: 2000, text: 'Uploaded current line' },
        { timeMs: 6000, text: 'Uploaded future line' },
      ],
    })
    expect(session.getSnapshot().lyricDisplay).toEqual({
      activeIndex: 1,
      activeText: 'Uploaded current line',
      previousText: 'Uploaded opener',
    })
    expect(session.getSnapshot().song).toBe(previousSong)
    expect(session.getSnapshot().song?.playback.status).toBe('playing')
    expect(session.getSnapshot().lyricsError).toBeNull()
  })

  it('accepts a plain-text lyrics file as unsynced and clears the stage without interrupting playback', async () => {
    const uploadedText = 'Uploaded plain line\nSecond uploaded line'
    const { session, audio } = createEditSession(
      {
        rawText: ORIGINAL_TIMED_RAW,
        synchronized: true,
      },
      createLyricsFileReaderReturning({ ok: true, text: uploadedText }),
    )
    await session.selectAudioFile(createAudioFile('editable.flac'))
    await session.play()
    audio.setCurrentTime(2.4)
    session.samplePlaybackClock()
    const previousSong = session.getSnapshot().song

    await session.replaceLyricsFile(
      new File(['reader-owned contents'], 'edited-lyrics.txt', { type: 'text/plain' }),
    )

    expect(session.getSnapshot().lyrics).toEqual({ kind: 'unsynced', rawText: uploadedText })
    expect(session.getSnapshot().lyricDisplay).toEqual({
      activeIndex: -1,
      activeText: null,
      previousText: null,
    })
    expect(session.getSnapshot().song).toBe(previousSong)
    expect(session.getSnapshot().song?.playback.status).toBe('playing')
    expect(session.getSnapshot().lyricsError).toBeNull()
  })

  const INVALID_LYRICS_FILE_RESULTS: ReadonlyArray<{
    readonly label: string
    readonly name: string
    readonly result: LyricsFileReadResult
  }> = [
    { label: 'an empty file', name: 'empty.lrc', result: { ok: true, text: '' } },
    {
      label: 'a whitespace-only file',
      name: 'spaces.txt',
      result: { ok: true, text: '  \n\t  ' },
    },
    {
      label: 'a metadata-only file',
      name: 'metadata.lrc',
      result: { ok: true, text: '[ti:Only A Title]\n[ar:Only An Artist]' },
    },
    {
      label: 'a file with timestamp tags but no lyric words',
      name: 'timestamps.lrc',
      result: { ok: true, text: '[00:01.00]\n[00:02.00] ' },
    },
    {
      label: 'a file with metadata tags sharing timestamp lines',
      name: 'mixed-tags.lrc',
      result: { ok: true, text: '[ar:Only An Artist][00:01.00]\n[00:02.00][ti:Only A Title]' },
    },
    { label: 'a binary file', name: 'binary.lrc', result: { ok: false, reason: 'not-text' } },
    {
      label: 'a file with invalid UTF-8 bytes',
      name: 'broken.lrc',
      result: { ok: false, reason: 'not-text' },
    },
  ]

  it.each(INVALID_LYRICS_FILE_RESULTS)(
    'rejects $label as lyrics and keeps the previous lyrics and song intact',
    async ({ name, result }) => {
      const lyricsFileReader = createLyricsFileReaderReturning(result)
      const { session, audio } = createEditSession(
        {
          rawText: ORIGINAL_TIMED_RAW,
          synchronized: true,
        },
        lyricsFileReader,
      )
      await session.selectAudioFile(createAudioFile('editable.flac'))
      await session.play()
      audio.setCurrentTime(2.4)
      session.samplePlaybackClock()
      const previousLyrics = session.getSnapshot().lyrics
      const previousSong = session.getSnapshot().song
      const file = new File(['reader-owned contents'], name, { type: 'text/plain' })

      await session.replaceLyricsFile(file)

      expect(lyricsFileReader.read).toHaveBeenCalledWith(file)
      expect(session.getSnapshot().lyrics).toBe(previousLyrics)
      expect(session.getSnapshot().song).toBe(previousSong)
      expect(session.getSnapshot().lyricDisplay).toEqual({
        activeIndex: 1,
        activeText: 'Original second',
        previousText: 'Original first',
      })
      expect(session.getSnapshot().lyricsError).toContain(name)
      expect(session.getSnapshot().errorMessage).toBeNull()
    },
  )

  it('reports an unreadable lyrics file without changing the old lyrics', async () => {
    const { session } = createEditSession(
      {
        rawText: ORIGINAL_TIMED_RAW,
        synchronized: true,
      },
      createLyricsFileReaderReturning({ ok: false, reason: 'unreadable' }),
    )
    await session.selectAudioFile(createAudioFile('editable.flac'))
    const previousLyrics = session.getSnapshot().lyrics
    const file = new File(['[00:00.00]Never applied'], 'denied.lrc', { type: 'text/plain' })

    await session.replaceLyricsFile(file)

    expect(session.getSnapshot().lyrics).toBe(previousLyrics)
    expect(session.getSnapshot().lyricsError).toContain('denied.lrc')
    expect(session.getSnapshot().lyricsError).toContain('无法读取')
  })

  it('treats a rejected lyrics file reader as an unreadable file and preserves the old lyrics', async () => {
    const lyricsFileReader: LyricsFileReader = {
      read: vi.fn<LyricsFileReader['read']>(async () => {
        throw new Error('disk read failed')
      }),
    }
    const { session } = createEditSession(
      {
        rawText: ORIGINAL_TIMED_RAW,
        synchronized: true,
      },
      lyricsFileReader,
    )
    await session.selectAudioFile(createAudioFile('editable.flac'))
    const previousLyrics = session.getSnapshot().lyrics

    await session.replaceLyricsFile(new File(['placeholder'], 'denied.lrc'))

    expect(session.getSnapshot().lyrics).toBe(previousLyrics)
    expect(session.getSnapshot().lyricsError).toContain('denied.lrc')
    expect(session.getSnapshot().lyricsError).toContain('无法读取')
  })

  it('ignores a slow lyrics file read whose song is superseded before it finishes', async () => {
    let settleRead!: (value: LyricsFileReadResult) => void
    const pendingRead = new Promise<LyricsFileReadResult>((resolve) => {
      settleRead = resolve
    })
    const slowFile = new File(['placeholder'], 'slow.lrc', { type: 'text/plain' })
    const lyricsFileReader: LyricsFileReader = {
      read: vi.fn<LyricsFileReader['read']>(() => pendingRead),
    }
    const { session } = createEditSession(undefined, lyricsFileReader)
    await session.selectAudioFile(createAudioFile('first.flac'))
    const replacement = session.replaceLyricsFile(slowFile)

    await session.selectAudioFile(createAudioFile('second.flac'))
    const secondSong = session.getSnapshot().song
    settleRead({ ok: true, text: '[00:00.00]Stale words' })
    await replacement

    expect(session.getSnapshot().song).toBe(secondSong)
    expect(session.getSnapshot().lyrics).toEqual({ kind: 'missing' })
    expect(session.getSnapshot().lyricsError).toBeNull()
  })

  it('keeps a newer direct edit when a previously started lyrics file read finishes late', async () => {
    let settleRead!: (value: LyricsFileReadResult) => void
    const pendingRead = new Promise<LyricsFileReadResult>((resolve) => {
      settleRead = resolve
    })
    const slowFile = new File(['placeholder'], 'slow.lrc', { type: 'text/plain' })
    const lyricsFileReader: LyricsFileReader = {
      read: vi.fn<LyricsFileReader['read']>(() => pendingRead),
    }
    const { session } = createEditSession(undefined, lyricsFileReader)
    await session.selectAudioFile(createAudioFile('editable.flac'))
    const replacement = session.replaceLyricsFile(slowFile)

    const newerText = '[00:00.00]Typed while the file was loading'
    session.applyLyricsText(newerText)
    const newerLyrics = session.getSnapshot().lyrics
    settleRead({ ok: true, text: '[00:00.00]Stale file words' })
    await replacement

    expect(session.getSnapshot().lyrics).toBe(newerLyrics)
    expect(session.getSnapshot().lyrics).toEqual({
      kind: 'timed',
      rawText: newerText,
      lines: [{ timeMs: 0, text: 'Typed while the file was loading' }],
    })
    expect(session.getSnapshot().lyricsError).toBeNull()
  })
})

describe('MeloPlayerSession appearance persistence', () => {
  it('persists and restores presets and working appearance but starts on the start screen', () => {
    const memory = createMemoryAppearanceStorage()
    const first = createSession({ appearanceStorage: memory.storage })

    first.savePresetAs('夜间海报')
    first.setThemeStrategy('dark-gallery')
    first.setLayoutVisibility('showLyrics', false)
    const created = first.getSnapshot().presets.find((preset) => preset.name === '夜间海报')
    expect(created).toBeDefined()

    const reloaded = createSession({ appearanceStorage: memory.storage })
    const snapshot = reloaded.getSnapshot()
    expect(snapshot.screen).toBe('start')
    expect(snapshot.song).toBeNull()
    expect(snapshot.theme.strategy).toBe('dark-gallery')
    expect(snapshot.layout.showLyrics).toBe(false)
    expect(snapshot.presets.find((preset) => preset.name === '夜间海报')).toBeDefined()
  })

  it('keeps valid presets while ignoring invalid presets and falling back invalid working appearance', () => {
    const validDraft = {
      theme: { strategy: 'dark-gallery' },
      layout: {
        showTopMeta: true,
        showSubtitle: true,
        showLyrics: true,
        showGhostLine: false,
      },
      motion: DEFAULT_MOTION_SETTINGS_LITERAL,
    }
    const memory = createMemoryAppearanceStorage({
      schemaVersion: 1,
      presets: [
        {
          id: 'valid-user',
          name: '有效预设',
          builtIn: false,
          ...validDraft,
        },
        { id: 'bad', name: '', builtIn: false, theme: {}, layout: {}, motion: {} },
      ],
      workingAppearance: { broken: true },
      associatedPresetId: 'missing',
    })

    const session = createSession({ appearanceStorage: memory.storage })
    const snapshot = session.getSnapshot()
    expect(snapshot.presets.map((preset) => preset.name)).toEqual(['内置默认', '有效预设'])
    expect(snapshot.workingAppearance).toEqual({
      theme: { strategy: 'follow-cover' },
      layout: DEFAULT_LAYOUT_LITERAL,
      motion: DEFAULT_MOTION_SETTINGS_LITERAL,
    })
    expect(snapshot.associatedPresetId).toBeNull()
    expect(snapshot.presetError).toContain('无效工作外观')
  })

  it('shows an error while keeping memory consistent when storage writes fail', () => {
    const memory = createMemoryAppearanceStorage()
    memory.setWritable(false)
    const session = createSession({ appearanceStorage: memory.storage })

    session.setThemeStrategy('dark-gallery')
    const snapshot = session.getSnapshot()
    expect(snapshot.theme.strategy).toBe('dark-gallery')
    expect(snapshot.presetError).toContain('本机存储不可写')
  })

  it('writes a versioned appearance-only snapshot with no song content', () => {
    const memory = createMemoryAppearanceStorage()
    const session = createSession({ appearanceStorage: memory.storage })
    void session.savePresetAs('外观方案')

    const save = vi.mocked(memory.storage.save)
    expect(save).toHaveBeenCalled()
    const snapshot = save.mock.calls.at(-1)?.[0]
    expect(snapshot?.schemaVersion).toBe(1)
    expect(JSON.stringify(snapshot)).not.toContain('synthetic-dawn')
    expect(JSON.stringify(snapshot)).not.toContain('trackInfo')
    expect(JSON.stringify(snapshot)).not.toContain('lyrics')
  })
})

describe('MeloPlayerSession named presets', () => {
  it('copies the built-in preset and isolates later appearance edits', () => {
    const session = createSession()

    const initial = session.getSnapshot().workingAppearance
    session.setThemeStrategy('dark-gallery')
    session.setLayoutVisibility('showLyrics', false)
    session.setMotionLayerEnabled('embossedSheen', true)

    expect(session.getSnapshot().theme.strategy).toBe('dark-gallery')
    expect(session.getSnapshot().layout.showLyrics).toBe(false)
    expect(session.getSnapshot().motion.embossedSheen.enabled).toBe(true)
    expect(initial).toEqual({
      theme: { strategy: 'follow-cover' },
      layout: DEFAULT_LAYOUT_LITERAL,
      motion: DEFAULT_MOTION_SETTINGS_LITERAL,
    })
    expect(session.getSnapshot().presets[0].theme.strategy).toBe('follow-cover')
  })

  it('creates, applies, saves, renames and deletes user presets with copy isolation', () => {
    const session = createSession()

    session.savePresetAs('  暗夜自用  ')
    let snapshot = session.getSnapshot()
    expect(snapshot.presetError).toBeNull()
    expect(snapshot.presets).toHaveLength(2)
    const created = snapshot.presets.find((preset) => preset.name === '暗夜自用')
    expect(created).toBeDefined()
    expect(snapshot.associatedPresetId).toBe(created?.id)

    session.setThemeStrategy('dark-gallery')
    session.savePreset()
    snapshot = session.getSnapshot()
    expect(snapshot.presets.find((preset) => preset.id === created?.id)?.theme.strategy).toBe(
      'dark-gallery',
    )

    session.restoreDefaultAppearance()
    session.applyNamedPreset(created!.id)
    expect(session.getSnapshot().theme.strategy).toBe('dark-gallery')

    session.setLayoutVisibility('showLyrics', false)
    expect(
      session.getSnapshot().presets.find((preset) => preset.id === created?.id)?.layout.showLyrics,
    ).toBe(true)

    session.renameUserPreset(created!.id, '夜间海报')
    expect(session.getSnapshot().presets.find((preset) => preset.id === created?.id)?.name).toBe(
      '夜间海报',
    )

    session.deleteUserPreset(created!.id)
    snapshot = session.getSnapshot()
    expect(snapshot.presets).toHaveLength(1)
    expect(snapshot.associatedPresetId).toBeNull()
    expect(snapshot.layout.showLyrics).toBe(false)
  })

  it('rejects built-in overwrite, blank names and duplicate names', () => {
    const session = createSession()

    session.savePreset()
    expect(session.getSnapshot().presetError).toContain('内置默认只读')

    session.savePresetAs('   ')
    expect(session.getSnapshot().presetError).toBe('预设名称不能为空。')

    session.savePresetAs('内置默认')
    expect(session.getSnapshot().presetError).toContain('已存在')
  })

  it('restores only the built-in appearance and leaves the song untouched', async () => {
    const session = createSession()
    await session.selectAudioFile(createAudioFile('preset-song.mp3'))

    session.setThemeStrategy('dark-gallery')
    session.setLayoutVisibility('showGhostLine', false)
    session.setMotionLayerEnabled('embossedSheen', true)

    const songBeforeReset = session.getSnapshot().song
    session.resetDefaultAppearance()
    const snapshot = session.getSnapshot()

    expect(snapshot.song).toBe(songBeforeReset)
    expect(snapshot.theme.strategy).toBe('follow-cover')
    expect(snapshot.layout).toEqual(DEFAULT_LAYOUT_LITERAL)
    expect(snapshot.motion).toEqual(DEFAULT_MOTION_SETTINGS_LITERAL)
    expect(snapshot.associatedPresetId).toBe('builtin-default')
  })
})

describe('MeloPlayerSession editable track info', () => {
  async function loadTaggedSong(
    overrides: Partial<AudioTagSnapshot> = {},
  ): Promise<MeloPlayerSession> {
    const session = createSession({
      mediaInspector: createInspectorReturning(Promise.resolve(createInspectedAudio(overrides))),
    })
    await session.selectAudioFile(createAudioFile('synthetic-dawn.mp3'))
    return session
  }

  it('updates the title immediately, survives appearance changes, and falls back to the filename rather than the old tag when cleared', async () => {
    const session = await loadTaggedSong()

    session.setTrackInfoField('title', '  Hand Typed Title  ')

    expect(session.getSnapshot().song?.trackInfo.title).toBe('Hand Typed Title')
    expect(session.getSnapshot().song?.poster.title).toBe('Hand Typed Title')

    session.setThemeStrategy('dark-gallery')
    session.setMotionLayerEnabled('embossedSheen', false)
    session.setLayoutVisibility('showLyrics', false)

    expect(session.getSnapshot().song?.trackInfo.title).toBe('Hand Typed Title')
    expect(session.getSnapshot().song?.poster.title).toBe('Hand Typed Title')

    session.setTrackInfoField('title', '   ')

    expect(session.getSnapshot().song?.trackInfo.title).toBe('synthetic-dawn')
    expect(session.getSnapshot().song?.poster.title).toBe('synthetic-dawn')
  })

  it('updates and clears artist and year, treats whitespace as missing, and leaves the remaining identity intact', async () => {
    const session = await loadTaggedSong()

    session.setTrackInfoField('artist', '  New Artist  ')
    session.setTrackInfoField('year', ' 1998 ')

    expect(session.getSnapshot().song?.trackInfo).toEqual({
      title: 'Synthetic Dawn',
      artist: 'New Artist',
      album: 'Synthetic Album',
      year: '1998',
    })
    expect(session.getSnapshot().song?.poster).toMatchObject({
      title: 'Synthetic Dawn',
      artist: 'New Artist',
      year: '1998',
    })

    session.setTrackInfoField('artist', '   ')

    expect(session.getSnapshot().song?.trackInfo).not.toHaveProperty('artist')
    expect(session.getSnapshot().song?.poster).not.toHaveProperty('artist')
    expect(session.getSnapshot().song?.poster.year).toBe('1998')

    session.setTrackInfoField('year', '')

    expect(session.getSnapshot().song?.trackInfo).not.toHaveProperty('year')
    expect(session.getSnapshot().song?.poster).not.toHaveProperty('year')
  })

  it('edits the album and subtitle independently, falls back to the album when the subtitle is blank, and hides the subtitle when both are missing', async () => {
    const session = await loadTaggedSong()

    expect(session.getSnapshot().song?.trackInfo).not.toHaveProperty('subtitle')
    expect(session.getSnapshot().song?.poster.subtitle).toBe('Synthetic Album')

    session.setTrackInfoField('album', '  Renamed Album  ')

    expect(session.getSnapshot().song?.trackInfo.album).toBe('Renamed Album')
    expect(session.getSnapshot().song?.poster.subtitle).toBe('Renamed Album')

    session.setTrackInfoField('subtitle', '  Manual Subtitle  ')

    expect(session.getSnapshot().song?.trackInfo).toMatchObject({
      album: 'Renamed Album',
      subtitle: 'Manual Subtitle',
    })
    expect(session.getSnapshot().song?.poster.subtitle).toBe('Manual Subtitle')

    session.setTrackInfoField('album', 'Another Album')

    expect(session.getSnapshot().song?.poster.subtitle).toBe('Manual Subtitle')

    session.setTrackInfoField('subtitle', '   ')

    expect(session.getSnapshot().song?.trackInfo).not.toHaveProperty('subtitle')
    expect(session.getSnapshot().song?.poster.subtitle).toBe('Another Album')

    session.setTrackInfoField('album', '')

    expect(session.getSnapshot().song?.trackInfo).not.toHaveProperty('album')
    expect(session.getSnapshot().song?.poster).not.toHaveProperty('subtitle')
  })

  it('keeps the serial hidden until text is entered, renders any manual text, and hides it again when cleared', async () => {
    const session = await loadTaggedSong()

    expect(session.getSnapshot().song?.trackInfo).not.toHaveProperty('serial')
    expect(session.getSnapshot().song?.poster).not.toHaveProperty('serial')

    session.setTrackInfoField('serial', '  No. 09 / Limited  ')

    expect(session.getSnapshot().song?.trackInfo.serial).toBe('No. 09 / Limited')
    expect(session.getSnapshot().song?.poster.serial).toBe('No. 09 / Limited')
    expect(session.getSnapshot().song?.poster.subtitle).toBe('Synthetic Album')

    session.setTrackInfoField('serial', '   ')

    expect(session.getSnapshot().song?.trackInfo).not.toHaveProperty('serial')
    expect(session.getSnapshot().song?.poster).not.toHaveProperty('serial')
  })

  it('keeps manual text through playback, lyric edits and appearance changes, and resets it only for a newly selected song', async () => {
    const audio = createFakeAudioEngine()
    const session = createSession({ audioEngine: audio.audioEngine })
    await session.selectAudioFile(createAudioFile('synthetic-dawn.mp3'))

    session.setTrackInfoField('title', 'My Title')
    session.setTrackInfoField('artist', 'My Artist')
    session.setTrackInfoField('album', 'My Album')
    session.setTrackInfoField('year', '1998')
    session.setTrackInfoField('subtitle', 'My Subtitle')
    session.setTrackInfoField('serial', 'My Serial')

    session.setThemeStrategy('light-paper')
    session.setMotionLayerEnabled('paperGrain', false)
    session.setLayoutVisibility('showSubtitle', false)
    session.applyLyricsText('[00:00.00]Edited lyric line')
    await session.play()
    audio.setCurrentTime(1.2)
    session.samplePlaybackClock()
    session.pause()

    expect(session.getSnapshot().song?.trackInfo).toEqual({
      title: 'My Title',
      artist: 'My Artist',
      album: 'My Album',
      year: '1998',
      subtitle: 'My Subtitle',
      serial: 'My Serial',
    })
    expect(session.getSnapshot().song?.poster).toEqual({
      title: 'My Title',
      artist: 'My Artist',
      year: '1998',
      subtitle: 'My Subtitle',
      serial: 'My Serial',
    })

    await session.selectAudioFile(createAudioFile('synthetic-dawn.flac'))

    expect(session.getSnapshot().song?.trackInfo).toEqual({
      title: 'Synthetic Dawn',
      artist: 'Test Artist',
      album: 'Synthetic Album',
      year: '2026',
    })
    expect(session.getSnapshot().song?.poster).toEqual({
      title: 'Synthetic Dawn',
      artist: 'Test Artist',
      year: '2026',
      subtitle: 'Synthetic Album',
    })
  })

  it('fills fields that had no tag value without losing the filename title fallback', async () => {
    const session = createSession({
      mediaInspector: createInspectorReturning(
        Promise.resolve(
          createInspectedAudio({
            title: undefined,
            artist: undefined,
            album: undefined,
            year: undefined,
          }),
        ),
      ),
    })
    await session.selectAudioFile(createAudioFile('untagged-tone.mp3'))

    expect(session.getSnapshot().song?.trackInfo).toEqual({ title: 'untagged-tone' })

    session.setTrackInfoField('artist', 'Filled Artist')
    session.setTrackInfoField('album', 'Filled Album')
    session.setTrackInfoField('year', '1974')
    session.setTrackInfoField('serial', 'Side A')

    expect(session.getSnapshot().song?.trackInfo).toEqual({
      title: 'untagged-tone',
      artist: 'Filled Artist',
      album: 'Filled Album',
      year: '1974',
      serial: 'Side A',
    })
    expect(session.getSnapshot().song?.poster).toEqual({
      title: 'untagged-tone',
      artist: 'Filled Artist',
      year: '1974',
      subtitle: 'Filled Album',
      serial: 'Side A',
    })

    session.setTrackInfoField('subtitle', 'Filled Subtitle')

    expect(session.getSnapshot().song?.poster.subtitle).toBe('Filled Subtitle')
  })

  it('ignores text edits while no song is on the poster stage', () => {
    const session = createSession()
    const before = session.getSnapshot()

    session.setTrackInfoField('title', 'Nobody Is Playing')
    session.setTrackInfoField('artist', 'Ghost')

    expect(session.getSnapshot()).toBe(before)
  })
})

describe('MeloPlayerSession timed lyric sidecars', () => {
  const embeddedLyrics = '[00:00.00]Embedded line'
  const sidecarLyrics = '[00:00.00]Saved sidecar line'

  function createSidecarSession(lyricsSidecar: LyricsSidecarStorage) {
    const audio = createFakeAudioEngine({ durationSeconds: 10 })
    const session = new MeloPlayerSession({
      mediaInspector: createInspectorReturning(
        Promise.resolve(
          createInspectedAudio({}, undefined, {
            rawText: embeddedLyrics,
            synchronized: true,
          }),
        ),
      ),
      audioEngine: audio.audioEngine,
      coverAnalyzer: createDefaultCoverAnalyzer(),
      reducedMotion: createDefaultReducedMotionPreference(),
      lyricsFileReader: createInertLyricsFileReader(),
      lyricsSidecar,
    })
    return session
  }

  it('prefers only a timed sidecar when selecting a directory song', async () => {
    const sidecar = {
      read: vi.fn<LyricsSidecarStorage['read']>().mockResolvedValue({
        ok: true,
        text: sidecarLyrics,
      }),
      write: vi.fn<LyricsSidecarStorage['write']>().mockResolvedValue({ ok: true }),
    } satisfies LyricsSidecarStorage
    const session = createSidecarSession(sidecar)

    await session.selectAudioFile(createAudioFile('same-name.mp3'), 'directory')

    expect(sidecar.read).toHaveBeenCalledWith('same-name.mp3')
    expect(session.getSnapshot().lyrics).toEqual({
      kind: 'timed',
      rawText: sidecarLyrics,
      lines: [{ timeMs: 0, text: 'Saved sidecar line' }],
    })
  })

  it.each(['Plain text only', '[99:99.0000]Invalid timestamp', '[00:60.00]Seconds out of range'])(
    'falls back to embedded lyrics for a non-timed sidecar: %s',
    async (rawText) => {
      const sidecar = {
        read: vi.fn<LyricsSidecarStorage['read']>().mockResolvedValue({ ok: true, text: rawText }),
        write: vi.fn<LyricsSidecarStorage['write']>().mockResolvedValue({ ok: true }),
      } satisfies LyricsSidecarStorage
      const session = createSidecarSession(sidecar)

      await session.selectAudioFile(createAudioFile('same-name.mp3'), 'directory')

      expect(session.getSnapshot().lyrics).toEqual({
        kind: 'timed',
        rawText: embeddedLyrics,
        lines: [{ timeMs: 0, text: 'Embedded line' }],
      })
    },
  )

  it('writes and overwrites only successfully parsed timed text for directory songs', async () => {
    const sidecar = {
      read: vi.fn<LyricsSidecarStorage['read']>().mockResolvedValue({ ok: true, text: null }),
      write: vi.fn<LyricsSidecarStorage['write']>().mockResolvedValue({ ok: true }),
    } satisfies LyricsSidecarStorage
    const session = createSidecarSession(sidecar)
    await session.selectAudioFile(createAudioFile('same-name.mp3'), 'directory')

    session.applyLyricsText('[00:01.00]First saved line')
    await vi.waitFor(() => expect(sidecar.write).toHaveBeenCalledTimes(1))
    expect(sidecar.write).toHaveBeenLastCalledWith('same-name.mp3', '[00:01.00]First saved line')

    session.applyLyricsText('Plain text is valid but unsynchronized')
    session.applyLyricsText('[00:01.0000]Invalid timestamp with readable text')
    await Promise.resolve()
    expect(sidecar.write).toHaveBeenCalledTimes(1)

    session.applyLyricsText('[00:02.00]Replacement line')
    await vi.waitFor(() => expect(sidecar.write).toHaveBeenCalledTimes(2))
    expect(sidecar.write).toHaveBeenLastCalledWith('same-name.mp3', '[00:02.00]Replacement line')
  })

  it('serializes overlapping saves so the newest valid lyric is written last', async () => {
    let releaseFirstWrite!: () => void
    const firstWrite = new Promise<void>((resolve) => {
      releaseFirstWrite = resolve
    })
    const writtenTexts: string[] = []
    const sidecar = {
      read: vi.fn<LyricsSidecarStorage['read']>().mockResolvedValue({ ok: true, text: null }),
      write: vi.fn<LyricsSidecarStorage['write']>(async (_fileName, rawText) => {
        writtenTexts.push(rawText)
        if (writtenTexts.length === 1) {
          await firstWrite
        }
        return { ok: true }
      }),
    } satisfies LyricsSidecarStorage
    const session = createSidecarSession(sidecar)
    await session.selectAudioFile(createAudioFile('same-name.mp3'), 'directory')

    session.applyLyricsText('[00:01.00]Earlier line')
    await vi.waitFor(() => expect(sidecar.write).toHaveBeenCalledTimes(1))
    session.applyLyricsText('[00:02.00]Latest line')
    releaseFirstWrite()

    await vi.waitFor(() => expect(sidecar.write).toHaveBeenCalledTimes(2))
    expect(writtenTexts).toEqual(['[00:01.00]Earlier line', '[00:02.00]Latest line'])
  })

  it('does not cancel an already-applied timed save when a later plain-text edit is applied', async () => {
    const sidecar = {
      read: vi.fn<LyricsSidecarStorage['read']>().mockResolvedValue({ ok: true, text: null }),
      write: vi.fn<LyricsSidecarStorage['write']>().mockResolvedValue({ ok: true }),
    } satisfies LyricsSidecarStorage
    const session = createSidecarSession(sidecar)
    await session.selectAudioFile(createAudioFile('same-name.mp3'), 'directory')

    session.applyLyricsText('[00:01.00]Applied timed line')
    session.applyLyricsText('A later plain-text edit')

    await vi.waitFor(() => expect(sidecar.write).toHaveBeenCalledTimes(1))
    expect(sidecar.write).toHaveBeenCalledWith('same-name.mp3', '[00:01.00]Applied timed line')
  })

  it('does not access sidecars for a regular single-file selection', async () => {
    const sidecar = {
      read: vi.fn<LyricsSidecarStorage['read']>().mockResolvedValue({ ok: true, text: null }),
      write: vi.fn<LyricsSidecarStorage['write']>().mockResolvedValue({ ok: true }),
    } satisfies LyricsSidecarStorage
    const session = createSidecarSession(sidecar)
    await session.selectAudioFile(createAudioFile('same-name.mp3'))

    session.applyLyricsText('[00:01.00]Valid line')

    expect(sidecar.read).not.toHaveBeenCalled()
    expect(sidecar.write).not.toHaveBeenCalled()
  })

  it('reports sidecar write failures after applying the valid lyrics', async () => {
    const sidecar = {
      read: vi.fn<LyricsSidecarStorage['read']>().mockResolvedValue({ ok: true, text: null }),
      write: vi.fn<LyricsSidecarStorage['write']>().mockResolvedValue({
        ok: false,
        reason: 'unwritable',
      }),
    } satisfies LyricsSidecarStorage
    const session = createSidecarSession(sidecar)
    await session.selectAudioFile(createAudioFile('same-name.mp3'), 'directory')

    session.applyLyricsText('[00:01.00]Valid line')

    await vi.waitFor(() =>
      expect(session.getSnapshot().lyricsError).toContain('同目录 LRC 保存失败'),
    )
    expect(session.getSnapshot().lyrics.kind).toBe('timed')
  })
})
