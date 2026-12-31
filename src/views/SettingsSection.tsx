import { useId, useState, type ReactNode } from 'react'

import { SettingsIcon } from './SettingsIcon'

const KEY = 'melo-player.settings-folds.v1'

const DEFAULT_FOLDS = ['motion', 'lyric-filter', 'lyric-font', 'lyric-shortcuts']

function collapsedGroups() {
  try {
    const groups: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (Array.isArray(groups)) return new Set(groups.filter((item): item is string => typeof item === 'string'))
  } catch { /* Storage is optional. */ }
  return new Set(DEFAULT_FOLDS)
}

function rememberGroup(name: string, expanded: boolean) {
  try {
    const groups = collapsedGroups()
    if (expanded) groups.delete(name)
    else groups.add(name)
    localStorage.setItem(KEY, JSON.stringify(Array.from(groups)))
  } catch { /* Keep the current in-memory state. */ }
}

interface SettingsSectionProps {
  name: string
  title: string
  summary?: string
  error?: string | null
  onReset?: () => void
  resetDisabled?: boolean
  children: ReactNode
}

/** Leave the control tree mounted when folded so file choices, drafts and focus state survive. */
export function SettingsSection({ name, title, summary, error, onReset, resetDisabled, children }: SettingsSectionProps) {
  const label = useId()
  const [expanded, setExpanded] = useState(() => !!error || !collapsedGroups().has(name))
  const [previousError, setPreviousError] = useState(error)
  if (previousError !== error) {
    setPreviousError(error)
    if (error) setExpanded(true)
  }
  return (
    <section className="panel-section settings-section" aria-labelledby={label}>
      <details
        open={expanded}
        onToggle={(event) => {
          if (event.target !== event.currentTarget) return
          const next = event.currentTarget.open
          if (next === expanded) return
          setExpanded(next)
          rememberGroup(name, next)
        }}
      >
        <summary>
          <h2 className="panel-label" id={label}>
            {title}
            {summary && <span className="settings-section__summary" title={summary} aria-hidden="true">{summary}</span>}
          </h2>
        </summary>
        {children}
      </details>
      {onReset && (
        <button data-action={'reset-' + name} className="settings-reset" type="button" title={'恢复默认' + title}
          aria-label={'恢复默认' + title} disabled={resetDisabled} onClick={onReset}>
          <SettingsIcon name="reset" />
        </button>
      )}
    </section>
  )
}
