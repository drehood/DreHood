import { Users, X } from 'lucide-react'

const timeLabel = (at) =>
  new Date(at).toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

export default function VisitsPanel({ visits, onClose, onRefresh }) {
  return (
    <section className="panel sheet-panel" aria-label="访客记录">
      <header className="panel-head">
        <div className="panel-title">
          <span className="panel-dot" aria-hidden="true" />
          <div>
            <h2>谁来过小窝</h2>
            <p>只有主人能看到这块 · 最近 12 小时</p>
          </div>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭访客记录">
          <X size={18} />
        </button>
      </header>

      <div className="panel-body">
        {(!visits || visits.length === 0) && (
          <div className="house-empty">
            <Users size={22} strokeWidth={1.6} />
            <p>还没有客人来过。</p>
            <p className="house-empty-desc">把 https://drehood.github.io/DreHood/ 发出去，他们进门时起的名字会出现在这里。</p>
          </div>
        )}

        {visits?.map((visit) => (
          <div key={`${visit.who}-${visit.at}`} className="visit-row">
            <span className="visit-dot" aria-hidden="true" />
            <strong>{visit.who}</strong>
            <span className="visit-time">{timeLabel(visit.at)}</span>
          </div>
        ))}

        {onRefresh && (
          <div className="settings-actions">
            <button type="button" className="ghost-btn" onClick={onRefresh}>
              刷新一下
            </button>
          </div>
        )}
      </div>
    </section>
  )
}
