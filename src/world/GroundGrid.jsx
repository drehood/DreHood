import { useMemo } from 'react'
import { Grid } from '@react-three/drei'
import * as THREE from 'three'
import { createGlowTexture } from './textures.js'

/**
 * 地面：无限科技网格 + 核心下方的能量光池 + 两道发光环。
 * 光池用径向渐变贴图平铺，比实体圆盘更轻、更"虚"。
 */
export default function GroundGrid({ accent = '#4f8bff' }) {
  const glow = useMemo(() => createGlowTexture(), [])

  return (
    <group position={[0, -2.2, 0]}>
      <Grid
        args={[40, 40]}
        cellSize={0.85}
        cellThickness={0.6}
        cellColor="#12203a"
        sectionSize={3.4}
        sectionThickness={1}
        sectionColor="#24406e"
        fadeDistance={24}
        fadeStrength={1.6}
        infiniteGrid
        followCamera={false}
      />

      {/* 能量光池 */}
      {glow && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
          <planeGeometry args={[11, 11]} />
          <meshBasicMaterial
            map={glow}
            color={accent}
            transparent
            opacity={0.2}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      )}

      {/* 内环 */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}>
        <ringGeometry args={[2.02, 2.06, 96]} />
        <meshBasicMaterial
          color="#a8e6ff"
          transparent
          opacity={0.3}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          side={THREE.DoubleSide}
          toneMapped={false}
        />
      </mesh>

      {/* 外环 */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}>
        <ringGeometry args={[2.84, 2.9, 96]} />
        <meshBasicMaterial
          color={accent}
          transparent
          opacity={0.42}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          side={THREE.DoubleSide}
          toneMapped={false}
        />
      </mesh>
    </group>
  )
}
