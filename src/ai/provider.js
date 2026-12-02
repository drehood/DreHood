// AI 抽象层：界面只依赖 createProvider() 返回的统一接口，
// 因此未来换成任何模型/后端都不需要改动 UI。
//
// provider 接口约定：
//   { id, label, isDemo, send({ messages, systemPrompt, agent }) => Promise<string> }
//   messages: Array<{ role: 'user' | 'assistant', content: string }>

import { buildDemoReply } from './demoReply.js'
import { buildPersonaPrompt } from '../config/agents.js'

export const PROVIDERS = {
  demo: {
    id: 'demo',
    label: '演示模式',
    hint: '本地规则生成，不连任何模型',
    short: '演示',
  },
  doubao: {
    id: 'doubao',
    label: '豆包（火山方舟）',
    hint: 'Ark API · doubao-seed 系列',
    short: '豆包',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    model: 'doubao-seed-2-1-pro-260915',
    keyHint: '在火山方舟控制台创建 API Key（Ark）',
    keyUrl: 'https://console.volcengine.com/ark',
    modelHint: '可填模型 ID（如 doubao-seed-2-1-pro-260915，控制台展示名带点号和大写是不行的），也可填推理接入点 ID（ep-…）',
  },
  openai: {
    id: 'openai',
    label: 'GPT（OpenAI）',
    hint: 'api.openai.com · gpt 系列',
    short: 'GPT',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    keyHint: '在 OpenAI 后台创建 API Key（sk-…）',
    keyUrl: 'https://platform.openai.com/api-keys',
    modelHint: '可填 gpt-4o-mini / gpt-4o / gpt-4.1-mini 等',
  },
  custom: {
    id: 'custom',
    label: '自定义接口',
    hint: '任何 OpenAI 兼容端点（预填方舟 DeepSeek）',
    short: '自定义',
    // DeepSeek 住客也走方舟：和豆包共用同一把 Ark Key、同一个账户额度，不用再开第二家。
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    model: 'deepseek-v4-pro-ga-260813',
    keyHint: '方舟端点会自动复用「豆包」那栏的 Ark Key；也可单独填；本地模型可留空',
    keyUrl: 'https://console.volcengine.com/ark',
    modelHint: '可填方舟的 DeepSeek 模型 ID（如 deepseek-v4-pro-ga-260813 / deepseek-v4-1-flash-260910）；会请求 {baseUrl}/chat/completions',
  },
}

export const REMOTE_PROVIDER_IDS = ['doubao', 'openai', 'custom']

// 方舟端点：默认复用「豆包」栏填过的 Ark Key，让多个住客共享一把密钥。
export const isArkEndpoint = (baseUrl) =>
  /ark\.cn-beijing\.volces\.com|volces\.com\/api\/v3/.test(String(baseUrl || ''))

export const AI_MODE_META = Object.fromEntries(
  Object.values(PROVIDERS).map((p) => [
    p.id,
    {
      id: p.id,
      label: p.label,
      hint: p.hint,
      short: p.short,
      isDemo: p.id === 'demo',
    },
  ]),
)

export const DEFAULT_CONFIG = {
  mode: 'demo',
  providers: {
    doubao: {
      baseUrl: PROVIDERS.doubao.baseUrl,
      model: PROVIDERS.doubao.model,
      apiKey: '',
    },
    openai: {
      baseUrl: PROVIDERS.openai.baseUrl,
      model: PROVIDERS.openai.model,
      apiKey: '',
    },
    custom: {
      baseUrl: PROVIDERS.custom.baseUrl,
      model: PROVIDERS.custom.model,
      apiKey: '',
    },
  },
  temperature: 0.7,
  // 住客自动闲聊：控制花多少 token。只在本页开着时才会发生。
  autoChat: {
    enabled: true,
    conversationsPerHour: 1, // 每小时最多开几段对话（默认 1 段 = 2 句）
    turns: 2, // 每段几句（2 = 一问一答）
    maxCallsPerDay: 40, // 每天最多调用几次（硬上限）
  },
  systemPrompt:
    '你是 DreHood（3D AI World）世界里的 AI 引导者。你说话简洁、有画面感，会围绕这个 3D 虚拟世界给出具体、可执行的建议。不要编造世界中没有的功能。',
}

function createDemoProvider() {
  return {
    id: 'demo',
    label: AI_MODE_META.demo.label,
    isDemo: true,
    async send({ messages, agent }) {
      // 刻意保留一点延迟，让加载态看起来自然（并非伪装成真实网络请求）。
      await new Promise((resolve) => setTimeout(resolve, 420 + Math.random() * 480))
      return buildDemoReply(messages, agent)
    },
  }
}

function resolveEngine(config, agent) {
  const fallback = REMOTE_PROVIDER_IDS.includes(config?.mode) ? config.mode : 'custom'
  const bound = agent?.engine && REMOTE_PROVIDER_IDS.includes(agent.engine) ? agent.engine : null
  return bound || fallback
}

function createRemoteProvider(config) {
  const mode = REMOTE_PROVIDER_IDS.includes(config?.mode) ? config.mode : 'custom'

  return {
    id: mode,
    label: PROVIDERS[mode].label,
    isDemo: false,
    async send({ messages, systemPrompt, agent, ...options }) {
      // 住客可以各自绑定引擎：Lumi/Moss 走豆包，Echo/Nova 走 GPT
      const engine = resolveEngine(config, agent)
      const meta = PROVIDERS[engine]
      const account = config?.providers?.[engine] ?? {}
      const baseUrl = String(account.baseUrl || meta.baseUrl || '').trim().replace(/\/+$/, '')
      const model = String(account.model || meta.model || '').trim()

      if (!baseUrl) throw new Error('尚未填写接口地址')
      if (!model) throw new Error('尚未填写模型名称')
      const apiKey =
        account.apiKey ||
        (engine === 'custom' && isArkEndpoint(baseUrl) ? config?.providers?.doubao?.apiKey || '' : '')
      if (!apiKey && engine !== 'custom') throw new Error(`请先在设置里填入 ${meta.short} 的 API Key`)
      if (!apiKey && engine === 'custom' && !/localhost|127\.0\.0\.1/.test(baseUrl)) {
        throw new Error(`请先在设置里填入 ${meta.short} 的 API Key`)
      }

      const system = agent
        ? buildPersonaPrompt(agent, { roomChat: Boolean(options?.roomChat) })
        : systemPrompt || config.systemPrompt

      const payload = JSON.stringify({
        model,
        ...(isArkEndpoint(baseUrl) ? { thinking: { type: 'disabled' } } : {}),
        temperature: Number(agent?.temperature) || Number(config.temperature) || 0.7,
        ...(agent?.topP ? { top_p: Number(agent.topP) } : {}),
        messages: [{ role: 'system', content: system }, ...messages],
      })

      // 网络抖动（尤其手机切网、VPN 重连）时 fetch 会直接 TypeError，重试一次通常就好了
      let lastErr = null
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), 45000)
        try {
          const res = await fetch(`${baseUrl}/chat/completions`, {
            method: 'POST',
            mode: 'cors',
            credentials: 'omit',
            headers: {
              'Content-Type': 'application/json',
              ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
            },
            body: payload,
            signal: controller.signal,
          })

          if (!res.ok) {
            let detail = ''
            try {
              const body = await res.json()
              detail = body?.error?.message || body?.message || ''
            } catch {
              detail = await res.text().catch(() => '')
            }
            const apiErr = new Error(
              `${meta.short} 接口返回 ${res.status}${detail ? `：${String(detail).slice(0, 160)}` : ''}`,
            )
            apiErr.retryable = false
            throw apiErr
          }

          const data = await res.json()
          const msg = data?.choices?.[0]?.message ?? {}
          const content = msg.content || msg.reasoning_content
          if (!content) {
            const emptyErr = new Error('接口响应中没有可用的回复内容')
            emptyErr.retryable = false
            throw emptyErr
          }
          return String(content).trim()
        } catch (err) {
          if (err?.name === 'AbortError') throw new Error('请求超时（45 秒），请检查接口地址是否可访问')
          if (err?.retryable === false) throw err
          lastErr = err
          if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 800))
        } finally {
          clearTimeout(timer)
        }
      }
      throw new Error(
        `无法连接 ${baseUrl}/chat/completions：${lastErr?.name || 'Error'} ${lastErr?.message || ''}`,
      )
    },
  }
}

export const providerReady = (config, engine) => {
  const account = config?.providers?.[engine] ?? {}
  if (engine === 'custom') {
    // 自定义端点可能是本地模型（localhost 不用 Key）、方舟（复用豆包 Key），也可能是其它云服务（必须单独 Key）
    const local = /localhost|127\.0\.0\.1/.test(String(account.baseUrl || ''))
    const ark = isArkEndpoint(account.baseUrl) && Boolean(config?.providers?.doubao?.apiKey)
    return Boolean(account.apiKey) || local || ark
  }
  return Boolean(account.apiKey)
}

export function createProvider(config) {
  const mode = PROVIDERS[config?.mode] ? config.mode : 'demo'
  return mode === 'demo' ? createDemoProvider() : createRemoteProvider({ ...config, mode })
}
