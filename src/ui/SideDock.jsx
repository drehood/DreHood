import { Activity, Coffee, Compass, Focus, MessageSquare, Settings2, Sparkles, Users } from 'lucide-react'

const ITEMS = [
  { id: 'chat', label: 'AI 对话', icon: MessageSquare },
  { id: 'feed', label: '小窝动态', icon: Activity },
  { id: 'house', label: '住客聊天', icon: Coffee },
  { id: 'duet', label: '住客对谈', icon: Users },
  { id: 'explore', label: '世界探索', icon: Compass },
  { id: 'settings', label: '设置', icon: Settings2 },
]

export default function SideDock({ active, onSelect, onResetView, showFeed = false }) {
  const items = ITEMS.filter((item) => (['feed', 'duet', 'house'].includes(item.id) ? showFeed : true))
  return (
    <nav className="dock" aria-label="世界导航">
      <div className="dock-group">
        {items.map(({ id, label, icon: Icon }) => (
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
