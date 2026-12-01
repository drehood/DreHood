// 「谁是主人」的本地标记：静态站点没有后端，所以身份就存在这台设备的 localStorage 里。
// 认领过一次的设备进小屋会按主人待遇欢迎；没认领过的（朋友的手机、陌生链接）按客人欢迎。
// 想在新设备上也当主人：访问一次带 ?owner=1 的小屋链接即可。

const KEY = 'drehood.house.identity.v1'
const GUEST_KEY = 'drehood.house.guest.v1'

export const readIdentity = () => {
  try {
    return localStorage.getItem(KEY) || ''
  } catch {
    return ''
  }
}

export const isOwner = () => readIdentity() === 'owner'

export const setOwner = (on) => {
  try {
    if (on) localStorage.setItem(KEY, 'owner')
    else localStorage.removeItem(KEY)
  } catch {
    /* 隐私模式下写不进去就算了，按客人处理 */
  }
}

// 链接里带 ?owner=1 → 这台设备认领为小屋主人
export const claimOwnerFromUrl = () => {
  try {
    const flag = new URLSearchParams(window.location.search).get('owner')
    if (flag === '1') {
      setOwner(true)
      return true
    }
  } catch {
    /* ignore */
  }
  return false
}

export const readGuestName = () => {
  try {
    return (localStorage.getItem(GUEST_KEY) || '').trim()
  } catch {
    return ''
  }
}

export const setGuestName = (name) => {
  try {
    const clean = String(name ?? '').trim().slice(0, 12)
    if (clean) localStorage.setItem(GUEST_KEY, clean)
    else localStorage.removeItem(GUEST_KEY)
    return clean
  } catch {
    return ''
  }
}

// 消息里显示的作者名：主人显示"主人"，客人显示自己起的名字
export const displayName = () => (isOwner() ? '主人' : readGuestName() || '客人')

// 发到公共频道时带上身份，别的设备才知道这句话是主人说的还是客人说的
export const identity = () => ({
  role: isOwner() ? 'owner' : 'guest',
  name: displayName(),
})
