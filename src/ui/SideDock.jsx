import { Compass, Focus, MessageSquare, Settings2, Sparkles } from 'lucide-react'

const ITEMS = [
  { id: 'chat', label: 'AI 对话', icon: MessageSquare },
  { id: 'explore', label: '世界探索', icon: Compass },
  { id: 'settings', label: '设置', icon: Settings2 },
]

export default function SideDock({ active, onSelect, onResetView }) {
  return (
    <nav className="dock" aria-label="世界导航">
      <div className="dock-group">
        {ITEMS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className={`dock-btn ${active === id ? 'is-active' : ''}`}
            onClick={() => onSelect(id)}
            aria-pressed={active === id}
          >
            <Icon size={19} strokeWidth={1.8} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      <div className="dock-group dock-group--extra">
        <button type="button" className="dock-btn" onClick={onResetView}>
          <Focus size={19} strokeWidth={1.8} />
          <span>重置视角</span>
        </button>
        <div className="dock-signature" aria-hidden="true">
          <Sparkles size={14} strokeWidth={1.6} />
          <span>v0.1</span>
        </div>
      </div>
    </nav>
  )
}
