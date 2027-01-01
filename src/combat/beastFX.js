import * as T from 'three'
import { clamp, random, smooth } from '../core/config.js'
import { state } from '../core/state.js'

const density = { ultraLow: 4, low: 8, medium: 16, high: 28 }

// Kor's existing UVs run from a negative V at the knuckles to V > 1 on the
// forearm. Fit the entire span to one sheet to avoid clamped, smooth patches.
let skinMaps
function veins() {
  if (skinMaps) return skinMaps
  const size = 384
  const rng = random(833)
  const color = new Uint8Array(size * size * 4),
    height = new Uint8Array(size * size * 4)
  for (let j = 0; j < size; j++) {
    const t = j / size
    const trunk = 0.546 + Math.sin(t * 19) * 0.034 + Math.sin(t * 49) * 0.01
    const fork = trunk + Math.max(0, 0.687 - t) * 0.34 + Math.sin(t * 45) * 0.012
    const side = trunk - Math.max(0, 0.45 - t) * 0.51 + Math.cos(t * 27) * 0.01
    for (let i = 0; i < size; i++) {
      const u = i / size
      const tangle = Math.sin(t * 217 + u * 23) * 0.0023 + Math.sin(t * 121 + u * 78) * 0.002
      const grain = rng() - 0.5
      const stain = Math.sin(49 * t + 4 * Math.sin(u * 22)) * Math.sin(76 * u - 13 * t)
      const x = u + tangle
      const d = Math.min(
        Math.abs(x - trunk),
        Math.abs(x - fork) * 1.46,
        Math.abs(x - side) * 1.65,
        Math.abs(x - 0.398 - 0.039 * Math.cos(32 * t)) * 1.32,
      )
      const width = smooth((t - 0.16) * 9) * (0.88 + 0.12 * stain)
      const vein = (1 - smooth(d / 0.012)) * width
      const edge = (1 - smooth(Math.abs(d - 0.012) / 0.007)) * width
      const crease = (1 - smooth(Math.abs(t - 0.218 + stain * 0.005) * 205)) * smooth((u - 0.2) * 9)
      const s = 215 + grain * 46 + stain * 19 - crease * 51 + edge * 18
      const b = 122 + grain * 50 + stain * 11 + vein * 91 - edge * 23 - crease * 58
      const k = (j * size + i) * 4
      color[k] = clamp(s + 13 - 105 * vein, 0, 255)
      color[k + 1] = clamp(s - 20 - 93 * vein, 0, 255)
      color[k + 2] = clamp(s - 6 - 34 * vein, 0, 255)
      height[k] = height[k + 1] = height[k + 2] = clamp(b, 0, 255)
      height[k + 3] = color[k + 3] = 255
    }
  }
  const make = (data) => {
    const map = new T.DataTexture(data, size, size)
    map.offset.set(0.39, 0.32)
    map.repeat.set(0.88, 0.49)
    map.magFilter = T.LinearFilter
    map.minFilter = T.LinearMipMapLinearFilter
    map.generateMipmaps = true
    map.needsUpdate = true
    return map
  }
  const map = make(color)
  map.colorSpace = T.SRGBColorSpace
  return (skinMaps = { map, bumpMap: make(height), bumpScale: 0.00074 })
}

// A single view-space draw, no separate sprite objects or lights. Particles
// drift from the wrist toward the knuckles, always outside the aiming line.
function sparks(model) {
  const g = new T.BufferGeometry()
  for (const key of ['position', 'color']) {
    const attribute = new T.BufferAttribute(new Float32Array(density.high * 3), 3)
    g.setAttribute(key, attribute.setUsage(T.DynamicDrawUsage))
  }
  const data = new Uint8Array(16 * 16 * 4)
  for (let i = 0; i < 256; i++) {
    const r = Math.hypot(((i % 16) - 7.5) * 1.92, (i >> 4) - 7.5) / 8
    data.set([255, 222, 148, 255 * (1 - smooth(r))], i * 4)
  }
  const map = new T.DataTexture(data, 16, 16)
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  const material = new T.PointsMaterial({
    map,
    transparent: true,
    vertexColors: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    toneMapped: false,
    size: 0.015,
  })
  const dots = new T.Points(g, material)
  dots.frustumCulled = false
  model.scene.add(dots)
  return dots
}

export function clearBeastFX(c) {
  // Death and rescue can bypass a final HUD render.
  const shade = globalThis.document?.getElementById('beastShade')
  if (shade) {
    shade.classList.remove('rush', 'surge')
    shade.style.opacity = ''
    document.getElementById('rage')?.classList.remove('active')
  }
  const fx = c.beastFX
  if (!fx) return
  fx.dots.visible = false
  fx.canvas?.classList.remove('beast-focus')
  for (const [material, original] of fx.hands) Object.assign(material, original)
  fx.hands.clear()
  for (const [mat, original] of fx.palette) mat.emissive.copy(original)
  fx.palette.clear()
  fx.heat = 0
}

export function updateBeastFX(c, view, dt) {
  if (!c.p.beast) return
  const fx = (c.beastFX ??= {
    dots: sparks(c.model),
    canvas: view.renderer?.domElement,
    palette: new Map(),
    hands: new Map(),
    heat: 0,
  })
  const q = state.quality
  if (!fx.hands.size && c.model.mt.skin.map) {
    for (const mat of [c.model.mt.skin, c.model.mt.vein]) {
      fx.hands.set(mat, { map: mat.map, bumpMap: mat.bumpMap, bumpScale: mat.bumpScale })
      Object.assign(mat, veins())
    }
  }
  const detailed = q === 'medium' || q === 'high'
  fx.canvas?.classList.toggle('beast-focus', detailed)
  const surge = Math.max(c.beastPulse / 0.26, smooth(1 - Math.abs(c.beastIntro - 0.53) / 0.28))
  fx.heat += (c.beastIntensity - fx.heat) * (1 - Math.exp(-dt * 9))

  // A little warm reflected light on the existing shared infected palette.
  // This respects occlusion and adds neither a scene light nor an outline pass.
  for (const skin of c.ai.skins.used.values()) {
    for (const mesh of skin.parts) {
      const material = mesh.material
      if (material.emissive && !fx.palette.has(material)) fx.palette.set(material, material.emissive.clone())
    }
  }
  const fill = smooth((0.82 - c.beastIntro) / 0.28) * (0.009 + state.night * 0.014 + fx.heat * 0.006)
  for (const [mat, color] of fx.palette)
    mat.emissive.setRGB(color.r + fill, color.g + fill * 0.48, color.b + fill * 0.25)

  const dots = fx.dots
  dots.visible = !c.model.lockRig.parent && !c.p.hang && !c.p.mantle && !c.p.ladder && !c.p.leap
  if (!dots.visible) return
  const count = density[q] ?? density.medium
  const { position, color } = dots.geometry.attributes
  dots.geometry.setDrawRange(0, count)
  dots.material.opacity = (0.81 + 0.095 * fx.heat + 0.095 * surge) * smooth((0.82 - c.beastIntro) / 0.23)
  dots.material.size = 0.024 + 0.008 * fx.heat + 0.013 * surge
  for (let i = 0; i < count; i++) {
    const arm = c.model.arms[i % 2]
    const p = arm.hand.position
    const t = (c.time * (1.68 + (i % 5) * 0.19) + 0.618 * i) % 1
    const angle = t * 2.4 + 7.71 * i
    const x = p.x + arm.s * (0.004 + 0.105 * Math.cos(angle))
    const y = p.y + 0.217 * t - 0.062 + 0.042 * Math.sin(angle)
    const fade = Math.sin(t * Math.PI) * clamp((Math.abs(x) - 0.041) * 17)
    position.setXYZ(i, x, y, p.z + 0.121 - t * 0.107)
    color.setXYZ(i, 1.35 * fade, fade * (0.24 + 0.2 * surge), fade * 0.071)
  }
  position.needsUpdate = color.needsUpdate = true
}
