import { expect, it, vi } from 'vitest'
import type { AlignmentPorts, AlignmentSource } from './contracts'
import { AlignmentController } from './AlignmentController'
import { planLines, rangeTiming, validate } from './timeline'

const source: AlignmentSource = {
  file: new File([], 'clip.wav'), durationMs: 4000, offsetMs: 300,
  lyrics: {
    kind: 'timed', rawText: '[00:01.00]好啊',
    lines: [{ timeMs: 1000, text: '好啊' }],
  },
}
const spans = [
  { from: 0, to: 1, startMs: 200, endMs: 1400 },
  { from: 1, to: 2, startMs: 1780, endMs: 2100 },
]

it('keeps sustained durations and the silence between words, applying song offset only to PCM', () => {
  const line = planLines(source).windows[0]
  expect(line).toMatchObject({ start: 1300, end: 4000, shift: 0 })
  expect(validate(line, spans)).toEqual(spans)
  const { starts, widths } = rangeTiming(['好', '啊'], spans)
  expect(widths[0]).toBeCloseTo(1.2)
  expect(starts[1]).toBeCloseTo(1.78)
  expect(validate(line, [spans[0]])).toBeUndefined()
  expect(validate(line, [spans[0], { ...spans[1], startMs: 900 }])).toBeUndefined()
  expect(validate({ ...line, text: '🌸好啊' }, spans)).toBeUndefined()
})

it('keeps native lines and translations out of inference', () => {
  const { windows } = planLines({ ...source, lyrics: { ...source.lyrics, lines: [
    { timeMs: 0, text: '<00:00.10>好<00:00.60>啊' },
    { timeMs: 1000, text: '好啊' },
    { timeMs: 1000, text: 'OK' },
  ] } })
  expect(windows.map(line => line.text)).toEqual(['好啊'])
})

function controller(align: AlignmentPorts['engine']['align'], read: AlignmentPorts['storage']['read'] = async () => undefined) {
  const write = vi.fn(async () => {})
  const app = new AlignmentController({
    identify: async () => 'song:version', decode: async () => new Float32Array(96000),
    engine: { connect: async () => ({ revision: 'test', compatibleRevisions: ['old'], refine: true }), align, disconnect() {} },
    storage: { read, write, clear: async () => {} }, preference() {},
  }, true)
  app.select(source)
  return { app, write }
}

it('keeps compatible cached lines and identifies estimates only on the retried line', async () => {
  const align = vi.fn(async () => [{ ...spans[0], estimated: true }, spans[1]])
  const { app } = controller(align, async () => ({ revision: 'old', lines: { 1000: { base: spans } } }))
  app.select({ ...source, offsetMs: 0, durationMs: 6000, lyrics: {
    ...source.lyrics, lines: [...source.lyrics.lines, { timeMs: 3500, text: '再见' }],
  } })
  await vi.waitFor(() => expect(app.snapshot().busy).toBe(false))
  await app.connect('test')
  await app.generate()
  expect(align).toHaveBeenCalledOnce()
  expect(app.snapshot().done).toBe(2)
  expect(app.diagnostics()).toContain('lrcMs=3500 clipMs=2500 ok units=2 estimatedUnits=1')
})

it.each(['change', 'record'] as const)('discards late results on %s', async action => {
  let finish!: (value: typeof spans) => void
  const align = vi.fn(() => new Promise<typeof spans>(resolve => { finish = resolve }))
  const { app, write } = controller(align)
  await vi.waitFor(() => expect(app.snapshot().busy).toBe(false))
  await app.connect('test')
  const task = app.generate()
  await vi.waitFor(() => expect(align).toHaveBeenCalledOnce())
  if (action === 'change') app.select(null)
  else app.lock(true)
  finish(spans)
  await task
  expect(write).not.toHaveBeenCalled()
  expect(app.snapshot().timeline.size).toBe(0)
})

it('defers a late line until seeking, then holds the same snapshot while recording', async () => {
  const { app } = controller(async () => spans)
  await vi.waitFor(() => expect(app.snapshot().busy).toBe(false))
  await app.connect('test')
  app.position(1700)
  await app.generate()
  expect(app.snapshot().timeline.size).toBe(0)
  app.lock(true)
  app.position(0, true)
  expect(app.snapshot().timeline.size).toBe(0)
  app.lock(false)
  app.position(1500, true)
  expect(app.snapshot().timeline.get(1000)?.spans).toEqual(spans)
})
