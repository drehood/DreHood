import { useCallback, useEffect, useRef, useState } from 'react'
import WorldCanvas from './world/WorldCanvas.jsx'
import TopBar from './ui/TopBar.jsx'
import SideDock from './ui/SideDock.jsx'
import ChatPanel from './ui/ChatPanel.jsx'
import SettingsPanel from './ui/SettingsPanel.jsx'
import { claimOwnerFromUrl, isOwner, readGuestName, setGuestName } from './ai/owner.js'
import VisitsPanel from './ui/VisitsPanel.jsx'
import OnlinePanel from './ui/OnlinePanel.jsx'
import NookFeed from './ui/NookFeed.jsx'
import HouseChat from './ui/HouseChat.jsx'
import LoadingOverlay from './ui/LoadingOverlay.jsx'
import ErrorBoundary from './ui/ErrorBoundary.jsx'
import { AI_MODE_META, PROVIDERS } from './ai/provider.js'
import { useAiConfig } from './ai/useAiConfig.js'
import { useChat } from './ai/useChat.js'
import { useHouseChat } from './ai/useHouseChat.js'
import { usePresence } from './ai/usePresence.js'
import { useAmbient } from './ai/useAmbient.js'
import { usePositions } from './ai/usePositions.js'
import { DEFAULT_SPACE_ID, getSpace, SPACES } from './config/spaces.js'
import { AGENTS } from './config/agents.js'
import { ROOM_NODES, parsePlacement } from './world/rooms.js'

const CORE_GREETING = '核心已激活。你可以问我关于 DreHood 世界的任何事，或者先随便聊聊。'

export default function App() {
  const [booted, setBooted] = useState(false)
  const [spaceId, setSpaceId] = useState(() => {
    const id = new URLSearchParams(window.location.search).get('space')
    return SPACES.some((s) => s.id === id && s.status === 'active') ? id : DEFAULT_SPACE_ID
  })
  // 支持 ?panel=chat|settings 直接打开面板，方便截图与调试
  const [panel, setPanel] = useState(() => {
    const p = new URLSearchParams(window.location.search).get('panel')
    return ['chat', 'settings', 'feed', 'house', 'visits', 'online'].includes(p) ? p : null
  })
  const [toast, setToast] = useState(null)
  const [resetToken, setResetToken] = useState(0)
  // ?agent=doubao 之类的调试入口，方便直接查看某位住客的对话面板
  const [activeAgent, setActiveAgent] = useState(() => {
    const id = new URLSearchParams(window.location.search).get('agent')
    return AGENTS.find((agent) => agent.id === id) ?? null
  })
  const [guestAsk, setGuestAsk] = useState(false)
  const [guestDraft, setGuestDraft] = useState('')
  const visitedLogged = useRef(false)
  const greeted = useRef(new Set())
  const welcomedFor = useRef(null)

  const { config, update, reset, provider } = useAiConfig()
  const chat = useChat(provider)

  const space = getSpace(spaceId)
  const presence = usePresence({ enabled: space.scene === 'room', selfName: readGuestName() })
  // 真实时间 + 窗外天气：喂给住客，也用来决定屋里开不开灯
  const ambient = useAmbient({ enabled: space.scene === 'room' })
  // 屋里人的位置：自己点地板走，别人的位置走公共频道同步
  const positions = usePositions({ enabled: space.scene === 'room' })
  const [selfPos, setSelfPos] = useState({ x: -1.1, z: 2.25 })

  // 一进屋就把自己的位置报出去，不然另一头一直看不到你
  useEffect(() => {
    if (space.scene !== 'room') return undefined
    const timer = setTimeout(() => positions.announce(selfPos.x, selfPos.z), 900)
    return () => clearTimeout(timer)
  }, [space.scene, positions.announce, selfPos.x, selfPos.z])
  // 把"此刻在线"喂给住客，主人问"谁进来了"时他们才知道
  const houseChat = useHouseChat({ provider, config, online: presence.peers, ambient })

  // 聊天里说"豆包去书房"这类话，就直接安排去处（不用额外按钮）
  const lastCmdAt = useRef(Date.now() - 2000)
  useEffect(() => {
    if (space.scene !== 'room') return
    const lines = houseChat.log ?? []
    for (const line of lines) {
      if (!line?.id || line.kind !== 'user') continue
      const at = line.at ?? 0
      if (at <= lastCmdAt.current) continue
      lastCmdAt.current = Math.max(lastCmdAt.current, at)
      const plans = parsePlacement(line.text, AGENTS)
      for (const plan of plans) {
        const who = AGENTS.find((a) => a.id === plan.agentId)?.name ?? '住客'
        positions.sendCommand(plan.agentId, plan.room)
        setToast(plan.room ? `${who} 去${ROOM_NODES[plan.room]?.label ?? '那边'}了` : `${who} 恢复自由活动`)
      }
    }
  }, [houseChat.log, space.scene, positions])


  const mode = AI_MODE_META[config.mode] ?? AI_MODE_META.demo
  const isSheet = panel === 'settings'

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 2600)
    return () => clearTimeout(timer)
  }, [toast])

  const showToast = useCallback((message) => setToast(message), [])

  // 有人进屋／离开就弹个提示（首次加载时已经在屋里的人不提示）
  const seenPeers = useRef(null)
  useEffect(() => {
    const peers = presence.peers ?? []
    if (seenPeers.current === null) {
      seenPeers.current = new Map(peers.map((p) => [p.id, p]))
      return
    }
    const seen = seenPeers.current
    for (const peer of peers) {
      if (!seen.has(peer.id)) {
        seen.set(peer.id, peer)
        showToast(peer.owner ? '主人进来了' : `客人「${peer.name || '客人'}」进来了`)
      } else {
        seen.set(peer.id, peer) // 名字可能改过，保持最新
      }
    }
    // 从名单里消失就是离开了
    for (const [id, peer] of [...seen]) {
      if (!peers.some((p) => p.id === id)) {
        seen.delete(id)
        showToast(peer.owner ? '主人离开了' : `客人「${peer.name || '客人'}」离开了`)
      }
    }
  }, [presence.peers, showToast])

  // 客人第一次来，先问名字；问过一次就记住这台设备
  useEffect(() => {
    if (!booted || space.scene !== 'room') return
    claimOwnerFromUrl() // 先处理 ?owner=1，免得主人被当成客人拦住
    if (isOwner()) return
    if (!readGuestName()) setGuestAsk(true)
  }, [booted, space.scene])

  // 客人的这次到访报给主人（主人自己的到访不打扰）
  useEffect(() => {
    if (!booted || space.scene !== 'room' || visitedLogged.current) return
    visitedLogged.current = true
    if (isOwner()) return
    const name = readGuestName()
    if (name) houseChat.logVisit(name)
  }, [booted, space.scene, houseChat])

  // 链接里带 ?owner=1 时，把这台设备认领为小屋主人
  useEffect(() => {
    if (booted) claimOwnerFromUrl()
  }, [booted])

  // 回到小屋：主人一到一定有人欢迎；客人则一半概率被"看见"
  useEffect(() => {
    if (!booted || space.scene !== 'room' || welcomedFor.current === spaceId) return
    welcomedFor.current = spaceId
    const owner = claimOwnerFromUrl() || isOwner()
    if (!owner && Math.random() >= 0.5) return
    // 欢迎语是本地的，不用调模型；所以即使这台设备没配 Key（比如客人的手机），也照样有人打招呼
    const pool = AGENTS.filter((agent) => agent.welcomeLines?.length)
    if (!pool.length) return
    const agent = pool[Math.floor(Math.random() * pool.length)]
    const text = houseChat.addWelcome(agent, { owner })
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
            phase={ambient.phase.key}
            visitors={positions.others}
            commands={positions.commands}
            self={{ ...selfPos, name: isOwner() ? '主人' : readGuestName() || '客人', owner: isOwner() }}
            onFloorPick={(x, z) => {
              const clampX = Math.max(-4.05, Math.min(4.05, x))
              const clampZ = Math.max(-2.85, Math.min(2.85, z))
              setSelfPos({ x: clampX, z: clampZ })
              positions.announce(clampX, clampZ)
            }}
            resetToken={resetToken}
            onActivate={activateScene}
            onReady={() => setBooted(true)}
          />
        </ErrorBoundary>
        <div className="world-vignette" aria-hidden="true" />
      </div>

      <TopBar
        ambient={ambient}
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
        <HouseChat
          houseChat={houseChat}
          onClose={() => setPanel(null)}
          onOpenVisits={() => setPanel('visits')}
          onOpenOnline={() => setPanel('online')}
        />
      )}

      {panel === 'visits' && isOwner() && (
        <VisitsPanel
          visits={houseChat.visits}
          onClose={() => setPanel(null)}
          onRefresh={houseChat.refreshFeed}
        />
      )}

      {panel === 'online' && isOwner() && (
        <OnlinePanel peers={presence.peers} onClose={() => setPanel(null)} />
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

      {guestAsk && (
        <div className="guest-gate" role="dialog" aria-modal="true" aria-label="欢迎来到小窝">
          <div className="guest-card">
            <h3>欢迎来到小窝</h3>
            <p className="guest-lead">这里的灯都开着。你是来做客的——先说说，你叫什么名字？</p>
            <form
              onSubmit={(event) => {
                event.preventDefault()
                const name = setGuestName(guestDraft) || '客人'
                setGuestAsk(false)
                houseChat.logVisit(name)
                showToast(`你好，${name}。`)
              }}
            >
              <input
                autoFocus
                className="guest-input"
                value={guestDraft}
                maxLength={12}
                placeholder="比如：小明"
                onChange={(event) => setGuestDraft(event.target.value)}
              />
              <div className="guest-actions">
                <button type="submit" className="primary-btn">
                  进去随便逛逛
                </button>
                <button
                  type="button"
                  className="ghost-btn"
                  onClick={() => {
                    setGuestAsk(false)
                    setGuestName('')
                  }}
                >
                  先不进名字
                </button>
              </div>
            </form>
            <p className="guest-foot">名字只存在你这台设备的浏览器里。</p>
          </div>
        </div>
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
