import { shortcutLabel } from '../config/shortcuts'
import { LOCK_LABELS, lockDetails, lockGroups, type Lock } from '../config/mixOptions'
import type { AtmosphereControls } from '../atmosphere/useAtmosphere'
import { SettingsSection } from './SettingsSection'

export function MixSettings({ controls }: { controls: AtmosphereControls }) {
  const { locks } = controls
  function option(key: Lock, parent?: Lock) {
    const inherited = !!parent && locks.includes(parent)
    return (
      <label key={key} title={inherited ? '先取消整组锁定，即可单独调整' : undefined}>
        <input type="checkbox" aria-label={'锁定' + LOCK_LABELS[key]}
          checked={inherited || locks.includes(key)} disabled={inherited}
          onChange={() => controls.toggleLock(key)} />
        {LOCK_LABELS[key]}
      </label>
    )
  }
  return (
    <SettingsSection name="shuffle" title="随机锁定" summary={'已锁定 ' + locks.length + ' 项'}
      resetDisabled={locks.length === 1 && locks[0] === 'sound'} onReset={controls.resetLocks}>
      <p className="panel-hint">勾选保留整组，或展开下方细项单独锁定。</p>
      <div className="mix-toggles">
        {lockGroups.map(key => option(key))}
      </div>
      <details className="lock-details">
        <summary>配色与效果强度</summary>
        <div className="mix-toggles">
          {lockDetails.colors.map(key => option(key, 'colors'))}
          {option('backgroundPower', 'background')}
          {option('coatingPower', 'coating')}
          {option('visualizerPower', 'visualizer')}
          {option('waveOpacity', 'visualizer')}
          {option('soundPower', 'sound')}
        </div>
      </details>
      <details className="lock-details">
        <summary>光影细项</summary>
        <div className="mix-toggles">
          {lockDetails.finish.map(key => option(key, 'finish'))}
        </div>
      </details>
      <details className="lock-details">
        <summary>歌词细项</summary>
        <div className="mix-toggles">
          {lockDetails.lyrics.map(key => option(key, 'lyrics'))}
        </div>
      </details>
      <p className="panel-hint panel-hint--muted">随机应用（{shortcutLabel('shuffle')}）会保留已锁定的项目。</p>
    </SettingsSection>
  )
}
