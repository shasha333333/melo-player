import { describe, expect, it, vi } from 'vitest'

import { MeloPlayerSession, type MeloPlayerSessionState } from './MeloPlayerSession'
import type { AudioTagSnapshot, InspectedAudio, MediaInspector } from './ports'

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

describe('MeloPlayerSession', () => {
  it('starts on the start screen with no loading, error or song', () => {
    const session = new MeloPlayerSession({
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
    const session = new MeloPlayerSession({ mediaInspector })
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
        playback: { status: 'paused', positionSeconds: 0 },
      },
    })
    expect(snapshots.length).toBeGreaterThanOrEqual(2)
  })

  it('falls back to the filename without its extension when the title tag is missing or blank', async () => {
    const session = new MeloPlayerSession({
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
    const session = new MeloPlayerSession({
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
    const session = new MeloPlayerSession({ mediaInspector })

    await session.selectAudioFile(createAudioFile('broken.mp3'))

    expect(session.getSnapshot()).toMatchObject({
      screen: 'start',
      loadingFileName: null,
      song: null,
    })
    expect(session.getSnapshot().errorMessage).toContain('broken.mp3')
    expect(session.getSnapshot().errorMessage).not.toContain('unsupported audio container')

    await session.selectAudioFile(createAudioFile('synthetic-dawn.mp3'))

    expect(session.getSnapshot()).toMatchObject({
      screen: 'poster',
      errorMessage: null,
      song: { poster: { title: 'Synthetic Dawn' } },
    })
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
    const session = new MeloPlayerSession({ mediaInspector: { inspect } })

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
})
