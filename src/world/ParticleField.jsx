import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { createGlowTexture } from './textures.js'

/**
 * 动态粒子层：球壳内随机分布的点，缓慢自转 + 纵向漂移。
 * 用圆形贴图 + 加法混合，避免出现方块点。
 */
export default function ParticleField({ accent = '#4f8bff', count = 620 }) {
  const group = useRef(null)
  const texture = useMemo(() => createGlowTexture(), [])

  const { positions, colors } = useMemo(() => {
    const positions = new Float32Array(count * 3)
    const colors = new Float32Array(count * 3)
    const accentColor = new THREE.Color(accent)
    const cool = new THREE.Color('#9ecbff')

    for (let i = 0; i < count; i += 1) {
      const radius = 4.2 + Math.random() * 6.5
      const theta = Math.random() * Math.PI * 2
      const phi = Math.acos(2 * Math.random() - 1)
      positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta)
      positions[i * 3 + 1] = radius * Math.cos(phi) * 0.55
      positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta)

      const mixed = accentColor.clone().lerp(cool, Math.random())
      const brightness = 0.35 + Math.random() * 0.45
      colors[i * 3] = mixed.r * brightness
      colors[i * 3 + 1] = mixed.g * brightness
      colors[i * 3 + 2] = mixed.b * brightness
    }
    return { positions, colors }
  }, [accent, count])

  useFrame((state) => {
    if (group.current) {
      group.current.rotation.y = state.clock.elapsedTime * 0.035
      group.current.position.y = Math.sin(state.clock.elapsedTime * 0.25) * 0.25
    }
  })

  return (
    <group ref={group}>
      <points>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" count={count} array={positions} itemSize={3} />
          <bufferAttribute attach="attributes-color" count={count} array={colors} itemSize={3} />
        </bufferGeometry>
        <pointsMaterial
          map={texture || undefined}
          size={0.34}
          sizeAttenuation
          vertexColors
          transparent
          opacity={0.55}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </group>
  )
}
