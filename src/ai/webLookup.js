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
