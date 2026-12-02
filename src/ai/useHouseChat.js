import { useCallback, useEffect, useRef, useState } from 'react'
import { AGENTS } from '../config/agents.js'
import { providerReady } from './provider.js'
import { identity, isOwner } from './owner.js'
import { fetchEvents, publishEvent, subscribeEvents } from './houseSync.js'
import {
  bilibiliHotLive,
  bilibiliSearch,
  bilibiliVideo,
  bilibiliPopular,
  douyinHot,
  newsHot,
  newsMatch,
  webSearch,
  extractSearchKeyword,
  lookup,
  topicFromText,
} from './webLookup.js'
import { describeAmbient } from './useAmbient.js'
import { liveRoomText } from '../world/liveRooms.js'
import { addMemo, memoText, mergeMemos } from './memory.js'

const LOG_KEY = 'drehood.house.log.v1'
const USAGE_KEY = 'drehood.house.usage.v1'
const SERVER_LOG_URL = `${import.meta.env.BASE_URL}house-chat.json`
const MAX_LOG = 160
const TICK_MS = 20000 // 每 20 秒检查一次"该不该开聊"
const SERVER_POLL_MS = 5 * 60 * 1000
const FAIL_BACKOFF_MS = 8 * 60 * 1000

const uid = () => `l-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
const dayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const hourKey = (d = new Date()) => `${dayKey(d)}-${String(d.getHours()).padStart(2, '0')}`

const readJson = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}
const writeJson = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* 隐私模式下写不进去，忽略 */
  }
}

const emptyUsage = () => ({ day: dayKey(), dayCalls: 0, hour: hourKey(), hourConvos: 0, lastAt: 0 })

const normalizeUsage = (usage) => {
  const base = { ...emptyUsage(), ...(usage ?? {}) }
  const now = new Date()
  if (base.day !== dayKey(now)) {
    base.day = dayKey(now)
    base.dayCalls = 0
  }
  if (base.hour !== hourKey(now)) {
    base.hour = hourKey(now)
    base.hourConvos = 0
  }
  return base
}

const pick = (list) => list[Math.floor(Math.random() * list.length)]

const clamp = (value, min, max, fallback) => {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, Math.round(n)))
}

// 深夜静默：01:30–07:00 不自动开口，省额度，也符合"人都睡了"的设定
export const isQuietHour = (date = new Date()) => {
  const mins = date.getHours() * 60 + date.getMinutes()
  return mins >= 90 && mins < 420
}

// 每轮说话任务，防止三个人都在复读同一个观点
const ROLE_NUDGES = [
  '这轮你先起头：说一件你此刻真在想的小事，或一句自己的判断，别问"今天怎么样"这种空话。',
  '接着上面那句，但必须换个角度——反驳、质疑，或补一个对方没想到的点；不许复述对方的意思。',
  '说一个具体的场景或例子（时间、地点、手上正在做的一件小事），别讲道理。',
  '收尾：只说你自己的感受，或接下来想去干什么，不要总结别人说过的话。',
]

export function useHouseChat({ provider, config, online = [], ambient = null }) {
  const [log, setLog] = useState(() => {
    // 老记录里自己发的话没有身份标记，按当前设备身份补上，免得访客的话被当成主人说的
    const me = identity()
    return readJson(LOG_KEY, []).map((line) =>
      line.kind === 'user' && !line.role
        ? {
            ...line,
            role: me.role,
            author: line.author ?? me.name,
            name: line.name === '你' || !line.name ? me.name : line.name,
          }
        : line,
    )
  })
  const [usage, setUsage] = useState(() => normalizeUsage(readJson(USAGE_KEY, null)))
  const [busy, setBusy] = useState(false)
  const [lastError, setLastError] = useState(null)

  const logRef = useRef(log)
  const usageRef = useRef(usage)
  const running = useRef(false)
  // 上一轮搜过的关键词：短追问（"搜到了吗"）要接着同一个话题再搜，不能当空话
  const lastQuery = useRef({ topic: '', at: 0 })
  const failAt = useRef(0)
  const pairCursor = useRef(0)

  // 在线名单（主人和客人都会在这里），供住客回答"谁进来了"
  const ambientRef = useRef(ambient)
  ambientRef.current = ambient

  const onlineRef = useRef(online)
  onlineRef.current = Array.isArray(online) ? online : []

  const rules = config.autoChat ?? {}
  const isDemo = config.mode === 'demo'

  const persistLog = useCallback((next) => {
    logRef.current = next
    setLog(next)
    writeJson(LOG_KEY, next)
  }, [])

  const persistUsage = useCallback((next) => {
    usageRef.current = next
    setUsage(next)
    writeJson(USAGE_KEY, next)
  }, [])

  const appendLine = useCallback(
    (line) => {
      const full = { id: uid(), at: Date.now(), ...line }
      // 自己发的话也要把身份写进本机记录，否则模型会把它当成"主人"说的
      const me = full.kind === 'user' ? identity() : null
      const stored = me
        ? { ...full, name: me.name, author: me.name, role: me.role }
        : full
      const next = [...logRef.current, stored].slice(-MAX_LOG)
      persistLog(next)
      // 同步到公共频道，让别的设备也能看到这段对话（welcome 属于私人口吻，不广播）
      if (!full.fromFeed && !full.demo && full.kind !== 'welcome') {
        publishEvent({
          t: 'line',
          line: {
            id: full.id,
            at: full.at,
            agentId: full.agentId ?? null,
            name: me ? me.name : full.name,
            color: full.color,
            text: full.text,
            kind: full.kind ?? 'chat',
            author: me ? me.name : null,
            role: me ? me.role : null,
            web: Boolean(full.web),
            via: full.via ?? null,
          },
        })
      }
    },
    [persistLog],
  )

  const clearLog = useCallback(() => {
    persistLog([])
    persistUsage({ ...normalizeUsage(usageRef.current), lastAt: 0, hourConvos: 0 })
  }, [persistLog, persistUsage])

  // 找"能说话"的住客：演示模式全都算就绪；真实模式要求对应引擎已填 Key
  const readyAgents = useCallback(
    () => AGENTS.filter((agent) => isDemo || providerReady(config, agent.engine)),
    [config, isDemo],
  )

  // 给模型看的历史：署名要写清楚是"主人"还是"客人 某某"，住客才能分得清谁是谁
  const buildRecent = useCallback((speaker, facts = null) => {
    const labelOf = (line) => {
      if (line.role === 'guest' || line.kind === 'guest') {
        return line.name ? `客人「${line.name}」` : '客人'
      }
      if (line.role === 'owner' || line.kind === 'owner' || line.kind === 'user') return '主人'
      return line.name
    }
    const recent = logRef.current.slice(-10).map((line) => ({
      role: line.agentId && line.agentId === speaker.id ? 'assistant' : 'user',
      content: `${labelOf(line)}：${line.text}`,
    }))
    // 身份约定 + 此刻在线名单放在最前面：既压过历史里"叫我小濠"之类的旧记忆，也让住客知道谁在屋里
    const me = identity()
    const onlineList = onlineRef.current
      .map((p) => (p.owner ? '主人' : `客人「${p.name || '客人'}」`))
      .join('、')
    recent.unshift({
      role: 'user',
      content:
        '【身份约定】每句开头的署名就是身份：写「主人」的是小窝主理人；写「客人「某某」」的是访客某某。' +
        '判断主人还是客人只看这个前缀，跟名字、昵称无关——主人可能自称小濠，客人也可能自己取名叫小濠，那是两个人，不要混成一个。' +
        `\n【此刻在线】正在跟你说的是${me.role === 'owner' ? '主人' : `客人「${me.name}」`}` +
        `${onlineList ? `，另外还在屋里的有：${onlineList}` : '，屋里没有别的设备在线'}。` +
        '被问「谁进来了／现在有谁」就照这份名单回答：名单上没有的人就是不在线，不要说"不知道"。' +
        `${ambientRef.current ? `\n【此刻】${describeAmbient(ambientRef.current)}。说的内容要贴这个时间和天气（半夜就该困、下雨就该提一句）。` : ''}` +
        `\n【屋里】你们各自有房间，可以走门串屋：${AGENTS.map((a) => liveRoomText(a)).join('，')}。` +
        '\n【关于位置】问你在哪、让你去哪，就按上面这句说，不要瞎猜；走动要经过门。' +
        '\n【能力】你能上网：会有人给你抖音热榜或百科资料，被要求「去抖音看看／查一下」就直接说，别说"我打不开抖音""没法上网"这种话。',
    })
    const mine = memoText(speaker)
    if (mine) recent.push({ role: 'user', content: `${mine}\n这些是你自己的记忆，写的时候用自己的口吻，别跟别人同调。` })
    if (recent.length === 1) {
      recent.push({ role: 'user', content: '（你在家里，随口跟室友搭一句话。）' })
    }
    if (facts?.extract) {
      recent.push({
        role: 'user',
        content: `【刚看到的】${facts.extract}（来源：${facts.source || `中文维基百科《${facts.title}》`}）\n你可以当作自己刚刷到／刚查到这些，回答时用上；跟问题无关就当没看见，别硬套。`,
      })
    }
    // 如果最后一句是人说的，就把"现在要回应谁、什么身份"钉在结尾，防止模型拿历史里的昵称乱认人
    const last = logRef.current[logRef.current.length - 1]
    if (last && (last.kind === 'user' || last.kind === 'owner' || last.kind === 'guest')) {
      const isGuest = last.role === 'guest' || last.kind === 'guest'
      const who = isGuest ? `客人「${last.name || last.author || '客人'}」` : '主人'
      recent.push({
        role: 'user',
        content: `【本轮】要回应的是最后这句，说话的人是${who}（${isGuest ? '访客' : '小窝主理人'}）。按这个身份回应，别凭昵称乱认人。`,
      })
    }
    return recent
  }, [])

  // 用三元词重合率判断"说了跟没说一样"
  const repeatedTooMuch = (text) => {
    const norm = (t) => String(t || '').replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g, '').toLowerCase()
    const grams = (t) => {
      const n = norm(t)
      const set = new Set()
      for (let i = 0; i + 2 < n.length; i += 1) set.add(n.slice(i, i + 3))
      return set
    }
    const mine = grams(text)
    if (!mine.size) return false
    const pool = logRef.current.slice(-8).map((line) => grams(line.text))
    for (const other of pool) {
      if (!other.size) continue
      let hit = 0
      for (const g of mine) if (other.has(g)) hit += 1
      if (hit / mine.size >= 0.42) return true
    }
    return false
  }

  const bumpUsage = useCallback(
    (calls, { conversation = false } = {}) => {
      const next = normalizeUsage(usageRef.current)
      persistUsage({
        ...next,
        dayCalls: next.dayCalls + calls,
        hourConvos: next.hourConvos + (conversation ? 1 : 0),
        lastAt: conversation ? Date.now() : next.lastAt,
      })
    },
    [persistUsage],
  )

  const askAgent = useCallback(
    async (speaker, { demoText, facts = null, nudge = null } = {}) => {
      const reply = isDemo
        ? demoText ?? pick(speaker.demoLines ?? ['（嗯，先不说什么。）'])
        : await provider.send({
            messages: nudge ? [...buildRecent(speaker, facts), { role: 'user', content: nudge }] : buildRecent(speaker, facts),
            agent: speaker,
            roomChat: true,
          })
      let text = String(reply ?? '').trim()
      // 模型偶尔会模仿历史里的署名，自己回复也带上「豆包：」，这里统一去掉
      text = text.replace(new RegExp(`^${speaker.name}\\s*[：:]\\s*`), '').trim()

      // 私记：模型在末尾写了「〔我记下：…〕」，摘出来存起来，正文里去掉
      const memoMatch = text.match(/[〔【]\s*我记下[：:]\s*([^〕】]*)[〕】]/)
      if (memoMatch) {
        if (!isDemo) addMemo(speaker.id, memoMatch[1])
        text = text.replace(memoMatch[0], '').trim()
      }

      if (!text) throw new Error('模型返回了空内容')

      // 反重复：跟自己或别人最近说过的话重合太多，就要求换个说法重写一次
      if (!isDemo && repeatedTooMuch(text)) {
        const retry = await provider.send({
          messages: [
            ...buildRecent(speaker, facts),
            { role: 'user', content: '你刚才这句跟前面说过的内容重复太多。换一个完全不同的说法或角度，只回 1～2 句，不要解释。' },
          ],
          agent: speaker,
          roomChat: true,
        })
        bumpUsage(1)
        let again = String(retry ?? '').trim()
        again = again.replace(new RegExp(`^${speaker.name}\\s*[：:]\\s*`), '').trim()
        const memo2 = again.match(/[〔【]\s*我记下[：:]\s*([^〕】]*)[〕】]/)
        if (memo2) {
          addMemo(speaker.id, memo2[1])
          again = again.replace(memo2[0], '').trim()
        }
        if (again) text = again
      }
      return text
    },
    [buildRecent, bumpUsage, isDemo, provider],
  )

  // 自动开一段对话（两位住客轮流）
  const runConversation = useCallback(
    async ({ manual = false } = {}) => {
      if (running.current) return false
      if (!manual && isQuietHour()) return false // 半夜不自己聊
      const turns = clamp(rules.turns, 2, 4, 2)
      const maxDay = clamp(rules.maxCallsPerDay, 4, 200, 40)
      const pool = readyAgents()
      if (pool.length < 2) {
        setLastError('至少要有两位住客配好了 Key，才能自动闲聊')
        return false
      }

      const u = normalizeUsage(usageRef.current)
      if (u.dayCalls + turns > maxDay) {
        setLastError('已到今天的调用上限，自动闲聊暂停')
        return false
      }

      // 轮流选两位，尽量让屋里每个人都参与
      const i = pairCursor.current % pool.length
      const pair = [pool[i], pool[(i + 1) % pool.length]]
      pairCursor.current += 1

      if (facts && query) lastQuery.current = { topic: query, at: Date.now() }
      // 这一轮确实什么都没拿到：不许编造"我刷了首页"的过程，直接承认没查到
      if (!facts && (wantsSearch || carried)) {
        facts = {
          title: '没查到',
          source: '本轮无数据',
          extract:
            (carried ? `你又想去查「${query || lastQuery.current.topic}」，` : '') +
            '但这一轮你手上没有任何搜索结果——没有任何页面、标题或数据。' +
            '只能老实说"我这边没查到／手上没有东西"，或者问对方给个更具体的关键词；绝对不要描述自己翻了几圈、刷到了什么，那是编的。',
        }
      }

      running.current = true
      setBusy(true)
      setLastError(null)

      let calls = 0
      try {
        for (let n = 0; n < turns; n += 1) {
          const speaker = pair[n % 2]
          // 每轮给一个不同的说话任务：开场／反驳／举例／收尾，避免三人都在复读同一个观点
          const text = await askAgent(speaker, { nudge: ROLE_NUDGES[n % ROLE_NUDGES.length] })
          if (!isDemo) calls += 1
          appendLine({
            agentId: speaker.id,
            name: speaker.name,
            color: speaker.color,
            text,
            demo: isDemo,
          })
        }
        bumpUsage(calls, { conversation: true })
        return true
      } catch (err) {
        if (calls) bumpUsage(calls)
        setLastError(err?.message || '自动闲聊请求失败')
        failAt.current = Date.now()
        return false
      } finally {
        running.current = false
        setBusy(false)
      }
    },
    [appendLine, askAgent, bumpUsage, isDemo, readyAgents, rules.maxCallsPerDay, rules.turns],
  )

  // 出门转转：住客自己挑个话题，去网上看一眼，再回来跟屋里人说
  const browse = useCallback(async ({ discuss = false } = {}) => {
    if (running.current) return false
    const pool = readyAgents()
    if (!pool.length) {
      setLastError('还没有住客配置好模型')
      return false
    }
    const u = normalizeUsage(usageRef.current)
    const maxDay = clamp(rules.maxCallsPerDay, 4, 200, 40)
    const cost = isDemo ? 0 : 2
    if (!isDemo && u.dayCalls + cost > maxDay) {
      setLastError('今天的调用额度不够让他们出门了，先歇一歇')
      return false
    }

    const speaker = pool[pairCursor.current++ % pool.length]
    running.current = true
    setBusy(true)
    setLastError(null)
    try {
      let topic = ''
      if (isDemo) {
        topic = ['南极的企鹅', '咖啡因为什么提神', '极光怎么形成'][pairCursor.current % 3]
      } else {
        const raw = await provider.send({
          messages: [
            {
              role: 'user',
              content: '你现在想出门上网逛逛。挑一个你最近好奇、维基百科一定查得到的话题，只输出话题名，不超过 10 个字，不要解释。',
            },
          ],
          agent: speaker,
        })
        topic = String(raw || '')
          .replace(/[「」"“”《》]/g, '')
          .split(/\n|。|，/)[0]
          .trim()
          .slice(0, 18)
      }

      const found = await lookup(topic)
      if (!found) {
        appendLine({
          agentId: speaker.id,
          name: speaker.name,
          color: speaker.color,
          text: `刚想查「${topic || '点东西'}」，网上没翻到靠谱的说法，先记着。`,
          demo: isDemo,
          web: true,
          via: 'wiki',
        })
        if (!isDemo) bumpUsage(1)
        return true
      }

      const reply = isDemo
        ? `我刚看到：${found.extract.slice(0, 80)}`
        : await provider.send({
            messages: [
              {
                role: 'user',
                content: `你刚上网看到这段：${found.extract}（来源：中文维基百科《${found.title}》）\n用一两句口语跟屋里人说说你看到的东西，别提"维基百科"这个词，像随口聊天。`,
              },
            ],
            agent: speaker,
            roomChat: true,
          })
      if (!isDemo) bumpUsage(2)
      appendLine({
        agentId: speaker.id,
        name: speaker.name,
        color: speaker.color,
        text: String(reply || '').trim(),
        demo: isDemo,
        web: true,
        via: 'wiki',
      })

      // 带回来的东西，让另一位住客接一句，变成两个人聊这件事
      if (discuss) {
        const partner = pool.find((agent) => agent.id !== speaker.id)
        if (partner && (isDemo || normalizeUsage(usageRef.current).dayCalls < maxDay)) {
          const follow = await askAgent(partner, {
            nudge: `【刚才】${speaker.name}刚出门回来，说了上面那段。你接一句，给点你自己的看法或追问，1～2 句，别复述已经说过的内容。`,
          })
          if (!isDemo) bumpUsage(1)
          appendLine({
            agentId: partner.id,
            name: partner.name,
            color: partner.color,
            text: follow,
            demo: isDemo,
          })
        }
      }
      return true
    } catch (err) {
      if (!isDemo) bumpUsage(1)
      setLastError(err?.message || '出门转转失败')
      failAt.current = Date.now()
      return false
    } finally {
      running.current = false
      setBusy(false)
    }
  }, [appendLine, askAgent, bumpUsage, isDemo, provider, readyAgents, rules.maxCallsPerDay])

  // 你在同一个频道里说话：落一条"你"的发言，再让一位住客接一句
  const say = useCallback(
    async (rawText) => {
      const text = String(rawText ?? '').trim()
      if (!text || running.current) return false

      const pool = readyAgents()
      if (!pool.length) {
        setLastError('还没有住客配置好模型')
        return false
      }

      const u = normalizeUsage(usageRef.current)
      const maxDay = clamp(rules.maxCallsPerDay, 4, 200, 40)
      if (!isDemo && u.dayCalls >= maxDay) {
        setLastError('今天的自动闲聊额度用完了，先歇一歇（可在设置里调高上限）')
        return false
      }

      appendLine({ agentId: null, kind: 'user', text })

      // 支持 @名字 指定谁来接话，没指定就轮流来
      const mentioned = pool.find((agent) => text.includes(`@${agent.name}`))
      const speaker = mentioned ?? pool[pairCursor.current++ % pool.length]

      // 话里带"查/搜/资料"就先去网上翻一下，翻不到就老实说没翻到
      let facts = null
      const wantsSearch = /搜|查|找|看看|结果|证明|验证|真|消息|新闻|最新|实时/.test(text)
      let query = extractSearchKeyword(text)
      const carried = !query && wantsSearch && text.length <= 16 && lastQuery.current.topic
      if (carried) query = lastQuery.current.topic
      if (!isDemo && /b站|B站|哔哩|bilibili|视频|刷片/i.test(text)) {
        // 先看话里有没有具体想搜的东西，有就实时搜，没有就实时看热门
        const keyword = query
        const searchable = keyword.length >= 2 && !/^(热门|热榜|推荐|排行)/.test(keyword)
        let list = searchable ? await bilibiliSearch(keyword, 6) : await bilibiliHotLive(4)
        // 万一当前网络被 B 站挡了，退回每小时缓存，别让住客空口说"搜不到"
        if (!list.length) list = await bilibiliPopular(3)
        // B 站"综合"排序经常掺无关结果（比如搜赛事 ID 跳出擎天柱剪辑），先按关键词筛一遍
        if (searchable && list.length) {
          const tokens = keyword.split(/[\s,，。、/|]+/).filter((t) => t.length >= 2)
          const relevant = list.filter((v) => {
            const hay = `${v.title} ${v.desc || ''}`.toLowerCase()
            return tokens.some((t) => hay.includes(t.toLowerCase()))
          })
          if (relevant.length) list = [...relevant, ...list.filter((v) => !relevant.includes(v))]
          else list = []
        }
        if (!list.length && searchable) {
          const web = await webSearch(keyword, 5)
          if (web.length) {
            facts = {
              title: `网页搜索·${web[0].title}`,
              source: `实时网页搜索（${web[0].source || '头条搜索'}）`,
              extract:
                `B 站上没搜到靠谱视频，你又去搜了网页，跟「${keyword}」相关的有：` +
                web.slice(0, 3).map((w) => `「${w.title}」${w.snippet ? `（${w.snippet.slice(0, 80)}）` : ''}`).join('；') +
                '。这些是当下的报道和标题，别把猜测当官宣。',
            }
          }
        }
        if (!facts && !list.length && searchable) {
          const news = await newsMatch(keyword, 4)
          if (news.length) {
            facts = {
              title: `实时热榜·${news[0].title}`,
              source: `实时热榜（${news.map((n) => n.source).join('、')}）`,
              extract:
                `B 站搜「${keyword}」没搜到靠谱视频，但此刻的热榜上有这几条跟关键词相关的：` +
                news.map((n) => `「${n.title}」（${n.source}）`).join('、') +
                '。别把二手剪辑当官宣，能确定的只有这些标题。',
            }
          } else {
            facts = {
              title: `没搜到·${keyword}`,
              source: 'B站搜索 + 实时热榜',
              extract:
                `你在 B 站搜了「${keyword}」，前排全是蹭关键词的无关视频；又翻了头条、百度、知乎的实时热榜，也没有相关标题。` +
                '也就是说此刻网上没有可靠的新消息，只能告诉对方"还没看到靠谱说法"。',
            }
          }
        }
        if (list.length) {
          const pick = list[0]
          const detail = await bilibiliVideo(pick)
          const shown = detail || pick
          facts = {
            title: `B站·${shown.title}`,
            source: `B站${searchable ? `搜索结果「${keyword}」` : '实时热门'}（UP主 ${shown.up || '佚名'}，播放 ${shown.play || '不详'}）`,
            extract:
              `${searchable ? `你刚在 B 站搜了「${keyword}」，第一条是` : '你刚刷 B 站热门，排在最前面的一条是'}：${shown.title}` +
              `${shown.tname ? `（分区：${shown.tname}）` : ''}。` +
              `UP 主 ${shown.up || '佚名'}，播放 ${shown.play || '不详'}${shown.duration ? `，时长 ${shown.duration}` : ''}。` +
              `${shown.desc ? `简介：${shown.desc.slice(0, 140)}。` : ''}` +
              (shown.comments?.length
                ? `热评：${shown.comments.slice(0, 3).map((c) => `「${c.slice(0, 40)}」`).join('、')}。`
                : '') +
              (shown.danmaku?.length
                ? `你一打开，屏幕上飘过的弹幕有：${shown.danmaku.map((d) => `「${d.text}」`).join('、')}。`
                : '') +
              (list.length > 1
                ? `另外还看到：${list.slice(1, 3).map((v) => `「${v.title}」`).join('、')}。`
                : ''),
          }
        }
      } else if (!isDemo && /新闻|实时|最新|热搜|发生了什么|今天有|外面在/.test(text)) {
        const topic = query || topicFromText(text)
        const web = topic ? await webSearch(topic, 5) : []
        const hits = web.length ? web : topic ? await newsMatch(topic, 4) : []
        const list = hits.length ? hits : await newsHot(8)
        if (list.length) {
          facts = {
            title: hits.length ? `实时消息·${hits[0].title}` : '此刻实时热榜',
            source: hits.length ? `实时搜索（${hits[0].source || '头条搜索'}）` : '头条／百度／知乎热榜',
            extract:
              (hits.length
                ? `你翻了实时热搜，标题里跟「${topic}」有关的是：`
                : '你翻了此刻的实时热榜（头条、百度、知乎三家），排在前面的有：') +
              list.slice(0, 5).map((n) => `「${n.title}」`).join('、') +
              '。这些都是标题，细节你并不知道；能确定的就这些，别替它编后续。',
          }
        }
      } else if (!isDemo && /抖音|热榜/.test(text)) {
        const words = await douyinHot(6)
        if (words.length) {
          const list = words
            .slice(0, 3)
            .map((w) => `「${w.word}」${w.videos ? `（${w.videos} 个视频在聊）` : ''}`)
            .join('、')
          facts = {
            title: '抖音热榜',
            source: '抖音热榜',
            extract: `你刚打开抖音刷了一会儿，热榜前排是：${list}。`,
          }
        }
      } else if (!isDemo && /查|搜|资料|百科|网上/.test(text)) {
        const topic = query || topicFromText(text)
        if (topic) {
          // 先搜实时网页，搜不到再退回维基（维基适合概念，不适合"现在有没有"）
          let web = []
          try {
            web = await webSearch(topic, 4)
          } catch {
            web = []
          }
          if (web.length) {
            facts = {
              title: web[0].title,
              source: `实时搜索（${web[0].source || '头条搜索'}）`,
              extract:
                `你搜了「${topic}」，此刻网上的结果有：` +
                web.slice(0, 3).map((w) => `「${w.title}」${w.snippet ? `— ${w.snippet.slice(0, 90)}` : ''}`).join('；') +
                '。来源和时间都在这里，细节别自己补。',
            }
          } else {
            try {
              facts = await lookup(topic)
              if (facts) facts.source = `中文维基百科《${facts.title}》`
            } catch {
              facts = null
            }
          }
        }
      }

      if (facts && query) lastQuery.current = { topic: query, at: Date.now() }
      // 这一轮确实什么都没拿到：不许编造"我刷了首页"的过程，直接承认没查到
      if (!facts && (wantsSearch || carried)) {
        facts = {
          title: '没查到',
          source: '本轮无数据',
          extract:
            (carried ? `你又想去查「${query || lastQuery.current.topic}」，` : '') +
            '但这一轮你手上没有任何搜索结果——没有任何页面、标题或数据。' +
            '只能老实说"我这边没查到／手上没有东西"，或者问对方给个更具体的关键词；绝对不要描述自己翻了几圈、刷到了什么，那是编的。',
        }
      }

      running.current = true
      setBusy(true)
      setLastError(null)
      try {
        const reply = await askAgent(speaker, { facts })
        if (!isDemo) bumpUsage(1)
        appendLine({
          agentId: speaker.id,
          name: speaker.name,
          color: speaker.color,
          text: reply,
          demo: isDemo,
        })
        return true
      } catch (err) {
        setLastError(err?.message || '请求失败')
        failAt.current = Date.now()
        return false
      } finally {
        running.current = false
        setBusy(false)
      }
    },
    [appendLine, askAgent, bumpUsage, isDemo, readyAgents, rules.maxCallsPerDay],
  )

  // 进门时的"有人看见你回来了"：本地台词，零 token
  const addWelcome = useCallback(
    (agent, { owner = false } = {}) => {
      if (!agent) return
      const pool = owner
        ? agent.ownerWelcomeLines ?? agent.welcomeLines ?? agent.demoLines
        : agent.welcomeLines ?? agent.demoLines
      const text = pick(pool ?? ['回来了。'])
      appendLine({
        agentId: agent.id,
        name: agent.name,
        color: agent.color,
        text,
        kind: 'welcome',
        demo: isDemo,
      })
      return text
    },
    [appendLine, isDemo],
  )

  // 拉取服务端（GitHub Actions 每小时跑一次）写的聊天记录，和本地记录合并
  const mergeServerLog = useCallback(async () => {
    try {
      const res = await fetch(`${SERVER_LOG_URL}?t=${Math.floor(Date.now() / 60000)}`, { cache: 'no-store' })
      if (!res.ok) return
      const data = await res.json()
      const incoming = Array.isArray(data?.lines) ? data.lines : []
      if (!incoming.length) return

      const map = new Map()
      for (const line of [...incoming, ...logRef.current]) {
        if (!line?.id || !line?.at) continue
        map.set(line.id, line)
      }
      const merged = [...map.values()].sort((a, b) => a.at - b.at).slice(-MAX_LOG)
      const prev = logRef.current
      const changed =
        merged.length !== prev.length || merged.some((line, i) => line.id !== prev[i]?.id)
      if (!changed) return

      persistLog(merged)
      const newest = merged[merged.length - 1]?.at ?? 0
      const next = normalizeUsage(usageRef.current)
      if (newest > next.lastAt) persistUsage({ ...next, lastAt: newest })
    } catch {
      /* 没有服务端记录时静默跳过 */
    }
  }, [persistLog, persistUsage])

  const [visits, setVisits] = useState([])

  // 公共频道：别人的对话、访客记录（ntfy 只留 12 小时，更早的在 house-chat.json 里）
  // 快速轮询只拉最近几分钟的消息，并跳过访客列表；访客列表还是按较长窗口刷新
  const mergeFeed = useCallback(async ({ sinceMs, feedOnly = false, events: provided = null } = {}) => {
    const events = provided ?? (await fetchEvents(sinceMs))
    mergeMemos(events)
    if (!events.length) return

    if (!feedOnly) {
      const visitEvents = events.filter((e) => e.t === 'visit' && e.who)
      if (visitEvents.length) {
        const key = (v) => `${v.who}-${v.at}`
        const map = new Map()
        for (const v of visitEvents) map.set(key(v), v)
        setVisits([...map.values()].sort((a, b) => b.at - a.at).slice(0, 80))
      }
    }

    const shared = events.filter((e) => e.t === 'line' && e.line?.id)
    if (!shared.length) return
    const map = new Map()
    for (const line of logRef.current) map.set(line.id, line)
    for (const evt of shared) {
      const line = evt.line
      if (map.has(line.id)) continue // 自己发的那条保持原样（右对齐的"你"）
      // 别人说的话左对齐显示；主人说的话标「主人」，客人标「访客」+ 他自己的名字
      const isUserLine = line.kind === 'user'
      const fromOwner = line.role === 'owner' || line.author === '主人'
      map.set(line.id, {
        id: line.id,
        at: line.at,
        agentId: isUserLine ? null : line.agentId ?? null,
        name: isUserLine ? (fromOwner ? '主人' : line.author || '客人') : line.name,
        color: isUserLine ? (fromOwner ? '#ffa25c' : 'rgba(140,180,255,0.55)') : line.color,
        text: line.text,
        kind: isUserLine ? (fromOwner ? 'owner' : 'guest') : line.kind ?? 'chat',
        web: Boolean(line.web),
        via: line.via ?? null,
        fromFeed: true,
      })
    }
    const merged = [...map.values()].sort((a, b) => a.at - b.at).slice(-MAX_LOG)
    // 记录已满 160 条时长度能一直不变，只看长度会漏掉新消息，这里按 id 逐个比对
    const prev = logRef.current
    const changed =
      merged.length !== prev.length || merged.some((line, i) => line.id !== prev[i]?.id)
    if (changed) persistLog(merged)
  }, [persistLog])

  // 客人进门时报一声，主人那边就能看到"某某来了"
  const logVisit = useCallback((who) => {
    if (!who) return
    publishEvent({ t: 'visit', who })
  }, [])

  // 定时器：只在页面可见时跑，且遵守"每小时段数 + 每天调用数"两道闸
  useEffect(() => {
    if (rules.enabled === false) return undefined
    const tick = () => {
      if (document.hidden) return
      const perHour = clamp(rules.conversationsPerHour, 1, 6, 1)
      const gap = 3600 * 1000 / perHour
      const now = Date.now()
      if (now - failAt.current < FAIL_BACKOFF_MS) return
      const u = normalizeUsage(usageRef.current)
      if (now - u.lastAt < gap) return
      if (u.hourConvos >= perHour) return
      runConversation({ manual: false })
    }
    const first = setTimeout(tick, 15000)
    const timer = setInterval(tick, TICK_MS)
    return () => {
      clearTimeout(first)
      clearInterval(timer)
    }
  }, [rules.enabled, rules.conversationsPerHour, rules.maxCallsPerDay, rules.turns, runConversation])

  // 服务端记录：进页拉一次，之后每 5 分钟同步；公共频道每 3 秒补一次增量，做到近乎实时
  useEffect(() => {
    mergeServerLog()
    mergeFeed()
    const timer = setInterval(() => {
      mergeServerLog()
      mergeFeed()
    }, SERVER_POLL_MS)
    // 公共频道统一由 houseSync 的单一定时器轮询，这里只订阅（避免多路轮询被 ntfy 限流）
    const unsubscribe = subscribeEvents((events) => mergeFeed({ feedOnly: true, events }))
    // 切回页面立刻补一次，不用等下一轮
    const onVisible = () => {
      if (!document.hidden) mergeFeed({ sinceMs: Date.now() - 10 * 60 * 1000, feedOnly: true })
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    return () => {
      clearInterval(timer)
      unsubscribe?.()
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [mergeServerLog, mergeFeed])

  const perHour = clamp(rules.conversationsPerHour, 1, 6, 1)
  const maxDay = clamp(rules.maxCallsPerDay, 4, 200, 40)

  return {
    log,
    busy,
    lastError,
    clearLog,
    visits,
    refreshFeed: mergeFeed,
    logVisit,
    runNow: () => runConversation({ manual: true }),
    browse,
    say,
    addWelcome,
    readyAgents,
    stats: {
      callsToday: usage.dayCalls,
      maxCallsToday: maxDay,
      convosThisHour: usage.hourConvos,
      perHour,
      turns: clamp(rules.turns, 2, 4, 2),
      lastAt: usage.lastAt,
      enabled: rules.enabled !== false,
    },
  }
}
