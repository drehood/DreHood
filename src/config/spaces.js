// 世界空间注册表：第一阶段只有 Neon Hub 可进入，
// 其余空间作为后续扩展的占位（不引入额外资源与付费服务）。
export const SPACES = [
  {
    id: 'neon-hub',
    name: 'Neon Hub',
    subtitle: '中央核心 / 星域枢纽',
    description: 'DreHood 的起点。悬浮的晶体核心持续向外辐射能量，四周是被星尘包裹的环形平台。',
    accent: '#4f8bff',
    status: 'active',
    camera: { position: [0, 1.2, 6.4], target: [0, 0, 0] },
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

export const DEFAULT_SPACE_ID = 'neon-hub'

export const getSpace = (id) => SPACES.find((s) => s.id === id) ?? SPACES[0]
