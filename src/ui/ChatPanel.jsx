import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Loader2, Sparkles, X } from 'lucide-react'

const SUGGESTIONS = [
  '这个世界是什么？',
  '你能帮我做什么？',
  '有哪些空间可以探索？',
  '怎么接入我自己的模型？',
]

export default function ChatPanel({
  messages,
  pending,
  error,
  onSend,
  onClose,
  modeLabel,
  isDemo,
  onOpenSettings,
  speaker = null,
}) {
  const who = speaker?.name ?? 'DreHood AI'
  const [draft, setDraft] = useState('')
  const listRef = useRef(null)

  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, pending, error])

  const submit = (event) => {
    event?.preventDefault()
    const text = draft.trim()
    if (!text || pending) return
    setDraft('')
    onSend(text)
  }

  const handleKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      submit()
    }
  }

  return (
    <aside className="panel chat-panel" aria-label="AI 对话">
      <header className="panel-head">
        <div className="panel-title">
          <span
            className="panel-dot"
            aria-hidden="true"
            style={speaker ? { background: speaker.color, boxShadow: `0 0 12px ${speaker.color}` } : undefined}
          />
          <div>
            <h2>{speaker ? speaker.name : 'AI 对话'}</h2>
            <p>
              {speaker
                ? `${speaker.room} · ${isDemo ? '本地模拟' : speaker.engine ? `${speaker.engine} 引擎` : modeLabel}`
                : isDemo
                  ? '演示模式 · 本地模拟回复'
                  : `${modeLabel} · 已接入真实模型`}
            </p>
          </div>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭对话面板">
          <X size={18} />
        </button>
      </header>

      <div className="chat-list" ref={listRef}>
        {messages.length === 0 && !pending && (
          <div className="chat-empty">
            <Sparkles size={22} strokeWidth={1.6} />
            <p className="chat-empty-title">{speaker ? `${speaker.name} 在这儿` : '核心已就绪'}</p>
            <p className="chat-empty-desc">
              这是 DreHood 的对话入口。现在运行在演示模式，回复由本地规则生成；在设置里填入任意 OpenAI
              兼容接口即可换成真实模型。
            </p>
            <div className="suggestion-grid">
              {SUGGESTIONS.map((text) => (
                <button key={text} type="button" className="suggestion" onClick={() => onSend(text)}>
                  {text}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((message) => (
          <div key={message.id} className={`msg msg--${message.role}`}>
            <span className="msg-role">{message.role === 'user' ? '你' : who}</span>
            <p className="msg-body">{message.content}</p>
          </div>
        ))}

        {pending && (
          <div className="msg msg--assistant">
            <span className="msg-role">{who}</span>
            <p className="msg-body msg-loading">
              <Loader2 size={14} className="spin" />
              <span>正在生成回复…</span>
            </p>
          </div>
        )}

        {error && (
          <div className="chat-error" role="alert">
            <strong>请求失败</strong>
            <span>{error}</span>
            {!isDemo && (
              <button type="button" onClick={onOpenSettings}>
                检查接口设置
              </button>
            )}
          </div>
        )}
      </div>

      <form className="composer" onSubmit={submit}>
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={`向 ${who} 发消息…`}
          rows={1}
          aria-label="消息输入框"
        />
        <button
          type="submit"
          className="send-btn"
          disabled={!draft.trim() || pending}
          aria-label="发送消息"
        >
          <ArrowUp size={18} strokeWidth={2.2} />
        </button>
      </form>
    </aside>
  )
}
