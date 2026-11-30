import { Radio } from 'lucide-react'

export default function TopBar({ modeLabel, modeHint, isDemo, onOpenSettings }) {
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
