import { memo, useId, useState } from 'react'

import type { TrackInfo, TrackInfoField } from '../session/MeloPlayerSession'
import { SettingsSection } from './SettingsSection'

interface TrackInfoEditorProps {
  readonly trackInfo: TrackInfo
  readonly onSetField: (field: TrackInfoField, value: string) => void
}

const TRACK_INFO_FIELDS: ReadonlyArray<{
  readonly field: TrackInfoField
  readonly label: string
  readonly hint?: string
}> = [
  { field: 'title', label: '标题' },
  { field: 'artist', label: '艺术家' },
  { field: 'album', label: '专辑' },
  { field: 'year', label: '年份' },
  {
    field: 'subtitle',
    label: '副标题',
    hint: '留空时沿用专辑名。',
  },
  {
    field: 'serial',
    label: '编号',
    hint: '留空时隐藏编号。',
  },
]

export const TrackInfoEditor = memo(function TrackInfoEditor({ trackInfo, onSetField }: TrackInfoEditorProps) {
  const headingId = useId()
  // Keep the raw text of the focused field so a half-typed value such as
  // "New " never loses its trailing space to the session's trimming. The
  // session stays authoritative: blur and song changes show its value again.
  const [draft, setDraft] = useState<{ field: TrackInfoField; text: string } | null>(null)

  return (
    <SettingsSection name="track" title="歌曲文字" summary={trackInfo.title}>
      <div className="track-info-fields">
        {TRACK_INFO_FIELDS.map(({ field, label, hint }) => {
          const inputId = `${headingId}-${field}`
          const hintId = hint === undefined ? undefined : `${inputId}-hint`
          const committed = trackInfo[field] ?? ''
          const value = draft?.field === field ? draft.text : committed

          return (
            <div key={field} className="track-info-field">
              <label className="track-info-label" htmlFor={inputId}>
                {label}
              </label>
              <input
                id={inputId}
                name={field}
                className="track-info-input"
                type="text"
                value={value}
                autoComplete="off"
                spellCheck={false}
                aria-describedby={hintId}
                onChange={(event) => {
                  const text = event.currentTarget.value
                  setDraft({ field, text })
                  onSetField(field, text)
                }}
                onFocus={() => {
                  setDraft({ field, text: committed })
                }}
                onBlur={() => {
                  setDraft((current) => (current?.field === field ? null : current))
                }}
              />
              {hint !== undefined && (
                <p id={hintId} className="panel-hint panel-hint--muted track-info-hint">
                  {hint}
                </p>
              )}
            </div>
          )
        })}
      </div>
    </SettingsSection>
  )
})
