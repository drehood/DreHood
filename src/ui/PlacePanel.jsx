import { Compass, X } from 'lucide-react'
import { AGENTS } from '../config/agents.js'
import { ROOM_NODES } from '../world/rooms.js'

const ROOM_KEYS = ['living', 'kitchen', 'study', 'bedA', 'bedB']

export default function PlacePanel({ commands, onSend, onClose }) {
  return (
    <section className="panel sheet-panel" aria-label="安排去处">
      <header className="panel-head">
        <div className="panel-title">
          <span className="panel-dot" aria-hidden="true" />
          <div>
            <h2>安排去处</h2>
            <p>点房间，住客就穿过门走过去 · 五分钟内不会再被作息带走</p>
          </div>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭安排面板">
          <X size={18} />
        </button>
      </header>

      <div className="panel-body">
        {AGENTS.map((agent) => {
          const cmd = commands?.[agent.id]
          const current = cmd ? cmd.room ?? 'free' : null
          return (
            <div key={agent.id} className="place-row">
              <div className="place-who">
                <span className="place-dot" style={{ background: agent.color }} aria-hidden="true" />
                <strong>{agent.name}</strong>
              </div>
              <div className="place-chips">
                {ROOM_KEYS.map((key) => (
                  <button
                    key={key}
                    type="button"
                    className={`place-chip ${current === key ? 'is-active' : ''}`}
                    onClick={() => onSend(agent.id, key)}
                  >
                    {ROOM_NODES[key].label}
                  </button>
                ))}
                <button
                  type="button"
                  className={`place-chip place-chip--free ${current === 'free' ? 'is-active' : ''}`}
                  onClick={() => onSend(agent.id, null)}
                >
                  <Compass size={13} strokeWidth={1.7} /> 自由
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
