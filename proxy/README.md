# 小窝 AI 代理（Cloudflare Worker）

作用：把页面对方舟的请求中转一下，方舟 API Key 只存在 Worker 的加密变量里，**不会下发给任何浏览器**。

## 部署步骤（手机也能做）

1. 打开 https://dash.cloudflare.com → 注册/登录（免费，不用绑卡）
2. 左侧 **Workers & Pages** → **Create** → 选 **Workers** → **Start with Hello World**
3. 起个名字，比如 `drehood-proxy` → Deploy
4. 进到这个 Worker → **Edit code**（或 Quick edit），把编辑器里的示例代码全删掉，粘贴 `proxy/worker.js` 的全部内容 → **Deploy**
5. 进 Worker → **Settings** → **Variables and Secrets** → **Add**：
   - 类型选 **Secret**
   - 名称 `ARK_API_KEY`
   - 值填你的方舟 Key（`ark-…` 那串）
   → Save / Deploy
6. 记下 Worker 的地址，形如 `https://drehood-proxy.<你的子域>.workers.dev`
7. 把这个地址发回来，我把页面里的接口地址指过去

## 验证

浏览器直接打开 Worker 地址，应显示 `DreHood proxy is awake.`
