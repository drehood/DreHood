import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { createGlowTexture } from './textures.js'

/**
 * 星空层：用圆形贴图的点，比默认方块点更自然，也不需要额外资源文件。
 */
export default function StarField({ count = 1800 }) {
  const points = useRef(null)
  const texture = useMemo(() => createGlowTexture(), [])

  const { positions, colors } = useMemo(() => {
    const positions = new Float32Array(count * 3)
    const colors = new Float32Array(count * 3)
    const white = new THREE.Color('#ffffff')
    const blue = new THREE.Color('#9ec9ff')
    const warm = new THREE.Color('#ffd9b8')

    for (let i = 0; i < count; i += 1) {
      const radius = 42 + Math.random() * 55
      const theta = Math.random() * Math.PI * 2
      const phi = Math.acos(2 * Math.random() - 1)
      positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta)
      positions[i * 3 + 1] = radius * Math.cos(phi)
      positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta)

      const roll = Math.random()
      const tint = roll > 0.8 ? warm : roll > 0.45 ? blue : white
      const brightness = 0.5 + Math.random() * 0.5
      colors[i * 3] = tint.r * brightness
      colors[i * 3 + 1] = tint.g * brightness
      colors[i * 3 + 2] = tint.b * brightness
    }
    return { positions, colors }
  }, [count])

  useFrame((state) => {
    if (points.current) points.current.rotation.y = state.clock.elapsedTime * 0.012
  })

  return (
    <points ref={points}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" count={count} array={positions} itemSize={3} />
        <bufferAttribute attach="attributes-color" count={count} array={colors} itemSize={3} />
      </bufferGeometry>
      <pointsMaterial
        map={texture || undefined}
        size={1.6}
        sizeAttenuation
        vertexColors
        transparent
        opacity={0.9}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  )
}
