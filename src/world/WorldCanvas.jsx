import { Suspense, useEffect, useRef } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { OrbitControls, Sparkles } from '@react-three/drei'
import * as THREE from 'three'
import CoreCluster from './CoreCluster.jsx'
import ParticleField from './ParticleField.jsx'
import GroundGrid from './GroundGrid.jsx'
import Nebula from './Nebula.jsx'
import StarField from './StarField.jsx'
import NookingScene from './NookingScene.jsx'

function SceneBackground({ color }) {
  const { scene } = useThree()
  useEffect(() => {
    scene.background = color ? new THREE.Color(color) : null
  }, [scene, color])
  return null
}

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

/**
 * 相机按空间自适应：
 * - 等距小屋用正交相机，按屏幕宽度换算 zoom，竖屏自动收窄视野
 * - 星域枢纽用透视相机，窄屏拉远避免核心被裁切
 */
function CameraRig({ space, resetToken }) {
  const { camera, size } = useThree()

  useEffect(() => {
    const cfg = space.camera
    const aspect = size.width / Math.max(1, size.height)

    if (cfg.orthographic) {
      const units = aspect >= 1.3 ? 15.6 : aspect >= 1.05 ? 14.2 : 13
      const zoom = Math.max(cfg.minZoom ?? 20, Math.min(cfg.maxZoom ?? 120, size.width / units))
      const dir = new THREE.Vector3(...cfg.position).sub(new THREE.Vector3(...cfg.target)).normalize()
      camera.position.copy(new THREE.Vector3(...cfg.target).add(dir.multiplyScalar(24)))
      camera.zoom = zoom
      camera.lookAt(cfg.target[0], cfg.target[1], cfg.target[2])
      camera.updateProjectionMatrix()
      if (resetToken >= 0) camera.updateMatrixWorld()
      return
    }

    const distance = (aspect < 0.8 ? 1.4 : aspect < 1.15 ? 1.18 : 1) * (cfg.pull ?? 1)
    camera.position.set(cfg.position[0], cfg.position[1], cfg.position[2] * distance)
    camera.lookAt(cfg.target[0] ?? 0, cfg.target[1] ?? 0, cfg.target[2] ?? 0)
    if (camera.isPerspectiveCamera) camera.updateProjectionMatrix()
  }, [camera, size.width, size.height, space, resetToken])

  return null
}

/**
 * 全屏 3D 世界。
 * 像素比压到 1.75、粒子数量克制，都是为了在 iPad 上稳定帧率。
 */
// 按真实时间调灯：白天窗外亮、屋里的灯只做点缀；入夜后主光压下去，暖灯挑起来当照明
const LIGHT_BY_PHASE = {
  day: { ambient: 0.9, dir: 1.6, warmA: 5.5, warmB: 4.2, cool: 0.05 },
  dawn: { ambient: 0.55, dir: 0.9, warmA: 7.5, warmB: 6.2, cool: 0.12 },
  dusk: { ambient: 0.5, dir: 0.7, warmA: 8.5, warmB: 7.2, cool: 0.16 },
  evening: { ambient: 0.34, dir: 0.35, warmA: 9.6, warmB: 8.4, cool: 0.2 },
  night: { ambient: 0.26, dir: 0.22, warmA: 10, warmB: 8.8, cool: 0.24 },
}

export default function WorldCanvas({ space, onActivate, onReady, resetToken = 0, phase = 'day', visitors, self, onFloorPick, commands }) {
  const light = LIGHT_BY_PHASE[phase] ?? LIGHT_BY_PHASE.day
  const controls = useRef(null)
  const cfg = space.camera
  const isRoom = space.scene === 'room'

  return (
    <Canvas
      className="world-canvas"
      dpr={[1, 1.75]}
      orthographic={cfg.orthographic}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      camera={
        cfg.orthographic
          ? { position: cfg.position, zoom: cfg.zoom ?? 60, near: -200, far: 400 }
          : { position: cfg.position, fov: cfg.fov ?? 48, near: 0.1, far: 260 }
      }
      onCreated={({ gl }) => {
        gl.setClearColor('#000000', 0)
        onReady?.()
      }}
    >
      <SceneBackground color={space.background} />
      {space.fog && !isRoom && <fogExp2 attach="fog" args={space.fog} />}

      {isRoom ? (
        <Suspense fallback={null}>
          <ambientLight intensity={light.ambient} color="#a9bde0" />
          <hemisphereLight args={['#3d5386', '#39452c', 1.1 - light.cool * 2]} />
          <directionalLight position={[-7, 9, -6]} intensity={light.dir} color="#b9d0ff" />
          <pointLight position={[-2.2, 1.05, 1.9]} intensity={light.warmA} distance={5.2} decay={2} color="#ffb066" />
          <pointLight position={[-2.7, 1.1, -2.4]} intensity={light.warmB} distance={4.6} decay={2} color="#ffd9a8" />
          <NookingScene onActivate={onActivate} visitors={visitors} self={self} onFloorPick={onFloorPick} commands={commands} />
        </Suspense>
      ) : (
        <>
          <ambientLight intensity={0.5} />
          <directionalLight position={[5, 8, 5]} intensity={1} color="#cfe0ff" />
          <pointLight position={[0, 1.8, 2.6]} intensity={9} distance={16} decay={2} color="#7fb6ff" />
          <pointLight position={[-4.5, -2.4, -3.5]} intensity={10} distance={24} decay={2} color="#2a4cff" />
          <pointLight position={[4, 2.4, 3]} intensity={7} distance={18} decay={2} color="#61e8ff" />
          <pointLight position={[0, 3.6, -3]} intensity={6} distance={16} decay={2} color="#8f6bff" />

          <Suspense fallback={null}>
            <Nebula />
            <StarField />
            <ParticleField accent={space.accent} />
            <Sparkles count={34} scale={[11, 8, 11]} size={3.2} speed={0.2} opacity={0.35} color={space.accent} />
            <GroundGrid accent={space.accent} />
            <CoreCluster accent={space.accent} onActivate={onActivate} />
          </Suspense>
        </>
      )}

      <OrbitControls
        ref={controls}
        makeDefault
        enableDamping
        dampingFactor={0.07}
        rotateSpeed={0.55}
        zoomSpeed={isRoom ? 0.9 : 0.7}
        panSpeed={0.5}
        enablePan={!isRoom}
        minDistance={cfg.minDistance}
        maxDistance={cfg.maxDistance}
        minZoom={cfg.minZoom}
        maxZoom={cfg.maxZoom}
        minPolarAngle={cfg.minPolarAngle}
        maxPolarAngle={cfg.maxPolarAngle}
        autoRotate={cfg.autoRotate}
        autoRotateSpeed={cfg.autoRotateSpeed ?? 0.2}
        target={cfg.target}
        onStart={() => {
          if (controls.current) controls.current.autoRotate = false
        }}
      />

      <CameraReset token={resetToken} controlsRef={controls} />
      <CameraRig space={space} resetToken={resetToken} />
    </Canvas>
  )
}
