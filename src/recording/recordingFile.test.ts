import { describe, expect, it } from 'vitest'

import {
  buildRecordingFileName,
  formatRecordingTimestamp,
  RECORDING_TITLE_FALLBACK,
  sanitizeRecordingTitle,
} from './recordingFile'

describe('recording file names', () => {
  it('builds the agreed name with a local timestamp', () => {
    const date = new Date(2026, 11, 20, 9, 5, 7)
    expect(formatRecordingTimestamp(date)).toBe('20261220-090507')
    expect(buildRecordingFileName('Synthetic Dawn', date)).toBe(
      'Melo Player - Synthetic Dawn - 20261220-090507.mp4',
    )
  })

  it('keeps non-Latin titles intact', () => {
    expect(sanitizeRecordingTitle('夜の曲 — 第一幕')).toBe('夜の曲 — 第一幕')
  })

  it('replaces Windows-illegal characters and control characters', () => {
    expect(sanitizeRecordingTitle('AC/DC: <Live> | "Best?" *')).toBe('AC_DC_ _Live_ _ _Best')
    expect(sanitizeRecordingTitle('line\nbreak\tand\u0000nul')).toBe('line_break_and_nul')
  })

  it('strips leading and trailing dots, spaces and stray underscores', () => {
    expect(sanitizeRecordingTitle('  . .My Song. .  ')).toBe('My Song')
    expect(sanitizeRecordingTitle('...')).toBe(RECORDING_TITLE_FALLBACK)
    expect(sanitizeRecordingTitle('  /  ')).toBe(RECORDING_TITLE_FALLBACK)
  })

  it('falls back for an empty or whitespace-only title', () => {
    expect(sanitizeRecordingTitle('')).toBe(RECORDING_TITLE_FALLBACK)
    expect(sanitizeRecordingTitle(' \t \n ')).toBe(RECORDING_TITLE_FALLBACK)
  })

  it('caps very long titles so the file name stays manageable', () => {
    const sanitized = sanitizeRecordingTitle('a'.repeat(300))
    expect(sanitized).toHaveLength(120)
  })
})
