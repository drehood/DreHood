// 屋里人的位置：谁站在哪。走位只在公共频道里广播坐标，不涉及其他状态。
import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchEvents, publishEvent } from './houseSync.js'
import { displayName, isOwner } from './owner.js'

const POLL_MS = 3000
const TTL_MS = 45000

const makeId = () => {
  try {
    const key = 'drehood.presence.id'
    let id = sessionStorage.getItem(key)
    if (!id) {
      id = `p-${Math.random().toString(36).slice(2, 9)}`
      sessionStorage.setItem(key, id)
    }
    return id
  } catch {
    return `p-${Math.random().toString(36).slice(2, 9)}`
  }
}

export function usePositions({ enabled = true } = {}) {
  const [others, setOthers] = useState([])
  const [commands, setCommands] = useState({})
  const idRef = useRef(null)
  if (idRef.current === null) idRef.current = makeId()
  const selfId = idRef.current
  const lastSent = useRef(0)
  const lastPos = useRef(null)

  useEffect(() => {
    if (!enabled) return undefined
    let alive = true
    const poll = async () => {
      const events = await fetchEvents(Date.now() - 60 * 1000)
      const map = new Map()
      const cmds = {}
      for (const e of events) {
        // 主人安排的"去哪屋"，所有端都跟着走
        if (e?.t === 'cmd' && e.agent) {
          if ((e.at ?? 0) > (cmds[e.agent]?.at ?? 0)) cmds[e.agent] = e
          continue
        }
        if (e?.t !== 'pos' || !e.id || e.id === selfId) continue
        if (e.leaving) {
          map.delete(e.id)
          continue
        }
        const prev = map.get(e.id)
        if (!prev || (e.at ?? 0) > (prev.at ?? 0)) map.set(e.id, e)
      }
      const now = Date.now()
      const list = [...map.values()].filter(
        (p) => now - ((p._srvTime ?? 0) || p.at || 0) <= TTL_MS,
      )
      if (alive) {
        setOthers(list)
        setCommands((prev) => ({ ...prev, ...cmds }))
      }
    }
    poll()
    const timer = setInterval(poll, POLL_MS)
    // 心跳：位置没变也要定时广播，否则别人 15 秒后就看不见你
    const beat = setInterval(() => {
      const p = lastPos.current
      if (!p) return
      publishEvent({ t: 'pos', id: selfId, name: displayName(), owner: isOwner(), x: p.x, z: p.z, at: Date.now() })
    }, 10000)
    const onShow = () => {
      if (document.visibilityState === 'visible') beat && poll()
    }
    document.addEventListener('visibilitychange', onShow)
    return () => {
      alive = false
      clearInterval(timer)
      clearInterval(beat)
      document.removeEventListener('visibilitychange', onShow)
      if (lastPos.current) {
        publishEvent({ t: 'pos', id: selfId, leaving: true, at: Date.now() })
      }
    }
  }, [enabled, selfId])

  // 让某位住客去哪间屋；room 传 null 表示恢复自由
  const sendCommand = useCallback(
    (agentId, room) => {
      const at = Date.now()
      setCommands((prev) => ({ ...prev, [agentId]: { t: 'cmd', agent: agentId, room, at } }))
      publishEvent({ t: 'cmd', agent: agentId, room, at, from: displayName() })
    },
    [],
  )

  const announce = useCallback(
    (x, z) => {
      const now = Date.now()
      if (now - lastSent.current < 700) return
      lastSent.current = now
      lastPos.current = { x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100 }
      publishEvent({
        t: 'pos',
        id: selfId,
        name: displayName(),
        owner: isOwner(),
        x: lastPos.current.x,
        z: lastPos.current.z,
        at: now,
      })
    },
    [selfId],
  )

  return { others, selfId, announce, commands, sendCommand }
}
