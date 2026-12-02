// 每位住客的"私记"：只属于自己的近况、看法、还没弄明白的事。
// 存在本机 localStorage，同时广播到公共频道，换设备也能接上自己的记忆。
import { publishEvent } from './houseSync.js'

const KEY = 'drehood.memo.v1'
const MAX_PER_AGENT = 8

const readAll = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') || {}
  } catch {
    return {}
  }
}

const writeAll = (all) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(all))
  } catch {
    /* 隐私模式写不进去就算了 */
  }
}

export function mergeMemos(events = []) {
  const memos = events.filter((e) => e.t === 'memo' && e.agent && e.text)
  if (!memos.length) return false
  const all = readAll()
  let changed = false
  for (const m of memos) {
    const list = all[m.agent] ?? []
    if (list.some((item) => item.at === m.at && item.text === m.text)) continue
    all[m.agent] = [...list, { text: String(m.text).slice(0, 40), at: m.at ?? Date.now() }]
      .sort((a, b) => a.at - b.at)
      .slice(-MAX_PER_AGENT)
    changed = true
  }
  if (changed) writeAll(all)
  return changed
}

export function addMemo(agentId, text, { broadcast = true } = {}) {
  const clean = String(text || '').replace(/[〔〕]/g, '').replace(/^我记下[:：]?/, '').trim().slice(0, 40)
  if (!clean || clean === '没什么') return
  const at = Date.now()
  const all = readAll()
  all[agentId] = [...(all[agentId] ?? []), { text: clean, at }].slice(-MAX_PER_AGENT)
  writeAll(all)
  if (broadcast) publishEvent({ t: 'memo', agent: agentId, text: clean, at })
}

export function memoText(agent, count = 4) {
  const list = (readAll()[agent.id] ?? []).slice(-count)
  if (!list.length) return ''
  return `【我的私记】${list.map((m) => `· ${m.text}`).join(' ')}`
}

export function readMemos(agentId) {
  return readAll()[agentId] ?? []
}
