import * as T from 'three'
import { random } from '../core/config.js'

// A single shaft and its motes follow the nearest sun-facing opening in the current room.
export function windowLight(scene, b) {
  const material = new T.ShaderMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    depthWrite: false,
    uniforms: { tint: { value: new T.Color() }, gain: { value: 0 } },
    vertexShader: `varying vec2 coord; void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 coord;uniform vec3 tint;uniform float gain;
   void main(){float x=coord.x,y=coord.y;
   float mask=smoothstep(0.,.24,min(x,1.-x))*smoothstep(.0,.13,y)*(1.-smoothstep(.16,1.,y));
   gl_FragColor=vec4(tint,mask*gain*(.77+.19*cos(x*28.)));}`,
  })
  const g = new T.PlaneGeometry()
  const beam = new T.Mesh(g, material)
  const dust = new T.BufferGeometry(),
    v = new Float32Array(72 * 3),
    seeds = v.slice(),
    rng = random(31)
  for (let i = 0; i < v.length; i++) seeds[i] = rng()
  dust.setAttribute('position', new T.BufferAttribute(v, 3))
  const specks = new T.Points(
    dust,
    new T.PointsMaterial({ size: 0.013, transparent: true, depthWrite: false, blending: T.AdditiveBlending }),
  )
  beam.frustumCulled = specks.frustumCulled = false
  scene.add(beam, specks)
  return (p, s, t, color, amount) => {
    beam.visible = specks.visible = false
    if (amount < 0.04 || s.y < 0.04) return
    let win,
      distance = 42
    for (const w of b.windows) {
      if (p.y < w.y || p.y > w.y + 3.2 || w.nx * s.x + w.nz * s.z < 0.12) continue
      const dx = p.x - w.x,
        dz = p.z - w.z,
        d = dx * dx + dz * dz
      if (d >= distance || dx * w.nx + dz * w.nz > -0.08) continue
      distance = d
      win = w
    }
    if (!win) return
    const { x, y, z, nx, nz } = win,
      len = Math.min(2 / s.y, 3.2 / Math.abs(nx * s.x + nz * s.z), 4)
    beam.visible = specks.visible = true
    material.uniforms.tint.value.copy(color)
    material.uniforms.gain.value = amount * 0.095
    specks.material.color.copy(color)
    specks.material.opacity = amount * 0.54
    const pos = g.attributes.position
    for (let i = 0; i < 4; i++) {
      const a = i % 2 ? 1 : -1,
        k = i < 2 ? len : 0.02
      pos.setXYZ(i, x + a * nz * 0.87 - s.x * k, y + 2.07 - s.y * k, z - a * nx * 0.87 - s.z * k)
    }
    pos.needsUpdate = true
    for (let i = 0; i < v.length; i += 3) {
      const a = (seeds[i] - 0.5) * 1.48 + 0.085 * Math.cos(i + t * 0.6),
        k = 0.09 + ((seeds[i + 1] + t * 0.023) % 1) * len
      v[i] = x + a * nz - s.x * k
      v[i + 1] = Math.max(y + 0.08, y + 1.6 - s.y * k + 0.81 * seeds[i + 2] + 0.06 * Math.sin(i + t))
      v[i + 2] = z - a * nx - s.z * k
    }
    dust.attributes.position.needsUpdate = true
  }
}
