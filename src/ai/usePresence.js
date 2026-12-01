// 在线状态：走和访客记录同一条 ntfy 公共频道。
// 每台设备每 15 秒报一次"我还在"，超过 50 秒没报就算离线（退出时也会顺手报一声走）。
import { useEffect, useRef, useState } from 'react'
import { fetchEvents, publishEvent } from './houseSync.js'
import { displayName, isOwner, readGuestName } from './owner.js'

const ID_KEY = 'drehood.presence.id'
const PING_MS = 15000
const TTL_MS = 50000
const POLL_MS = 12000

const makeId = () => `p-${Math.random().toString(36).slice(2, 9)}`

export function usePresence({ enabled = true, selfName = null } = {}) {
  const [peers, setPeers] = useState([])
  const idRef = useRef(null)

  if (idRef.current === null) {
    let id = ''
    try {
      id = sessionStorage.getItem(ID_KEY) || ''
    } catch {
      id = ''
    }
    if (!id) {
      id = makeId()
      try {
        sessionStorage.setItem(ID_KEY, id)
      } catch {
        /* 隐私模式下写不进去，忽略 */
      }
    }
    idRef.current = id
  }
  const selfId = idRef.current

  useEffect(() => {
    if (!enabled) {
      setPeers([])
      return undefined
    }

    const me = isOwner() ? '主人' : selfName || readGuestName() || displayName() || '客人'
    const owner = isOwner()
    let alive = true

    const ping = () => {
      if (!alive || document.hidden) return
      publishEvent({ t: 'presence', id: selfId, name: me, owner, at: Date.now() })
    }
    const leave = () =>
      publishEvent({ t: 'presence', id: selfId, name: me, owner, leaving: true, at: Date.now() })

    ping()
    const pingTimer = setInterval(ping, PING_MS)

    const poll = async () => {
      const events = await fetchEvents(Date.now() - 3 * 60 * 1000)
      const map = new Map()
      for (const e of events) {
        if (e?.t !== 'presence' || !e.id) continue
        if (e.leaving) {
          map.delete(e.id)
          continue
        }
        const prev = map.get(e.id)
        if (!prev || (e.at ?? 0) > (prev.at ?? 0)) map.set(e.id, e)
      }
      const now = Date.now()
      const list = [...map.values()]
        .filter((p) => p.id !== selfId && now - (p.at ?? 0) <= TTL_MS)
        .sort((a, b) => (b.owner ? 1 : 0) - (a.owner ? 1 : 0) || (a.at ?? 0) - (b.at ?? 0))
      setPeers(list)
    }

    poll()
    const pollTimer = setInterval(poll, POLL_MS)

    const onVisible = () => {
      if (!document.hidden) ping()
    }
    const onLeave = () => leave()

    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('pagehide', onLeave)
    window.addEventListener('beforeunload', onLeave)

    return () => {
      alive = false
      leave()
      clearInterval(pingTimer)
      clearInterval(pollTimer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('pagehide', onLeave)
      window.removeEventListener('beforeunload', onLeave)
    }
  }, [enabled, selfId, selfName])

  return { peers, selfId }
}
