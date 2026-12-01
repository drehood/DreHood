import { ExternalLink, Home, RotateCcw, X } from 'lucide-react'
import { isOwner, readGuestName, setGuestName, setOwner } from '../ai/owner.js'
import { AI_MODE_META, PROVIDERS, createProvider, providerReady } from '../ai/provider.js'
import { AGENTS } from '../config/agents.js'

import { useEffect, useRef, useState } from 'react'

export default function SettingsPanel({ config, houseChat, onUpdate, onReset, onClose }) {
  const [owner, setOwnerState] = useState(isOwner)
  const [guestName, setGuestNameState] = useState(readGuestName)
  const readonly = !isOwner()
  const bodyRef = useRef(null)

  // 不是主人时整块设成 inert：能看能滑，但点不动、改不了
  useEffect(() => {
    if (bodyRef.current) bodyRef.current.inert = readonly
  }, [readonly])

  const mode = config.mode
  const account = config.providers?.[mode] ?? {}
  const meta = PROVIDERS[mode]

  const auto = config.autoChat ?? {}
  const patchAuto = (patch) => onUpdate({ autoChat: { ...auto, ...patch } })

  const patchAccount = (patch) =>
    onUpdate({ providers: { [mode]: { ...(config.providers?.[mode] ?? {}), ...patch } } })

  const [probe, setProbe] = useState({ busy: false, text: '' })

  // 分三步测：先确认网络能不能到 Worker，再确认跨域，最后走真实配置
  const runProbe = async () => {
    setProbe({ busy: true, text: '正在请求…' })
    const lines = []
    const root = 'https://drehood-proxy.2476594801.workers.dev'
    const t0 = performance.now()

    try {
      const res = await fetch(root, { cache: 'no-store' })
      lines.push(`① GET 根路径 → ${res.status}（${Math.round(performance.now() - t0)}ms）`)
    } catch (error) {
      lines.push(`① GET 根路径失败 → ${error?.name}: ${error?.message}`)
    }

    try {
      await fetch(`${root}/api/v3/chat/completions`, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'content-type': 'text/plain' },
        body: 'ping',
      })
      lines.push('② POST（不走跨域模式）→ 网络可达')
    } catch (error) {
      lines.push(`② POST 不走跨域也失败 → ${error?.name}: ${error?.message}`)
    }

    try {
      const provider = createProvider(config)
      const reply = await provider.send({
        messages: [{ role: 'user', content: '只说两个字：在的' }],
        systemPrompt: '你是连接测试助手，回答越短越好。',
      })
      lines.push(`③ 正式请求 → 成功：${reply}`)
    } catch (error) {
      lines.push(`③ 正式请求失败 → ${error?.message || String(error)}`)
    }

    try {
      const res = await fetch('https://ntfy.sh/drehood-house-7c21-live/json?poll=1&since=1', {
        cache: 'no-store',
      })
      lines.push(`④ ntfy.sh → ${res.status}（对照：另一个跨站域名）`)
    } catch (error) {
      lines.push(`④ ntfy.sh 也失败 → ${error?.name}: ${error?.message}`)
    }

    try {
      const res = await fetch('https://api.github.com/zen', { cache: 'no-store' })
      lines.push(`⑤ api.github.com → ${res.status}（对照：普通跨站接口）`)
    } catch (error) {
      lines.push(`⑤ api.github.com 也失败 → ${error?.name}: ${error?.message}`)
    }

    setProbe({ busy: false, text: lines.join('\n') })
  }

  return (
    <section className="panel sheet-panel" aria-label="设置">
      <header className="panel-head">
        <div className="panel-title">
          <span className="panel-dot" aria-hidden="true" />
          <div>
            <h2>设置</h2>
            <p>大模型接入 · 住客引擎 · 本地存储</p>
          </div>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭设置面板">
          <X size={18} />
        </button>
      </header>

      <div className="settings-body" ref={bodyRef}>
        {readonly && (
          <p className="settings-lock">
            这台设备不是小屋主人，只能查看设置，改动会被忽略。想自己调，请在主人那台设备上操作，或用带
            <code>?owner=1</code> 的链接认领主人身份。
          </p>
        )}
        <fieldset className="field-group">
          <legend>AI 模式</legend>
          <div className="mode-grid" role="radiogroup" aria-label="AI 模式">
            {Object.values(AI_MODE_META).map((item) => (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={mode === item.id}
                className={`mode-option ${mode === item.id ? 'is-selected' : ''}`}
                onClick={() => onUpdate({ mode: item.id })}
              >
                <strong>{item.label}</strong>
                <span>{item.hint}</span>
              </button>
            ))}
          </div>
        </fieldset>

        {mode !== 'demo' && (
          <>
            <div className="field">
              <div className="field-head">
                <label htmlFor="ai-base-url">
                  接口地址{meta?.short ? `（${meta.short}）` : ''}
                </label>
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() =>
                    patchAccount({ baseUrl: meta?.baseUrl ?? '', model: meta?.model ?? '' })
                  }
                >
                  填入推荐默认
                </button>
              </div>
              <input
                id="ai-base-url"
                type="url"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={account.baseUrl ?? ''}
                onChange={(event) => patchAccount({ baseUrl: event.target.value })}
                placeholder={meta?.baseUrl}
              />
              <p className="field-hint">会请求 <code>{'{baseUrl}'}/chat/completions</code></p>
            </div>

            <div className="field">
              <label htmlFor="ai-model">模型名称</label>
              <input
                id="ai-model"
                type="text"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={account.model ?? ''}
                onChange={(event) => patchAccount({ model: event.target.value })}
                placeholder={meta?.model}
              />
              {meta?.modelHint && <p className="field-hint">{meta.modelHint}</p>}
            </div>

            <div className="field">
              <label htmlFor="ai-key">API Key</label>
              <input
                id="ai-key"
                type="password"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={account.apiKey ?? ''}
                onChange={(event) => patchAccount({ apiKey: event.target.value })}
                placeholder={mode === 'custom' ? 'sk-… / 自定义端点 Key（本地模型可留空）' : 'sk-… / Ark API Key'}
              />
              <p className="field-hint">
                {meta?.keyHint}
                {meta?.keyUrl && (
                  <>
                    {' '}
                    <a href={meta.keyUrl} target="_blank" rel="noreferrer" className="field-link">
                      获取 <ExternalLink size={11} />
                    </a>
                  </>
                )}
              </p>
              <p className="field-hint">密钥只存在这台设备的 browser localStorage，不会提交到仓库。</p>
            </div>

            <div className="field">
              <label>连接测试</label>
              <button type="button" className="ghost-btn" onClick={runProbe} disabled={probe.busy}>
                {probe.busy ? '正在测试…' : '用当前配置发一句话'}
              </button>
              {probe.text && (
                <p className="field-hint" style={{ whiteSpace: 'pre-line' }}>
                  {probe.text}
                </p>
              )}
            </div>

            <div className="field">
              <label htmlFor="ai-temp">温度（{Number(config.temperature).toFixed(2)}）</label>
              <input
                id="ai-temp"
                type="range"
                min="0.1"
                max="1.2"
                step="0.05"
                value={config.temperature}
                onChange={(event) => onUpdate({ temperature: Number(event.target.value) })}
              />
            </div>

            <div className="field">
              <label htmlFor="ai-system">默认人设（星域核心用）</label>
              <textarea
                id="ai-system"
                rows={3}
                value={config.systemPrompt}
                onChange={(event) => onUpdate({ systemPrompt: event.target.value })}
              />
              <p className="field-hint">点小窝里某位住客时，会改用他自己的人设，不用这一条。</p>
            </div>
          </>
        )}

        <fieldset className="field-group">
          <legend>住客引擎绑定</legend>
          <ul className="engine-list">
            {AGENTS.map((agent) => {
              const ready = providerReady(config, agent.engine)
              return (
                <li key={agent.id}>
                  <span className="engine-dot" style={{ background: agent.color }} aria-hidden="true" />
                  <span className="engine-name">{agent.name}</span>
                  <span className="engine-room">{agent.room}</span>
                  <span className="engine-tag">{PROVIDERS[agent.engine]?.short ?? agent.engine}</span>
                  <span className={`engine-state ${ready ? 'is-ready' : ''}`}>
                    {ready ? '已配置' : '缺 Key'}
                  </span>
                </li>
              )
            })}
          </ul>
          <p className="field-hint">
            豆包走火山方舟，语气柔和；GPT 走 OpenAI，更偏推理；DeepSeek 走「自定义接口」（预填
            api.deepseek.com），风格冷静直接。想对调改 `src/config/agents.js` 里的 `engine` 字段即可。
            给非当前模式的引擎填 Key 时，先把上面的 AI 模式切到那一项填好保存，再切回来——各家的 Key
            是分开存的，互不覆盖。
          </p>
        </fieldset>

        <fieldset className="field-group">
          <legend>住客自动闲聊</legend>
          <div className="toggle-row">
            <div>
              <strong>让他们自己聊</strong>
              <p className="field-hint">页面开着时，按下面的节奏自动开一段对话；关掉页面就不会再调用。</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={auto.enabled !== false}
              className={`switch ${auto.enabled !== false ? 'is-on' : ''}`}
              onClick={() => patchAuto({ enabled: auto.enabled === false })}
              aria-label="切换自动闲聊"
            >
              <span className="switch-knob" />
            </button>
          </div>

          <div className="field">
            <label htmlFor="auto-per-hour">每小时最多聊几段（{auto.conversationsPerHour ?? 1} 段）</label>
            <input
              id="auto-per-hour"
              type="range"
              min="1"
              max="6"
              step="1"
              value={auto.conversationsPerHour ?? 1}
              onChange={(event) => patchAuto({ conversationsPerHour: Number(event.target.value) })}
            />
          </div>

          <div className="field">
            <label htmlFor="auto-turns">每段几句（{auto.turns ?? 2} 句）</label>
            <input
              id="auto-turns"
              type="range"
              min="2"
              max="4"
              step="1"
              value={auto.turns ?? 2}
              onChange={(event) => patchAuto({ turns: Number(event.target.value) })}
            />
          </div>

          <div className="field">
            <label htmlFor="auto-max-day">每天调用次数上限</label>
            <input
              id="auto-max-day"
              type="number"
              min="4"
              max="200"
              step="2"
              value={auto.maxCallsPerDay ?? 40}
              onChange={(event) => patchAuto({ maxCallsPerDay: Number(event.target.value) })}
            />
            <p className="field-hint">
              每段对话 = 句数 × 1 次调用；到达上限当天就不再自动开口。默认 1 段 × 2 句 = 2 次/小时，
              一天开着 10 小时约 20 次调用，折合一万多 token。
            </p>
          </div>

          {houseChat && (
            <div className="auto-usage">
              <span>
                今日已用 {houseChat.stats.callsToday}/{houseChat.stats.maxCallsToday} 次 · 本小时{' '}
                {houseChat.stats.convosThisHour}/{houseChat.stats.perHour} 段
              </span>
              <button type="button" className="mini-btn" onClick={houseChat.clearLog}>
                清空聊天记录
              </button>
            </div>
          )}
        </fieldset>

        <div className="settings-actions">
          <button type="button" className="ghost-btn" onClick={onReset}>
            <RotateCcw size={15} />
            恢复默认配置
          </button>
          <span className="settings-version">DreHood v0.2 · React + Three.js</span>
        </div>
      </div>

      {/* 身份块单独放在只读区域之外：访客也要能改自己的名字 */}
      <div className="settings-body settings-identity">
        <fieldset className="field-group">
          <legend>
            <Home size={15} />
            这台设备的身份
          </legend>
          <div className="auto-usage">
            <span>
              现在是 <strong>{owner ? '主人' : '客人'}</strong>：{owner
                ? '进小屋一定有人出来迎接，说的是主人那几句。'
                : '进小屋有一半概率被某位住客看见，说的是客人那几句。'}
            </span>
            <button
              type="button"
              className="mini-btn"
              onClick={() => {
                const next = !owner
                setOwner(next)
                setOwnerState(next)
              }}
            >
              {owner ? '取消主人身份' : '我就是主人'}
            </button>
          </div>

          {!owner && (
            <div className="field">
              <label htmlFor="guest-name">我在这里叫什么</label>
              <input
                id="guest-name"
                type="text"
                maxLength={12}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={guestName}
                placeholder="比如：小濠"
                onChange={(event) => {
                  const next = event.target.value
                  setGuestNameState(next)
                  setGuestName(next)
                }}
              />
              <p className="field-hint">住客会用这个名字称呼你；改完下一次发言就生效。</p>
            </div>
          )}

          <p className="field-hint">
            身份只存在这台设备的浏览器里，不会上传。换手机也想当主人，就在链接后面加{' '}
            <code>?owner=1</code> 打开一次。
          </p>
        </fieldset>
      </div>
    </section>
  )
}
