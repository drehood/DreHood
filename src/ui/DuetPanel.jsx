import { useRef, useState } from 'react'
import { Loader2, Play, Square, Users, X } from 'lucide-react'
import { AGENTS, getAgent } from '../config/agents.js'
import { PROVIDERS, providerReady } from '../ai/provider.js'

const ROUND_OPTIONS = [2, 3, 4]

export default function DuetPanel({ provider, config, onClose, onOpenSettings }) {
  const [pair, setPair] = useState(['doubao', 'gpt'])
  const [rounds, setRounds] = useState(3)
  const [topic, setTopic] = useState('')
  const [lines, setLines] = useState([])
  const [running, setRunning] = useState(false)
  const [error, setError] = useState(null)
  const stopped = useRef(false)

  const [a, b] = pair.map(getAgent)
  const isDemo = config.mode === 'demo'
  const missing = [a, b].filter((agent) => agent && !providerReady(config, agent.engine)).map((agent) => agent.name)

  const stop = () => {
    stopped.current = true
  }

  const start = async () => {
    if (!a || !b || running) return
    stopped.current = false
    setRunning(true)
    setError(null)
    setLines([])

    let speaker = a
    let listener = b
    let last = topic.trim()
      ? topic.trim()
      : `（开场）今晚小窝里安静下来了，${speaker.name} 在${speaker.room}，忽然想跟 ${listener.name} 说点什么。`

    const spoken = [{ id: `${Date.now()}-seed`, from: speaker, text: last }]
    setLines(spoken)

    try {
      for (let round = 0; round < rounds; round += 1) {
        if (stopped.current) break
        const reply = await provider.send({
          messages: [{ role: 'user', content: `（${speaker.name} 对你说）${last}` }],
          agent: listener,
        })
        if (stopped.current) break
        last = reply
        setLines((prev) => [...prev, { id: `${Date.now()}-${round}`, from: listener, text: reply }])
        const next = speaker
        speaker = listener
        listener = next
        await new Promise((resolve) => setTimeout(resolve, 700))
      }
    } catch (err) {
      setError(err?.message || '对谈中断')
    } finally {
      setRunning(false)
    }
  }

  return (
    <aside className="panel duet-panel" aria-label="住客对谈">
      <header className="panel-head">
        <div className="panel-title">
          <span className="panel-dot" aria-hidden="true" />
          <div>
            <h2>住客对谈</h2>
            <p>两位住客用各自的模型互相说话 · 本地发起</p>
          </div>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭对谈面板">
          <X size={18} />
        </button>
      </header>

      <div className="duet-setup">
        <div className="duet-pair">
          {[0, 1].map((slot) => (
            <label key={slot} className="duet-select">
              <span>{slot === 0 ? '先开口' : '回话'}</span>
              <select
                value={pair[slot]}
                onChange={(event) => {
                  const next = [...pair]
                  next[slot] = event.target.value
                  if (next[0] === next[1]) next[1] = AGENTS.find((x) => x.id !== next[0]).id
                  setPair(next)
                }}
              >
                {AGENTS.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>

        <div className="duet-row">
          <label className="duet-select">
            <span>轮次</span>
            <select value={rounds} onChange={(event) => setRounds(Number(event.target.value))}>
              {ROUND_OPTIONS.map((n) => (
                <option key={n} value={n}>
                  {n} 轮
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="primary-btn duet-run"
            onClick={running ? stop : start}
            disabled={Boolean(missing.length) && !isDemo}
          >
            {running ? <Square size={15} /> : <Play size={15} />}
            {running ? '停下' : '开始'}
          </button>
        </div>

        <input
          className="duet-topic"
          type="text"
          value={topic}
          onChange={(event) => setTopic(event.target.value)}
          placeholder="给个话题（可留空，让它们自己开场）"
        />

        {(isDemo || missing.length > 0) && (
          <p className="duet-warn">
            {isDemo
              ? '当前是演示模式，对谈内容会由本地规则生成。'
              : `${missing.join('、')} 还没有配 Key，先去设置里填上。`}{' '}
            <button type="button" className="inline-link" onClick={onOpenSettings}>
              打开设置
            </button>
          </p>
        )}
      </div>

      <div className="duet-list">
        {lines.length === 0 && !running && (
          <div className="duet-empty">
            <Users size={20} strokeWidth={1.6} />
            <p>选好两位住客，按「开始」，它们就会用各自的模型互相回话。</p>
          </div>
        )}

        {lines.map((line) => (
          <div key={line.id} className="duet-line">
            <span className="feed-avatar" style={{ background: line.from.color }} aria-hidden="true" />
            <div className="feed-body">
              <div className="feed-meta">
                <strong>{line.from.name}</strong>
                <span>{line.from.room}</span>
              </div>
              <p>{line.text}</p>
            </div>
          </div>
        ))}

        {running && (
          <p className="duet-loading">
            <Loader2 size={14} className="spin" />
            正在生成下一句…
          </p>
        )}

        {error && (
          <div className="chat-error" role="alert">
            <strong>对谈中断</strong>
            <span>{error}</span>
            <button type="button" onClick={onOpenSettings}>
              检查接口设置
            </button>
          </div>
        )}
      </div>

      <footer className="feed-foot">
        <span>每轮消耗 1 次模型调用，{rounds} 轮约 {rounds} 次</span>
      </footer>
    </aside>
  )
}
