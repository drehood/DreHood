import { useCallback, useRef, useState } from 'react'

const uid = () =>
  (globalThis.crypto?.randomUUID?.() ?? `m-${Date.now()}-${Math.random().toString(16).slice(2)}`)

export function useChat(provider) {
  const [messages, setMessages] = useState([])
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(null)
  const busy = useRef(false)

  const pushMessage = useCallback((role, content) => {
    setMessages((prev) => [...prev, { id: uid(), role, content, at: Date.now() }])
  }, [])

  const send = useCallback(
    async (rawText, options = {}) => {
      const text = String(rawText ?? '').trim()
      if (!text || busy.current) return false

      busy.current = true
      setPending(true)
      setError(null)

      const userMessage = { id: uid(), role: 'user', content: text, at: Date.now() }
      const history = [...messages, userMessage]
      setMessages(history)

      try {
        const reply = await provider.send({
          messages: history.map(({ role, content }) => ({ role, content })),
          agent: options.agent ?? null,
          systemPrompt: options.systemPrompt,
        })
        setMessages((prev) => [
          ...prev,
          { id: uid(), role: 'assistant', content: reply, at: Date.now() },
        ])
        return true
      } catch (err) {
        setError(err?.message || '请求失败，请稍后重试')
        return false
      } finally {
        busy.current = false
        setPending(false)
      }
    },
    [messages, provider],
  )

  const clear = useCallback(() => {
    setMessages([])
    setError(null)
  }, [])

  return { messages, pending, error, send, clear, pushMessage, setError }
}
