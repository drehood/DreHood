import { useCallback, useRef, useState } from 'react'

const uid = () =>
  (globalThis.crypto?.randomUUID?.() ?? `m-${Date.now()}-${Math.random().toString(16).slice(2)}`)

// 每位住客（以及星域核心）各自一条会话线：按 agent.id 分线程，互不串味。
const CORE_KEY = 'core'
const keyOf = (agent) => agent?.id ?? CORE_KEY

export function useChat(provider) {
  const [threads, setThreads] = useState({})
  const [pendingMap, setPendingMap] = useState({})
  const [errors, setErrors] = useState({})
  const threadsRef = useRef({})
  const busy = useRef({})

  const commit = useCallback((key, updater) => {
    const next = { ...threadsRef.current, [key]: updater(threadsRef.current[key] ?? []) }
    threadsRef.current = next
    setThreads(next)
  }, [])

  const messagesFor = useCallback((agent) => threads[keyOf(agent)] ?? [], [threads])

  const pendingFor = useCallback((agent) => Boolean(pendingMap[keyOf(agent)]), [pendingMap])

  const errorFor = useCallback((agent) => errors[keyOf(agent)] ?? null, [errors])

  const pushMessage = useCallback(
    (role, content, agent = null) => {
      const key = keyOf(agent)
      const message = { id: uid(), role, content, at: Date.now() }
      commit(key, (prev) => [...prev, message])
    },
    [commit],
  )

  const send = useCallback(
    async (rawText, options = {}) => {
      const agent = options.agent ?? null
      const key = keyOf(agent)
      const text = String(rawText ?? '').trim()
      if (!text || busy.current[key]) return false

      busy.current[key] = true
      setPendingMap((prev) => ({ ...prev, [key]: true }))
      setErrors((prev) => ({ ...prev, [key]: null }))

      const userMessage = { id: uid(), role: 'user', content: text, at: Date.now() }
      const history = [...(threadsRef.current[key] ?? []), userMessage]
      commit(key, () => history)

      try {
        const reply = await provider.send({
          messages: history.map(({ role, content }) => ({ role, content })),
          agent,
          systemPrompt: options.systemPrompt,
        })
        commit(key, (prev) => [
          ...prev,
          { id: uid(), role: 'assistant', content: reply, at: Date.now() },
        ])
        return true
      } catch (err) {
        setErrors((prev) => ({ ...prev, [key]: err?.message || '请求失败，请稍后重试' }))
        return false
      } finally {
        busy.current[key] = false
        setPendingMap((prev) => ({ ...prev, [key]: false }))
      }
    },
    [commit, provider],
  )

  // 清空某位住客（或核心）的会话线；不传 agent 则清空核心那条
  const clear = useCallback(
    (agent) => {
      const key = keyOf(agent)
      commit(key, () => [])
      setErrors((prev) => ({ ...prev, [key]: null }))
    },
    [commit],
  )

  return {
    // 核心线程（不带住客时的对话）
    messages: threads[CORE_KEY] ?? [],
    pending: Boolean(pendingMap[CORE_KEY]),
    error: errors[CORE_KEY] ?? null,
    messagesFor,
    pendingFor,
    errorFor,
    send,
    clear,
    pushMessage,
  }
}
