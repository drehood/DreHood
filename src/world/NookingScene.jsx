import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { AGENTS } from '../config/agents.js'
import { createGlowTexture, createLabelTexture } from './textures.js'
import { DOORS, ROOM_NODES, pathBetween, roomAtHour, roomKeyOfLabel } from './rooms.js'
import { setLiveRoom } from './liveRooms.js'

// ---------------------------------------------------------------- 布局常量
// 房子内部范围：x -4.2 ~ 4.2，z -2.95 ~ 2.95，地面 y = 0
const WALL_H = 1.15 // 内部隔墙半高，从等距视角看进屋里
const OUTER_H = 1.95 // 外墙高度

const PALETTE = {
  wood: '#7a5638',
  woodDark: '#5b4030',
  woodLight: '#a2805a',
  cream: '#e9dfcd',
  plaster: '#cfc3b0',
  sofa: '#d0874f',
  sofaDark: '#a4633a',
  blanket: '#c25f4b',
  metal: '#3c4249',
  steel: '#cfd6da',
  leaf: '#5d8a5a',
  pot: '#9a7258',
  rug: '#7c443c',
  cardboard: '#a98252',
}

const ROOMS = [
  { key: 'living', label: '客厅', at: [-1.3, 1.55] },
  { key: 'kitchen', label: '厨房', at: [-2.55, -0.55] },
  { key: 'study', label: '书房', at: [0.3, -1.35] },
  { key: 'bedA', label: '卧室 A', at: [2.9, -1.35] },
  { key: 'bedB', label: '卧室 B', at: [2.45, 1.5] },
]

// AI 住客的档案（配色 / 房间 / 人格）见 src/config/agents.js

// ---------------------------------------------------------------- 小工具
function Box({ size, position, color, emissive, emissiveIntensity, ...rest }) {
  return (
    <mesh position={position} {...rest}>
      <boxGeometry args={size} />
      <meshStandardMaterial
        color={color}
        roughness={0.82}
        metalness={0.04}
        emissive={emissive ?? '#000000'}
        emissiveIntensity={emissiveIntensity ?? 0}
      />
    </mesh>
  )
}

function Label({ text, position, height = 0.24, tint = '#f6efe4', border = 'rgba(255,255,255,0.26)' }) {
  const texture = useMemo(() => createLabelTexture(text, { color: tint, border }), [text, tint, border])
  if (!texture) return null
  const aspect = texture.userData?.aspect ?? 4
  return (
    <sprite position={position} scale={[height * aspect, height, 1]}>
      <spriteMaterial map={texture} transparent depthWrite={false} depthTest={false} toneMapped={false} />
    </sprite>
  )
}

function Plant({ position, scale = 1 }) {
  return (
    <group position={position} scale={scale}>
      <mesh position={[0, 0.12, 0]}>
        <cylinderGeometry args={[0.13, 0.1, 0.24, 10]} />
        <meshStandardMaterial color={PALETTE.pot} roughness={0.9} />
      </mesh>
      <Box size={[0.05, 0.3, 0.05]} position={[0, 0.35, 0]} color="#4c6b40" />
      <Box size={[0.26, 0.16, 0.16]} position={[0.08, 0.5, 0]} color={PALETTE.leaf} rotation={[0, 0.3, 0.2]} />
      <Box size={[0.22, 0.14, 0.14]} position={[-0.09, 0.58, 0.03]} color="#6a9a5f" rotation={[0, -0.4, -0.25]} />
      <Box size={[0.2, 0.12, 0.13]} position={[0.02, 0.66, -0.06]} color={PALETTE.leaf} rotation={[0.2, 0.6, 0]} />
    </group>
  )
}

function Lamp({ position, color = '#ffcf94', intensity = 2.4, distance = 3.4 }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.13, 0]}>
        <cylinderGeometry args={[0.075, 0.09, 0.26, 10]} />
        <meshStandardMaterial color="#4a4038" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.36, 0]}>
        <sphereGeometry args={[0.11, 12, 12]} />
        <meshStandardMaterial color="#fff3dd" emissive={color} emissiveIntensity={1.5} toneMapped={false} />
      </mesh>
      <pointLight position={[0, 0.4, 0]} color={color} intensity={intensity} distance={distance} decay={2} />
    </group>
  )
}

function Tree({ position, scale = 1 }) {
  return (
    <group position={position} scale={scale}>
      <Box size={[0.14, 0.5, 0.14]} position={[0, 0.25, 0]} color="#4a3626" />
      <mesh position={[0, 0.78, 0]}>
        <coneGeometry args={[0.5, 1.0, 7]} />
        <meshStandardMaterial color="#2e5230" roughness={0.95} flatShading />
      </mesh>
      <mesh position={[0, 1.16, 0]}>
        <coneGeometry args={[0.36, 0.72, 7]} />
        <meshStandardMaterial color="#386039" roughness={0.95} flatShading />
      </mesh>
    </group>
  )
}

// ---------------------------------------------------------------- 住客
function Agent({ agent, onActivate, command }) {
  const group = useRef(null)
  const body = useRef(null)
  const glow = useMemo(() => createGlowTexture(), [])
  const label = useMemo(() => createLabelTexture(agent.name, { color: '#fff6e8', border: agent.color }), [agent])

  // 走位：按作息决定去哪间屋，沿门的折线走过去，到了就在屋里慢慢晃
  const roomRef = useRef(roomKeyOfLabel(agent.room))
  const pathRef = useRef([])
  const posRef = useRef({ x: agent.anchor[0], z: agent.anchor[1] })
  const planAt = useRef(0)
  const dirRef = useRef(0)
  const appliedCmd = useRef(0)
  const holdUntil = useRef(0)

  useFrame(({ clock }, delta) => {
    const t = clock.getElapsedTime()
    const now = t * 1000
    // 主人点了"去某间屋"，就去，并让他待一会儿别马上被作息拉走
    if (command && command.at !== appliedCmd.current) {
      appliedCmd.current = command.at
      const room = command.room
      if (room && ROOM_NODES[room]) {
        if (room !== roomRef.current) {
          const path = pathBetween(roomRef.current, room, [posRef.current.x, posRef.current.z])
          if (path.length) {
            pathRef.current = path
            setLiveRoom(agent.id, roomRef.current, room)
          }
          roomRef.current = room
        }
        holdUntil.current = now + 5 * 60 * 1000
      } else {
        holdUntil.current = 0
      }
    }

    if (now > holdUntil.current && now - planAt.current > 12000) {
      planAt.current = now
      if (!pathRef.current.length) {
        const want = roomAtHour(agent, new Date().getHours())
        if (want !== roomRef.current) {
          const path = pathBetween(roomRef.current, want, [posRef.current.x, posRef.current.z])
          if (path.length) {
            pathRef.current = path
            setLiveRoom(agent.id, roomRef.current, want)
          }
          roomRef.current = want
        }
      }
    }

    const g = group.current
    if (!g) return
    const pos = posRef.current
    const target = pathRef.current[0]
    if (target) {
      const dx = target[0] - pos.x
      const dz = target[1] - pos.z
      const dist = Math.hypot(dx, dz)
      if (dist < 0.06) {
        pathRef.current.shift()
        if (!pathRef.current.length) setLiveRoom(agent.id, roomRef.current, null)
      } else {
        const step = Math.min(0.45 * Math.min(delta, 0.1), dist)
        pos.x += (dx / dist) * step
        pos.z += (dz / dist) * step
        dirRef.current = Math.atan2(dx, dz)
      }
    } else {
      // 在房间中心附近转小圈
      const node = ROOM_NODES[roomRef.current] || ROOM_NODES.living
      const a = t * 0.35 + agent.phase
      const ring = 0.3
      const tx = node.at[0] + Math.cos(a) * ring
      const tz = node.at[1] + Math.sin(a) * ring * 0.8
      const dx = tx - pos.x
      const dz = tz - pos.z
      const dist = Math.hypot(dx, dz)
      if (dist > 0.02) {
        const step = Math.min(0.18 * Math.min(delta, 0.1), dist)
        pos.x += (dx / dist) * step
        pos.z += (dz / dist) * step
        dirRef.current = Math.atan2(dx, dz)
      }
    }

    g.position.set(pos.x, 0.02 + Math.sin(t * 2.2 + agent.phase) * 0.014, pos.z)
    g.rotation.y = dirRef.current
    if (body.current) {
      body.current.rotation.z = Math.sin(t * 2.2 + agent.phase) * 0.05
    }
  })

  const aspect = label?.userData?.aspect ?? 3

  return (
    <group
      ref={group}
      scale={1.4}
      onClick={(event) => {
        event.stopPropagation()
        onActivate?.(agent)
      }}
      onPointerOver={() => {
        document.body.style.cursor = 'pointer'
      }}
      onPointerOut={() => {
        document.body.style.cursor = ''
      }}
    >
      <group ref={body}>
        <mesh position={[0, 0.19, 0]}>
          <capsuleGeometry args={[0.088, 0.1, 6, 12]} />
          <meshStandardMaterial color={agent.color} roughness={0.55} metalness={0.08} />
        </mesh>
        <mesh position={[0, 0.4, 0]}>
          <sphereGeometry args={[0.108, 16, 16]} />
          <meshStandardMaterial color={agent.color} roughness={0.5} metalness={0.08} />
        </mesh>
        <mesh position={[0, 0.4, 0.098]}>
          <sphereGeometry args={[0.055, 12, 12]} />
          <meshStandardMaterial color="#2a2119" roughness={0.4} />
        </mesh>
        <mesh position={[0.035, 0.445, 0.092]}>
          <sphereGeometry args={[0.022, 8, 8]} />
          <meshStandardMaterial color="#fff6e8" emissive="#fff1d6" emissiveIntensity={0.6} toneMapped={false} />
        </mesh>
        <mesh position={[-0.035, 0.445, 0.092]}>
          <sphereGeometry args={[0.022, 8, 8]} />
          <meshStandardMaterial color="#fff6e8" emissive="#fff1d6" emissiveIntensity={0.6} toneMapped={false} />
        </mesh>
      </group>

      {glow && (
        <sprite position={[0, 0.28, 0]} scale={[0.7, 0.7, 1]}>
          <spriteMaterial map={glow} color={agent.color} transparent opacity={0.4} depthWrite={false} />
        </sprite>
      )}

      {/* 脚下光圈，方便在剖面里定位 */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]}>
        <ringGeometry args={[0.11, 0.15, 24]} />
        <meshBasicMaterial color={agent.color} transparent opacity={0.55} />
      </mesh>

      <sprite position={[0, 0.7, 0]} scale={[0.17 * aspect, 0.17, 1]}>
        <spriteMaterial map={label} transparent depthWrite={false} depthTest={false} toneMapped={false} />
      </sprite>

      {/* 悬空的“说话”提示点，暗示可点击 */}
      <mesh position={[0, 0.55, 0]}>
        <sphereGeometry args={[0.014, 6, 6]} />
        <meshBasicMaterial color="#fff3d8" transparent opacity={0.75} />
      </mesh>
    </group>
  )
}

// ---------------------------------------------------------------- 门
function Door({ door }) {
  const [x, z] = door.at
  const wide = 0.72
  const h = WALL_H + 0.16
  return (
    <group position={[x, 0, z]} rotation={[0, door.rotated ? Math.PI / 2 : 0, 0]}>
      <Box size={[0.06, h, 0.1]} position={[-wide / 2, h / 2, 0]} color="#8a6a4a" />
      <Box size={[0.06, h, 0.1]} position={[wide / 2, h / 2, 0]} color="#8a6a4a" />
      <Box size={[wide + 0.12, 0.08, 0.14]} position={[0, h, 0]} color="#a07a54" />
      {/* 半开的门板 */}
      <group position={[-wide / 2, 0, 0]} rotation={[0, -0.9, 0]}>
        <Box size={[wide * 0.52, h - 0.12, 0.035]} position={[wide * 0.26, (h - 0.12) / 2, 0]} color="#b98a5c" />
      </group>
    </group>
  )
}

// ---------------------------------------------------------------- 屋里的人（主人 / 客人）
function Person({ x, z, name, color, tag, scale = 1, glowOn = false }) {
  const label = useMemo(
    () => createLabelTexture(name, { color: '#fff6e8', border: color }),
    [name, color],
  )
  const glow = useMemo(() => (glowOn ? createGlowTexture() : null), [glowOn])
  const aspect = label?.userData?.aspect ?? 3
  return (
    <group position={[x, 0.02, z]} scale={scale}>
      <mesh position={[0, 0.19, 0]}>
        <capsuleGeometry args={[0.088, 0.1, 6, 12]} />
        <meshStandardMaterial color={color} roughness={0.55} metalness={0.08} />
      </mesh>
      <mesh position={[0, 0.4, 0]}>
        <sphereGeometry args={[0.108, 16, 16]} />
        <meshStandardMaterial color={color} roughness={0.5} metalness={0.08} />
      </mesh>
      <mesh position={[0, 0.4, 0.098]}>
        <sphereGeometry args={[0.055, 12, 12]} />
        <meshStandardMaterial color="#2a2119" roughness={0.4} />
      </mesh>
      <mesh position={[0.035, 0.445, 0.092]}>
        <sphereGeometry args={[0.022, 8, 8]} />
        <meshStandardMaterial color="#fff6e8" emissive="#fff1d6" emissiveIntensity={0.6} toneMapped={false} />
      </mesh>
      <mesh position={[-0.035, 0.445, 0.092]}>
        <sphereGeometry args={[0.022, 8, 8]} />
        <meshStandardMaterial color="#fff6e8" emissive="#fff1d6" emissiveIntensity={0.6} toneMapped={false} />
      </mesh>
      {glow && (
        <sprite position={[0, 0.28, 0]} scale={[0.7, 0.7, 1]}>
          <spriteMaterial map={glow} color={color} transparent opacity={0.45} depthWrite={false} />
        </sprite>
      )}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]}>
        <ringGeometry args={[0.11, 0.15, 24]} />
        <meshBasicMaterial color={color} transparent opacity={0.6} />
      </mesh>
      <sprite position={[0, 0.68, 0]} scale={[0.17 * aspect, 0.17, 1]}>
        <spriteMaterial map={label} transparent depthWrite={false} depthTest={false} toneMapped={false} />
      </sprite>
      {tag && (
        <Label text={tag} position={[0, 0.52, 0]} height={0.1} tint="#f6efe4" border={color} />
      )}
    </group>
  )
}

// ---------------------------------------------------------------- 家具
function LivingRoom() {
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-1.5, 0.012, 1.8]}>
        <circleGeometry args={[1.4, 28]} />
        <meshStandardMaterial color={PALETTE.rug} roughness={0.95} />
      </mesh>

      {/* 沙发朝电视 */}
      <Box size={[2.2, 0.32, 0.82]} position={[-1.9, 0.18, 2.38]} color={PALETTE.sofa} />
      <Box size={[2.2, 0.46, 0.16]} position={[-1.9, 0.55, 2.7]} color={PALETTE.sofaDark} />
      <Box size={[0.16, 0.4, 0.82]} position={[-2.98, 0.24, 2.38]} color={PALETTE.sofaDark} />
      <Box size={[0.16, 0.4, 0.82]} position={[-0.82, 0.24, 2.38]} color={PALETTE.sofaDark} />
      <Box size={[0.9, 0.11, 0.6]} position={[-2.3, 0.39, 2.32]} color="#e0a875" />
      <Box size={[0.9, 0.11, 0.6]} position={[-1.5, 0.39, 2.32]} color="#e0a875" />

      {/* 茶几 */}
      <Box size={[1.1, 0.06, 0.62]} position={[-1.5, 0.4, 1.5]} color={PALETTE.woodLight} />
      {[
        [-2.0, 0.19, 1.24],
        [-1.0, 0.19, 1.24],
        [-2.0, 0.19, 1.76],
        [-1.0, 0.19, 1.76],
      ].map((p, i) => (
        <Box key={i} size={[0.05, 0.4, 0.05]} position={p} color={PALETTE.woodDark} />
      ))}
      <Box size={[0.24, 0.03, 0.18]} position={[-1.65, 0.45, 1.45]} color="#d9c9a8" rotation={[0, 0.12, 0]} />
      <Box size={[0.2, 0.03, 0.16]} position={[-1.3, 0.45, 1.58]} color="#cbb79a" rotation={[0, -0.2, 0]} />

      {/* 电视柜 + 屏幕 */}
      <Box size={[1.7, 0.42, 0.42]} position={[-1.5, 0.21, 0.62]} color={PALETTE.woodDark} />
      <Box size={[1.25, 0.66, 0.07]} position={[-1.5, 0.8, 0.62]} color="#1b2029" />
      <Box
        size={[1.13, 0.56, 0.02]}
        position={[-1.5, 0.8, 0.665]}
        color="#3f6b9e"
        emissive="#6f9fd8"
        emissiveIntensity={1.05}
      />
      <Box size={[0.12, 0.14, 0.12]} position={[-1.5, 0.5, 0.62]} color="#2b3038" />
      <pointLight position={[-1.5, 0.85, 1.1]} intensity={2.2} distance={2.6} decay={2} color="#7fb2ff" />

      {/* 壁炉：客厅的暖光来源 */}
      <group position={[-3.9, 0, 1.7]}>
        <Box size={[0.44, 0.92, 0.98]} position={[0.16, 0.46, 0]} color="#7a5343" />
        <Box size={[0.5, 0.08, 1.08]} position={[0.14, 0.94, 0]} color="#8d6450" />
        <Box size={[0.26, 0.44, 0.62]} position={[0.18, 0.28, 0]} color="#20160f" />
        <Box
          size={[0.16, 0.16, 0.42]}
          position={[0.2, 0.16, 0]}
          color="#ff8a3c"
          emissive="#ff7a2a"
          emissiveIntensity={1.8}
        />
        <pointLight position={[0.5, 0.45, 0]} intensity={5.5} distance={4.6} decay={2} color="#ff9a52" />
      </group>

      <Plant position={[-3.75, 0, 2.5]} />
      <Plant position={[0.9, 0, 2.6]} scale={0.85} />

      {/* 落地灯 */}
      <group position={[-3.7, 0, 1.0]}>
        <Box size={[0.05, 1.15, 0.05]} position={[0, 0.58, 0]} color="#4a4038" />
        <mesh position={[0, 1.24, 0]}>
          <coneGeometry args={[0.22, 0.28, 14, 1, true]} />
          <meshStandardMaterial color="#f3e2c6" emissive="#ffc27a" emissiveIntensity={0.9} side={2} toneMapped={false} />
        </mesh>
        <pointLight position={[0, 1.2, 0]} color="#ffc98a" intensity={3.2} distance={4.2} decay={2} />
      </group>
    </group>
  )
}

function Kitchen() {
  return (
    <group>
      {/* 后墙台面 */}
      <Box size={[2.9, 0.86, 0.56]} position={[-2.8, 0.43, -2.6]} color={PALETTE.cream} />
      <Box size={[3.02, 0.06, 0.64]} position={[-2.8, 0.89, -2.6]} color={PALETTE.woodLight} />
      {/* 灶台 */}
      <Box size={[0.62, 0.03, 0.5]} position={[-1.95, 0.915, -2.6]} color={PALETTE.metal} />
      <mesh position={[-2.1, 0.935, -2.6]}>
        <cylinderGeometry args={[0.08, 0.08, 0.02, 12]} />
        <meshStandardMaterial color="#20252c" />
      </mesh>
      <mesh position={[-1.8, 0.935, -2.6]}>
        <cylinderGeometry args={[0.08, 0.08, 0.02, 12]} />
        <meshStandardMaterial color="#20252c" />
      </mesh>
      {/* 水槽 */}
      <Box size={[0.52, 0.04, 0.4]} position={[-3.35, 0.9, -2.6]} color="#b7c0c6" />
      <Box size={[0.04, 0.16, 0.04]} position={[-3.6, 0.99, -2.72]} color="#8f979d" />
      {/* 冰箱 */}
      <Box size={[0.72, 1.46, 0.62]} position={[-3.9, 0.73, -1.9]} color={PALETTE.steel} />
      <Box size={[0.05, 0.5, 0.03]} position={[-3.56, 0.95, -1.58]} color="#9aa3a9" />
      {/* 吊柜 */}
      <Box size={[2.1, 0.1, 0.3]} position={[-2.85, 1.52, -2.76]} color={PALETTE.woodDark} />
      {[-3.5, -3.15, -2.8].map((x, i) => (
        <Box key={i} size={[0.14, 0.18, 0.14]} position={[x, 1.63, -2.76]} color={['#c98a5a', '#a8b48f', '#d8c39a'][i]} />
      ))}

      {/* 小餐桌 + 两张凳 */}
      <Box size={[1.05, 0.06, 0.72]} position={[-1.6, 0.72, -0.95]} color={PALETTE.woodLight} />
      {[
        [-2.05, 0.36, -1.26],
        [-1.15, 0.36, -1.26],
        [-2.05, 0.36, -0.64],
        [-1.15, 0.36, -0.64],
      ].map((p, i) => (
        <Box key={i} size={[0.05, 0.66, 0.05]} position={p} color={PALETTE.woodDark} />
      ))}
      <mesh position={[-1.95, 0.35, -1.55]}>
        <cylinderGeometry args={[0.17, 0.19, 0.06, 12]} />
        <meshStandardMaterial color={PALETTE.wood} />
      </mesh>
      <Box size={[0.04, 0.32, 0.04]} position={[-1.95, 0.18, -1.55]} color={PALETTE.woodDark} />
      <mesh position={[-1.2, 0.35, -1.55]}>
        <cylinderGeometry args={[0.17, 0.19, 0.06, 12]} />
        <meshStandardMaterial color={PALETTE.wood} />
      </mesh>
      <Box size={[0.04, 0.32, 0.04]} position={[-1.2, 0.18, -1.55]} color={PALETTE.woodDark} />

      {/* 桌上餐具 */}
      <mesh position={[-1.55, 0.76, -1.0]}>
        <cylinderGeometry args={[0.11, 0.11, 0.04, 14]} />
        <meshStandardMaterial color="#efe7d6" />
      </mesh>
      <mesh position={[-1.78, 0.76, -0.85]}>
        <cylinderGeometry args={[0.06, 0.05, 0.11, 12]} />
        <meshStandardMaterial color="#cfd6cf" />
      </mesh>

      {/* 吊灯 */}
      <group position={[-1.6, 0, -0.95]}>
        <Box size={[0.04, 0.5, 0.04]} position={[0, 1.85, 0]} color="#4a4038" />
        <mesh position={[0, 1.58, 0]}>
          <coneGeometry args={[0.26, 0.22, 14, 1, true]} />
          <meshStandardMaterial color="#f6e6cc" emissive="#ffcf94" emissiveIntensity={1.1} side={2} toneMapped={false} />
        </mesh>
        <pointLight position={[0, 1.5, 0]} color="#ffd7a1" intensity={4.2} distance={4.6} decay={2} />
      </group>
    </group>
  )
}

function Study() {
  const desks = [
    { x: -0.35, screen: '#5f8fd0' },
    { x: 0.9, screen: '#7fb08a' },
  ]
  return (
    <group>
      {desks.map(({ x, screen }) => (
        <group key={x}>
          <Box size={[1.0, 0.06, 0.62]} position={[x, 0.72, -2.0]} color={PALETTE.woodLight} />
          {[
            [x - 0.44, 0.36, -2.25],
            [x + 0.44, 0.36, -2.25],
            [x - 0.44, 0.36, -1.75],
            [x + 0.44, 0.36, -1.75],
          ].map((p, i) => (
            <Box key={i} size={[0.04, 0.66, 0.04]} position={p} color={PALETTE.woodDark} />
          ))}
          {/* 显示器 */}
          <Box size={[0.5, 0.32, 0.03]} position={[x, 0.95, -2.15]} color="#20252c" />
          <Box
            size={[0.44, 0.26, 0.015]}
            position={[x, 0.95, -2.13]}
            color={screen}
            emissive={screen}
            emissiveIntensity={0.75}
          />
          <Box size={[0.06, 0.14, 0.06]} position={[x, 0.79, -2.15]} color="#2a3038" />
          <Box size={[0.34, 0.02, 0.14]} position={[x, 0.76, -1.86]} color="#3a4048" />
          {/* 椅子 */}
          <Box size={[0.36, 0.07, 0.34]} position={[x, 0.42, -1.56]} color="#3d4750" />
          <Box size={[0.36, 0.34, 0.06]} position={[x, 0.62, -1.4]} color="#48535d" />
          <Box size={[0.06, 0.4, 0.06]} position={[x, 0.2, -1.56]} color="#2b3138" />
        </group>
      ))}

      {/* 书架 */}
      <Box size={[0.9, 1.28, 0.34]} position={[0.95, 0.64, -0.55]} color={PALETTE.wood} />
      {[0.55, 0.85, 1.15].map((y, i) => (
        <Box key={i} size={[0.82, 0.04, 0.3]} position={[0.95, y, -0.55]} color={PALETTE.woodLight} />
      ))}
      {[
        [0.68, 0.7, -0.5, '#b9603f'],
        [0.86, 0.7, -0.5, '#7f9a6b'],
        [1.02, 0.7, -0.5, '#c8a15c'],
        [0.72, 0.98, -0.5, '#6b7f99'],
        [0.95, 0.98, -0.5, '#a8775e'],
      ].map(([x, y, z, c], i) => (
        <Box key={i} size={[0.1, 0.24, 0.18]} position={[x, y, z]} color={c} />
      ))}

      {/* 纸箱堆 */}
      <Box size={[0.5, 0.34, 0.44]} position={[-0.55, 0.17, -0.75]} color={PALETTE.cardboard} />
      <Box size={[0.44, 0.3, 0.4]} position={[-0.52, 0.5, -0.78]} color="#b58c5c" rotation={[0, 0.2, 0]} />
      <Box size={[0.3, 0.26, 0.3]} position={[-0.8, 0.13, -1.05]} color="#9d774d" />

      {/* 顶灯 */}
      <pointLight position={[0.3, 1.3, -1.9]} color="#cfe1ff" intensity={3.4} distance={4.4} decay={2} />
      <mesh position={[0.3, 1.45, -1.9]}>
        <boxGeometry args={[1.2, 0.04, 0.12]} />
        <meshStandardMaterial color="#f2f6ff" emissive="#cfe1ff" emissiveIntensity={1} toneMapped={false} />
      </mesh>
    </group>
  )
}

function BedroomA() {
  return (
    <group>
      <Box size={[1.62, 0.26, 2.1]} position={[2.95, 0.15, -1.35]} color={PALETTE.wood} />
      <Box size={[1.54, 0.16, 2.0]} position={[2.95, 0.32, -1.35]} color={PALETTE.cream} />
      <Box size={[1.54, 0.07, 1.15]} position={[2.95, 0.42, -1.0]} color={PALETTE.blanket} />
      <Box size={[0.9, 0.12, 0.32]} position={[2.95, 0.43, -2.16]} color="#f6efe1" />
      <Box size={[1.72, 0.7, 0.1]} position={[2.95, 0.45, -2.45]} color={PALETTE.woodDark} />

      {/* 床头柜 + 台灯 */}
      <Box size={[0.44, 0.5, 0.42]} position={[1.98, 0.25, -2.28]} color={PALETTE.woodLight} />
      <Lamp position={[1.98, 0.5, -2.28]} color="#ffc888" intensity={2.6} distance={3.6} />

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[2.95, 0.012, -0.5]}>
        <circleGeometry args={[0.72, 24]} />
        <meshStandardMaterial color="#8a5348" roughness={0.95} />
      </mesh>
      <Plant position={[3.95, 0, -0.1]} scale={0.9} />
    </group>
  )
}

function BedroomB() {
  return (
    <group>
      <Box size={[1.44, 0.24, 1.78]} position={[3.05, 0.14, 1.72]} color={PALETTE.wood} />
      <Box size={[1.36, 0.15, 1.68]} position={[3.05, 0.3, 1.72]} color="#f3ead9" />
      <Box size={[1.36, 0.06, 0.96]} position={[3.05, 0.39, 1.98]} color="#8a9e8f" />
      <Box size={[0.8, 0.11, 0.28]} position={[3.05, 0.4, 1.06]} color="#fbf5e8" />
      <Box size={[1.54, 0.62, 0.09]} position={[3.05, 0.42, 0.86]} color={PALETTE.woodDark} />

      {/* 小书桌 */}
      <Box size={[0.86, 0.05, 0.5]} position={[2.15, 0.7, 0.65]} color={PALETTE.woodLight} />
      {[
        [1.75, 0.35, 0.44],
        [2.55, 0.35, 0.44],
        [1.75, 0.35, 0.86],
        [2.55, 0.35, 0.86],
      ].map((p, i) => (
        <Box key={i} size={[0.04, 0.64, 0.04]} position={p} color={PALETTE.woodDark} />
      ))}
      <Box size={[0.24, 0.02, 0.3]} position={[2.0, 0.74, 0.62]} color="#d8c8ab" rotation={[0, 0.2, 0]} />
      <Lamp position={[2.45, 0.72, 0.55]} color="#ffd8a8" intensity={1.8} distance={2.8} />

      <Plant position={[3.95, 0, 2.72]} scale={0.95} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[2.6, 0.012, 2.4]}>
        <circleGeometry args={[0.6, 22]} />
        <meshStandardMaterial color="#6f7f6a" roughness={0.95} />
      </mesh>
      <pointLight position={[3.0, 1.1, 2.0]} color="#ffcd96" intensity={3.2} distance={4.2} decay={2} />
    </group>
  )
}

// ---------------------------------------------------------------- 房子
function House({ onActivate, visitors, self, onFloorPick, commands }) {
  return (
    <group>
      {/* 地基与地板 */}
      <Box size={[8.8, 0.3, 6.3]} position={[0, -0.28, 0]} color="#33271c" />
      <Box size={[8.4, 0.14, 5.9]} position={[0, -0.07, 0]} color="#6b4730" />
      {/* 地板缝：几块浅色拼板 */}
      {[-3.2, -1.4, 1.3, 3.4].map((x, i) => (
        <mesh key={i} position={[x, 0.001, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.03, 5.9]} />
          <meshStandardMaterial color="#4d3220" />
        </mesh>
      ))}

      {/* 外墙：后墙 + 左右墙（前面敞开，剖面视角） */}
      <Box size={[8.4, OUTER_H, 0.16]} position={[0, OUTER_H / 2, -2.95]} color={PALETTE.plaster} />
      <Box size={[0.16, OUTER_H, 5.9]} position={[-4.2, OUTER_H / 2, 0]} color={PALETTE.plaster} />
      <Box size={[0.16, OUTER_H, 5.9]} position={[4.2, OUTER_H / 2, 0]} color={PALETTE.plaster} />
      {/* 墙顶压边，剖面处看起来更“有厚度” */}
      <Box size={[8.56, 0.06, 0.22]} position={[0, OUTER_H, -2.95]} color="#b9ac98" />
      <Box size={[0.22, 0.06, 6.06]} position={[-4.2, OUTER_H, 0]} color="#b9ac98" />
      <Box size={[0.22, 0.06, 6.06]} position={[4.2, OUTER_H, 0]} color="#b9ac98" />

      {/* 窗户：暖光从窗里透出来，让外墙不至于一片平板 */}
      {[-2.9, 0, 2.9].map((x) => (
        <group key={`win-b-${x}`} position={[x, 1.12, -2.95]}>
          <Box size={[1.02, 0.74, 0.24]} position={[0, 0, 0]} color="#3c2f22" />
          <Box
            size={[0.84, 0.56, 0.02]}
            position={[0, 0, 0.14]}
            color="#ffca86"
            emissive="#ffb066"
            emissiveIntensity={1.5}
          />
          <Box size={[0.04, 0.56, 0.02]} position={[0, 0, 0.15]} color="#4a3a2a" />
          <Box
            size={[0.84, 0.56, 0.02]}
            position={[0, 0, -0.14]}
            color="#ffca86"
            emissive="#ffb066"
            emissiveIntensity={1.1}
          />
        </group>
      ))}
      {[
        { x: -4.2, z: -1.4 },
        { x: -4.2, z: 1.4 },
        { x: 4.2, z: -1.4 },
        { x: 4.2, z: 1.4 },
      ].map(({ x, z }, i) => (
        <group key={`win-s-${i}`} position={[x, 1.12, z]} rotation={[0, x < 0 ? Math.PI / 2 : -Math.PI / 2, 0]}>
          <Box size={[1.02, 0.74, 0.24]} position={[0, 0, 0]} color="#3c2f22" />
          <Box
            size={[0.84, 0.56, 0.02]}
            position={[0, 0, 0.14]}
            color="#ffca86"
            emissive="#ffb066"
            emissiveIntensity={1.4}
          />
          <Box size={[0.04, 0.56, 0.02]} position={[0, 0, 0.15]} color="#4a3a2a" />
          <Box
            size={[0.84, 0.56, 0.02]}
            position={[0, 0, -0.14]}
            color="#ffca86"
            emissive="#ffb066"
            emissiveIntensity={1.05}
          />
        </group>
      ))}

      {/* 内部隔墙（半高，方便看进去） */}
      <Box size={[0.14, WALL_H, 5.9]} position={[1.5, WALL_H / 2, 0]} color={PALETTE.plaster} />
      <Box size={[8.4, WALL_H, 0.14]} position={[0, WALL_H / 2, 0.35]} color={PALETTE.plaster} />
      <Box size={[0.14, WALL_H, 3.3]} position={[-1.0, WALL_H / 2, -1.3]} color={PALETTE.plaster} />

      <LivingRoom />
      <Kitchen />
      <Study />
      <BedroomA />
      <BedroomB />

      {ROOMS.map((room) => (
        <Label key={room.key} text={room.label} position={[room.at[0], 1.34, room.at[1]]} height={0.34} tint="#fbf5e9" border="rgba(255,196,132,0.55)" />
      ))}

      {DOORS.map((door) => (
        <Door key={door.key} door={door} />
      ))}

      {/* 点地板就能走过去（主人/客人自己的小人） */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.012, 0]}
        onClick={(event) => {
          event.stopPropagation()
          onFloorPick?.(event.point.x, event.point.z)
        }}
      >
        <planeGeometry args={[8.3, 5.8]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {AGENTS.map((agent) => (
        <Agent key={agent.id} agent={agent} onActivate={onActivate} command={commands?.[agent.id]} />
      ))}

      {(visitors || []).map((person) => (
        <Person
          key={person.id}
          x={person.x}
          z={person.z}
          name={person.name}
          color={person.owner ? '#ffa25c' : '#8fb6ff'}
          tag={person.owner ? '主人' : '访客'}
        />
      ))}
      {self && (
        <Person
          x={self.x}
          z={self.z}
          name={self.name}
          color={self.owner ? '#ffcf94' : '#bcd0ff'}
          tag={self.owner ? '主人' : '访客'}
          glowOn
        />
      )}
    </group>
  )
}

// ---------------------------------------------------------------- 屋外
function Yard() {
  return (
    <group>
      {/* 草地 */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.44, 0]}>
        <planeGeometry args={[42, 42]} />
        <meshStandardMaterial color="#3b5230" roughness={0.98} />
      </mesh>

      {/* 门前石阶路径 */}
      {[3.25, 3.85, 4.45, 5.05].map((z, i) => (
        <Box key={i} size={[0.72, 0.05, 0.5]} position={[0.8, -0.4, z]} color="#4b473c" rotation={[0, i % 2 ? 0.06 : -0.05, 0]} />
      ))}

      {/* 门口小灯 */}
      <group position={[1.5, 0, 3.15]}>
        <Box size={[0.06, 0.7, 0.06]} position={[0, 0.35, 0]} color="#3a352c" />
        <mesh position={[0, 0.78, 0]}>
          <sphereGeometry args={[0.08, 10, 10]} />
          <meshStandardMaterial color="#ffe9c4" emissive="#ffc073" emissiveIntensity={1.6} toneMapped={false} />
        </mesh>
      </group>

      {/* 树与灌木 */}
      <Tree position={[-6.2, -0.4, -4.2]} scale={1.25} />
      <Tree position={[-7.0, -0.4, -0.6]} scale={1.0} />
      <Tree position={[-6.0, -0.4, 3.4]} scale={0.9} />
      <Tree position={[6.4, -0.4, 1.2]} scale={1.15} />
      <Tree position={[5.6, -0.4, -4.4]} scale={1.0} />
      <Tree position={[-1.6, -0.4, -5.6]} scale={0.85} />
      <Tree position={[2.6, -0.4, 4.8]} scale={0.8} />
      {[
        [-4.9, 0.6],
        [4.9, 3.4],
        [-2.4, 3.9],
        [5.2, -2.2],
      ].map(([x, z], i) => (
        <mesh key={i} position={[x, -0.2, z]}>
          <dodecahedronGeometry args={[0.26, 0]} />
          <meshStandardMaterial color="#2c4a2c" roughness={0.95} flatShading />
        </mesh>
      ))}
    </group>
  )
}

/**
 * 小窝场景：等距剖面小屋 + 四位 AI 住客。
 * 全部几何为低多边形体块，不与真实模型联网，住客的走动是本地动画。
 */
export default function NookingScene({ onActivate, visitors, self, onFloorPick, commands }) {
  const glow = useMemo(() => createGlowTexture(), [])
  return (
    <group position={[0, -0.3, 0]}>
      {glow && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0.2]}>
          <planeGeometry args={[19, 14]} />
          <meshBasicMaterial map={glow} color="#ffa768" transparent opacity={0.42} depthWrite={false} blending={THREE.AdditiveBlending} />
        </mesh>
      )}
      <Yard />
      <House onActivate={onActivate} visitors={visitors} self={self} onFloorPick={onFloorPick} commands={commands} />
    </group>
  )
}
