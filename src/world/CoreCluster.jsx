import { useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { createGlowTexture } from './textures.js'

// 漂浮的数据碎片：纯几何体，零贴图开销
const SHARDS = [
  { pos: [3.1, 0.9, -0.6], size: 0.1, rot: [0.4, 0.2, 0.1] },
  { pos: [-2.9, -0.7, 1.2], size: 0.08, rot: [0.1, 0.8, 0.3] },
  { pos: [1.6, 1.9, 2.4], size: 0.065, rot: [0.6, 0.1, 0.5] },
  { pos: [-1.9, 1.6, -2.2], size: 0.07, rot: [0.2, 0.5, 0.9] },
]

export default function CoreCluster({ accent = '#4f8bff', onActivate }) {
  const group = useRef(null)
  const shell = useRef(null)
  const inner = useRef(null)
  const halo = useRef(null)
  const hotspot = useRef(null)
  const satellites = useRef(null)
  const shards = useRef(null)
  const rings = useRef([])
  const pulse = useRef(0)
  const [hovered, setHovered] = useState(false)

  const accentColor = useMemo(() => new THREE.Color(accent), [accent])
  const glowTexture = useMemo(() => createGlowTexture(), [])

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime
    pulse.current = Math.max(0, pulse.current - delta * 1.5)

    if (group.current) {
      group.current.rotation.y = t * 0.07
      group.current.position.y = 0.15 + Math.sin(t * 0.55) * 0.1
      group.current.scale.setScalar((hovered ? 1.03 : 1) + pulse.current * 0.1)
    }
    if (shell.current) {
      shell.current.rotation.x = t * 0.13
      shell.current.rotation.z = -t * 0.17
    }
    if (inner.current) {
      inner.current.rotation.y = -t * 0.34
      inner.current.scale.setScalar(0.96 + Math.sin(t * 1.5) * 0.025 + pulse.current * 0.14)
    }
    if (halo.current) {
      const scale = 4.6 + Math.sin(t * 1.1) * 0.16 + pulse.current * 1.2
      halo.current.scale.set(scale, scale, 1)
      halo.current.material.opacity = 0.5 + pulse.current * 0.45
    }
    if (hotspot.current) {
      hotspot.current.material.opacity = 0.3 + Math.sin(t * 1.8) * 0.05 + pulse.current * 0.3
    }
    if (satellites.current) satellites.current.rotation.y = -t * 0.32
    if (shards.current) {
      shards.current.rotation.y = t * 0.045
      shards.current.position.y = Math.sin(t * 0.4) * 0.2
    }

    rings.current.forEach((ring, i) => {
      if (!ring) return
      const speed = 0.18 + i * 0.1
      ring.rotation.z = t * speed * (i % 2 === 0 ? 1 : -1)
      ring.rotation.x = Math.PI / 2.4 + Math.sin(t * speed * 0.9 + i) * 0.26
    })
  })

  const activate = (event) => {
    event.stopPropagation()
    pulse.current = 1
    onActivate?.()
  }

  return (
    <group ref={group} position={[0, 0.15, 0]}>
      {/* 内层能量核：低细分 + 平面着色，保留多面体棱面 */}
      <mesh ref={inner}>
        <icosahedronGeometry args={[0.98, 1]} />
        <meshStandardMaterial
          color="#0c1930"
          emissive={accentColor}
          emissiveIntensity={0.3}
          metalness={0.9}
          roughness={0.22}
          flatShading
        />
      </mesh>

      {/* 晶体表面细线框 */}
      <mesh scale={1.004}>
        <icosahedronGeometry args={[0.98, 1]} />
        <meshBasicMaterial color="#9fd6ff" wireframe transparent opacity={0.16} />
      </mesh>

      {/* 外层线框壳 */}
      <mesh ref={shell} scale={1.32}>
        <icosahedronGeometry args={[1, 1]} />
        <meshBasicMaterial color="#7fd4ff" wireframe transparent opacity={0.22} />
      </mesh>

      {/* 核心高光：软光斑，避免硬边圆环 */}
      {glowTexture && (
        <sprite ref={hotspot} scale={[2.2, 2.2, 1]}>
          <spriteMaterial
            map={glowTexture}
            color="#d7ecff"
            transparent
            opacity={0.34}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            depthTest={false}
            toneMapped={false}
          />
        </sprite>
      )}

      {/* 贴图光晕 */}
      {glowTexture && (
        <sprite ref={halo} scale={[4.6, 4.6, 1]}>
          <spriteMaterial
            map={glowTexture}
            color={accent}
            transparent
            opacity={0.5}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            depthTest={false}
            toneMapped={false}
          />
        </sprite>
      )}

      {/* 能量环 */}
      {[0, 1].map((i) => (
        <mesh
          key={i}
          ref={(el) => {
            rings.current[i] = el
          }}
          rotation={[Math.PI / 2.4, 0, 0]}
        >
          <torusGeometry args={[1.72 + i * 0.42, 0.011, 6, 128]} />
          <meshBasicMaterial
            color={i === 1 ? '#a8e6ff' : accent}
            transparent
            opacity={i === 1 ? 0.26 : 0.4}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      ))}

      {/* 环绕卫星 */}
      <group ref={satellites}>
        {[0, 1, 2, 3].map((i) => {
          const angle = (i / 4) * Math.PI * 2
          return (
            <mesh
              key={i}
              position={[Math.cos(angle) * 2.35, Math.sin(angle) * 0.5, Math.sin(angle) * 2.35]}
            >
              <sphereGeometry args={[0.04, 10, 10]} />
              <meshBasicMaterial color="#dcf3ff" toneMapped={false} />
            </mesh>
          )
        })}
      </group>

      {/* 漂浮碎片 */}
      <group ref={shards}>
        {SHARDS.map((shard, i) => (
          <mesh key={i} position={shard.pos} rotation={shard.rot}>
            <tetrahedronGeometry args={[shard.size, 0]} />
            <meshStandardMaterial
              color="#0d1b33"
              emissive={accentColor}
              emissiveIntensity={0.32}
              metalness={0.5}
              roughness={0.45}
              flatShading
            />
          </mesh>
        ))}
      </group>

      {/* 不可见交互层 */}
      <mesh
        onPointerOver={(event) => {
          event.stopPropagation()
          setHovered(true)
          document.body.style.cursor = 'pointer'
        }}
        onPointerOut={() => {
          setHovered(false)
          document.body.style.cursor = 'auto'
        }}
        onPointerDown={activate}
      >
        <sphereGeometry args={[1.55, 20, 20]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  )
}
