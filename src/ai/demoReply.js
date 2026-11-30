// 演示模式的回复生成器。
// 完全在本地按规则拼装，不调用任何模型，也不声称是真实 AI。
const WORLD_FACTS = [
  '现在你看到的是 Neon Hub：一颗悬浮的晶体核心，外面套着两层线框与三圈能量环。',
  '中央核心可以点击——点一下它会脉冲一次，同时右侧会打开 AI 对话面板。',
  '视角用一根手指或鼠标拖动旋转，双指或滚轮缩放，整体是 WebGL 实时渲染的。',
]

const SUGGESTIONS = [
  '你可以先旋转视角看看核心背后的星尘层，那是实时粒子在缓慢漂移。',
  '想扩展世界的话，最省事的做法是先在 src/config/spaces.js 里注册一个新空间。',
  'AI 对话目前是演示模式，接真实模型只需要在设置里填一个 OpenAI 兼容接口地址。',
]

const pick = (list, seed) => list[Math.abs(seed) % list.length]

export function buildDemoReply(messages = [], agent = null) {
  const lastUser = [...messages].reverse().find((m) => m.role === 'user')?.content ?? ''
  const text = lastUser.toLowerCase()
  const seed = lastUser.length

  const voice = agent?.demoLines?.length
    ? pick(agent.demoLines, seed + (agent.phase ?? 0))
    : null

  let body

  if (!lastUser.trim()) {
    body = '核心已就绪。你想先了解这个世界，还是直接开始一段对话？'
  } else if (/(你好|hi|hello|嗨)/.test(text)) {
    body = `你好，我是 DreHood 的引导者。${pick(WORLD_FACTS, seed)}`
  } else if (/(你是谁|介绍|什么|world|世界)/.test(text)) {
    body = `这里是 DreHood，一个跑在浏览器里的 3D AI 世界。${pick(WORLD_FACTS, seed)} 第一阶段先把「能看、能动、能聊」跑通，后面再往上叠智能体和多个空间。`
  } else if (/(怎么|如何|怎样|help|帮)/.test(text)) {
    body = `可以这样试：${pick(SUGGESTIONS, seed)} 需要更具体的步骤，告诉我想改哪一部分就行。`
  } else if (/(空间|地图|探索|场景)/.test(text)) {
    body =
      '目前开放的是 Neon Hub；Crystal Archive 和 Orbital Field 已经在空间注册表里占位，但还没有对外声称"可用"，点进去只会提示仍在构建。'
  } else if (/(模型|接入|api|key|接口)/.test(text)) {
    body =
      '界面里有一个可替换的 provider 抽象层：演示模式在本地拼句子，自定义接口走 OpenAI 兼容的 /chat/completions。密钥只存在浏览器的 localStorage，不会上传到仓库。'
  } else if (/(3d|three|性能|卡|流畅)/.test(text)) {
    body =
      '渲染用 Three.js + React Three Fiber，像素比上限压到 1.75，星星和粒子都用了加法混合的点材质，就是为了让 iPad 上也能稳住帧率。'
  } else if (voice) {
    body = `${voice}（你刚说的「${lastUser.slice(0, 24)}」我记下了。）`
  } else {
    body = `收到：「${lastUser.slice(0, 40)}」。${pick(WORLD_FACTS, seed)}`
  }

  const note = agent?.name
    ? `（演示模式：${agent.name} 的回复由本地规则生成，未连接真实模型。）`
    : '（演示模式：这条回复由本地规则生成，未连接任何真实模型。）'

  return `${body}\n\n${note}`
}
