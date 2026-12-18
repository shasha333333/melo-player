import { useId, useState } from 'react'

import type { ThemeStrategy } from '../theme/posterTheme'

interface SettingsDrawerProps {
  readonly themeStrategy: ThemeStrategy
  readonly coverMissing: boolean
  readonly coverColorUnavailable: boolean
  readonly onSelectTheme: (strategy: ThemeStrategy) => void
}

const THEME_OPTIONS: ReadonlyArray<{ readonly strategy: ThemeStrategy; readonly label: string }> = [
  { strategy: 'follow-cover', label: '跟随封面' },
  { strategy: 'light-paper', label: '亮纸' },
  { strategy: 'dark-gallery', label: '暗场' },
]

export function SettingsDrawer({
  themeStrategy,
  coverMissing,
  coverColorUnavailable,
  onSelectTheme,
}: SettingsDrawerProps) {
  const [isOpen, setIsOpen] = useState(false)
  const panelId = useId()

  return (
    <div className="ui-control-anchor">
      <button
        className="floating-toggle-btn"
        type="button"
        aria-label="设置"
        aria-expanded={isOpen}
        aria-controls={panelId}
        title="展开/收起设置"
        onClick={() => {
          setIsOpen((open) => !open)
        }}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      </button>

      <aside id={panelId} className="control-panel" aria-label="设置面板" hidden={!isOpen}>
        <section className="panel-section" aria-labelledby={`${panelId}-theme-heading`}>
          <h2 id={`${panelId}-theme-heading`} className="panel-label">
            主题色逻辑
          </h2>
          <div className="mode-switch-grid" role="group" aria-label="主题策略">
            {THEME_OPTIONS.map((option) => {
              const isActive = themeStrategy === option.strategy
              return (
                <button
                  key={option.strategy}
                  className={isActive ? 'mode-btn active' : 'mode-btn'}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => {
                    onSelectTheme(option.strategy)
                  }}
                >
                  {option.label}
                </button>
              )
            })}
          </div>
        </section>

        {coverMissing && (
          <section className="panel-section" aria-labelledby={`${panelId}-cover-heading`}>
            <h2 id={`${panelId}-cover-heading`} className="panel-label">
              封面素材
            </h2>
            <p className="panel-hint">未检测到内嵌封面，当前显示中性占位封面。</p>
            <p className="panel-hint panel-hint--muted">
              补上封面后，「跟随封面」会按新封面重新取色。
            </p>
          </section>
        )}

        {!coverMissing && coverColorUnavailable && (
          <section className="panel-section" aria-labelledby={`${panelId}-cover-heading`}>
            <h2 id={`${panelId}-cover-heading`} className="panel-label">
              封面素材
            </h2>
            <p className="panel-hint">内嵌封面无法读取或取色，已使用内置配色。</p>
          </section>
        )}
      </aside>
    </div>
  )
}
