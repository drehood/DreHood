import { useCallback, useEffect, useMemo, useState } from 'react'
import { createProvider, DEFAULT_CONFIG } from './provider.js'

const STORAGE_KEY = 'drehood.ai.config'

const mergeConfig = (base, patch) => ({
  ...base,
  ...patch,
  autoChat: { ...base.autoChat, ...(patch?.autoChat ?? {}) },
  providers: {
    ...base.providers,
    ...(patch?.providers ?? {}),
    ...(patch?.providers
      ? Object.fromEntries(
          Object.entries(patch.providers).map(([key, value]) => [
            key,
            { ...(base.providers?.[key] ?? {}), ...value },
          ]),
        )
      : {}),
  },
})

function loadConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_CONFIG
    const parsed = JSON.parse(raw)
    return mergeConfig(DEFAULT_CONFIG, parsed)
  } catch {
    return DEFAULT_CONFIG
  }
}

function saveConfig(config) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config))
  } catch {
    /* 隐私模式下 localStorage 可能不可写，忽略即可 */
  }
}

// 页面自带的公共接入配置：仓库里的 public/ai-config.json。
// 谁打开小窝都能读到它，所以"把 Key 放进去"等于对所有访客开放（这是有意的选择）。
const SHARED_URL = `${import.meta.env.BASE_URL}ai-config.json`

export function useAiConfig() {
  const [config, setConfig] = useState(loadConfig)

  // 公共配置只补空位：本机已经填过的 Key / 模式不覆盖，主人自己的设置优先
  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const res = await fetch(`${SHARED_URL}?t=${Math.floor(Date.now() / 300000)}`, { cache: 'no-store' })
        if (!res.ok) return
        const shared = await res.json()
        if (!alive || !shared) return
        setConfig((prev) => {
          let changed = false
          const providers = { ...prev.providers }
          for (const [id, account] of Object.entries(shared.providers ?? {})) {
            if (!account?.apiKey) continue
            const local = providers[id] ?? {}
            // 公共配置用的是代理占位符：说明整条链路都走代理，本机旧的直连地址要跟着换掉，
            // 否则设备上残留的旧 baseUrl（比如已不可用的 workers.dev）会一直报错
            const viaProxy = account.apiKey === 'proxy'
            if (local.apiKey && !viaProxy) continue
            if (
              local.apiKey === account.apiKey &&
              local.baseUrl === account.baseUrl &&
              local.model === account.model
            ) {
              continue
            }
            providers[id] = { ...local, ...account }
            changed = true
          }
          let mode = prev.mode
          if (prev.mode === 'demo' && shared.mode && !shared.providers?.[prev.mode]?.apiKey) {
            mode = shared.mode
            changed = true
          }
          if (!changed) return prev
          const next = { ...prev, mode, providers }
          saveConfig(next)
          return next
        })
      } catch {
        /* 没有公共配置就按本机设置走 */
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  const update = useCallback((patch) => {
    setConfig((prev) => {
      const next = mergeConfig(prev, patch)
      saveConfig(next)
      return next
    })
  }, [])

  const reset = useCallback(() => {
    saveConfig(DEFAULT_CONFIG)
    setConfig(mergeConfig(DEFAULT_CONFIG, {}))
  }, [])

  const provider = useMemo(() => createProvider(config), [config])

  // provider 内部持有 config 快照，配置变更时重建即可，这里不需要额外副作用
  useEffect(() => {}, [provider])

  return { config, update, reset, provider }
}
