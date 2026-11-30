import * as THREE from 'three'
import { useMemo } from 'react'

/**
 * 背景星云：一个超大的内表面球，用渐变着色器制造从深蓝到近黑的纵向过渡，
 * 比纯色背景更有纵深，也不需要任何贴图资源。
 */
const vertexShader = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const fragmentShader = /* glsl */ `
varying vec3 vDir;
uniform vec3 uTop;
uniform vec3 uBottom;
uniform vec3 uGlow;

void main() {
  float h = clamp(vDir.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 base = mix(uBottom, uTop, pow(h, 0.7));
  float glow = pow(max(dot(vDir, normalize(vec3(0.0, 0.06, -1.0))), 0.0), 5.0);
  vec3 col = base + uGlow * glow * 0.7;
  gl_FragColor = vec4(col, 1.0);
}
`

export default function Nebula() {
  const uniforms = useMemo(
    () => ({
      uTop: { value: new THREE.Color('#020409') },
      uBottom: { value: new THREE.Color('#060d1c') },
      uGlow: { value: new THREE.Color('#123a78') },
    }),
    [],
  )

  return (
    <mesh scale={120} renderOrder={-1}>
      <sphereGeometry args={[1, 32, 20]} />
      <shaderMaterial
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        uniforms={uniforms}
        side={THREE.BackSide}
        depthWrite={false}
        fog={false}
      />
    </mesh>
  )
}
