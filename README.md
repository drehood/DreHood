# DreHood · 3D AI World

一个跑在浏览器里的 3D 虚拟世界。默认空间是**小窝 Cozy House**：等距剖面小屋里有五个房间、四位 AI 住客，点住客就能对话；另一空间 **Neon Hub** 保留星空晶体核心与对话入口。第一阶段目标是先把「能看、能动、能聊」跑通，并为后续的多空间、多智能体留好架构位。

技术栈全部免费开源：**React 18 + Vite 5 + Three.js + React Three Fiber + Drei + CSS + Lucide**。不依赖任何付费 API、付费数据库或云服务。

---

## 空间一览

| 空间 | 形态 | 状态 |
| --- | --- | --- |
| 小窝 Cozy House | 等距剖面的多房间小屋：客厅 / 厨房 / 书房 / 卧室 A / 卧室 B，四位住客（Lumi · Moss · Echo · Nova）在房间里走动，可点击切换对话对象 | 默认空间 |
| Neon Hub | 星空中的中央晶体核心与环形平台，点击核心开启对话 | 已开放 |
| Crystal Archive / Orbital Field | 记忆晶体馆、多智能体试验场 | 规划中 |

小窝的动态流与住客走动均由本地动画/本地生成数据驱动，界面明确标注「模拟数据」，不代表真实在线状态。

### 住客与大模型

小窝里有三位住客，各自绑定一个真实模型（在设置里填 Key 后生效）：

| 住客 | 房间 | 引擎 | 人格 |
| --- | --- | --- | --- |
| 豆包 | 客厅 | 豆包 / 火山方舟 Ark（OpenAI 兼容）· 默认 `doubao-seed-2-1-pro-260915` | 温柔、先接情绪再谈事，句子短 |
| GPT | 书房 | OpenAI GPT（gpt-4o-mini 等） | 偏推理、先确认目标再给两三个做法 |
| DeepSeek | 厨房 | 自定义接口（预填 `api.deepseek.com/v1` · `deepseek-chat`） | 冷静直接、先给结论再说理由 |

> 三方接口都允许浏览器跨域直连（已实测 `OPTIONS` 返回 `access-control-allow-origin`），不需要代理。

- 设置 → AI 模式：`演示模式 / 豆包 / GPT / 自定义接口`；豆包与 GPT 各自保存 baseUrl、模型名、API Key
- 点住客对话时，会带上他自己的人格提示词；点星域核心则用默认人设
- 「住客对谈」：选两位住客 + 轮次，它们会用**各自的模型**轮流回话（每轮 1 次模型调用，可随时停下）
- 密钥只存在浏览器 localStorage，不写进仓库；演示模式下所有回复都由本地规则生成并明确标注
- **住客之间互相认识**：每个人的系统提示词里都会带上室友名单（名字 / 房间 / 性格），并说明"你们是朋友"
- **住客自动闲聊**：侧栏「住客聊天」；页面开着时按节奏自动开一段对话，记录存在 localStorage，下次进来还能翻
  - 额度控制：每小时最多几段 + 每段几句 + 每日调用上限，三者都在「设置 → 住客自动闲聊」里可调
  - 默认 3 段/小时 × 2 句 = 6 次调用/小时，每日上限 40 次；到达上限或页面不可见时自动暂停
  - 页面开着时由前端定时器驱动；**页面关掉后由 `.github/workflows/house-chat.yml` 每小时跑一次**
    （GitHub Actions，public 仓库免费），结果写进 `public/house-chat.json`，前端进页面时自动拉取合并
  - 需要仓库 Secrets：`ARK_API_KEY`、`DEEPSEEK_API_KEY`（可选 `ARK_MODEL`、`DEEPSEEK_MODEL`）
- **同一频道群聊**：侧栏「住客聊天」既是他们的群聊记录，也是你的输入框 —— 你发的每句话都会进同一份记录，
  住客能看到并接一句（可用 `@豆包` 指定谁来回）
- **回家欢迎**：每次进入小屋有 50% 概率被某位住客"看见"，在群聊里留一句欢迎（本地台词，零 token）

---

## 快速开始

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # 产物输出到 dist/
npm run preview  # 预览生产构建
```

Node 版本建议 ≥ 18（开发时使用 Node 22）。

---

## 第一阶段已实现

**3D 世界**
- 全屏 WebGL 场景，深空星云背景（自定义渐变着色器，无外部贴图）
- 中央晶体核心：多面体能量核 + 双层线框壳 + 能量环 + 环绕卫星 + 漂浮碎片
- 星空层与动态粒子层，均使用圆形贴图 + 加法混合
- 科技网格地面 + 能量光池 + 双发光环
- OrbitControls：鼠标拖拽 / 单指拖动旋转，滚轮 / 双指捏合缩放，右键 / 双指平移
- 竖屏自动拉远相机，iPad 上核心不会被裁切；像素比上限 1.75 以控制 GPU 开销
- 加载遮罩、WebGL 失败兜底页、视角复位

**界面**
- 顶部品牌栏 + 当前 AI 模式状态胶囊
- 左侧（窄屏为底部）导航：AI 对话 / 世界探索 / 设置 / 重置视角
- 玻璃质感面板、圆角、克制的入场动画；适配 iPad 安全区（safe-area-inset）
- 所有输入框字号 ≥ 15px，避免 iOS 聚焦时页面缩放

**AI 对话**
- 输入框、发送按钮、消息列表、加载态、错误提示、快捷提问
- **演示模式**：本地规则生成回复，会明确标注「未连接真实模型」
- **自定义接口**：任意 OpenAI 兼容端点（`{baseUrl}/chat/completions`），支持本地模型（Ollama / LM Studio）或自建服务
- 密钥只写入浏览器 `localStorage`，不进代码、不进仓库

---

## 目录结构

```
DreHood/
├── index.html
├── vite.config.js          # base: './'，可直接部署到 Pages / Cloudflare / Vercel
├── package.json
├── public/
│   └── favicon.svg
├── src/
│   ├── main.jsx
│   ├── App.jsx             # 布局 + 面板状态 + 空间切换
│   ├── styles/
│   │   └── global.css      # 全部样式（含 iPad 适配与动效）
│   ├── world/
│   │   ├── WorldCanvas.jsx # Canvas / 灯光 / 相机 / OrbitControls
│   │   ├── CoreCluster.jsx # 中央可交互核心
│   │   ├── Nebula.jsx      # 渐变星云背景（shader）
│   │   ├── StarField.jsx   # 星空点云
│   │   ├── ParticleField.jsx
│   │   ├── GroundGrid.jsx  # 网格地面 + 光池 + 光环
│   │   └── textures.js     # 运行时生成径向渐变贴图
│   ├── ui/
│   │   ├── TopBar.jsx  SideDock.jsx  ChatPanel.jsx
│   │   ├── ExplorePanel.jsx  SettingsPanel.jsx
│   │   ├── LoadingOverlay.jsx  ErrorBoundary.jsx
│   ├── ai/
│   │   ├── provider.js     # AI 抽象层：createProvider(config)
│   │   ├── demoReply.js    # 演示模式回复生成
│   │   ├── useAiConfig.js  # 配置持久化到 localStorage
│   │   └── useChat.js      # 对话状态
│   ├── config/
│   │   └── spaces.js       # 世界空间注册表（多空间扩展点）
│   └── agents/
│       └── index.js        # 智能体接口预留（createAgent / agentRegistry）
└── docs/
    └── ROADMAP.md
```

---

## AI 接入方式

界面只依赖 `AIProvider` 这一个约定：

```js
{ id, label, isDemo, send({ messages }) => Promise<string> }
```

因此换成任何模型或自建后端，都不需要改 UI。目前两种实现：

| 模式 | 说明 | 是否真实调用模型 |
|---|---|---|
| 演示模式（默认） | 本地规则拼装回复，末尾标注来源 | 否 |
| 自定义接口 | 请求 `{baseUrl}/chat/completions` | 是（需自己提供端点） |

默认填的是本地模型示例（`http://localhost:11434/v1` + `llama3.2`），不预置任何付费厂商地址。

> 注意：浏览器直连第三方接口受 CORS 限制。本地模型或自建服务需要允许跨域；否则请走自己的后端代理。当前模式没有把密钥暴露给任何第三方。

---

## 部署（全部免费方案）

构建产物是纯静态文件（`dist/`），任选其一：

1. **GitHub Pages**：仓库已附带 `.github/workflows/deploy-pages.yml`，在仓库设置里把 Pages 的 Source 选为「GitHub Actions」，push 到 `main` 即自动发布。
2. **Cloudflare Pages**：连接仓库，构建命令 `npm run build`，输出目录 `dist`。
3. **Vercel 免费计划**：框架预设选 Vite，默认命令即可。

`vite.config.js` 里 `base: './'` 是相对路径，因此以上三种（含项目子路径）都能正常加载资源。

---

## iPad 使用说明

- 世界：单指拖动旋转，双指捏合缩放，点击中央核心打开对话
- 对话：面板自动切换成底部抽屉；输入框字号 15px，聚焦不会放大页面
- 横屏 / 竖屏都会重新计算相机距离与安全区
- 性能：像素比 ≤ 1.75、粒子约 600、星星约 1800；若在旧设备上掉帧，可优先降低 `StarField count` 与 `ParticleField count`

---

## 后续路线

见 [docs/ROADMAP.md](docs/ROADMAP.md)：多空间、虚拟形象、AI 与场景联动、账号与存储、多智能体协作。

## 说明与边界

- 第一阶段是前端可运行的真实项目，不是静态展示页：3D 是实时渲染、对话是真实交互链路。
- 没有 commit 任何密钥；没有引入付费服务；未实现的能力（账号、存储、多空间）在界面与文档中都明确标注为「规划中」，不会假装可用。
