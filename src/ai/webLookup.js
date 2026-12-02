// 让住客"上网"的最轻做法：查中文维基百科。
// 只用公开的百科接口，不额外配 Key、不烧模型额度。
// 维基在大陆连不上，走自己的代理（Cloudflare Worker 那边抓，Netlify 转发）
const BASE = 'https://drehood-proxy.netlify.app/web'
const SEARCH = `${BASE}/search?q=`
const SUMMARY = `${BASE}/page?q=`

const stripTags = (html) =>
  String(html || '')
    .replace(/<[^>]*>/g, '')
    .replace(/&[a-z]+;/gi, ' ')
    .trim()

const cut = (text, max = 320) => {
  const t = String(text || '').replace(/\s+/g, ' ').trim()
  return t.length > max ? `${t.slice(0, max)}…` : t
}

export async function searchWiki(query, { limit = 3 } = {}) {
  const q = String(query || '').trim()
  if (!q) return []
  const res = await fetch(SEARCH + encodeURIComponent(q), { cache: 'no-store' })
  if (!res.ok) throw new Error(`维基搜索失败 ${res.status}`)
  const data = await res.json()
  return (data?.query?.search ?? []).slice(0, limit).map((item) => ({
    title: item.title,
    snippet: stripTags(item.snippet),
  }))
}

export async function readWiki(title) {
  const res = await fetch(SUMMARY + encodeURIComponent(String(title || '')), { cache: 'no-store' })
  if (!res.ok) throw new Error(`维基条目读取失败 ${res.status}`)
  const data = await res.json()
  return {
    title: data?.title || title,
    extract: cut(data?.extract || data?.description || ''),
    url: data?.content_urls?.desktop?.page || '',
  }
}

// 一句话话题 → 一段可念的摘要；找不到就返回 null，宁可不说也不瞎编
export async function lookup(topic) {
  const q = String(topic || '').trim()
  if (!q) return null
  try {
    const hits = await searchWiki(q, { limit: 2 })
    if (!hits.length) return null
    const best = hits[0]
    const page = await readWiki(best.title)
    const extract = page.extract || cut(best.snippet)
    if (!extract) return null
    return { title: page.title || best.title, extract, url: page.url }
  } catch {
    return null
  }
}

// 从一句人话里猜出要查什么："帮我查一下量子纠缠" → "量子纠缠"
export function topicFromText(text) {
  const raw = String(text || '').trim()
  const stripped = raw
    .replace(/^(帮我|给我|麻烦)?(查一下|查查|搜一下|搜搜|搜一搜|查|搜|了解一下|科普一下)/, '')
    .replace(/(是什么|是什么东西|怎么回事|什么意思|吗|呢|吧|啊)\s*$/g, '')
    .replace(/@[^\s，。,]+/g, '')
    .trim()
  return stripped.length >= 2 ? stripped.slice(0, 40) : ''
}

// 刷抖音：只取热榜词，够住客聊两句，不碰视频流
export async function douyinHot(limit = 6) {
  try {
    const res = await fetch(`${BASE}/douyin`, { cache: 'no-store' })
    if (!res.ok) return []
    const data = await res.json()
    const words = Array.isArray(data?.word_list) ? data.word_list : []
    return words
      .slice(0, limit)
      .map((w) => ({
        word: String(w.word || '').trim(),
        hot: Number(w.hot_value) || 0,
        videos: Number(w.video_count) || 0,
      }))
      .filter((w) => w.word)
  } catch {
    return []
  }
}

// 刷 B 站：B 站会拦 Cloudflare 的出口 IP，所以读每小时任务写下来的静态缓存
export async function bilibiliPopular(limit = 4) {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}bili-hot.json?t=${Math.floor(Date.now() / 600000)}`, {
      cache: 'no-store',
    })
    if (!res.ok) return []
    const data = await res.json()
    const list = (data?.items ?? []).slice(0, limit)
    return list.map((v) => ({
      title: String(v.title || '').trim(),
      desc: String(v.desc || v.dynamic || '').replace(/\s+/g, ' ').trim(),
      up: String(v.owner?.name || '').trim(),
      play: Number(v.stat?.view) || 0,
      like: Number(v.stat?.like) || 0,
      bvid: String(v.bvid || ''),
      tname: String(v.tname || '').trim(),
      cid: Number(v.cid) || 0,
      duration: Number(v.duration) || 0,
      danmaku: Array.isArray(v.danmaku) ? v.danmaku.map(String) : [],
    })).filter((v) => v.title)
  } catch {
    return []
  }
}

// ---------------------------------------------------------------- B 站实时（浏览器直连）
// B 站会拦云机房 IP，但家宽/手机的出口一般能过；用浏览器自己请求就能"此刻搜一下"。
const BILI_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
  Referer: 'https://www.bilibili.com/',
}
const BILI_COOKIE_KEY = 'drehood.bili.cookie.v1'

const readCookie = () => {
  try {
    const raw = localStorage.getItem(BILI_COOKIE_KEY)
    if (!raw) return ''
    const { value, at } = JSON.parse(raw)
    if (!value || Date.now() - at > 12 * 60 * 60 * 1000) return ''
    return value
  } catch {
    return ''
  }
}

// 没有 buvid 时 B 站会回 -412，先取一次指纹 cookie 再说话
async function biliCookie() {
  const cached = readCookie()
  if (cached) return cached
  try {
    const res = await fetch('https://api.bilibili.com/x/frontend/finger/spi', { headers: BILI_HEADERS })
    const data = await res.json()
    const b3 = data?.data?.b_3
    const b4 = data?.data?.b_4
    if (!b3) return ''
    const value = `buvid3=${b3}${b4 ? `; buvid4=${b4}` : ''}`
    try {
      localStorage.setItem(BILI_COOKIE_KEY, JSON.stringify({ value, at: Date.now() }))
    } catch {
      /* 隐私模式忽略 */
    }
    return value
  } catch {
    return ''
  }
}

const decodeHtml = (str) =>
  String(str || '')
    .replace(/<em class="keyword">/g, '')
    .replace(/<\/em>/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;/g, "'")
    .trim()

const secToText = (sec) => {
  const n = Number(sec) || 0
  const m = Math.floor(n / 60)
  return `${m}:${String(n % 60).padStart(2, '0')}`
}

const compactPlay = (n) => {
  const v = Number(n) || 0
  return v >= 10000 ? `${(v / 10000).toFixed(1)}万` : String(v)
}

// 按关键词实时搜视频（标题、UP 主、播放量、时长、简介）
export async function bilibiliSearch(keyword, { limit = 3 } = {}) {
  const q = String(keyword || '').trim()
  if (!q) return []
  const cookie = await biliCookie()
  try {
    const res = await fetch(
      `https://api.bilibili.com/x/web-interface/search/type?search_type=video&keyword=${encodeURIComponent(
        q,
      )}&page=1`,
      { headers: { ...BILI_HEADERS, ...(cookie ? { Cookie: cookie } : {}) }, cache: 'no-store' },
    )
    const data = await res.json()
    if (data?.code !== 0) return []
    const list = data?.data?.result ?? []
    return list
      .slice(0, limit)
      .map((v) => ({
        title: decodeHtml(v.title),
        up: String(v.author || '').trim(),
        play: compactPlay(v.play),
        duration:
          typeof v.duration === 'string' && v.duration.includes(':') ? v.duration : secToText(v.duration),
        bvid: String(v.bvid || ''),
        aid: Number(v.aid) || 0,
        desc: decodeHtml(v.description || '').slice(0, 90),
        tname: String(v.typename || '').trim(),
      }))
      .filter((v) => v.title)
  } catch {
    return []
  }
}

// 实时热门（比静态缓存新；失败再退回缓存）
export async function bilibiliHotLive(limit = 4) {
  const cookie = await biliCookie()
  try {
    const res = await fetch(`https://api.bilibili.com/x/web-interface/popular?ps=${limit}&pn=1`, {
      headers: { ...BILI_HEADERS, ...(cookie ? { Cookie: cookie } : {}) },
      cache: 'no-store',
    })
    const data = await res.json()
    if (data?.code !== 0) return []
    return (data?.data?.list ?? []).slice(0, limit).map((v) => ({
      title: String(v.title || '').trim(),
      up: String(v.owner?.name || '').trim(),
      play: compactPlay(v.stat?.view),
      duration: secToText(v.duration),
      bvid: String(v.bvid || ''),
      aid: Number(v.aid) || 0,
      desc: String(v.desc || '').replace(/\s+/g, ' ').trim().slice(0, 90),
      tname: String(v.tname || '').trim(),
    }))
  } catch {
    return []
  }
}

// 弹幕：只取一部分，按时间均分抽样，避免全是"哈哈哈"
export async function bilibiliDanmaku(cid, { limit = 8 } = {}) {
  const id = Number(cid) || 0
  if (!id) return []
  const cookie = await biliCookie()
  try {
    const res = await fetch(`https://api.bilibili.com/x/v1/dm/list.so?oid=${id}`, {
      headers: { ...BILI_HEADERS, ...(cookie ? { Cookie: cookie } : {}) },
      cache: 'no-store',
    })
    const xml = await res.text()
    const items = []
    const re = /<d p="([^"]+)"[^>]*>([^<]+)<\/d>/g
    let m
    while ((m = re.exec(xml))) {
      const p = m[1].split(',')
      const time = Number(p[0]) || 0
      const text = decodeHtml(m[2])
      if (!text || text.length > 22) continue
      if (/^(前|空降|打卡|哈哈|啊啊|awsl|？？？)/.test(text)) continue
      items.push({ time, text })
    }
    if (!items.length) return []
    items.sort((a, b) => a.time - b.time)
    // 按进度均分抽样，保证不是全挤在一处
    const out = []
    const step = Math.max(1, Math.floor(items.length / limit))
    for (let i = 0; i < items.length && out.length < limit; i += step) out.push(items[i])
    return out
  } catch {
    return []
  }
}

// 打开一条视频：简介 + 最热几条评论，让他有"真看了"的细节
export async function bilibiliVideo(video) {
  const bvid = String(video?.bvid || '').trim()
  const aid = Number(video?.aid) || 0
  if (!bvid) return null
  const cookie = await biliCookie()
  const h = { ...BILI_HEADERS, ...(cookie ? { Cookie: cookie } : {}) }
  try {
    const [viewRes, replyRes] = await Promise.all([
      fetch(`https://api.bilibili.com/x/web-interface/view?bvid=${bvid}`, { headers: h, cache: 'no-store' }),
      aid
        ? fetch(`https://api.bilibili.com/x/v2/reply?type=1&oid=${aid}&sort=2&ps=6`, { headers: h, cache: 'no-store' })
        : null,
    ])
    const view = await viewRes.json()
    const base = view?.code === 0 ? view.data : null
    const cid = Number(base?.cid) || 0
    let comments = []
    if (replyRes) {
      const reply = await replyRes.json().catch(() => null)
      comments = (reply?.data?.replies ?? [])
        .map((r) => String(r?.content?.message || '').replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .slice(0, 4)
    }
    const danmaku = cid ? await bilibiliDanmaku(cid, { limit: 6 }) : []
    return {
      cid,
      danmaku,
      title: String(base?.title || video.title || '').trim(),
      up: String(base?.owner?.name || video.up || '').trim(),
      desc: String(base?.desc || video.desc || '').replace(/\s+/g, ' ').trim().slice(0, 200),
      play: compactPlay(base?.stat?.view ?? 0),
      like: compactPlay(base?.stat?.like ?? 0),
      duration: secToText(base?.duration ?? 0),
      comments,
    }
  } catch {
    return null
  }
}

// ---------------------------------------------------------------- 通用网页搜索（走 Worker 里的头条搜索）
export async function webSearch(query, { limit = 5 } = {}) {
  const q = String(query || '').trim()
  if (!q) return []
  try {
    const res = await fetch(`${BASE}/webs?q=${encodeURIComponent(q)}`, { cache: 'no-store' })
    if (!res.ok) return []
    const data = await res.json()
    return (data?.items ?? []).slice(0, limit).map((it) => ({
      title: String(it.title || '').trim(),
      snippet: String(it.snippet || '').trim(),
      source: String(it.source || '').trim(),
    })).filter((it) => it.title)
  } catch {
    return []
  }
}

// ---------------------------------------------------------------- 实时资讯（头条/百度/知乎热榜）
export async function newsHot(limit = 10) {
  try {
    const res = await fetch(`${BASE}/news`, { cache: 'no-store' })
    if (!res.ok) return []
    const data = await res.json()
    return (data?.items ?? []).slice(0, limit).map((it) => ({
      source: String(it.source || '热榜'),
      title: String(it.title || '').trim(),
      hot: Number(it.hot) || 0,
    })).filter((it) => it.title)
  } catch {
    return []
  }
}

// 拿热榜当"实时新闻搜索"：标题里带关键词的就算命中
export async function newsMatch(keyword, limit = 4) {
  const tokens = String(keyword || '')
    .split(/[\s,，。、/|]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2)
  if (!tokens.length) return []
  const list = await newsHot(24)
  const hit = list.filter((it) => tokens.some((t) => it.title.toLowerCase().includes(t.toLowerCase())))
  return hit.slice(0, limit)
}

// 从聊天里抽出真正要搜的关键词："zmjkk加入xlg了 你们再去多看看几条视频" → "zmjkk加入xlg"
const STOP_WORDS = new Set([
  '帮我', '给我', '麻烦', '你们', '我们', '大家', '你', '我', '他', '她', '它',
  '再去', '再', '多', '再来', '看看', '看一下', '看', '看下', '搜', '搜一下', '搜搜', '搜索',
  '查', '查一下', '查查', '找', '找一下', '找找', '刷', '刷一下', '读', '读一下',
  '有没有', '有什么', '有啥', '什么', '是不是', '真', '真的', '官宣', '消息', '新闻',
  '实时', '最新', '一下', '几条', '几条视频', '视频', '上面', '里面', '里头', '里',
  '现在', '今天', '刚才', '那个', '这个', '还有', '又', '是', '有', '的', '了', '吗', '呢', '吧', '啊', '呗', '呀',
])

export function extractSearchKeyword(text) {
  const raw = String(text || '')
    .replace(/@[\u4e00-\u9fa5A-Za-z0-9_]+/g, ' ')
    .replace(/(b站|B站|哔哩哔哩|哔哩|bilibili|抖音|知乎|微博)/gi, ' ')
    .replace(/[\s]+/g, ' ')
  // 先按标点和空格切开，再逐段清掉口语词
  const pieces = raw
    .split(/[，。！？、,.!?；;：:\s]+/)
    .map((t) => t.trim())
    .filter(Boolean)
  const kept = []
  for (const piece of pieces) {
    let p = piece
    for (const w of STOP_WORDS) {
      if (p === w) { p = '' ; break }
      if (p.startsWith(w)) p = p.slice(w.length)
      if (p.endsWith(w)) p = p.slice(0, p.length - w.length)
    }
    p = p.replace(/^(?:(?:帮我|给我|麻烦|你们|你|再去|再|多|都|一起|去|在|上|帮|让|给)\s*)+/g, '').trim()
    p = p.replace(/^(?:(?:现在|刚刚|刚才|目前|能|可以|能否|搜到|查到|看到|看到过|发现|听说|据说|网上说|网上)\s*)+/g, '').trim()
    p = p.replace(/(加入|转会|加盟|去了|来到|离队|签约|有关|相关)/g, ' ').replace(/\s+/g, ' ').trim()
    p = p.replace(/[的了吗呢吧啊呗呀]$/g, '').replace(/[被给把]/g, '').trim()
    if (p.length >= 2 && !STOP_WORDS.has(p)) kept.push(p)
  }
  return kept.join(' ').slice(0, 40)
}
