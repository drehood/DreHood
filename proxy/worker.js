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
