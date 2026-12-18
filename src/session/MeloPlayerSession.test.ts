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

function createInspectedAudio(overrides: Partial<AudioTagSnapshot> = {}): InspectedAudio {
  return {
    tags: {
      title: 'Synthetic Dawn',
      artist: 'Test Artist',
      album: 'Synthetic Album',
      year: '2026',
      ...overrides,
    },
  }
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
    })
  })

  it('shows loading while inspecting the chosen audio then enters the paused poster stage with tag info', async () => {
    let resolveInspection!: (value: InspectedAudio) => void
    const inspection = new Promise<InspectedAudio>((resolve) => {
      resolveInspection = resolve
    })
    const mediaInspector = createInspectorReturning(inspection)
    const audio = createFakeAudioEngine()
    const session = new MeloPlayerSession({ mediaInspector, audioEngine: audio.audioEngine })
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
    expect(session.getSnapshot()).toEqual({
      screen: 'poster',
      loadingFileName: null,
      errorMessage: null,
      song: {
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
      },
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
    const session = new MeloPlayerSession({ mediaInspector, audioEngine: audio.audioEngine })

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
