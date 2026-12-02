// 小窝的 AI 代理：跑在 Cloudflare Worker 上（免费额度每天 10 万次请求够用几个世纪）。
// 浏览器只看到这个 Worker 的地址，方舟的 Key 存在 Worker 的加密变量 ARK_API_KEY 里，永远不下发到页面。
// 部署：Workers & Pages → 新建 Worker → 粘贴本文件全部内容 → Deploy → Settings → Variables 里加 ARK_API_KEY。

const UPSTREAM = 'https://ark.cn-beijing.volces.com/api/v3/chat/completions'
const SITE = 'https://drehood.github.io'
// 住客"上网"用的百科接口：维基在大陆访问不到，所以绕到 Worker 这边抓
const WIKI_SEARCH = 'https://zh.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=3&srsearch='
const WIKI_PAGE = 'https://zh.wikipedia.org/api/rest_v1/page/summary/'
// 抖音热榜：抖音网页版还在用的公开接口，不需要登录
const DOUYIN_HOT = 'https://www.iesdouyin.com/web/api/v2/hotsearch/billboard/word/'
// B 站热门：公开接口，不需要登录，能拿到标题、简介、UP 主、播放量
const BILI_POPULAR = 'https://api.bilibili.com/x/web-interface/popular?ps=12&pn=1'
// 天气：open-meteo 免 Key 公开接口，抓回当前温度/天气码/风速
const WEATHER = 'https://api.open-meteo.com/v1/forecast'
// 实时资讯：今日头条热榜 + 百度热搜 + 知乎热榜，用作"此刻外面在聊什么"
const TOUTIAO_HOT = 'https://www.toutiao.com/hot-event/hot-board/?origin=toutiao_pc'
const BAIDU_HOT = 'https://top.baidu.com/api/board?platform=wise&tab=realtime'
const ZHIHU_HOT = 'https://api.zhihu.com/topstory/hot-lists/total?limit=12'
// 通用网页搜索：必应 RSS 版，免 Key、返回标题+摘要+时间，适合"现在有没有这事"
const BING_RSS = 'https://www.bing.com/search?format=rss&setlang=zh-CN&q='

const corsHeaders = (origin, allow) => ({
  'Access-Control-Allow-Origin': allow ? origin : SITE,
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type, authorization',
  'Access-Control-Max-Age': '86400',
  Vary: 'Origin',
})

const json = (status, payload, headers) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { ...headers, 'content-type': 'application/json; charset=utf-8' },
  })

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || ''
    const allow =
      origin === SITE ||
      origin.startsWith('http://localhost') ||
      origin.startsWith('http://127.0.0.1')

    const headers = corsHeaders(origin, allow)

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })

    if (request.method === 'GET') {
      const url = new URL(request.url)
      if (url.pathname === '/web/douyin') {
        if (!allow && origin) return json(403, { error: { message: 'origin not allowed' } }, headers)
        try {
          const res = await fetch(DOUYIN_HOT, {
            headers: { 'user-agent': 'Mozilla/5.0 (DreHood)', accept: 'application/json' },
            cf: { cacheTtl: 300, cacheEverything: true },
          })
          const text = await res.text()
          return new Response(text, {
            status: res.status,
            headers: { ...headers, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=120' },
          })
        } catch (err) {
          return json(502, { error: { message: `douyin fetch failed: ${err}` } }, headers)
        }
      }
      if (url.pathname === '/web/bili') {
        if (!allow && origin) return json(403, { error: { message: 'origin not allowed' } }, headers)
        try {
          const res = await fetch(BILI_POPULAR, {
            headers: {
              'user-agent': 'Mozilla/5.0 (DreHood)',
              referer: 'https://www.bilibili.com/',
              accept: 'application/json',
            },
            cf: { cacheTtl: 300, cacheEverything: true },
          })
          const text = await res.text()
          return new Response(text, {
            status: res.status,
            headers: { ...headers, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=180' },
          })
        } catch (err) {
          return json(502, { error: { message: `bili fetch failed: ${err}` } }, headers)
        }
      }
      if (url.pathname === '/web/weather') {
        if (!allow && origin) return json(403, { error: { message: 'origin not allowed' } }, headers)
        const lat = Number(url.searchParams.get('lat'))
        const lon = Number(url.searchParams.get('lon'))
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) return json(400, { error: { message: 'missing lat/lon' } }, headers)
        const target =
          `${WEATHER}?latitude=${lat}&longitude=${lon}` +
          '&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,is_day,relative_humidity_2m&timezone=Asia%2FShanghai'
        try {
          const res = await fetch(target, { cf: { cacheTtl: 600, cacheEverything: true } })
          const text = await res.text()
          return new Response(text, {
            status: res.status,
            headers: { ...headers, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=300' },
          })
        } catch (err) {
          return json(502, { error: { message: `weather fetch failed: ${err}` } }, headers)
        }
      }
      if (url.pathname === '/web/news') {
        if (!allow && origin) return json(403, { error: { message: 'origin not allowed' } }, headers)
        const items = []
        try {
          const res = await fetch(TOUTIAO_HOT, {
            headers: { 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15', referer: 'https://www.toutiao.com/' },
            cf: { cacheTtl: 120, cacheEverything: true },
          })
          const data = await res.json()
          for (const row of (data?.data ?? []).slice(0, 12)) {
            if (row?.Title) items.push({ source: '头条', title: String(row.Title), hot: Number(row.HotValue) || 0 })
          }
        } catch { /* 单源失败跳过 */ }
        try {
          const res = await fetch(BAIDU_HOT, {
            headers: { 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15', referer: 'https://top.baidu.com/' },
            cf: { cacheTtl: 180, cacheEverything: true },
          })
          const data = await res.json()
          for (const card of (data?.data?.cards ?? [])) {
            for (const row of (card?.content ?? []).slice(0, 10)) {
              if (card?.component === 'hotContent' || row?.word) {
                const title = String(row?.word || row?.query || '').trim()
                if (title) items.push({ source: '百度', title, hot: Number(row?.hotScore) || 0 })
              }
            }
          }
        } catch { /* 单源失败跳过 */ }
        try {
          const res = await fetch(ZHIHU_HOT, {
            headers: { 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15' },
            cf: { cacheTtl: 180, cacheEverything: true },
          })
          const data = await res.json()
          for (const row of (data?.data ?? []).slice(0, 10)) {
            const title = String(row?.target?.title || '').trim()
            if (title) items.push({ source: '知乎', title })
          }
        } catch { /* 单源失败跳过 */ }
        const seen = new Set()
        const deduped = items.filter((it) => {
          const key = it.title.slice(0, 12)
          if (seen.has(key)) return false
          seen.add(key)
          return true
        })
        return json(200, { at: Date.now(), items: deduped.slice(0, 24) }, headers)
      }

      if (url.pathname === '/web/webs') {
        if (!allow && origin) return json(403, { error: { message: 'origin not allowed' } }, headers)
        const q = String(url.searchParams.get('q') || '').trim().slice(0, 80)
        if (!q) return json(400, { error: { message: 'missing q' } }, headers)
        const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15'
        const unesc = (raw) => {
          try {
            return JSON.parse(`"${raw}"`)
          } catch {
            return String(raw || '')
          }
        }
        const plain = (t) => String(t || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
        try {
          const res = await fetch(`https://so.toutiao.com/search?keyword=${encodeURIComponent(q)}&pd=information`, {
            headers: { 'user-agent': UA, 'accept-language': 'zh-CN,zh;q=0.9' },
            cf: { cacheTtl: 300, cacheEverything: true },
          })
          const html = await res.text()
          const blocks = [...html.matchAll(/"emphasized":\{([^{}]*)\}/g)].map((m) => m[1])
          const items = []
          const seen = new Set()
          for (const block of blocks) {
            const titleRaw = (block.match(/"title":"((?:[^"\\]|\\.)*)"/) || [])[1]
            const summaryRaw = (block.match(/"summary":"((?:[^"\\]|\\.)*)"/) || [])[1]
            const sourceRaw = (block.match(/"source":"((?:[^"\\]|\\.)*)"/) || [])[1]
            const title = plain(unesc(titleRaw))
            if (!title || seen.has(title)) continue
            seen.add(title)
            items.push({
              title,
              snippet: plain(unesc(summaryRaw)).slice(0, 180),
              source: plain(unesc(sourceRaw)) || '头条搜索',
            })
          }
          return json(200, { at: Date.now(), q, source: '头条搜索', items: items.slice(0, 8) }, headers)
        } catch {
          return json(200, { at: Date.now(), q, source: 'none', items: [] }, headers)
        }
      }

      if (url.pathname === '/web/search' || url.pathname === '/web/page') {
        if (!allow && origin) return json(403, { error: { message: 'origin not allowed' } }, headers)
        const q = String(url.searchParams.get('q') || '').slice(0, 80)
        if (!q) return json(400, { error: { message: 'missing q' } }, headers)
        const target = url.pathname === '/web/search' ? WIKI_SEARCH + encodeURIComponent(q) : WIKI_PAGE + encodeURIComponent(q)
        try {
          const res = await fetch(target, {
            headers: {
              'user-agent': 'DreHood/0.2 (https://drehood.github.io)',
              accept: 'application/json',
              'accept-language': 'zh-CN,zh;q=0.9',
            },
            cf: { cacheTtl: 600, cacheEverything: true },
          })
          const text = await res.text()
          return new Response(text, {
            status: res.status,
            headers: {
              ...headers,
              'content-type': 'application/json; charset=utf-8',
              'cache-control': 'public, max-age=300',
            },
          })
        } catch (err) {
          return json(502, { error: { message: `wiki fetch failed: ${err}` } }, headers)
        }
      }
      return new Response('DreHood proxy is awake.', { headers })
    }

    if (request.method !== 'POST') return json(405, { error: { message: 'method not allowed' } }, headers)
    if (!allow) return json(403, { error: { message: 'origin not allowed' } }, headers)
    if (!env.ARK_API_KEY) return json(500, { error: { message: 'ARK_API_KEY not configured' } }, headers)

    let body = await request.text()
    // 页面把 baseUrl 指向本 Worker，isArkEndpoint 判断不到方舟域名，所以由代理统一关掉深度思考
    try {
      const payload = JSON.parse(body)
      if (payload && typeof payload === 'object') {
        payload.thinking = { type: 'disabled' }
        if (!payload.max_tokens) payload.max_tokens = 512
        body = JSON.stringify(payload)
      }
    } catch {
      /* 不是 JSON 就原样转发 */
    }
    const upstream = await fetch(UPSTREAM, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${env.ARK_API_KEY}`,
      },
      body,
    })

    const text = await upstream.text()
    return new Response(text, {
      status: upstream.status,
      headers: { ...headers, 'content-type': 'application/json; charset=utf-8' },
    })
  },
}
