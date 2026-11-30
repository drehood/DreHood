// 世界空间注册表。
// 每个空间自带相机、场景类型与配色，切换空间时 UI 主色、场景、提示文案一起变。
// scene: 'room' = 等距剖面小屋，'hub' = 星空核心枢纽
export const SPACES = [
  {
    id: 'cozy-room',
    name: '小窝',
    subtitle: 'Cozy House · AI 住客之家',
    description:
      '一间亮着灯的剖面小屋，五个房间、两位 AI 住客住着：豆包在客厅，GPT 在书房。点他们就能说话。',
    accent: '#ffb066',
    accentSoft: 'rgba(255, 176, 102, 0.14)',
    accentGlow: 'rgba(255, 176, 102, 0.42)',
    status: 'active',
    scene: 'room',
    background: null,
    fog: null,
    sky:
      `radial-gradient(120% 90% at 22% 12%, rgba(120,150,215,0.20) 0%, rgba(30,48,88,0.0) 55%),radial-gradient(90% 70% at 50% 96%, rgba(255,150,80,0.14) 0%, rgba(10,16,32,0) 60%),linear-gradient(180deg, #101f3c 0%, #0d1a33 34%, #0a1329 68%, #070c18 100%),url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0naHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmcnIHdpZHRoPSc2MDAnIGhlaWdodD0nNDAwJz48ZyBmaWxsPSclMjNmZmZmZmYnPjxjaXJjbGUgY3g9JzE5NC4zJyBjeT0nNjAuMycgcj0nMS42JyBvcGFjaXR5PScwLjM4Jy8+PGNpcmNsZSBjeD0nNDkyLjgnIGN5PSczNy43JyByPScxLjInIG9wYWNpdHk9JzAuMzgnLz48Y2lyY2xlIGN4PSczMDQuNScgY3k9JzE1LjAnIHI9JzEnIG9wYWNpdHk9JzAuNicvPjxjaXJjbGUgY3g9JzE0NC40JyBjeT0nMjIwLjQnIHI9JzAuOCcgb3BhY2l0eT0nMC44NScvPjxjaXJjbGUgY3g9Jzc0LjMnIGN5PSc4OS4zJyByPScxLjYnIG9wYWNpdHk9JzAuNycvPjxjaXJjbGUgY3g9JzM3LjEnIGN5PScyMzQuMicgcj0nMC44JyBvcGFjaXR5PScwLjk0Jy8+PGNpcmNsZSBjeD0nMjcuOScgY3k9JzM0My40JyByPScxJyBvcGFjaXR5PScwLjYnLz48Y2lyY2xlIGN4PSczMjQuNCcgY3k9JzIyOC40JyByPScxLjInIG9wYWNpdHk9JzAuODQnLz48Y2lyY2xlIGN4PScxMDguNCcgY3k9JzIzMi42JyByPScxLjYnIG9wYWNpdHk9JzAuNDYnLz48Y2lyY2xlIGN4PSc1OC41JyBjeT0nMjg0LjgnIHI9JzEuMicgb3BhY2l0eT0nMC4zOScvPjxjaXJjbGUgY3g9JzEyMy42JyBjeT0nMjcyLjInIHI9JzEnIG9wYWNpdHk9JzAuODInLz48Y2lyY2xlIGN4PScyNzkuNCcgY3k9JzM2OS40JyByPScxJyBvcGFjaXR5PScwLjUzJy8+PGNpcmNsZSBjeD0nNDc2LjYnIGN5PScyNzkuNicgcj0nMC45JyBvcGFjaXR5PScwLjQnLz48Y2lyY2xlIGN4PScxODAuMScgY3k9JzE5OC4wJyByPScxJyBvcGFjaXR5PScwLjc5Jy8+PGNpcmNsZSBjeD0nMTcyLjgnIGN5PSczOTIuMScgcj0nMC44JyBvcGFjaXR5PScwLjY2Jy8+PGNpcmNsZSBjeD0nOTkuMCcgY3k9JzEzNi44JyByPScxJyBvcGFjaXR5PScwLjYnLz48Y2lyY2xlIGN4PSc1NzcuMicgY3k9JzMxLjAnIHI9JzEuMicgb3BhY2l0eT0nMC42OScvPjxjaXJjbGUgY3g9JzUyNS4zJyBjeT0nMTI1LjUnIHI9JzEuNicgb3BhY2l0eT0nMC41NicvPjxjaXJjbGUgY3g9JzI5OC4wJyBjeT0nMzE4LjgnIHI9JzAuOCcgb3BhY2l0eT0nMC44NScvPjxjaXJjbGUgY3g9JzU2Ni44JyBjeT0nMTg5LjYnIHI9JzEuNicgb3BhY2l0eT0nMC4zOScvPjxjaXJjbGUgY3g9JzQzOC43JyBjeT0nMTIzLjgnIHI9JzEuMicgb3BhY2l0eT0nMC45NScvPjxjaXJjbGUgY3g9JzQ5My4yJyBjeT0nMTEzLjgnIHI9JzEnIG9wYWNpdHk9JzAuODgnLz48Y2lyY2xlIGN4PScyMDguMicgY3k9JzM3Ni4zJyByPScxJyBvcGFjaXR5PScwLjQ1Jy8+PGNpcmNsZSBjeD0nNzAuMycgY3k9JzIzLjYnIHI9JzEnIG9wYWNpdHk9JzAuNDMnLz48Y2lyY2xlIGN4PScxNDguNicgY3k9JzE1Ni40JyByPScxJyBvcGFjaXR5PScwLjQnLz48Y2lyY2xlIGN4PScyNjkuNScgY3k9JzIxOS44JyByPScwLjknIG9wYWNpdHk9JzAuODQnLz48Y2lyY2xlIGN4PSc1MTguNCcgY3k9JzExMS40JyByPScxJyBvcGFjaXR5PScwLjk0Jy8+PGNpcmNsZSBjeD0nNDA5LjYnIGN5PScxNTIuMicgcj0nMC45JyBvcGFjaXR5PScwLjQ0Jy8+PGNpcmNsZSBjeD0nMTA1LjcnIGN5PSc5Mi44JyByPScwLjknIG9wYWNpdHk9JzAuMzYnLz48Y2lyY2xlIGN4PSc0OTguNycgY3k9JzcyLjknIHI9JzEnIG9wYWNpdHk9JzAuMzUnLz48Y2lyY2xlIGN4PScyNTEuNCcgY3k9JzE0Ny43JyByPScxLjInIG9wYWNpdHk9JzAuNTQnLz48Y2lyY2xlIGN4PSc3NS4zJyBjeT0nMzQzLjcnIHI9JzEuMicgb3BhY2l0eT0nMC43NCcvPjxjaXJjbGUgY3g9JzQ0My45JyBjeT0nMTgyLjcnIHI9JzEuNicgb3BhY2l0eT0nMC44MycvPjxjaXJjbGUgY3g9JzIzNS40JyBjeT0nMTU5LjYnIHI9JzAuOCcgb3BhY2l0eT0nMC42NCcvPjxjaXJjbGUgY3g9JzI0MC4zJyBjeT0nNzYuMicgcj0nMC45JyBvcGFjaXR5PScwLjYxJy8+PGNpcmNsZSBjeD0nNjYuMCcgY3k9JzI0MC4zJyByPScwLjgnIG9wYWNpdHk9JzAuMzUnLz48Y2lyY2xlIGN4PSc5MC44JyBjeT0nNDAuNicgcj0nMScgb3BhY2l0eT0nMC43MicvPjxjaXJjbGUgY3g9JzQyLjInIGN5PSc4My4yJyByPScxJyBvcGFjaXR5PScwLjQ0Jy8+PGNpcmNsZSBjeD0nMTUxLjQnIGN5PScxMzkuMCcgcj0nMScgb3BhY2l0eT0nMC42MycvPjxjaXJjbGUgY3g9JzY5LjInIGN5PScxOTUuMicgcj0nMScgb3BhY2l0eT0nMC42NCcvPjxjaXJjbGUgY3g9JzE4Ny4xJyBjeT0nNTcuNicgcj0nMS42JyBvcGFjaXR5PScwLjU2Jy8+PGNpcmNsZSBjeD0nMTU4LjknIGN5PSczMzEuNScgcj0nMC45JyBvcGFjaXR5PScwLjY2Jy8+PGNpcmNsZSBjeD0nMTIzLjEnIGN5PSczODAuOCcgcj0nMScgb3BhY2l0eT0nMC40NCcvPjxjaXJjbGUgY3g9JzMyNS45JyBjeT0nMTAuOCcgcj0nMS4yJyBvcGFjaXR5PScwLjUzJy8+PGNpcmNsZSBjeD0nMzg1LjgnIGN5PSczNi40JyByPScxJyBvcGFjaXR5PScwLjY2Jy8+PGNpcmNsZSBjeD0nNTQ1LjAnIGN5PScxNDIuMycgcj0nMC45JyBvcGFjaXR5PScwLjY3Jy8+PC9nPjwvc3ZnPg==")`,
    greeting: '灯已经点上了。这里是你的小窝 —— 想聊什么都可以，也可以点房间里的人。',
    hint: '拖动环视 · 滚动缩放 · 点住客开始对话',
    camera: {
      orthographic: true,
      position: [9.6, 10.4, 9.6],
      target: [0, 0.6, 0],
      zoom: 62,
      minZoom: 26,
      maxZoom: 110,
      minPolarAngle: 0.5,
      maxPolarAngle: 1.24,
      autoRotate: false,
    },
    tags: ['暖光', '多房间', 'AI 住客'],
  },
  {
    id: 'neon-hub',
    name: 'Neon Hub',
    subtitle: '中央核心 / 星域枢纽',
    description: '悬浮的晶体核心持续向外辐射能量，四周是被星尘包裹的环形平台。',
    accent: '#4f8bff',
    accentSoft: 'rgba(79, 139, 255, 0.14)',
    accentGlow: 'rgba(79, 139, 255, 0.45)',
    status: 'active',
    scene: 'hub',
    background: '#04060c',
    fog: ['#050a14', 0.038],
    greeting: '核心已激活。你可以问我关于 DreHood 世界的任何事，或者先随便聊聊。',
    hint: '单指拖动旋转 · 双指捏合缩放 · 点击核心开启对话',
    camera: {
      orthographic: false,
      position: [0, 1.1, 7.1],
      target: [0, 0, 0],
      fov: 48,
      pull: 1.35,
      minDistance: 3.8,
      maxDistance: 14,
      minPolarAngle: Math.PI * 0.12,
      maxPolarAngle: Math.PI * 0.86,
      autoRotate: true,
      autoRotateSpeed: 0.2,
    },
    tags: ['核心', '星域', '起点'],
  },
  {
    id: 'crystal-archive',
    name: 'Crystal Archive',
    subtitle: '记忆晶体 / 知识库',
    description: '以数据晶体堆叠成的档案馆，规划用于承载对话记忆与世界知识。',
    accent: '#7c5cff',
    status: 'planned',
    tags: ['规划中'],
  },
  {
    id: 'orbital-field',
    name: 'Orbital Field',
    subtitle: '轨道场 / 智能体试验场',
    description: '多智能体协作的试验空间，规划用于同时运行多个 AI Agent 的沙盒。',
    accent: '#22d3ee',
    status: 'planned',
    tags: ['规划中'],
  },
]

export const DEFAULT_SPACE_ID = 'cozy-room'

export const getSpace = (id) => SPACES.find((s) => s.id === id) ?? SPACES[0]

export const activeSpaceCount = SPACES.filter((s) => s.status === 'active').length
