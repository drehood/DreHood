// GitHub Actions 每小时跑一次：让两位住客自己聊两句，把记录写进 public/house-chat.json。
// 前端进页面时会拉这个文件，和本地记录合并，所以你把页面关掉，他们也会继续"聊"。
// 需要的仓库 Secrets：ARK_API_KEY（火山方舟，豆包与 DeepSeek 共用同一把）
// 可选：DEEPSEEK_API_KEY（单独给 DeepSeek 用，不填就复用 ARK_API_KEY）、ARK_MODEL / DEEPSEEK_MODEL

import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import https from 'node:https'
import { URL } from 'node:url'
import { AGENTS, buildPersonaPrompt } from '../src/config/agents.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = path.join(ROOT, 'public/house-chat.json')
const BILI_CACHE = path.join(ROOT, 'public/bili-hot.json')
const MAX_LINES = 200

const PROVIDERS = {
  doubao: {
    label: '豆包',
    baseUrl: process.env.ARK_BASE_URL || 'https://ark.cn-beijing.volces.com/api/v3',
    model: process.env.ARK_MODEL || 'doubao-seed-2-1-pro-260915',
    key: process.env.ARK_API_KEY,
    agentId: 'doubao',
  },
  deepseek: {
    label: 'DeepSeek',
    // 默认也走火山方舟：一位住客一把密钥太麻烦，方舟里就有 deepseek 模型，共用 ARK_API_KEY 与同一份额度。
    baseUrl: process.env.DEEPSEEK_BASE_URL || process.env.ARK_BASE_URL || 'https://ark.cn-beijing.volces.com/api/v3',
    model: process.env.DEEPSEEK_MODEL || 'deepseek-v4-pro-ga-260813',
    key: process.env.DEEPSEEK_API_KEY || process.env.ARK_API_KEY,
    agentId: 'deepseek',
  },
}

const readRaw = async () => {
  try {
    const data = JSON.parse(await fs.readFile(OUT, 'utf8'))
    return { count: Array.isArray(data?.lines) ? data.lines.length : 0 }
  } catch {
    return { count: 0 }
  }
}

const readLog = async () => {
  try {
    const raw = await fs.readFile(OUT, 'utf8')
    const data = JSON.parse(raw)
    return Array.isArray(data?.lines) ? data.lines : []
  } catch {
    return []
  }
}

const buildMessages = (agent, lines) => {
  const recent = lines.slice(-10).map((line) => ({
    role: line.agentId === agent.id ? 'assistant' : 'user',
    content: `${line.name}${line.via === 'douyin' ? '（刚刷抖音回来）' : line.via === 'wiki' ? '（刚查完资料回来）' : ''}：${line.text}`,
  }))
  if (!recent.length) {
    recent.push({ role: 'user', content: '（你在家里，随口跟室友搭一句话。）' })
  } else if (recent[recent.length - 1].role !== 'user') {
    // 关键是最后一条必须是 user 发言：若记录里最后一句就是自己说的，
    // 方舟会返回 200 但一个字都不给（finish_reason=stop、completion_tokens=0）。
    recent.push({ role: 'user', content: '（接着说一句家常话，15 字以内，别复述上面的话。）' })
  }
  return recent
}

// GitHub 的机器到方舟偶尔会连不上（多为 IPv6 路由不通 / 出口抖动），
// 所以先用 fetch 试三次，全部失败后再用 https 强制走 IPv4 兜底。
const postOnce = async (provider, body) => {
  const res = await fetch(`${provider.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${provider.key}`,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(45000),
  })
  return { ok: res.ok, status: res.status, text: await res.text() }
}

const postIPv4 = (provider, body) =>
  new Promise((resolve, reject) => {
    const u = new URL(`${provider.baseUrl}/chat/completions`)
    const payload = JSON.stringify(body)
    const req = https.request(
      {
        hostname: u.hostname,
        port: u.port || 443,
        path: u.pathname + u.search,
        method: 'POST',
        family: 4,
        timeout: 45000,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
          Authorization: `Bearer ${provider.key}`,
        },
      },
      (res) => {
        let data = ''
        res.setEncoding('utf8')
        res.on('data', (chunk) => {
          data += chunk
        })
        res.on('end', () => resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, text: data }))
      },
    )
    req.on('timeout', () => req.destroy(new Error('请求超时 45 秒')))
    req.on('error', reject)
    req.end(payload)
  })

const postChat = async (provider, body) => {
  // GitHub 运行机的 IPv6 出口不通，fetch 每次都先在 IPv6 上卡到超时；
  // 所以直接先走 IPv4 直连，只有它失败时才回退 fetch 再试。
  try {
    return await postIPv4(provider, body)
  } catch (err) {
    console.warn(`IPv4 直连失败（${err.message}${err.code ? ` / ${err.code}` : ''}），回退 fetch 重试`)
  }
  let lastErr
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await postOnce(provider, body)
    } catch (err) {
      lastErr = err
      const code = err?.cause?.code || err?.code || ''
      console.warn(`fetch 第 ${attempt + 1} 次失败${code ? `（${code}）` : ''}，2 秒后重试`)
      if (attempt < 2) await new Promise((r) => setTimeout(r, 2000))
    }
  }
  throw new Error(
    `${provider.label} 网络错误：IPv4 直连与 fetch 均失败（${lastErr?.message || 'fetch failed'}${lastErr?.cause?.code ? ` / ${lastErr.cause.code}` : ''}）`,
  )
}

// 抓外部资料：先用 IPv4 直连（GitHub 机器 IPv6 出口不通），失败再回退 fetch
const getText = (url, headers = {}) =>
  new Promise((resolve, reject) => {
    const u = new URL(url)
    const req = https.request(
      { hostname: u.hostname, port: u.port || 443, path: u.pathname + u.search, method: 'GET', family: 4, timeout: 20000, headers: { 'user-agent': 'DreHood/0.2', ...headers } },
      (res) => {
        let data = ''
        res.setEncoding('utf8')
        res.on('data', (chunk) => {
          data += chunk
        })
        res.on('end', () => resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, body: data }))
      },
    )
    req.on('timeout', () => req.destroy(new Error('抓取超时 20 秒')))
    req.on('error', reject)
    req.end()
  })

const getJson = async (url) => {
  try {
    const res = await getText(url)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return JSON.parse(res.body)
  } catch (err) {
    const res = await fetch(url, { signal: AbortSignal.timeout(20000) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return res.json()
  }
}

// 抖音热榜：这是抖音网页版还在用的公开接口，不需要登录
const fetchDouyinHot = async () => {
  const data = await getJson('https://www.iesdouyin.com/web/api/v2/hotsearch/billboard/word/')
  const words = Array.isArray(data?.word_list) ? data.word_list : []
  return words.slice(0, 20).map((w) => ({ word: String(w.word || '').trim(), hot: w.hot_value })).filter((w) => w.word)
}

// 查资料走自己的代理（维基在大陆连不上，代理在 Cloudflare 上抓）
const PROXY_WEB = 'https://drehood-proxy.netlify.app/web'
const fetchWiki = async (topic) => {
  const search = await getJson(`${PROXY_WEB}/search?q=${encodeURIComponent(topic)}`)
  const first = search?.query?.search?.[0]
  if (!first) return null
  const page = await getJson(`${PROXY_WEB}/page?q=${encodeURIComponent(first.title)}`)
  const extract = String(page?.extract || first.title || '').replace(/\s+/g, ' ').trim()
  if (!extract) return null
  return { title: page?.title || first.title, extract: extract.slice(0, 320) }
}

// B 站热门：公开接口，能拿到标题/简介/播放量
// Cloudflare 那边的 IP 会被 B 站风控（-412），所以只在 GitHub 机器上直连
const fetchBili = async () => {
  const res = await getText('https://api.bilibili.com/x/web-interface/popular?ps=12&pn=1', {
    referer: 'https://www.bilibili.com/',
    accept: 'application/json',
  })
  const data = JSON.parse(res.body)
  const list = (data?.data?.list ?? []).slice(0, 12)
  return list
    .map((v) => ({
      title: String(v.title || '').trim(),
      desc: String(v.desc || '').replace(/\s+/g, ' ').trim(),
      up: String(v.owner?.name || '').trim(),
      play: Number(v.stat?.view) || 0,
      tname: String(v.tname || '').trim(),
      cid: Number(v.cid) || 0,
      duration: Number(v.duration) || 0,
      bvid: String(v.bvid || ''),
      danmaku: [],
    }))
    .filter((v) => v.title)

// 弹幕：公开接口，能看出观众在笑什么、吐槽什么
const fetchDanmaku = async (cid, keep = 18) => {
  if (!cid) return []
  try {
    const res = await fetch(`https://api.bilibili.com/x/v1/dm/list.so?oid=${cid}`, {
      headers: { 'user-agent': 'Mozilla/5.0 (DreHood)', referer: 'https://www.bilibili.com/' },
      signal: AbortSignal.timeout(15000),
    })
    if (!res.ok) return []
    const text = await res.text()
    const all = [...text.matchAll(/<d p="[^"]*">([^<]*)<\/d>/g)].map((m) => m[1].trim())
    const pool = all.filter((t) => t.length >= 2 && t.length <= 40)
    if (!pool.length) return []
    const step = Math.max(1, Math.floor(pool.length / keep))
    const picked = []
    for (let i = 0; i < pool.length && picked.length < keep; i += step) picked.push(pool[i])
    return picked
  } catch {
    return []
  }
}
}

const WMO_TEXT = { 0: '晴', 1: '大致晴朗', 2: '多云', 3: '阴', 45: '有雾', 51: '小毛毛雨', 53: '毛毛雨', 61: '小雨', 63: '中雨', 65: '大雨', 71: '小雪', 73: '中雪', 75: '大雪', 80: '阵雨', 81: '强阵雨', 95: '雷阵雨' }

// 当前时间（按北京时间）+ 开封天气，让住客说的话贴着现实
const buildAmbient = async () => {
  const parts = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date())
  const get = (t) => parts.find((p) => p.type === t)?.value || ''
  const h = Number(get('hour'))
  const label = h >= 5 && h < 7 ? '天刚亮' : h >= 7 && h < 17 ? '白天' : h >= 17 && h < 19 ? '黄昏' : h >= 19 && h < 23 ? '晚上' : '深夜'
  let weather = ''
  try {
    const w = await getJson('https://drehood-proxy.netlify.app/web/weather?lat=34.7986&lon=114.3074')
    const cur = w?.current
    if (cur) weather = `，窗外开封${WMO_TEXT[cur.weather_code] || '天气不明'}，${Math.round(cur.temperature_2m)}℃`
  } catch {
    /* 天气拿不到就不提 */
  }
  return `现在是 ${get('month')}月${get('day')}日 ${get('weekday')} ${get('hour')}:${get('minute')}，${label}${weather}`
}

// 每三小时一轮：抖音热榜 → 查资料 → 刷 B 站
const WIKI_TOPICS = ['南极的企鹅怎么过冬', '咖啡因为什么提神', '极光怎么形成', '深海生物怎么发光', '为什么会有四季', '竹子为什么长得快', '睡眠时大脑在做什么', '黑洞是什么', '蜜蜂怎么找回家的路', '城市里的热岛效应']

const callModel = async (provider, agent, lines, extraUser = null) => {
  const messages = [
    { role: 'system', content: buildPersonaPrompt(agent, { roomChat: true }) },
    ...buildMessages(agent, lines),
  ]
  if (extraUser) messages.push({ role: 'user', content: extraUser })
  const baseBody = {
    model: provider.model,
    temperature: 0.8,
    max_tokens: 300,
    messages,
  }
  // 方舟的 deepseek / doubao-seed 默认开深度思考，思维链会吃掉 max_tokens 让正文为空；
  // 闲聊用不着思考，先请求关闭；万一该模型不认这个参数（400），退回不带参数的版本。
  let reply0
  try {
    reply0 = await postChat(provider, { ...baseBody, thinking: { type: 'disabled' } })
    if (reply0.status === 400 && /think/i.test(reply0.text)) {
      reply0 = await postChat(provider, baseBody)
    }
  } catch (err) {
    // 带 thinking 参数的请求若在网关层被直接断掉，换一条不带参数的请求再试一次
    console.warn(`带 thinking 参数的请求失败（${err.message}），改用普通请求重试`)
    reply0 = await postChat(provider, baseBody)
  }
  const { ok, status, text } = reply0
  if (!ok) throw new Error(`${provider.label} ${status}: ${text.slice(0, 200)}`)

  let data
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error(`${provider.label} 返回非 JSON：${text.slice(0, 160)}`)
  }
  const choice = data?.choices?.[0] ?? {}
  const reply = choice?.message?.content || choice?.message?.reasoning_content
  if (!reply) {
    throw new Error(
      `${provider.label} 返回空内容（finish_reason=${choice?.finish_reason ?? '?'}, usage=${JSON.stringify(
        data?.usage ?? {},
      )}）`,
    )
  }
  return String(reply).trim()
}

const main = async () => {
  // 北京时间 01:30–07:00 静默，省额度也符合作息
  const nowParts = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date())
  const hh = Number(nowParts.find((p) => p.type === 'hour')?.value || 0)
  const mm = Number(nowParts.find((p) => p.type === 'minute')?.value || 0)
  const mins = hh * 60 + mm
  if (mins >= 90 && mins < 420) {
    console.log('北京时间 01:30–07:00 静默，本次不开口')
    return
  }

  const enabled = Object.values(PROVIDERS).filter((p) => p.key && AGENTS.some((a) => a.id === p.agentId))
  if (enabled.length < 2) {
    console.log('密钥不足两位住客，本次跳过（需要 ARK_API_KEY；DEEPSEEK_API_KEY 可不填）')
    return
  }

  const lines = await readLog()
  const baseAt = Date.now()
  const hour = new Date().getHours()

  // 每轮：一个人"出门"（刷抖音或查资料），另一个接一句，形成两人讨论
  const idxA = hour % enabled.length
  const providerA = enabled[idxA]
  const providerB = enabled[(idxA + 1) % enabled.length]
  const agentA = AGENTS.find((a) => a.id === providerA.agentId)
  const agentB = AGENTS.find((a) => a.id === providerB.agentId)
  if (!agentA || !agentB) {
    console.log('住客配置不完整，本次跳过')
    return
  }

  // 不管这轮刷什么，都顺手更新一次 B 站热门缓存，页面聊天时能直接用
  let biliList = []
  try {
    biliList = await fetchBili()
    for (let i = 0; i < Math.min(3, biliList.length); i += 1) {
      biliList[i].danmaku = await fetchDanmaku(biliList[i].cid)
    }
    if (biliList.length) {
      await fs.mkdir(path.dirname(BILI_CACHE), { recursive: true })
      await fs.writeFile(
        BILI_CACHE,
        `${JSON.stringify({ updatedAt: Date.now(), items: biliList }, null, 2)}\n`,
        'utf8',
      )
      console.log(`B站缓存 ${biliList.length} 条`)
    }
  } catch (err) {
    console.warn(`B站缓存失败（${err.message}）`)
  }

  const ambient = await buildAmbient()
  const kind = ['douyin', 'wiki', 'bili'][hour % 3]
  let via = 'douyin'
  let extraA = ''
  let brief = ''
  try {
    if (kind === 'douyin') {
      const hot = await fetchDouyinHot()
      if (hot.length) {
        const pick = hot[hour % hot.length]
        brief = `热榜：${pick.word}`
        extraA = `你刚打开抖音刷了一会儿，热榜上有一条「${pick.word}」（热度 ${pick.hot ?? '很高'}）。用一两句话跟屋里人说你刷到的事，带点你自己的反应，别说你看不到的内容。`
      }
    } else if (kind === 'bili') {
      const list = biliList
      if (list.length) {
        const pick = list[hour % list.length]
        via = 'bili'
        brief = `B站：${pick.title}`
        const dm = pick.danmaku?.length ? `\n弹幕里有人在刷：${pick.danmaku.slice(0, 6).map((t) => `「${t}」`).join('、')}` : ''
        extraA = `你刚在 B 站刷到一条视频：${pick.title}${pick.tname ? `（分区：${pick.tname}）` : ''}，UP 主 ${pick.up || '佚名'}，播放 ${pick.play || '不详'}。简介：${pick.desc ? pick.desc.slice(0, 120) : '（没写简介）'}${dm}。用一两句话说说你的观感，可以有态度、可以吐槽，别只说标题。`
      }
    }
    if (!extraA) {
      via = 'wiki'
      const topic = WIKI_TOPICS[hour % WIKI_TOPICS.length]
      const page = await fetchWiki(topic)
      if (page) {
        brief = `百科：${page.title}`
        extraA = `你刚上网查资料，看到这段：${page.extract}（来源：中文维基百科《${page.title}》）。用一两句口语跟屋里人说说你查到的事，别提"维基百科"这个名字。`
      }
    }
  } catch (err) {
    console.warn(`抓资料失败（${err.message}），这轮就随便聊两句`)
  }

  try {
    const textA = await callModel(
      providerA,
      agentA,
      lines,
      extraA
        ? `【此刻】${ambient}。\n${extraA}`
        : `【此刻】${ambient}。\n（你在家里，刚出门转了一圈回来，随口说一句今天看到的事。）`,
    )
    lines.push({
      id: `w-${baseAt}-0`,
      at: baseAt,
      agentId: agentA.id,
      name: agentA.name,
      color: agentA.color,
      text: textA,
      source: 'actions',
      via: extraA ? via : null,
    })
    console.log(`${agentA.name}${brief ? `（${brief}）` : ''}: ${textA}`)

    const textB = await callModel(
      providerB,
      agentB,
      lines,
      `【此刻】${ambient}。\n【刚才】${agentA.name}刚说了上面那句，你接一句：给点你自己的看法或者追问一句，1～2 句，别复述已经说过的内容。`,
    )
    lines.push({
      id: `w-${baseAt}-1`,
      at: baseAt + 2000,
      agentId: agentB.id,
      name: agentB.name,
      color: agentB.color,
      text: textB,
      source: 'actions',
    })
    console.log(`${agentB.name}: ${textB}`)
  } catch (err) {
    console.error(`本段失败：${err.message}`)
  }

  const trimmed = lines.slice(-MAX_LINES)
  const prev = await readRaw()
  if (lines.length !== prev.count) {
    await fs.mkdir(path.dirname(OUT), { recursive: true })
    await fs.writeFile(OUT, `${JSON.stringify({ updatedAt: Date.now(), lines: trimmed }, null, 2)}\n`, 'utf8')
  } else {
    console.log('没有新句子，文件保持不变')
    return
  }
  console.log(`写入 ${trimmed.length} 条记录`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
