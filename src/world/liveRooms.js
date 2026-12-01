// 住客的实时位置：场景里走动时写进来，聊天提示词读出去，保证他们答"我在哪"说的是当下
import { ROOM_NODES, roomAtHour } from './rooms.js'

const state = new Map()

export function setLiveRoom(id, room, to = null) {
  const prev = state.get(id)
  if (prev && prev.room === room && prev.to === to) return
  state.set(id, { room, to, at: Date.now() })
}

export function liveRoomOf(agent) {
  const cur = state.get(agent.id)
  if (cur?.at && Date.now() - cur.at < 10 * 60 * 1000) return cur
  return { room: roomAtHour(agent, new Date().getHours()), to: null }
}

export function liveRoomText(agent) {
  const { room, to } = liveRoomOf(agent)
  const here = ROOM_NODES[room]?.label ?? '客厅'
  if (to && to !== room) return `${agent.name}正从${here}走去${ROOM_NODES[to]?.label ?? '别的屋'}`
  return `${agent.name}在${here}`
}
