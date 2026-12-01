// 屋里也要知道"外面几点、什么天气"：时间走本机，天气走 open-meteo（免费、不用 Key）。
// 默认开封；想换城市可以用 localStorage 里的 drehood.weather.place 覆盖 {name, lat, lon}。
import { useEffect, useState } from 'react'

const BASE = 'https://drehood-proxy.netlify.app/web'
const PLACE_KEY = 'drehood.weather.place'
const DEFAULT_PLACE = { name: '开封', lat: 34.7986, lon: 114.3074 }
const REFRESH_MS = 30 * 60 * 1000

const WMO = {
  0: '晴',
  1: '大致晴朗',
  2: '多云',
  3: '阴',
  45: '有雾',
  48: '雾凇',
  51: '小毛毛雨',
  53: '毛毛雨',
  55: '浓毛毛雨',
  61: '小雨',
  63: '中雨',
  65: '大雨',
  71: '小雪',
  73: '中雪',
  75: '大雪',
  77: '米雪',
  80: '阵雨',
  81: '强阵雨',
  82: '暴雨',
  85: '阵雪',
  86: '强阵雪',
  95: '雷阵雨',
  96: '雷阵雨伴冰雹',
  99: '强雷暴伴冰雹',
}

export const phaseOf = (hour) => {
  if (hour >= 5 && hour < 7) return { key: 'dawn', label: '天刚亮' }
  if (hour >= 7 && hour < 17) return { key: 'day', label: '白天' }
  if (hour >= 17 && hour < 19) return { key: 'dusk', label: '黄昏' }
  if (hour >= 19 && hour < 23) return { key: 'evening', label: '晚上' }
  return { key: 'night', label: '深夜' }
}

const readPlace = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(PLACE_KEY) || 'null')
    if (raw && Number.isFinite(raw.lat) && Number.isFinite(raw.lon)) return raw
  } catch {
    /* 读不出来就用默认 */
  }
  return DEFAULT_PLACE
}

const fetchWeather = async (place) => {
  const url = `${BASE}/weather?lat=${place.lat}&lon=${place.lon}`
  try {
    const res = await fetch(url, { cache: 'no-store' })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.json()
  } catch {
    // 代理抽风时直连一次
    const res = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}` +
        '&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,is_day,relative_humidity_2m&timezone=Asia%2FShanghai',
      { cache: 'no-store' },
    )
    if (!res.ok) throw new Error('天气获取失败')
    return res.json()
  }
}

export function useAmbient({ enabled = true } = {}) {
  const [now, setNow] = useState(() => new Date())
  const [weather, setWeather] = useState(null)
  const [place] = useState(readPlace)

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60 * 1000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!enabled) return undefined
    let alive = true
    const load = async () => {
      try {
        const data = await fetchWeather(place)
        if (alive) setWeather(data?.current ?? null)
      } catch {
        /* 没网就先不显示天气 */
      }
    }
    load()
    const timer = setInterval(load, REFRESH_MS)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [enabled, place])

  const phase = phaseOf(now.getHours())
  const code = weather?.weather_code
  const weatherText = weather
    ? `${WMO[code] || '说不清的天气'}，${Math.round(weather.temperature_2m)}℃${
        weather.wind_speed_10m >= 20 ? '，风有点大' : ''
      }`
    : ''

  return { now, phase, weather, place, weatherText }
}

// 一句话给住客看：现在几点、外面什么样
export const describeAmbient = ({ now, phase, place, weatherText }) => {
  if (!now) return ''
  const week = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][now.getDay()]
  const hh = String(now.getHours()).padStart(2, '0')
  const mm = String(now.getMinutes()).padStart(2, '0')
  const time = `${now.getMonth() + 1}月${now.getDate()}日 ${week} ${hh}:${mm}`
  const outside = weatherText ? `，窗外${place?.name || ''}${weatherText}` : ''
  return `现在是 ${time}，${phase?.label || ''}${outside}`
}
