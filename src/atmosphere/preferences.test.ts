import { expect, test } from 'vitest'
import { lockKeys, lyricSelection, lyricStyles } from '../config/mixOptions'
import { shuffleMix } from './mixLibrary'
import { colorSet } from './colorSet'
import { paletteFor } from './painting'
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

test('v4 preserves custom lyrics and only shuffles unlocked settings', () => {
  const options = lyricSelection({ ...lyricStyles.cinema, glow: true })
  const mix = { ...preset('room'), ...options, colors: 'indigo' as const, arrangement: 'split' as const }
  const restored = decodePreferences(JSON.stringify({ version: 4, ...mix }))
  expect(restored).toEqual(mix)
  const shuffled = shuffleMix(restored, lockKeys.filter((key) => key !== 'background'))
  expect(shuffled.background).not.toBe('room')
  expect({ ...shuffled, background: 'room' }).toEqual(mix)
  expect(matchingPreset(shuffled)).toBe('custom')
  expect(lyricSelection(lyricStyles.spring)).toEqual({ lyrics: 'spring', detail: null })
})

test('fixed artwork colors retain readable ink in both theme polarities', () => {
  function luminance(hex: string) {
    const channels = [1, 3, 5].map((index) => {
      const c = parseInt(hex.slice(index, index + 2), 16) / 255
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
  }
  for (const polarity of ['light-paper', 'dark-gallery'] as const) {
    const original = paletteFor(null, polarity)
    for (const palette of ['celadon', 'indigo', 'amber'] as const) {
      for (const tone of ['original', 'warm', 'cool'] as const) {
        const { ink, ground } = colorSet(original, palette, tone)
        const [low, high] = [luminance(ink), luminance(ground)].sort((a, b) => a - b)
        expect((high + 0.05) / (low + 0.05)).toBeGreaterThan(4.5)
      }
    }
  }
})
