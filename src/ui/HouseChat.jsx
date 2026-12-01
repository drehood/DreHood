import { Coffee, Loader2, MessageCircle, Play, Trash2, X } from 'lucide-react'

const timeLabel = (at) => {
  const d = new Date(at)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

const sinceLabel = (at) => {
  if (!at) return '还没聊过'
  const mins = Math.floor((Date.now() - at) / 60000)
  if (mins < 1) return '刚刚聊过'
  if (mins < 60) return `${mins} 分钟前聊过`
  return `${Math.floor(mins / 60)} 小时前聊过`
}

export default function HouseChat({ houseChat, onClose }) {
  const { log, busy, lastError, clearLog, runNow, stats } = houseChat

  return (
    <aside className="panel house-panel" aria-label="住客聊天">
      <header className="panel-head">
        <div className="panel-title">
          <span className="panel-dot" aria-hidden="true" />
          <div>
            <h2>住客聊天</h2>
            <p>
              {stats.enabled ? '自动进行 · 有额度就停' : '自动闲聊已关闭'} · {sinceLabel(stats.lastAt)}
            </p>
          </div>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭聊天记录">
          <X size={18} />
        </button>
      </header>

      <div className="house-list">
        {log.length === 0 && (
          <div className="house-empty">
            <Coffee size={22} strokeWidth={1.6} />
            <p>屋里还没人开口。</p>
            <p className="house-empty-desc">
              它俩会在你开着页面的时候自己聊几句，聊过的内容会留在这里，下次进来还能翻到。
            </p>
          </div>
        )}

        {log.map((line, index) => {
          const prev = log[index - 1]
          const gap = prev ? line.at - prev.at : Infinity
          const gapBig = gap > 20 * 60 * 1000
          const newRound = gap > 3 * 60 * 1000
          return (
            <div key={line.id}>
              {gapBig && (
                <div className="house-divider">
                  <span>{new Date(line.at).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                </div>
              )}
              <div className={`house-line ${newRound ? 'is-new' : ''}`}>
                <span className="house-avatar" style={{ background: line.color }} aria-hidden="true" />
                <div className="house-bubble">
                  <div className="house-meta">
                    <strong>{line.name}</strong>
                    {line.demo && <span className="house-tag">演示</span>}
                    <span>{timeLabel(line.at)}</span>
                  </div>
                  <p>{line.text}</p>
                </div>
              </div>
            </div>
          )
        })}

        {busy && (
          <div className="house-line">
            <span className="house-avatar" style={{ background: 'rgba(140,180,255,0.4)' }} aria-hidden="true" />
            <div className="house-bubble">
              <p className="msg-loading">
                <Loader2 size={14} className="spin" />
                <span>屋里有人正在说话…</span>
              </p>
            </div>
          </div>
        )}

        {lastError && (
          <div className="chat-error" role="alert">
            <strong>自动闲聊暂停</strong>
            <span>{lastError}</span>
          </div>
        )}
      </div>

      <footer className="house-foot">
        <div className="house-stats">
          <MessageCircle size={14} strokeWidth={1.6} />
          <span>
            今日 {stats.callsToday}/{stats.maxCallsToday} 次调用 · 本小时 {stats.convosThisHour}/{stats.perHour} 段
          </span>
        </div>
        <div className="house-actions">
          <button type="button" className="ghost-btn" onClick={runNow} disabled={busy}>
            <Play size={14} />
            让它俩现在聊一段
          </button>
          <button type="button" className="ghost-btn" onClick={clearLog}>
            <Trash2 size={14} />
            清空记录
          </button>
        </div>
      </footer>
    </aside>
  )
}
