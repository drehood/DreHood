import { RotateCcw, X } from 'lucide-react'
import { AI_MODE_META } from '../ai/provider.js'

export default function SettingsPanel({ config, onUpdate, onReset, onClose }) {
  return (
    <section className="panel sheet-panel" aria-label="设置">
      <header className="panel-head">
        <div className="panel-title">
          <span className="panel-dot" aria-hidden="true" />
          <div>
            <h2>设置</h2>
            <p>AI 接口 · 渲染 · 本地存储</p>
          </div>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭设置面板">
          <X size={18} />
        </button>
      </header>

      <div className="settings-body">
        <fieldset className="field-group">
          <legend>AI 模式</legend>
          <div className="mode-switch" role="radiogroup" aria-label="AI 模式">
            {Object.values(AI_MODE_META).map((mode) => (
              <button
                key={mode.id}
                type="button"
                role="radio"
                aria-checked={config.mode === mode.id}
                className={`mode-option ${config.mode === mode.id ? 'is-selected' : ''}`}
                onClick={() => onUpdate({ mode: mode.id })}
              >
                <strong>{mode.label}</strong>
                <span>{mode.hint}</span>
              </button>
            ))}
          </div>
        </fieldset>

        {config.mode === 'custom' && (
          <>
            <div className="field">
              <label htmlFor="ai-base-url">接口地址（OpenAI 兼容）</label>
              <input
                id="ai-base-url"
                type="url"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={config.baseUrl}
                onChange={(event) => onUpdate({ baseUrl: event.target.value })}
                placeholder="http://localhost:11434/v1"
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
                value={config.model}
                onChange={(event) => onUpdate({ model: event.target.value })}
                placeholder="llama3.2"
              />
            </div>

            <div className="field">
              <label htmlFor="ai-key">API Key（可选）</label>
              <input
                id="ai-key"
                type="password"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={config.apiKey}
                onChange={(event) => onUpdate({ apiKey: event.target.value })}
                placeholder="sk-…（仅保存在本机浏览器）"
              />
              <p className="field-hint">密钥写在浏览器 localStorage，不会提交到仓库，也不会外发。</p>
            </div>

            <div className="field">
              <label htmlFor="ai-system">系统提示词</label>
              <textarea
                id="ai-system"
                rows={3}
                value={config.systemPrompt}
                onChange={(event) => onUpdate({ systemPrompt: event.target.value })}
              />
            </div>
          </>
        )}

        <div className="settings-actions">
          <button type="button" className="ghost-btn" onClick={onReset}>
            <RotateCcw size={15} />
            恢复默认配置
          </button>
          <span className="settings-version">DreHood v0.1 · React + Three.js</span>
        </div>
      </div>
    </section>
  )
}
