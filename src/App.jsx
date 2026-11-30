import { useCallback, useEffect, useState } from 'react'
import WorldCanvas from './world/WorldCanvas.jsx'
import TopBar from './ui/TopBar.jsx'
import SideDock from './ui/SideDock.jsx'
import ChatPanel from './ui/ChatPanel.jsx'
import ExplorePanel from './ui/ExplorePanel.jsx'
import SettingsPanel from './ui/SettingsPanel.jsx'
import LoadingOverlay from './ui/LoadingOverlay.jsx'
import ErrorBoundary from './ui/ErrorBoundary.jsx'
import { AI_MODE_META } from './ai/provider.js'
import { useAiConfig } from './ai/useAiConfig.js'
import { useChat } from './ai/useChat.js'
import { DEFAULT_SPACE_ID, getSpace, SPACES } from './config/spaces.js'

const CORE_GREETING = '核心已激活。你可以问我关于 DreHood 世界的任何事，或者先随便聊聊。'

export default function App() {
  const [booted, setBooted] = useState(false)
  const [spaceId, setSpaceId] = useState(DEFAULT_SPACE_ID)
  // 支持 ?panel=chat|explore|settings 直接打开面板，方便截图与调试
  const [panel, setPanel] = useState(() => {
    const p = new URLSearchParams(window.location.search).get('panel')
    return ['chat', 'explore', 'settings'].includes(p) ? p : null
  })
  const [toast, setToast] = useState(null)
  const [resetToken, setResetToken] = useState(0)

  const { config, update, reset, provider } = useAiConfig()
  const chat = useChat(provider)

  const space = getSpace(spaceId)
  const mode = AI_MODE_META[config.mode] ?? AI_MODE_META.demo
  const isSheet = panel === 'explore' || panel === 'settings'

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 2600)
    return () => clearTimeout(timer)
  }, [toast])

  const showToast = useCallback((message) => setToast(message), [])

  const togglePanel = useCallback((id) => {
    setPanel((prev) => (prev === id ? null : id))
  }, [])

  const activateCore = useCallback(() => {
    setPanel('chat')
    if (chat.messages.length === 0) chat.pushMessage('assistant', CORE_GREETING)
  }, [chat])

  const selectSpace = useCallback(
    (target) => {
      if (target.status !== 'active') {
        showToast(`「${target.name}」仍在构建中，尚未开放`)
        return
      }
      setSpaceId(target.id)
      setPanel(null)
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
    <div className={`app ${booted ? 'is-booted' : ''}`}>
      <div className="world-layer">
        <ErrorBoundary onError={() => setBooted(true)}>
          <WorldCanvas
            accent={space.accent}
            resetToken={resetToken}
            onActivate={activateCore}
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

      <SideDock active={panel} onSelect={togglePanel} onResetView={resetView} />

      <section className="world-caption" aria-live="polite">
        <h2>{space.name}</h2>
        <p>{space.subtitle}</p>
      </section>

      <div className="gesture-hint">单指拖动旋转 · 双指捏合缩放 · 点击核心开启对话</div>

      {isSheet && <div className="sheet-backdrop" onClick={() => setPanel(null)} aria-hidden="true" />}

      {panel === 'chat' && (
        <ChatPanel
          messages={chat.messages}
          pending={chat.pending}
          error={chat.error}
          onSend={chat.send}
          onClose={() => setPanel(null)}
          modeLabel={mode.label}
          isDemo={config.mode === 'demo'}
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
