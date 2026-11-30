import { Suspense, useEffect, useRef } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { OrbitControls, Sparkles } from '@react-three/drei'
import CoreCluster from './CoreCluster.jsx'
import ParticleField from './ParticleField.jsx'
import GroundGrid from './GroundGrid.jsx'
import Nebula from './Nebula.jsx'
import StarField from './StarField.jsx'

function CameraReset({ token, controlsRef }) {
  useEffect(() => {
    if (!token) return
    const controls = controlsRef.current
    if (controls) {
      controls.reset()
      controls.autoRotate = false
    }
  }, [token, controlsRef])
  return null
}

function CameraRig() {
  const { camera, size } = useThree()

  useEffect(() => {
    const aspect = size.width / Math.max(1, size.height)
    // 竖屏 / 窄屏时自动拉远，避免核心被裁切
    const distance = aspect < 0.8 ? 9.9 : aspect < 1.15 ? 8.4 : 7.1
    camera.position.set(0, aspect < 0.8 ? 1.7 : 1.1, distance)
    camera.lookAt(0, 0, 0)
  }, [camera, size.width, size.height])

  return null
}

/**
 * 全屏 3D 世界。
 * 像素比压到 1.75、粒子数量克制，都是为了在 iPad 上稳定帧率。
 */
export default function WorldCanvas({ accent = '#4f8bff', onActivate, onReady, resetToken = 0 }) {
  const controls = useRef(null)

  return (
    <Canvas
      className="world-canvas"
      dpr={[1, 1.75]}
      gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
      camera={{ position: [0, 1.1, 7.1], fov: 48, near: 0.1, far: 260 }}
      onCreated={({ gl }) => {
        gl.setClearColor('#04060c', 1)
        onReady?.()
      }}
    >
      <color attach="background" args={['#04060c']} />
      <fogExp2 attach="fog" args={['#050a14', 0.038]} />

      <ambientLight intensity={0.5} />
      <directionalLight position={[5, 8, 5]} intensity={1} color="#cfe0ff" />
      <pointLight position={[0, 1.8, 2.6]} intensity={9} distance={16} decay={2} color="#7fb6ff" />
      <pointLight position={[-4.5, -2.4, -3.5]} intensity={10} distance={24} decay={2} color="#2a4cff" />
      <pointLight position={[4, 2.4, 3]} intensity={7} distance={18} decay={2} color="#61e8ff" />
      <pointLight position={[0, 3.6, -3]} intensity={6} distance={16} decay={2} color="#8f6bff" />

      <Suspense fallback={null}>
        <Nebula />
        <StarField />
        <ParticleField accent={accent} />
        <Sparkles count={34} scale={[11, 8, 11]} size={3.2} speed={0.2} opacity={0.35} color={accent} />
        <GroundGrid accent={accent} />
        <CoreCluster accent={accent} onActivate={onActivate} />
      </Suspense>

      <OrbitControls
        ref={controls}
        makeDefault
        enableDamping
        dampingFactor={0.07}
        rotateSpeed={0.55}
        zoomSpeed={0.7}
        panSpeed={0.5}
        minDistance={3.8}
        maxDistance={14}
        minPolarAngle={Math.PI * 0.12}
        maxPolarAngle={Math.PI * 0.86}
        autoRotate
        autoRotateSpeed={0.2}
        target={[0, 0, 0]}
        onStart={() => {
          if (controls.current) controls.current.autoRotate = false
        }}
      />

      <CameraRig />
      <CameraReset token={resetToken} controlsRef={controls} />
    </Canvas>
  )
}
