import { Radio } from 'lucide-react'

export default function TopBar({ modeLabel, modeHint, isDemo, onOpenSettings, ambient }) {
  const clock = ambient?.now
    ? `${String(ambient.now.getHours()).padStart(2, '0')}:${String(ambient.now.getMinutes()).padStart(2, '0')}`
    : ''
  const outside = ambient?.weatherText || ''
  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">
          <span className="brand-core" />
        </span>
        <div className="brand-text">
          <h1>DreHood</h1>
          <p>3D AI World</p>
        </div>
      </div>

      <div className="topbar-actions">
        {clock && (
          <span className="status-hint" aria-label="当前时间与天气">
            {clock}
            {outside ? ` · ${ambient.place?.name || ''}${outside}` : ''}
          </span>
        )}
        <button
          type="button"
          className={`status-pill ${isDemo ? 'is-demo' : 'is-live'}`}
          onClick={onOpenSettings}
          aria-label={`当前 AI 模式：${modeLabel}，打开设置`}
        >
          <Radio size={13} strokeWidth={2} />
          <span>{modeLabel}</span>
        </button>
        <span className="status-hint">{modeHint}</span>
      </div>
    </header>
  )
}
