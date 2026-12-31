import { useState, type KeyboardEvent } from 'react'
import { keyName, bindingActions, bindingNames, type Action, type Bindings } from '../../config/shortcuts'

export function ShortcutEditor({ bindings, change }: { bindings: Bindings; change: (value: Bindings) => void }) {
  const [capture, setCapture] = useState('')
  const [error, setError] = useState('')
  function update(action: Action, keys: string[], enabled: boolean) {
    for (const key of keys) {
      const owner = bindingActions.find(other => action !== other && bindings[other].enabled && bindings[other].keys.includes(key))
      if (enabled && owner) {
        setError(key + ' 已绑定「' + bindingNames[owner] + '」')
        return
      }
    }
    setError('')
    setCapture('')
    change({ ...bindings, [action]: { keys, enabled } })
  }
  function record(event: KeyboardEvent, action: Action, index: number) {
    if (event.key === 'Tab') return
    event.stopPropagation()
    event.preventDefault()
    if (event.repeat || event.nativeEvent.isComposing || event.key === 'Shift') return
    const base = keyName(event)
    if (event.altKey || event.metaKey || event.ctrlKey || !/^([A-Z0-9/]|Space|ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Escape)$/.test(base)) {
      setError('支持字母、数字、方向键、空格、Esc、/ 和 Shift 组合')
      return
    }
    const keys = [...bindings[action].keys]
    keys[index] = (event.shiftKey ? 'Shift+' : '') + base
    update(action, [...new Set(keys)], true)
  }
  return (
    <>
      <div className="settings-scroll">
        <p className="config-note">点击键名后按下新键。用 ＋ 添加，× 清除。</p>
        {bindingActions.map(action => {
          const { keys, enabled } = bindings[action]
          const label = bindingNames[action]
          return <div className="config-line" key={action}>
            <span>{label}</span>
            <div className="config-keys">
              {[...keys, ...(keys.length < 5 ? [''] : [])].map((key, i) => {
                const token = action + i
                return <span key={token}>
                  <button aria-label={label + (key ? ' ' + key : ' 添加按键')}
                    onClick={() => { setError(''); setCapture(token) }}
                    onBlur={() => setCapture('')}
                    onKeyDown={event => { if (capture === token) record(event, action, i) }}>
                    {capture === token ? '请按键' : key || '＋'}
                  </button>
                  {key && <button aria-label={'清除' + label + key}
                    onClick={() => update(action, keys.filter(k => k !== key), enabled && keys.length > 1)}>×</button>}
                </span>
              })}
            </div>
            <label className="toggle-row"><input type="checkbox" aria-label={'启用' + label}
              checked={enabled} disabled={!keys.length} onChange={() => update(action, keys, !enabled)} /></label>
          </div>
        })}
      </div>
      {error && <p className="config-feedback" role="alert">{error}</p>}
    </>
  )
}
