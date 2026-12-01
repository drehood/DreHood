import { useCallback, useEffect, useRef, useState } from 'react'
import { AGENTS } from '../config/agents.js'
import { providerReady } from './provider.js'

const LOG_KEY = 'drehood.house.log.v1'
const USAGE_KEY = 'drehood.house.usage.v1'
const MAX_LOG = 160
const TICK_MS = 20000 // 每 20 秒检查一次"该不该开聊"
const FAIL_BACKOFF_MS = 8 * 60 * 1000

const uid = () => `l-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
const dayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const hourKey = (d = new Date()) => `${dayKey(d)}-${String(d.getHours()).padStart(2, '0')}`

const readJson = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}
const writeJson = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* 隐私模式下写不进去，忽略 */
  }
}

const emptyUsage = () => ({ day: dayKey(), dayCalls: 0, hour: hourKey(), hourConvos: 0, lastAt: 0 })

const normalizeUsage = (usage) => {
  const base = { ...emptyUsage(), ...(usage ?? {}) }
  const now = new Date()
  if (base.day !== dayKey(now)) {
    base.day = dayKey(now)
    base.dayCalls = 0
  }
  if (base.hour !== hourKey(now)) {
    base.hour = hourKey(now)
    base.hourConvos = 0
  }
  return base
}

const pickDemoLine = (agent) => {
  const lines = agent?.demoLines ?? []
  if (!lines.length) return '（嗯，先不说什么。）'
  return lines[Math.floor(Math.random() * lines.length)]
}

const clamp = (value, min, max, fallback) => {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, Math.round(n)))
}

export function useHouseChat({ provider, config }) {
  const [log, setLog] = useState(() => readJson(LOG_KEY, []))
  const [usage, setUsage] = useState(() => normalizeUsage(readJson(USAGE_KEY, null)))
  const [busy, setBusy] = useState(false)
  const [lastError, setLastError] = useState(null)

  const logRef = useRef(log)
  const usageRef = useRef(usage)
  const running = useRef(false)
  const failAt = useRef(0)
  const pairCursor = useRef(0)

  const rules = config.autoChat ?? {}

  const persistLog = useCallback((next) => {
    logRef.current = next
    setLog(next)
    writeJson(LOG_KEY, next)
  }, [])

  const persistUsage = useCallback((next) => {
    usageRef.current = next
    setUsage(next)
    writeJson(USAGE_KEY, next)
  }, [])

  const appendLine = useCallback(
    (line) => {
      const next = [...logRef.current, { id: uid(), at: Date.now(), ...line }].slice(-MAX_LOG)
      persistLog(next)
    },
    [persistLog],
  )

  const clearLog = useCallback(() => {
    persistLog([])
    persistUsage({ ...normalizeUsage(usageRef.current), lastAt: 0, hourConvos: 0 })
  }, [persistLog, persistUsage])

  // 找两位"能说话"的住客：演示模式全都算就绪；真实模式要求对应引擎已填 Key
  const readyAgents = useCallback(() => {
    const isDemo = config.mode === 'demo'
    return AGENTS.filter((agent) => isDemo || providerReady(config, agent.engine))
  }, [config])

  const runConversation = useCallback(
    async ({ manual = false } = {}) => {
      if (running.current) return false
      const turns = clamp(rules.turns, 2, 4, 2)
      const maxDay = clamp(rules.maxCallsPerDay, 4, 200, 40)
      const pool = readyAgents()
      if (pool.length < 2) {
        setLastError('至少要有两位住客配好了 Key，才能自动闲聊')
        return false
      }

      const u = normalizeUsage(usageRef.current)
      if (u.dayCalls + turns > maxDay) {
        setLastError('已到今天的调用上限，自动闲聊暂停')
        return false
      }

      // 轮流选两位，尽量让屋里每个人都参与
      const i = pairCursor.current % pool.length
      const pair = [pool[i], pool[(i + 1) % pool.length]]
      pairCursor.current += 1

      running.current = true
      setBusy(true)
      setLastError(null)

      const isDemo = config.mode === 'demo'
      let calls = 0
      try {
        for (let n = 0; n < turns; n += 1) {
          const speaker = pair[n % 2]
          const recent = logRef.current.slice(-8).map((line) => ({
            role: line.agentId === speaker.id ? 'assistant' : 'user',
            content: `${line.name}：${line.text}`,
          }))
          if (!recent.length) {
            recent.push({ role: 'user', content: '（你在家里，随口跟室友搭一句话。）' })
          }

          // 演示模式不调用模型：直接取该住客的本地台词，零 token
          const reply = isDemo
            ? pickDemoLine(speaker)
            : await provider.send({ messages: recent, agent: speaker, roomChat: true })
          const text = String(reply ?? '').trim()
          if (!text) throw new Error('模型返回了空内容')
          if (!isDemo) calls += 1
          appendLine({
            agentId: speaker.id,
            name: speaker.name,
            color: speaker.color,
            text,
            demo: config.mode === 'demo',
          })
        }

        const next = normalizeUsage(usageRef.current)
        persistUsage({
          ...next,
          dayCalls: next.dayCalls + calls,
          hourConvos: next.hourConvos + 1,
          lastAt: Date.now(),
        })
        return true
      } catch (err) {
        const next = normalizeUsage(usageRef.current)
        if (calls) persistUsage({ ...next, dayCalls: next.dayCalls + calls }) // 失败的调用也计入，防止连续失败烧钱
        setLastError(err?.message || '自动闲聊请求失败')
        failAt.current = Date.now()
        return false
      } finally {
        running.current = false
        setBusy(false)
      }
    },
    [appendLine, persistUsage, provider, readyAgents, rules.maxCallsPerDay, rules.turns],
  )

  // 定时器：只在页面可见时跑，且遵守"每小时段数 + 每天调用数"两道闸
  useEffect(() => {
    if (rules.enabled === false) return undefined
    const tick = () => {
      if (document.hidden) return
      const perHour = clamp(rules.conversationsPerHour, 1, 6, 3)
      const gap = 3600 * 1000 / perHour
      const now = Date.now()
      if (now - failAt.current < FAIL_BACKOFF_MS) return
      const u = normalizeUsage(usageRef.current)
      if (now - u.lastAt < gap) return
      if (u.hourConvos >= perHour) return
      runConversation({ manual: false })
    }
    const first = setTimeout(tick, 15000)
    const timer = setInterval(tick, TICK_MS)
    return () => {
      clearTimeout(first)
      clearInterval(timer)
    }
  }, [rules.enabled, rules.conversationsPerHour, rules.maxCallsPerDay, rules.turns, runConversation])

  const perHour = clamp(rules.conversationsPerHour, 1, 6, 3)
  const maxDay = clamp(rules.maxCallsPerDay, 4, 200, 40)

  return {
    log,
    busy,
    lastError,
    clearLog,
    runNow: () => runConversation({ manual: true }),
    stats: {
      callsToday: usage.dayCalls,
      maxCallsToday: maxDay,
      convosThisHour: usage.hourConvos,
      perHour,
      turns: clamp(rules.turns, 2, 4, 2),
      lastAt: usage.lastAt,
      enabled: rules.enabled !== false,
    },
  }
}
