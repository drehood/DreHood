// GitHub Actions 每小时跑一次：让两位住客自己聊两句，把记录写进 public/house-chat.json。
// 前端进页面时会拉这个文件，和本地记录合并，所以你把页面关掉，他们也会继续"聊"。
// 需要的仓库 Secrets：ARK_API_KEY（豆包/火山方舟）、DEEPSEEK_API_KEY（DeepSeek）
// 可选 Variables / Secrets：ARK_MODEL、DEEPSEEK_MODEL

import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { AGENTS, buildPersonaPrompt } from '../src/config/agents.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = path.join(ROOT, 'public/house-chat.json')
const MAX_LINES = 200

const PROVIDERS = {
  doubao: {
    label: '豆包',
    baseUrl: process.env.ARK_BASE_URL || 'https://ark.cn-beijing.volces.com/api/v3',
    model: process.env.ARK_MODEL || 'doubao-seed-2-1-pro-260915',
    key: process.env.ARK_API_KEY,
    agentId: 'doubao',
  },
  deepseek: {
    label: 'DeepSeek',
    baseUrl: process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/v1',
    model: process.env.DEEPSEEK_MODEL || 'deepseek-chat',
    key: process.env.DEEPSEEK_API_KEY,
    agentId: 'deepseek',
  },
}

const TURNS = Number(process.env.HOUSE_TURNS || 2)

const readLog = async () => {
  try {
    const raw = await fs.readFile(OUT, 'utf8')
    const data = JSON.parse(raw)
    return Array.isArray(data?.lines) ? data.lines : []
  } catch {
    return []
  }
}

const buildMessages = (agent, lines) => {
  const recent = lines.slice(-10).map((line) => ({
    role: line.agentId === agent.id ? 'assistant' : 'user',
    content: `${line.name}：${line.text}`,
  }))
  if (!recent.length) {
    recent.push({ role: 'user', content: '（你在家里，随口跟室友搭一句话。）' })
  }
  return recent
}

const callModel = async (provider, agent, lines) => {
  const res = await fetch(`${provider.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${provider.key}`,
    },
    body: JSON.stringify({
      model: provider.model,
      temperature: 0.8,
      max_tokens: 200,
      messages: [{ role: 'system', content: buildPersonaPrompt(agent, { roomChat: true }) }, ...buildMessages(agent, lines)],
    }),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`${provider.label} ${res.status}: ${text.slice(0, 200)}`)
  const data = JSON.parse(text)
  const reply = data?.choices?.[0]?.message?.content
  if (!reply) throw new Error(`${provider.label} 返回空内容`)
  return String(reply).trim()
}

const main = async () => {
  const enabled = Object.values(PROVIDERS).filter((p) => p.key && AGENTS.some((a) => a.id === p.agentId))
  if (enabled.length < 2) {
    console.log('密钥不足两位住客，本次跳过（需要 ARK_API_KEY 与 DEEPSEEK_API_KEY）')
    return
  }

  const lines = await readLog()
  const baseAt = Date.now()

  for (let i = 0; i < TURNS; i += 1) {
    const provider = enabled[i % enabled.length]
    const agent = AGENTS.find((a) => a.id === provider.agentId)
    try {
      const text = await callModel(provider, agent, lines)
      lines.push({
        id: `w-${baseAt}-${i}`,
        at: baseAt + i * 1000,
        agentId: agent.id,
        name: agent.name,
        color: agent.color,
        text,
        source: 'actions',
      })
      console.log(`${agent.name}: ${text}`)
    } catch (err) {
      console.error(`本段失败：${err.message}`)
      break
    }
  }

  const trimmed = lines.slice(-MAX_LINES)
  await fs.mkdir(path.dirname(OUT), { recursive: true })
  await fs.writeFile(OUT, `${JSON.stringify({ updatedAt: Date.now(), lines: trimmed }, null, 2)}\n`, 'utf8')
  console.log(`写入 ${trimmed.length} 条记录`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
