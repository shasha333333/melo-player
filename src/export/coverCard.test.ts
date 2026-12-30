import { describe, expect, it } from 'vitest'

import { COVER_CARD, coverCardTop, layoutTitle } from './coverCard'
import { cropBox } from './coverDesigns'
import { coverFileNameFor } from './coverFileName'
import { COVER_LAYOUT_DEFAULTS, normalizeCoverLayout } from './coverLayout'

const measure = (text: string, size: number) => text.length * size * 0.8

describe('layoutTitle', () => {
  it('keeps a short title on one line at the default layout size', () => {
    expect(layoutTitle('Garden', measure)).toEqual({
      fontSize: COVER_LAYOUT_DEFAULTS.titleSize,
      lines: ['Garden'],
    })
  })

  it('uses the requested title size when the line fits', () => {
    expect(layoutTitle('Garden', measure, 80)).toEqual({ fontSize: 80, lines: ['Garden'] })
  })

  it('wraps a long title into two lines inside the title area', () => {
    const { fontSize, lines } = layoutTitle("Sgt. Pepper's Lonely Hearts Club Band", measure)
    expect(lines).toHaveLength(2)
    expect(lines.length * fontSize * 1.2).toBeLessThanOrEqual(COVER_CARD.titleMaxHeight)
  })

  it('truncates a title that cannot fit', () => {
    const { lines } = layoutTitle('word '.repeat(60), measure)
    expect(lines).toHaveLength(2)
    expect(lines[1].endsWith('…')).toBe(true)
  })

  it('keeps the block inside the canvas at any offset', () => {
    for (const offsetY of [-100, 0, 100]) {
      const layout = { ...COVER_LAYOUT_DEFAULTS, offsetY }
      const top = coverCardTop(1, 80, layout)
      expect(top).toBeGreaterThanOrEqual(0)
      expect(top + layout.artSize + layout.titleGap + 96 + 16 + 53).toBeLessThanOrEqual(
        COVER_CARD.height,
      )
    }
  })
})

describe('normalizeCoverLayout', () => {
  it('falls back to defaults and clamps out-of-range values', () => {
    expect(normalizeCoverLayout(null)).toEqual(COVER_LAYOUT_DEFAULTS)
    expect(normalizeCoverLayout({ artSize: 9999, titleGap: 'x' })).toEqual({
      ...COVER_LAYOUT_DEFAULTS,
      artSize: 820,
    })
  })
})

it('preserves legacy sizing and restricts crop focus to available source pixels', () => {
  const layout = normalizeCoverLayout({
    artSize: 670, design: 'constructor', source: 'broken', focusX: 120, focusY: 25,
  })
  expect(layout).toMatchObject({ artSize: 670, design: 'classic', source: 'artwork', focusX: 100 })
  expect(cropBox(1200, 800, 1, layout)).toEqual({ x: 400, y: 0, w: 800, h: 800 })
  expect(cropBox(1600, 1300, 16 / 9, layout)).toEqual({ x: 0, y: 100, w: 1600, h: 900 })
})

describe('coverFileNameFor', () => {
  it('reuses the video name with a png extension', () => {
    expect(coverFileNameFor('D:\\Media\\Videos\\单曲--A - B.mp4')).toBe('单曲--A - B.png')
    expect(coverFileNameFor('D:/Videos/v1.2--A - B.mkv')).toBe('v1.2--A - B.png')
  })
})
