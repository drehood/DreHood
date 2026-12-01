// GitHub Actions 每小时跑一次：让两位住客自己聊两句，把记录写进 public/house-chat.json。
// 前端进页面时会拉这个文件，和本地记录合并，所以你把页面关掉，他们也会继续"聊"。
// 需要的仓库 Secrets：ARK_API_KEY（火山方舟，豆包与 DeepSeek 共用同一把）
// 可选：DEEPSEEK_API_KEY（单独给 DeepSeek 用，不填就复用 ARK_API_KEY）、ARK_MODEL / DEEPSEEK_MODEL

import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import https from 'node:https'
import { URL } from 'node:url'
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
    // 默认也走火山方舟：一位住客一把密钥太麻烦，方舟里就有 deepseek 模型，共用 ARK_API_KEY 与同一份额度。
    baseUrl: process.env.DEEPSEEK_BASE_URL || process.env.ARK_BASE_URL || 'https://ark.cn-beijing.volces.com/api/v3',
    model: process.env.DEEPSEEK_MODEL || 'deepseek-v4-pro-ga-260813',
    key: process.env.DEEPSEEK_API_KEY || process.env.ARK_API_KEY,
    agentId: 'deepseek',
  },
}

const TURNS = Number(process.env.HOUSE_TURNS || 2)

const readRaw = async () => {
  try {
    const data = JSON.parse(await fs.readFile(OUT, 'utf8'))
    return { count: Array.isArray(data?.lines) ? data.lines.length : 0 }
  } catch {
    return { count: 0 }
  }
}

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
  } else if (recent[recent.length - 1].role !== 'user') {
    // 关键是最后一条必须是 user 发言：若记录里最后一句就是自己说的，
    // 方舟会返回 200 但一个字都不给（finish_reason=stop、completion_tokens=0）。
    recent.push({ role: 'user', content: '（接着说一句家常话，15 字以内，别复述上面的话。）' })
  }
  return recent
}

// GitHub 的机器到方舟偶尔会连不上（多为 IPv6 路由不通 / 出口抖动），
// 所以先用 fetch 试三次，全部失败后再用 https 强制走 IPv4 兜底。
const postOnce = async (provider, body) => {
  const res = await fetch(`${provider.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${provider.key}`,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(45000),
  })
  return { ok: res.ok, status: res.status, text: await res.text() }
}

const postIPv4 = (provider, body) =>
  new Promise((resolve, reject) => {
    const u = new URL(`${provider.baseUrl}/chat/completions`)
    const payload = JSON.stringify(body)
    const req = https.request(
      {
        hostname: u.hostname,
        port: u.port || 443,
        path: u.pathname + u.search,
        method: 'POST',
        family: 4,
        timeout: 45000,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
          Authorization: `Bearer ${provider.key}`,
        },
      },
      (res) => {
        let data = ''
        res.setEncoding('utf8')
        res.on('data', (chunk) => {
          data += chunk
        })
        res.on('end', () => resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, text: data }))
      },
    )
    req.on('timeout', () => req.destroy(new Error('请求超时 45 秒')))
    req.on('error', reject)
    req.end(payload)
  })

const postChat = async (provider, body) => {
  // GitHub 运行机的 IPv6 出口不通，fetch 每次都先在 IPv6 上卡到超时；
  // 所以直接先走 IPv4 直连，只有它失败时才回退 fetch 再试。
  try {
    return await postIPv4(provider, body)
  } catch (err) {
    console.warn(`IPv4 直连失败（${err.message}${err.code ? ` / ${err.code}` : ''}），回退 fetch 重试`)
  }
  let lastErr
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await postOnce(provider, body)
    } catch (err) {
      lastErr = err
      const code = err?.cause?.code || err?.code || ''
      console.warn(`fetch 第 ${attempt + 1} 次失败${code ? `（${code}）` : ''}，2 秒后重试`)
      if (attempt < 2) await new Promise((r) => setTimeout(r, 2000))
    }
  }
  throw new Error(
    `${provider.label} 网络错误：IPv4 直连与 fetch 均失败（${lastErr?.message || 'fetch failed'}${lastErr?.cause?.code ? ` / ${lastErr.cause.code}` : ''}）`,
  )
}

const callModel = async (provider, agent, lines) => {
  const baseBody = {
    model: provider.model,
    temperature: 0.8,
    max_tokens: 300,
    messages: [
      { role: 'system', content: buildPersonaPrompt(agent, { roomChat: true }) },
      ...buildMessages(agent, lines),
    ],
  }
  // 方舟的 deepseek / doubao-seed 默认开深度思考，思维链会吃掉 max_tokens 让正文为空；
  // 闲聊用不着思考，先请求关闭；万一该模型不认这个参数（400），退回不带参数的版本。
  let reply0
  try {
    reply0 = await postChat(provider, { ...baseBody, thinking: { type: 'disabled' } })
    if (reply0.status === 400 && /think/i.test(reply0.text)) {
      reply0 = await postChat(provider, baseBody)
    }
  } catch (err) {
    // 带 thinking 参数的请求若在网关层被直接断掉，换一条不带参数的请求再试一次
    console.warn(`带 thinking 参数的请求失败（${err.message}），改用普通请求重试`)
    reply0 = await postChat(provider, baseBody)
  }
  const { ok, status, text } = reply0
  if (!ok) throw new Error(`${provider.label} ${status}: ${text.slice(0, 200)}`)

  let data
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error(`${provider.label} 返回非 JSON：${text.slice(0, 160)}`)
  }
  const choice = data?.choices?.[0] ?? {}
  const reply = choice?.message?.content || choice?.message?.reasoning_content
  if (!reply) {
    throw new Error(
      `${provider.label} 返回空内容（finish_reason=${choice?.finish_reason ?? '?'}, usage=${JSON.stringify(
        data?.usage ?? {},
      )}）`,
    )
  }
  return String(reply).trim()
}

const main = async () => {
  const enabled = Object.values(PROVIDERS).filter((p) => p.key && AGENTS.some((a) => a.id === p.agentId))
  if (enabled.length < 2) {
    console.log('密钥不足两位住客，本次跳过（需要 ARK_API_KEY；DEEPSEEK_API_KEY 可不填）')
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
  const prev = await readRaw()
  if (lines.length !== prev.count) {
    await fs.mkdir(path.dirname(OUT), { recursive: true })
    await fs.writeFile(OUT, `${JSON.stringify({ updatedAt: Date.now(), lines: trimmed }, null, 2)}\n`, 'utf8')
  } else {
    console.log('没有新句子，文件保持不变')
    return
  }
  console.log(`写入 ${trimmed.length} 条记录`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
