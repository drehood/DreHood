// 小屋的"公共频道"：用 ntfy 的公开 topic 做零成本中转（免费、支持跨域、无需注册）。
// 访客记录和现场对话都发到这个 topic，主人这边轮询读回来。
// 注意：ntfy 公共服务器只保留约 12 小时的消息，更早的记录靠仓库里的 house-chat.json。

const TOPIC = 'drehood-house-7c21-live'
const BASE = `https://ntfy.sh/${TOPIC}`
const WINDOW_MS = 12 * 60 * 60 * 1000

export const syncTopic = TOPIC

export async function publishEvent(payload) {
  try {
    await fetch(BASE, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({ ...payload, at: payload.at ?? Date.now() }),
      keepalive: true,
    })
  } catch {
    /* 中转不通不影响本地使用 */
  }
}

export async function fetchEvents(sinceMs = Date.now() - WINDOW_MS) {
  try {
    const res = await fetch(`${BASE}/json?poll=1&since=${Math.floor(sinceMs / 1000)}`, { cache: 'no-store' })
    if (!res.ok) {
      const empty = []
      empty.__status = res.status
      return empty
    }
    const raw = await res.text()
    const trimmed = raw.trim()
    if (!trimmed) return []
    const rows = trimmed.startsWith('[') ? JSON.parse(trimmed) : trimmed.split('\n')
    const out = []
    for (const row of rows) {
      try {
        const item = typeof row === 'string' ? JSON.parse(row) : row
        if (item?.event === 'message' && item.message) {
          const body = JSON.parse(item.message)
          // 带上服务器时间：手机本地时钟偏了也不会把人在线状态判错
          out.push({ ...body, _srvTime: (item.time ?? 0) * 1000 })
        }
      } catch {
        /* 跳过不是本协议的消息 */
      }
    }
    out.__status = res.status
    return out
  } catch {
    const empty = []
    empty.__status = 0
    return empty
  }
}

// 公共频道只允许一个轮询：多开几个定时器会被 ntfy 限流（429），
// 一旦被限流所有同步都会静默失效（在线、位置、聊天看起来"一起坏了"）。
const POLL_MS = 4000
const SLOW_MS = 20000
const listeners = new Set()
let timer = null
let busy = false
let delay = POLL_MS

async function tick() {
  if (busy) return
  busy = true
  let next = POLL_MS
  try {
    const events = await fetchEvents(Date.now() - 180 * 1000)
    const limited = events.__status === 429 || events.__status === 503
    if (limited) {
      next = SLOW_MS
    } else if (events.length) {
      for (const fn of listeners) {
        try {
          fn(events)
        } catch {
          /* 单个订阅者出错不影响别人 */
        }
      }
    }
  } finally {
    busy = false
    delay = next
    if (listeners.size) timer = setTimeout(tick, delay)
    else timer = null
  }
}

export function subscribeEvents(fn) {
  listeners.add(fn)
  if (!timer && !busy) timer = setTimeout(tick, 250)
  return () => {
    listeners.delete(fn)
    if (!listeners.size && timer) {
      clearTimeout(timer)
      timer = null
    }
  }
}

// 切回页面时立刻补一次，不用等下一个周期
export function pollNow() {
  if (busy) return
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
  tick()
}
