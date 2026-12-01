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
    if (!res.ok) return []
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
    return out
  } catch {
    return []
  }
}
