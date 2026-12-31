import { shortcutLabel } from '../config/shortcuts'
import { LOCK_LABELS, lockKeys } from '../config/mixOptions'
import type { AtmosphereControls } from '../atmosphere/useAtmosphere'
import { SettingsSection } from './SettingsSection'

export function MixSettings({ controls }: { controls: AtmosphereControls }) {
  const { locks } = controls
  return (
    <SettingsSection name="shuffle" title="随机锁定" summary={'已锁定 ' + locks.length + ' 项'}
      resetDisabled={locks.length === 1 && locks[0] === 'sound'} onReset={controls.resetLocks}>
      <p className="panel-hint">勾选要保留的项目。手选和还原不受锁定影响。</p>
      <div className="mix-toggles">
        {lockKeys.map((key) => (
          <label key={key}>
            <input type="checkbox" aria-label={'锁定' + LOCK_LABELS[key]}
              checked={locks.includes(key)} onChange={() => controls.toggleLock(key)} />
            {LOCK_LABELS[key]}
          </label>
        ))}
      </div>
      <p className="panel-hint panel-hint--muted">点击顶部随机按钮应用，按 {shortcutLabel('randomBackground')} 只随机背景。</p>
    </SettingsSection>
  )
}
