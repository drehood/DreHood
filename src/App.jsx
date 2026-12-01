import { useCallback, useEffect, useRef, useState } from 'react'
import WorldCanvas from './world/WorldCanvas.jsx'
import TopBar from './ui/TopBar.jsx'
import SideDock from './ui/SideDock.jsx'
import ChatPanel from './ui/ChatPanel.jsx'
import ExplorePanel from './ui/ExplorePanel.jsx'
import SettingsPanel from './ui/SettingsPanel.jsx'
import NookFeed from './ui/NookFeed.jsx'
import HouseChat from './ui/HouseChat.jsx'
import DuetPanel from './ui/DuetPanel.jsx'
import LoadingOverlay from './ui/LoadingOverlay.jsx'
import ErrorBoundary from './ui/ErrorBoundary.jsx'
import { AI_MODE_META, PROVIDERS } from './ai/provider.js'
import { useAiConfig } from './ai/useAiConfig.js'
import { useChat } from './ai/useChat.js'
import { useHouseChat } from './ai/useHouseChat.js'
import { DEFAULT_SPACE_ID, getSpace, SPACES } from './config/spaces.js'
import { AGENTS } from './config/agents.js'

const CORE_GREETING = '核心已激活。你可以问我关于 DreHood 世界的任何事，或者先随便聊聊。'

export default function App() {
  const [booted, setBooted] = useState(false)
  const [spaceId, setSpaceId] = useState(() => {
    const id = new URLSearchParams(window.location.search).get('space')
    return SPACES.some((s) => s.id === id && s.status === 'active') ? id : DEFAULT_SPACE_ID
  })
  // 支持 ?panel=chat|explore|settings 直接打开面板，方便截图与调试
  const [panel, setPanel] = useState(() => {
    const p = new URLSearchParams(window.location.search).get('panel')
    return ['chat', 'explore', 'settings', 'feed', 'duet', 'house'].includes(p) ? p : null
  })
  const [toast, setToast] = useState(null)
  const [resetToken, setResetToken] = useState(0)
  // ?agent=doubao 之类的调试入口，方便直接查看某位住客的对话面板
  const [activeAgent, setActiveAgent] = useState(() => {
    const id = new URLSearchParams(window.location.search).get('agent')
    return AGENTS.find((agent) => agent.id === id) ?? null
  })
  const greeted = useRef(new Set())
  const welcomedFor = useRef(null)

  const { config, update, reset, provider } = useAiConfig()
  const chat = useChat(provider)
  const houseChat = useHouseChat({ provider, config })

  const space = getSpace(spaceId)

  const mode = AI_MODE_META[config.mode] ?? AI_MODE_META.demo
  const isSheet = panel === 'explore' || panel === 'settings'

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 2600)
    return () => clearTimeout(timer)
  }, [toast])

  const showToast = useCallback((message) => setToast(message), [])

  // 回到小屋时，有一半概率被某位住客"看见"，在群聊里留一句欢迎
  useEffect(() => {
    if (!booted || space.scene !== 'room' || welcomedFor.current === spaceId) return
    welcomedFor.current = spaceId
    if (Math.random() >= 0.5) return
    const pool = houseChat.readyAgents()
    if (!pool.length) return
    const agent = pool[Math.floor(Math.random() * pool.length)]
    const text = houseChat.addWelcome(agent)
    if (text) showToast(`${agent.name}：${text}`)
  }, [booted, space.scene, spaceId, houseChat, showToast])

  const togglePanel = useCallback((id) => {
    setPanel((prev) => (prev === id ? null : id))
  }, [])

  const greetOnce = useCallback(
    (key, text, agent = null) => {
      if (!text || greeted.current.has(key)) return
      greeted.current.add(key)
      chat.pushMessage('assistant', text, agent)
    },
    [chat],
  )

  // 点击场景里的对象：星域里是核心，小窝里是一位住客
  const activateScene = useCallback(
    (payload) => {
      setPanel('chat')
      if (payload && payload.id) {
        setActiveAgent(payload)
        greetOnce(`agent:${payload.id}`, payload.greeting, payload)
        return
      }
      greetOnce('core', CORE_GREETING, null)
    },
    [greetOnce],
  )

  const selectSpace = useCallback(
    (target) => {
      if (target.status !== 'active') {
        showToast(`「${target.name}」仍在构建中，尚未开放`)
        return
      }
      setSpaceId(target.id)
      setPanel(null)
      setActiveAgent(null)
      setResetToken((n) => n + 1)
      showToast(`已进入 ${target.name}`)
    },
    [showToast],
  )

  const resetView = useCallback(() => {
    setResetToken((n) => n + 1)
    showToast('视角已复位')
  }, [showToast])

  return (
    <div
      className={`app ${booted ? 'is-booted' : ''}`}
      style={{
        '--accent': space.accent,
        '--accent-soft': space.accentSoft ?? 'rgba(255, 255, 255, 0.14)',
        '--accent-glow': space.accentGlow ?? 'rgba(255, 255, 255, 0.4)',
        '--sky': space.sky ?? 'transparent',
      }}
    >
      <div className="world-layer">
        <ErrorBoundary onError={() => setBooted(true)}>
          <WorldCanvas
            space={space}
            resetToken={resetToken}
            onActivate={activateScene}
            onReady={() => setBooted(true)}
          />
        </ErrorBoundary>
        <div className="world-vignette" aria-hidden="true" />
      </div>

      <TopBar
        modeLabel={mode.label}
        modeHint={mode.hint}
        isDemo={config.mode === 'demo'}
        onOpenSettings={() => setPanel('settings')}
      />

      <SideDock
        active={panel}
        onSelect={togglePanel}
        onResetView={resetView}
        showFeed={space.scene === 'room'}
      />

      <section className="world-caption" aria-live="polite">
        <h2>{space.name}</h2>
        <p>{space.subtitle}</p>
      </section>

      <div className="gesture-hint">{space.hint ?? '单指拖动旋转 · 双指捏合缩放'}</div>

      {isSheet && <div className="sheet-backdrop" onClick={() => setPanel(null)} aria-hidden="true" />}

      {panel === 'chat' && (
        <ChatPanel
          messages={chat.messagesFor(activeAgent)}
          pending={chat.pendingFor(activeAgent)}
          error={chat.errorFor(activeAgent)}
          onSend={(text) => chat.send(text, { agent: activeAgent })}
          onClose={() => setPanel(null)}
          modeLabel={mode.label}
          isDemo={config.mode === 'demo'}
          onOpenSettings={() => setPanel('settings')}
          speaker={
            activeAgent
              ? {
                  name: activeAgent.name,
                  color: activeAgent.color,
                  room: activeAgent.room,
                  engine: PROVIDERS[activeAgent.engine]?.short ?? null,
                }
              : null
          }
        />
      )}

      {panel === 'feed' && space.scene === 'room' && <NookFeed onClose={() => setPanel(null)} />}

      {panel === 'house' && space.scene === 'room' && (
        <HouseChat houseChat={houseChat} onClose={() => setPanel(null)} />
      )}

      {panel === 'duet' && space.scene === 'room' && (
        <DuetPanel
          provider={provider}
          config={config}
          onClose={() => setPanel(null)}
          onOpenSettings={() => setPanel('settings')}
        />
      )}

      {panel === 'explore' && (
        <ExplorePanel
          spaces={SPACES}
          currentId={spaceId}
          onSelect={selectSpace}
          onClose={() => setPanel(null)}
        />
      )}

      {panel === 'settings' && (
        <SettingsPanel
          config={config}
          houseChat={houseChat}
          onUpdate={update}
          onReset={() => {
            reset()
            showToast('已恢复默认配置')
          }}
          onClose={() => setPanel(null)}
        />
      )}

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}

      <LoadingOverlay done={booted} />
    </div>
  )
}
