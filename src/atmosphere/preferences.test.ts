import { expect, test } from 'vitest'
import { decodePreferences, matchingPreset, preset } from './preferences'

test('legacy modes restore only their paired effects, including a suspended mix', () => {
  const legacy = (mode: string, percent: number) =>
    decodePreferences(JSON.stringify({ version: 1, mode, percent }))
  expect(legacy('bloom', 0)).toMatchObject({
    background: 'bloom', lyrics: 'bloom', sound: 'original',
    strength: { background: 0, lyrics: 0, sound: 0 },
  })
  expect(legacy('room', 44)).toMatchObject({
    background: 'room', lyrics: 'original', sound: 'room', strength: { sound: 44 },
  })
  expect(matchingPreset(legacy('ink', 72))).toBe('ink')
})

test('invalid fields do not discard other choices or allow unknown modules', () => {
  const mix = decodePreferences(JSON.stringify({
    version: 2, background: 'vinyl', lyrics: 'constructor', sound: 'room',
    strength: { background: -10, lyrics: 'bad', sound: 84 },
  }))
  expect(mix).toMatchObject({
    background: 'vinyl', lyrics: 'original', sound: 'room',
    strength: { background: 0, lyrics: 72, sound: 84 },
  })
  expect(matchingPreset(mix)).toBe('custom')
  expect(decodePreferences('{')).toEqual(preset('original'))
})

test('upgrades paired optics and film while v3 keeps explicit overrides independent', () => {
  const v2 = (background: string) => decodePreferences(JSON.stringify({
    version: 2, background, lyrics: 'orbit', sound: 'room', strength: { background: 31 },
  }))
  expect(v2('glass')).toMatchObject({ coating: 'glass', strength: { coating: 31 } })
  expect(v2('film').finish.leak).toBe(31)
  expect(v2('cinema').finish.matte).toBe(31)
  const mix = { ...v2('haze'), coating: 'original', visualizer: 'wave' }
  mix.finish.grain = 0
  expect(decodePreferences(JSON.stringify({ version: 3, ...mix }))).toEqual(mix)
})
