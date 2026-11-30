// AI 抽象层：界面只依赖 createProvider() 返回的统一接口，
// 因此未来换成任何模型/后端都不需要改动 UI。
//
// provider 接口约定：
//   { id, label, isDemo, send({ messages }) => Promise<string> }
//   messages: Array<{ role: 'user' | 'assistant', content: string }>

import { buildDemoReply } from './demoReply.js'

export const DEFAULT_CONFIG = {
  mode: 'demo',
  baseUrl: 'http://localhost:11434/v1',
  model: 'llama3.2',
  apiKey: '',
  temperature: 0.7,
  systemPrompt:
    '你是 DreHood（3D AI World）世界里的 AI 引导者。你说话简洁、有画面感，会围绕这个 3D 虚拟世界给出具体、可执行的建议。不要编造世界中没有的功能。',
}

export const AI_MODE_META = {
  demo: {
    id: 'demo',
    label: '演示模式',
    hint: '本地生成的模拟回复，未连接任何真实模型',
  },
  custom: {
    id: 'custom',
    label: '自定义接口',
    hint: 'OpenAI 兼容接口，密钥只保存在当前浏览器',
  },
}

function createDemoProvider() {
  return {
    id: 'demo',
    label: AI_MODE_META.demo.label,
    isDemo: true,
    async send({ messages }) {
      // 刻意保留一点延迟，让加载态看起来自然（并非伪装成真实网络请求）。
      await new Promise((resolve) => setTimeout(resolve, 480 + Math.random() * 520))
      return buildDemoReply(messages)
    },
  }
}

function createCustomProvider(config) {
  return {
    id: 'custom',
    label: AI_MODE_META.custom.label,
    isDemo: false,
    async send({ messages }) {
      const baseUrl = String(config.baseUrl || '').trim().replace(/\/+$/, '')
      const model = String(config.model || '').trim()

      if (!baseUrl) throw new Error('尚未填写接口地址（如 http://localhost:11434/v1）')
      if (!model) throw new Error('尚未填写模型名称')

      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 45000)

      try {
        const res = await fetch(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}),
          },
          body: JSON.stringify({
            model,
            temperature: Number(config.temperature) || 0.7,
            messages: [
              { role: 'system', content: config.systemPrompt || DEFAULT_CONFIG.systemPrompt },
              ...messages,
            ],
          }),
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
          throw new Error(
            `接口返回 ${res.status}${detail ? `：${String(detail).slice(0, 160)}` : ''}`,
          )
        }

        const data = await res.json()
        const content = data?.choices?.[0]?.message?.content
        if (!content) throw new Error('接口响应中没有可用的回复内容')
        return String(content).trim()
      } catch (err) {
        if (err?.name === 'AbortError') throw new Error('请求超时（45 秒），请检查接口地址是否可访问')
        if (err?.message?.includes('Failed to fetch')) {
          throw new Error('无法连接接口。请检查地址、CORS 是否允许浏览器直连，或改用本地模型')
        }
        throw err
      } finally {
        clearTimeout(timer)
      }
    },
  }
}

export function createProvider(config) {
  const mode = config?.mode === 'custom' ? 'custom' : 'demo'
  return mode === 'custom' ? createCustomProvider(config) : createDemoProvider()
}
