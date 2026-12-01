import { Radio, X } from 'lucide-react'

const minutesOnline = (at) => {
  const mins = Math.floor((Date.now() - at) / 60000)
  return mins < 1 ? '刚刚进来' : `在线 ${mins} 分钟`
}

export default function OnlinePanel({ peers, onClose }) {
  const list = peers ?? []
  return (
    <section className="panel sheet-panel" aria-label="此刻在线">
      <header className="panel-head">
        <div className="panel-title">
          <span className="panel-dot" aria-hidden="true" />
          <div>
            <h2>此刻在线</h2>
            <p>只有主人能看到 · 退出小窝就会消失</p>
          </div>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭在线面板">
          <X size={18} />
        </button>
      </header>

      <div className="panel-body">
        {list.length === 0 && (
          <div className="house-empty">
            <Radio size={22} strokeWidth={1.6} />
            <p>现在只有你一个人在小窝。</p>
            <p className="house-empty-desc">有人打开小屋并留下名字时，会立刻出现在这里。</p>
          </div>
        )}

        {list.map((peer) => (
          <div key={peer.id} className="visit-row">
            <span className="visit-dot is-online" aria-hidden="true" />
            <strong>{peer.owner ? `${peer.name}（主人）` : peer.name || '客人'}</strong>
            <span className="visit-online">在线</span>
            <span className="visit-time">{minutesOnline(peer.at)}</span>
          </div>
        ))}
      </div>
    </section>
  )
}
