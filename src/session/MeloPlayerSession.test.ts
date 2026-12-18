import { describe, expect, it, vi } from 'vitest'

import {
  MeloPlayerSession,
  type MeloPlayerSessionPorts,
  type MeloPlayerSessionState,
} from './MeloPlayerSession'
import type {
  AudioEngine,
  AudioEngineEvent,
  AudioTagSnapshot,
  CoverAnalysis,
  CoverAnalyzer,
  CoverArtwork,
  InspectedAudio,
  MediaInspector,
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

function createFakeAudioEngine(options: { durationSeconds?: number } = {}) {
  let currentTime = 0
  let ended = false
  const durationSeconds = options.durationSeconds ?? DEFAULT_DURATION_SECONDS
  const listeners = new Set<(event: AudioEngineEvent) => void>()

  const audioEngine: AudioEngine = {
    load: vi.fn(async () => ({ durationSeconds })),
    unload: vi.fn(),
    play: vi.fn(async () => {
      ended = false
    }),
    pause: vi.fn(() => {}),
    restart: vi.fn(() => {
      currentTime = 0
      ended = false
    }),
    getCurrentTime: vi.fn(() => currentTime),
    isEnded: vi.fn(() => ended),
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
    ...overrides,
  })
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
      theme: {
        strategy: 'follow-cover',
        polarity: 'light-paper',
        tokens: LIGHT_PAPER_PALETTE,
      },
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

describe('MeloPlayerSession theme and cover', () => {
  function createThemedSession(analysis: CoverAnalysis | Error, cover = EMBEDDED_COVER) {
    const analyzer = createFakeCoverAnalyzer(analysis)
    const audio = createFakeAudioEngine()
    const session = new MeloPlayerSession({
      mediaInspector: createInspectorReturning(Promise.resolve(createInspectedAudio({}, cover))),
      audioEngine: audio.audioEngine,
      coverAnalyzer: analyzer.coverAnalyzer,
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
      tokens: {
        ...LIGHT_PAPER_PALETTE,
        '--bg-center': 'rgb(214, 194, 172)',
        '--bg-edge': 'rgb(186, 180, 172)',
      },
    })
  })

  it('chooses dark-gallery below the luminance threshold and applies the dark palette with derived background and shadow tokens', async () => {
    const { session } = createThemedSession(DARK_TONE)

    await session.selectAudioFile(createAudioFile())

    expect(session.getSnapshot().song?.cover).toBe(EMBEDDED_COVER)
    expect(session.getSnapshot().theme).toEqual({
      strategy: 'follow-cover',
      polarity: 'dark-gallery',
      tokens: {
        ...DARK_GALLERY_PALETTE,
        '--bg-center': 'rgb(27, 36, 45)',
        '--bg-edge': 'rgb(11, 14, 18)',
      },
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

  it('clamps light-paper derived colors at the palette limits', async () => {
    const { session } = createThemedSession({
      averageRgb: { r: 255, g: 255, b: 255 },
      luminance: 1,
    })

    await session.selectAudioFile(createAudioFile())

    expect(session.getSnapshot().theme.tokens['--bg-center']).toBe('rgb(250, 248, 244)')
    expect(session.getSnapshot().theme.tokens['--bg-edge']).toBe('rgb(241, 241, 241)')
    expect(session.getSnapshot().theme.tokens['--bg-center']).not.toBe('#f4f2ec')
  })

  it('clamps dark-gallery derived colors at the palette limits', async () => {
    const { session } = createThemedSession({
      averageRgb: { r: 0, g: 0, b: 0 },
      luminance: 0,
    })

    await session.selectAudioFile(createAudioFile())

    expect(session.getSnapshot().theme.tokens['--bg-center']).toBe('rgb(18, 18, 20)')
    expect(session.getSnapshot().theme.tokens['--bg-edge']).toBe('rgb(8, 8, 10)')
    expect(session.getSnapshot().theme.tokens['--shadow-rgb']).toBe('0, 0, 0')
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
    })

    await session.selectAudioFile(createAudioFile('first.mp3'))
    expect(session.getSnapshot().theme.polarity).toBe('dark-gallery')
    expect(session.getSnapshot().theme.tokens['--bg-center']).toBe('rgb(27, 36, 45)')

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
      tokens: {
        ...LIGHT_PAPER_PALETTE,
        '--bg-center': 'rgb(214, 194, 172)',
        '--bg-edge': 'rgb(186, 180, 172)',
      },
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
    expect(session.getSnapshot().theme.tokens['--bg-edge']).toBe('rgb(186, 180, 172)')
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
    })

    await session.selectAudioFile(createAudioFile('first.mp3'))
    expect(session.getSnapshot().theme.polarity).toBe('light-paper')
    expect(session.getSnapshot().theme.tokens['--bg-center']).toBe('rgb(214, 194, 172)')

    nextTone = DARK_TONE
    await session.selectAudioFile(createAudioFile('second.mp3'))
    expect(session.getSnapshot().theme.strategy).toBe('follow-cover')
    expect(session.getSnapshot().theme.polarity).toBe('dark-gallery')
    expect(session.getSnapshot().theme.tokens['--bg-center']).toBe('rgb(27, 36, 45)')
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
    expect(session.getSnapshot().theme.tokens['--bg-center']).toBe('rgb(27, 36, 45)')
  })
})
