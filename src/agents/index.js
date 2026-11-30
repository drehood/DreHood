// 智能体（Agent）预留架构。
//
// 第一阶段不运行任何真实智能体，这里只定义"一个 Agent 应该长什么样"，
// 让后续接入多智能体协作时不必重写上层逻辑。
//
// 约定：
//   createAgent({ id, name, persona, skills }) => Agent
//   Agent = { id, name, persona, skills, async respond({ messages, context }) }
//
// 之后可以把 respond() 接到任意 provider（本地模型、开源 API、自有后端），
// 也可以在 Orbital Field 空间里让多个 Agent 同时注册、互相转发消息。

import { createProvider, DEFAULT_CONFIG } from '../ai/provider.js'

export function createAgent({ id, name, persona = '', skills = [], providerConfig } = {}) {
  if (!id || !name) throw new Error('createAgent 需要 id 与 name')

  const provider = createProvider({ ...DEFAULT_CONFIG, ...(providerConfig || {}) })

  return {
    id,
    name,
    persona,
    skills,
    async respond({ messages = [], context = {} } = {}) {
      const system = [persona, context.worldSummary].filter(Boolean).join('\n')
      return provider.send({
        messages: system ? [{ role: 'assistant', content: system }, ...messages] : messages,
      })
    },
  }
}

// 世界内置的引导者占位：目前只是声明，尚未被任何场景调用。
export const agentRegistry = new Map()

export function registerAgent(agent) {
  agentRegistry.set(agent.id, agent)
  return agent
}
