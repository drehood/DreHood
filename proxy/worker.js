// 小窝的 AI 代理：跑在 Cloudflare Worker 上（免费额度每天 10 万次请求够用几个世纪）。
// 浏览器只看到这个 Worker 的地址，方舟的 Key 存在 Worker 的加密变量 ARK_API_KEY 里，永远不下发到页面。
// 部署：Workers & Pages → 新建 Worker → 粘贴本文件全部内容 → Deploy → Settings → Variables 里加 ARK_API_KEY。

const UPSTREAM = 'https://ark.cn-beijing.volces.com/api/v3/chat/completions'
const SITE = 'https://drehood.github.io'

const corsHeaders = (origin, allow) => ({
  'Access-Control-Allow-Origin': allow ? origin : SITE,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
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
    if (request.method === 'GET') return new Response('DreHood proxy is awake.', { headers })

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
