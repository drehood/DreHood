// 小窝的 AI 代理（Netlify Function 版）
// 浏览器只看到 Netlify 的地址，方舟 Key 存在站点环境变量 ARK_API_KEY 里。
// 路由：netlify.toml 把 /* 全部转到本函数，所以页面请求 /api/v3/chat/completions 也能命中。

const UPSTREAM = 'https://ark.cn-beijing.volces.com/api/v3/chat/completions'
const SITE = 'https://drehood.github.io'

const cors = (origin, allow) => ({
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

export default async (request) => {
  const origin = request.headers.get('Origin') || ''
  const allow =
    origin === SITE || origin.startsWith('http://localhost') || origin.startsWith('http://127.0.0.1')
  const headers = cors(origin, allow)

  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (request.method === 'GET') return new Response('DreHood proxy is awake.', { headers })
  if (request.method !== 'POST') return json(405, { error: { message: 'method not allowed' } }, headers)
  if (!allow) return json(403, { error: { message: 'origin not allowed' } }, headers)

  const key = process.env.ARK_API_KEY
  if (!key) return json(500, { error: { message: 'ARK_API_KEY not configured' } }, headers)

  let body = await request.text()
  // 页面把 baseUrl 指向本代理，判断不到方舟域名，所以统一在这里关掉深度思考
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
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body,
  })

  const text = await upstream.text()
  return new Response(text, {
    status: upstream.status,
    headers: { ...headers, 'content-type': 'application/json; charset=utf-8' },
  })
}
