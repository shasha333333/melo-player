import { afterEach, expect, test, vi } from 'vitest'

import { AtmosphereAudio } from './AtmosphereAudio'
import { initializeRenderer, trackAllocation } from './rendererSetup'
import { Plate } from './surfaces'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

test('failed setup unwinds allocations before a fallback takes ownership', () => {
  const order: string[] = []
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({ setTransform() {} }),
    remove: () => order.push('plate'),
  }
  vi.stubGlobal('document', { createElement: () => canvas })
  const pass = { dispose: () => order.push('pass') }
  expect(() => initializeRenderer(() => {
    new Plate(100, 100)
    trackAllocation(pass)
    throw new Error('no second surface')
  })).toThrow('no second surface')
  expect(order).toEqual(['pass', 'plate'])
  expect(canvas.width).toBe(0)

  const fallback = initializeRenderer(() => {
    const plate = new Plate(80, 80)
    return { draw() {}, dispose: () => plate.dispose() }
  })
  expect(canvas.width).toBe(80)
  fallback?.dispose()
  expect(order).toEqual(['pass', 'plate', 'plate'])
})

test('seek bursts keep only the latest position and one fading path, reset cancels pending work', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('window', globalThis)
  const audio = new AtmosphereAudio()
  const ctx = {
    currentTime: 0,
    createGain: () => ({
      context: ctx,
      gain: {
        value: 1,
        cancelScheduledValues() {},
        setValueAtTime() {},
        setTargetAtTime() {},
      },
      connect: (node: AudioNode) => node,
      disconnect() {},
    }),
  }
  let position = 0
  const live = new Set<number>()
  const starts: number[] = []
  audio.attach(ctx as unknown as AudioContext, ctx.createGain() as unknown as AudioNode, () => position)
  audio.setSound((_ctx, _source, _wet, seconds) => {
    starts.push(seconds)
    live.add(seconds)
    return { dry: 1, resetOnSeek: true, dispose: () => live.delete(seconds) }
  }, 0.7)
  position = 1
  audio.markPositionChange()
  position = 2
  audio.markPositionChange()
  await Promise.resolve()
  expect(starts).toEqual([0, 2])
  position = 3
  audio.markPositionChange()
  await Promise.resolve()
  expect([...live]).toEqual([2, 3])
  vi.advanceTimersByTime(250)
  expect([...live]).toEqual([3])

  position = 4
  audio.markPositionChange()
  audio.reset()
  await Promise.resolve()
  expect([...live]).toEqual([])
  expect(starts).toEqual([0, 2, 3])
  expect(vi.getTimerCount()).toBe(0)
})
