import { useState } from 'react'
import { SettingsSection } from './SettingsSection'
import { useAlignment } from './alignmentContext'

function CopyDiagnostics({ read }: { read: () => string }) {
  const [copied, setCopied] = useState(false)
  const [manual, setManual] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(read())
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setManual(true)
    }
  }
  return <>
    <button type="button" className="panel-btn" onClick={copy}>
      {copied ? '诊断日志已复制' : '复制诊断日志'}
    </button>
    {manual && <textarea className="lyrics-editor" aria-label="诊断日志" readOnly
      value={read()} onFocus={event => event.currentTarget.select()} />}
  </>
}

export function AlignmentSettings({ disabled, onHighlight }: { disabled: boolean; onHighlight: () => void }) {
  const { actions, state } = useAlignment()
  const [code, setCode] = useState('')
  if (!actions || !state) return null
  const { enabled, connected, busy, done, total } = state
  return (
    <SettingsSection name="lyric-alignment" title="AI 逐字对齐"
      summary={!enabled ? '关闭' : busy ? '处理中' : done ? done + ' 行' : connected ? '已配对' : '本机'}>
      <fieldset className="alignment-controls" disabled={disabled || state.locked}>
        <label><input type="checkbox" checked={enabled} onChange={e => {
          setCode('')
          actions.enable(e.target.checked)
        }} /> 启用本机对齐</label>
        <p className="panel-hint">生成时仅向本机引擎发送单句音频与原词。自动匹配优先使用原生时间戳，不改写 LRC。</p>
        {enabled && <>
          <p className="panel-hint">运行 scripts 下的 Start-Alignment.ps1，输入窗口中的配对码。已有结果可离线使用。</p>
          <div className="lyrics-actions">
            <input aria-label="本机配对码" type="password" autoComplete="off" placeholder={connected ? '已配对' : '本机配对码'}
              value={code} onChange={e => setCode(e.target.value)} disabled={busy} />
            <button type="button" className="panel-btn" disabled={busy || !code.trim()}
              onClick={() => { void actions.connect(code); setCode('') }}>配对</button>
          </div>
          <p className="panel-hint" role="status">{state.message}
            {total > 0 && <><br />已对齐 {done}/{total} 行 · 跳过 {state.skipped} · 失败 {state.failed}</>}
            {state.volatile && ' · 仅在本次会话可用'}
          </p>
          <div className="lyrics-actions">
            {busy ? <button type="button" className="panel-btn" onClick={actions.stop}>停止</button> :
              <button type="button" className="panel-btn" disabled={!connected || !total}
                onClick={() => void actions.generate()}>生成本曲</button>}
            <button type="button" className="panel-btn" disabled={busy || (!total && !state.skipped)}
              onClick={() => void actions.clear()}>清除本曲结果</button>
          </div>
          {!busy && total > 0 && <CopyDiagnostics read={actions.diagnostics} />}
          {done > 0 && <div className="lyrics-actions">
            <button type="button" className="panel-btn" disabled={busy || !state.canRefine}
              onClick={() => void actions.generate('refine')}>精修本句拖音</button>
            <button type="button" className="panel-btn" disabled={busy}
              onClick={() => void actions.undo()}>撤销本句精修</button>
          </div>}
          {done > 0 && <button type="button" className="panel-btn" onClick={onHighlight}>
            使用自动匹配与逐字填色
          </button>}
        </>}
      </fieldset>
    </SettingsSection>
  )
}
