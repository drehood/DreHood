import { ArrowRight, Lock, X } from 'lucide-react'

export default function ExplorePanel({ spaces, currentId, onSelect, onClose }) {
  return (
    <section className="panel sheet-panel" aria-label="世界探索">
      <header className="panel-head">
        <div className="panel-title">
          <span className="panel-dot" aria-hidden="true" />
          <div>
            <h2>世界探索</h2>
            <p>空间注册表 · 第一阶段开放 1 / 3</p>
          </div>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭探索面板">
          <X size={18} />
        </button>
      </header>

      <div className="space-list">
        {spaces.map((space) => {
          const locked = space.status !== 'active'
          const active = space.id === currentId
          return (
            <button
              key={space.id}
              type="button"
              className={`space-card ${active ? 'is-current' : ''} ${locked ? 'is-locked' : ''}`}
              style={{ '--space-accent': space.accent }}
              onClick={() => onSelect(space)}
            >
              <span className="space-bar" aria-hidden="true" />
              <div className="space-main">
                <div className="space-head">
                  <h3>{space.name}</h3>
                  {locked ? (
                    <span className="space-tag">
                      <Lock size={12} /> 未开放
                    </span>
                  ) : (
                    space.id === currentId ? (
                      <span className="space-tag space-tag--live">当前空间</span>
                    ) : (
                      <span className="space-tag">可进入</span>
                    )
                  )}
                </div>
                <p className="space-sub">{space.subtitle}</p>
                <p className="space-desc">{space.description}</p>
              </div>
              <span className="space-go" aria-hidden="true">
                <ArrowRight size={16} />
              </span>
            </button>
          )
        })}
      </div>

      <p className="panel-footnote">
        新增空间只需在 <code>src/config/spaces.js</code> 注册条目；未实现的空间会明确标注为未开放，不会假装可用。
      </p>
    </section>
  )
}
