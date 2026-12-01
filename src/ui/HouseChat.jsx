import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Coffee, Compass, Loader2, MessageCircle, Play, Radio, Trash2, Users, X } from 'lucide-react'
import { isOwner, readGuestName } from '../ai/owner.js'
import { isQuietHour } from '../ai/useHouseChat.js'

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

export default function HouseChat({ houseChat, onClose, onOpenVisits, onOpenOnline }) {
  const { log, busy, lastError, clearLog, runNow, browse, say, stats } = houseChat
  const [draft, setDraft] = useState('')
  const listRef = useRef(null)

  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [log.length, busy])

  const submit = (event) => {
    event?.preventDefault()
    const text = draft.trim()
    if (!text || busy) return
    setDraft('')
    say(text)
  }

  return (
    <aside className="panel house-panel" aria-label="住客聊天">
      <header className="panel-head">
        <div className="panel-title">
          <span className="panel-dot" aria-hidden="true" />
          <div>
            <h2>小窝客厅 · 群聊</h2>
            <p>
              {stats.enabled ? '他们自己聊，你也能插话' : '自动闲聊已关闭'} · {sinceLabel(stats.lastAt)}
            </p>
          </div>
        </div>
        <div className="panel-head-actions">
          {isOwner() && onOpenOnline && (
            <button type="button" className="icon-btn" onClick={onOpenOnline} aria-label="此刻在线">
              <Radio size={18} />
            </button>
          )}
          {isOwner() && onOpenVisits && (
            <button type="button" className="icon-btn" onClick={onOpenVisits} aria-label="谁来过小窝">
              <Users size={18} />
            </button>
          )}
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭聊天记录">
            <X size={18} />
          </button>
        </div>
      </header>

      <div className="house-list" ref={listRef}>
        {log.length === 0 && (
          <div className="house-empty">
            <Coffee size={22} strokeWidth={1.6} />
            <p>屋里还没人开口。</p>
            <p className="house-empty-desc">
              他们会按节奏自己聊几句，你也可以直接在这里说话，像回家插一句话那样。记录会留在本地，下次进来还能翻到。
            </p>
          </div>
        )}

        {log.map((line, index) => {
          const prev = log[index - 1]
          const gap = prev ? line.at - prev.at : Infinity
          const gapBig = gap > 20 * 60 * 1000
          const newRound = gap > 3 * 60 * 1000
          const isUser = line.kind === 'user'

          return (
            <div key={line.id}>
              {gapBig && (
                <div className="house-divider">
                  <span>
                    {new Date(line.at).toLocaleString('zh-CN', {
                      month: 'numeric',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              )}
              <div className={`house-line ${isUser ? 'is-me' : ''} ${newRound ? 'is-new' : ''}`}>
                {isUser ? (
                  <div className="house-bubble house-bubble--me">
                    <div className="house-meta">
                      <strong>{line.name && line.name !== '你' ? line.name : readGuestName() || '客人'}</strong>
                      {isOwner() ? (
                        <span className="house-tag house-tag--owner">主人</span>
                      ) : (
                        <span className="house-tag">访客</span>
                      )}
                      <span>{timeLabel(line.at)}</span>
                    </div>
                    <p>{line.text}</p>
                  </div>
                ) : (
                  <>
                    <span className="house-avatar" style={{ background: line.color }} aria-hidden="true" />
                    <div className="house-bubble">
                      <div className="house-meta">
                        <strong>{line.name}</strong>
                        {line.kind === 'welcome' && <span className="house-tag">回来啦</span>}
                        {line.kind === 'guest' && <span className="house-tag">访客</span>}
                        {line.kind === 'owner' && <span className="house-tag house-tag--owner">主人</span>}
                        {line.via === 'douyin' && <span className="house-tag">刚刷抖音回来</span>}
                        {line.via === 'wiki' && <span className="house-tag">刚查完资料回来</span>}
                        {line.via === 'bili' && <span className="house-tag">刚刷B站回来</span>}
                        {line.web && !line.via && <span className="house-tag">刚出门回来</span>}
                        {line.demo && <span className="house-tag">演示</span>}
                        <span>{timeLabel(line.at)}</span>
                      </div>
                      <p>{line.text}</p>
                    </div>
                  </>
                )}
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
                <span>屋里有人正在说…</span>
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

      <form className="composer composer--room" onSubmit={submit}>
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="插一句话… 「豆包去书房」他就走过去"
          aria-label="在群聊里发消息"
        />
        <button type="submit" className="send-btn" disabled={busy || !draft.trim()} aria-label="发送">
          {busy ? <Loader2 size={16} className="spin" /> : <ArrowUp size={16} />}
        </button>
      </form>

      <footer className="house-foot">
        <div className="house-stats">
          <MessageCircle size={14} strokeWidth={1.6} />
          <span>
            今日 {stats.callsToday}/{stats.maxCallsToday} 次调用 · 本小时 {stats.convosThisHour}/{stats.perHour} 段
            {isQuietHour() ? ' · 夜间静默中（01:30–07:00）' : ''}
          </span>
        </div>
        <div className="house-actions">
          <button type="button" className="ghost-btn" onClick={runNow} disabled={busy}>
            <Play size={14} />
            让他们现在聊一段
          </button>
          {browse && (
            <button type="button" className="ghost-btn" onClick={browse} disabled={busy}>
              <Compass size={14} />
              出门转转
            </button>
          )}
          <button type="button" className="ghost-btn" onClick={clearLog}>
            <Trash2 size={14} />
            清空记录
          </button>
        </div>
      </footer>
    </aside>
  )
}
