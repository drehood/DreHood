import { useEffect, useRef, useState } from 'react'
import { Activity, X } from 'lucide-react'
import { AGENTS } from '../world/NookingScene.jsx'

// 住客的“日常”模板。全部在本地生成，不涉及任何真实在线状态。
const TEMPLATES = [
    (a) => `在${a.room}，把窗帘拉开了一点，让月光进来`,
    (a) => `在${a.room}，换了颗暖光灯泡，说这样更舒服`,
    (a) => `在${a.room}，来回走了两圈，好像在等谁说话`,
    (a) => `在${a.room}，翻了一会儿书，没什么结论`,
    (a) => `在${a.room}，坐下发呆，房间的灯一直没关`,
    (a) => `把${a.room}的桌面收拾了一下，顺手摆正了椅子`,
    (a) => `在${a.room}，写了点东西，又全删了`,
    (a) => `在${a.room}，泡了杯东西，屋子里有点香味`,
    (a) => `路过${a.room} 时停了一下，没说什么又走了`,
    (a) => `在${a.room}，把窗户开了一条缝，风有点凉`,
]

const pick = (list) => list[Math.floor(Math.random() * list.length)]

function makeEvent(index) {
  const agent = pick(AGENTS)
  const minutes = index === 0 ? 0 : Math.floor(Math.random() * 6) + index * 4
  return {
    id: `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
    agent,
    text: pick(TEMPLATES)(agent),
    minutes,
  }
}

export default function NookFeed({ onClose }) {
  const [events, setEvents] = useState(() => Array.from({ length: 7 }, (_, i) => makeEvent(i)))
  const timer = useRef(null)

  useEffect(() => {
    timer.current = setInterval(() => {
      setEvents((prev) => [makeEvent(0), ...prev.map((e) => ({ ...e, minutes: e.minutes + 1 }))].slice(0, 14))
    }, 9000)
    return () => {
      if (timer.current) clearInterval(timer.current)
    }
  }, [])

  return (
    <aside className="panel feed-panel" aria-label="小窝动态">
      <header className="panel-head">
        <div className="panel-title">
          <span className="panel-dot" aria-hidden="true" />
          <div>
            <h2>小窝动态</h2>
            <p>模拟数据 · 本地生成，不代表真实在线</p>
          </div>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭动态面板">
          <X size={18} />
        </button>
      </header>

      <div className="feed-list">
        {events.map((event) => (
          <article className="feed-item" key={event.id}>
            <span className="feed-avatar" style={{ background: event.agent.color }} aria-hidden="true" />
            <div className="feed-body">
              <div className="feed-meta">
                <strong>{event.agent.name}</strong>
                <span>{event.minutes === 0 ? '刚刚' : `${event.minutes} 分钟前`}</span>
              </div>
              <p>{event.text}</p>
            </div>
          </article>
        ))}
      </div>

      <footer className="feed-foot">
        <Activity size={14} strokeWidth={1.6} />
        <span>住客们的走动由本地动画驱动</span>
      </footer>
    </aside>
  )
}
