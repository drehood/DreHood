// 房间与门的坐标：走位按"房间中心 + 门"寻路，避免小人直接穿墙
export const ROOM_NODES = {
  living: { label: '客厅', at: [-1.3, 1.55] },
  kitchen: { label: '厨房', at: [-2.55, -0.55] },
  study: { label: '书房', at: [0.3, -1.35] },
  bedA: { label: '卧室 A', at: [2.9, -1.35] },
  bedB: { label: '卧室 B', at: [2.45, 1.5] },
}

// 门的位置（贴在隔墙上的开口）
export const DOORS = [
  { key: 'd-living-kitchen', at: [-3.05, 0.35], rotated: false, rooms: ['living', 'kitchen'] },
  { key: 'd-living-study', at: [0.75, 0.35], rotated: false, rooms: ['living', 'study'] },
  { key: 'd-kitchen-study', at: [-1.0, -1.6], rotated: true, rooms: ['kitchen', 'study'] },
  { key: 'd-study-bedA', at: [1.5, -1.7], rotated: true, rooms: ['study', 'bedA'] },
  { key: 'd-living-bedB', at: [1.5, 2.25], rotated: true, rooms: ['living', 'bedB'] },
]

// 图：房间 ↔ 门 ↔ 房间
const edges = () => {
  const g = new Map()
  const link = (a, b) => {
    if (!g.has(a)) g.set(a, [])
    if (!g.has(b)) g.set(b, [])
    g.get(a).push(b)
    g.get(b).push(a)
  }
  for (const door of DOORS) {
    link(door.key, door.rooms[0])
    link(door.key, door.rooms[1])
  }
  return g
}

const pointOf = (node) => {
  if (ROOM_NODES[node]) return ROOM_NODES[node].at
  const door = DOORS.find((d) => d.key === node)
  return door.at
}

const graph = edges()

// 门的法线方向 + 门外半步的落脚点，让小人垂直穿过门洞，不贴着门框蹭
const normalOf = (door) => (door.rotated ? [1, 0] : [0, 1])
const sideOf = (point, door) => {
  const n = normalOf(door)
  const v = (point[0] - door.at[0]) * n[0] + (point[1] - door.at[1]) * n[1]
  return v >= 0 ? 1 : -1
}
const approach = (door, side) => {
  const n = normalOf(door)
  return [door.at[0] + n[0] * 0.34 * side, door.at[1] + n[1] * 0.34 * side]
}
const doorOf = (key) => DOORS.find((d) => d.key === key)

// 返回从 fromRoom 走到 toRoom 的折线路径（含终点）；给了 fromPos 就从当前位置出发
export function pathBetween(fromRoom, toRoom, fromPos) {
  if (!ROOM_NODES[fromRoom] || !ROOM_NODES[toRoom] || fromRoom === toRoom) return []
  const queue = [fromRoom]
  const prev = new Map([[fromRoom, null]])
  while (queue.length) {
    const cur = queue.shift()
    if (cur === toRoom) break
    for (const next of graph.get(cur) ?? []) {
      if (!prev.has(next)) {
        prev.set(next, cur)
        queue.push(next)
      }
    }
  }
  if (!prev.has(toRoom)) return []
  const chain = []
  let cur = toRoom
  while (cur) {
    chain.unshift(cur)
    cur = prev.get(cur)
  }
  // 起点用当前位置更自然，否则小人会先绕回房间中心
  const points = chain.map(pointOf)
  if (fromPos) points[0] = [fromPos[0], fromPos[1]]
  // 每扇门前后各插一个"门外半步"，保证垂直进门、不蹭门框
  const out = []
  for (let i = 0; i < points.length; i += 1) {
    const door = doorOf(chain[i])
    if (!door) {
      out.push(points[i])
      continue
    }
    const prevP = points[i - 1] ?? points[i]
    const nextP = points[i + 1] ?? points[i]
    const inSide = sideOf(prevP, door)
    const outSide = sideOf(nextP, door)
    out.push(approach(door, inSide), door.at, approach(door, outSide))
  }
  return out
}

// 住客大概几点在哪儿：白天到处串，深夜回自己屋
export function roomAtHour(agent, hour) {
  if (hour >= 23 || hour < 7) return agent.homeRoom || 'living'
  const wander = (hour + (agent.phase || 0)) % 5
  const order = ['living', 'kitchen', 'study', 'bedA', 'bedB']
  const pick = order[Math.floor(wander) % order.length]
  if (hour >= 19 && hour < 23 && pick === 'bedA') return agent.homeRoom || 'living'
  return pick
}

export function roomLabel(roomKeyOrAgent) {
  if (typeof roomKeyOrAgent === 'string') return ROOM_NODES[roomKeyOrAgent]?.label || '客厅'
  const hour = new Date().getHours()
  return ROOM_NODES[roomAtHour(roomKeyOrAgent, hour)]?.label || '客厅'
}

// 住客配置里用的是中文房间名，转成房间 key
const LABEL_TO_KEY = { 客厅: 'living', 厨房: 'kitchen', 书房: 'study', '卧室 A': 'bedA', '卧室 B': 'bedB', '卧室A': 'bedA', '卧室B': 'bedB' }
export const roomKeyOfLabel = (label) => LABEL_TO_KEY[String(label || '').trim()] || 'living'
