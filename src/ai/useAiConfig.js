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

export function useAiConfig() {
  const [config, setConfig] = useState(loadConfig)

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
