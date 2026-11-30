import * as THREE from 'three'

/**
 * 生成一张径向渐变贴图，用于 Sprite 光晕。
 * 用贴图代替透明球体，可以避免出现硬边圆形。
 */
export function createGlowTexture() {
  if (typeof document === 'undefined') return null
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  gradient.addColorStop(0, 'rgba(255,255,255,0.9)')
  gradient.addColorStop(0.22, 'rgba(255,255,255,0.45)')
  gradient.addColorStop(0.5, 'rgba(255,255,255,0.14)')
  gradient.addColorStop(1, 'rgba(255,255,255,0)')

  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, size, size)

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.needsUpdate = true
  return texture
}

/**
 * 生成胶囊名牌贴图（房间名 / 住客名）。
 * 用 Sprite 而不是 DOM 标签：几十个标签也不会拖慢 iPad 的合成层。
 */
export function createLabelTexture(text, options = {}) {
  if (typeof document === 'undefined' || !text) return null
  const { fill = 'rgba(9, 14, 26, 0.92)', color = '#f6efe4', border = 'rgba(255, 255, 255, 0.28)', size = 34 } = options

  const font = `${size}px "PingFang SC", "Noto Sans SC", "Microsoft YaHei", system-ui, sans-serif`
  const measureCanvas = document.createElement('canvas')
  const measureCtx = measureCanvas.getContext('2d')
  if (!measureCtx) return null
  measureCtx.font = font
  const textWidth = Math.ceil(measureCtx.measureText(text).width)

  const padX = 22
  const height = size + 26
  const width = textWidth + padX * 2

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  const r = height / 2
  ctx.beginPath()
  ctx.moveTo(r, 0)
  ctx.lineTo(width - r, 0)
  ctx.arc(width - r, r, r, Math.PI * 1.5, Math.PI * 0.5)
  ctx.lineTo(r, height)
  ctx.arc(r, r, r, Math.PI * 0.5, Math.PI * 1.5)
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
  ctx.lineWidth = 2
  ctx.strokeStyle = border
  ctx.stroke()

  ctx.font = font
  ctx.fillStyle = color
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, width / 2, height / 2 + 1)

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.needsUpdate = true
  // 让贴图按原始像素比例使用，Sprite 缩放时不会变形
  texture.userData = { aspect: width / height }
  return texture
}
