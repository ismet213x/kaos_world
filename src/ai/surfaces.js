import * as T from 'three'
import { random, clamp, mix } from '../core/config.js'

// One atlas per kind of tissue / textile, tinted by instance. UV seam runs down the back.
const cache = new Map()
const sq = (x) => x * x
const fade = (t) => t * t * (3 - 2 * t)
function noiseField(rng) {
  const samples = Float32Array.from({ length: 65536 }, () => rng() - 0.5)
  function get(x, y) {
    return samples[(x & 255) + ((y & 255) << 8)]
  }
  return (x, y) => {
    const i = Math.floor(x),
      j = Math.floor(y),
      f = fade(x - i)
    return mix(mix(get(i, j), get(i + 1, j), f), mix(get(i, j + 1), get(i + 1, j + 1), f), fade(y - j))
  }
}
function layer(n) {
  const c = document.createElement('canvas')
  c.width = c.height = n
  return c.getContext('2d')
}
function texture(g, srgb = false) {
  const map = new T.CanvasTexture(g.canvas)
  if (srgb) map.colorSpace = T.SRGBColorSpace
  map.wrapS = T.RepeatWrapping
  return map
}
export function surface(kind) {
  if (typeof document === 'undefined') return {}
  if (cache.has(kind)) return cache.get(kind)
  const face = kind === 'face',
    sac = kind === 'bile',
    pool = kind === 'pool' || kind === 'acid',
    cloth = kind === 'shirt' || kind === 'denim' || kind === 'hem' || kind === 'cuff',
    leather = kind === 'hide',
    hand = kind === 'hand',
    vapor = kind === 'mist' || kind === 'shadow'
  const n = face ? 512 : 256,
    rng = random(624133 + kind.charCodeAt(0) * 46 + kind.length),
    noise = noiseField(rng)
  const g = layer(n),
    r = layer(n),
    b = layer(n),
    e = sac ? layer(n) : null
  const al = g.createImageData(n, n),
    rough = r.createImageData(n, n),
    bump = b.createImageData(n, n)
  for (let y = 0, k = 0; y < n; y++)
    for (let x = 0; x < n; x++, k += 4) {
      const u = x / n,
        v = 1 - y / n,
        a = (u - 0.5) * 6.283185,
        ax = Math.abs(a)
      const grain = rng() - 0.5,
        mid = noise(u * 37, v * 24),
        fine = noise(u * 91, v * 79)
      const cloud = noise(u * 9 + mid * 0.45, v * 7 + fine * 0.22) + mid * 0.52 + fine * 0.21
      let l = 225 + cloud * 39 + grain * 14,
        red = 0,
        blue = 0,
        alpha = 1,
        h = 127 + mid * 28 + fine * 25 + grain * 24,
        gloss = 0.06
      if (pool || vapor) {
        const dx = u * 2 - 1,
          dy = v * 2 - 1,
          t = Math.atan2(dy, dx),
          rad = Math.hypot(dx, dy)
        const d = rad + 0.07 * Math.sin(7 * t + 1.1) + 0.038 * Math.sin(t * 17) + cloud * 0.19 + fine * 0.037
        alpha = vapor
          ? clamp(1 - rad) ** 2 * (kind === 'mist' ? 1 + cloud : 1)
          : fade(clamp((0.699 - d) * 23)) * clamp((1 - rad) * 8)
        if (!vapor && d > 0.71 && rad < 0.94)
          alpha = clamp((mid + fine * 0.46 - 0.4) * 11) * clamp((0.94 - rad) * 7)
        l = vapor ? 255 : 208 + cloud * 69 + mid * 27 - 117 * fade(clamp((d - 0.48) * 4))
        gloss = pool ? 0.62 - 0.39 * fade(clamp((d - 0.45) * 5)) : 0
      } else if (cloth || leather) {
        const weft = leather ? fine * 12 : Math.cos(x * 2.86) * Math.sin(y * 2.94) * 10
        const seam = Math.exp(-sq((ax - 1.57 + 0.046 * cloud) / 0.031))
        const fold = Math.pow(Math.max(0, Math.sin(37 * v + 3 * Math.sin(2 * a) + 0.8 * cloud)), 8)
        l += weft - fold * 36 + cloud * 24 - 65 * clamp((0.38 - v + cloud * 0.17) * 2)
        h += weft * 2 - fold * 27 + seam * 55
        l -= seam * 51
        if (kind === 'cuff') l -= 36 * clamp((0.12 - v) * 14)
        if (kind === 'hem') l -= 31 * clamp((v - 0.52) * 6)
        gloss = leather ? 0.23 : 0.045
      } else if (kind === 'hair') {
        const strand = Math.sin(x * 3 + v * 17 + mid * 3)
        h += strand * 41
        l += strand * 26 + mid * 79 + grain * 49
        alpha = fade(clamp((v + 0.23 * cloud - 0.06) * 7))
      } else if (sac) {
        l = 119 + cloud * 77 + mid * 36 + grain * 21 + v * 38
        red = -8 + cloud * 32 + 39 * (1 - v) + 27 * ax
        blue = -54 - cloud * 41 + 19 * ax
        l -= 31 * clamp(ax - 0.45) + 24 * clamp((v - 0.73) * 5)
        gloss = 0.56 + cloud * 0.1
        h += cloud * 85
      } else {
        const bruise = clamp((0.1 - cloud) * 1.6)
        red = 8 + bruise * 11
        blue = -5 + bruise * 19
        gloss = 0.17
        if (face) {
          const orbital = Math.exp(-sq((ax - 0.44) / 0.354) - sq((v - 0.451 - 0.024 * ax) / 0.058))
          const socket = Math.exp(-sq((ax - 0.414) / 0.318) - sq((v - 0.498 - 0.02 * (ax - 0.414)) / 0.09))
          const cheek = Math.exp(-sq((ax - 0.77) / 0.32) - sq((v - 0.29) / 0.126))
          const lip = Math.exp(-sq(a / 0.57) - sq((v - 0.118 - cloud * 0.018) / 0.071))
          const nostril = Math.exp(-sq((ax - 0.149) / 0.056) - sq((v - 0.314) / 0.022))
          const line = Math.exp(
            -sq((ax - 0.285 - (0.32 - v) * 1.16 - cloud * 0.027) / 0.051) - sq((v - 0.244) / 0.088),
          )
          l -= socket * 214 + orbital * 44 + cheek * 91 + lip * 216 + nostril * 186 + line * 63
          l -= Math.exp(-sq(a / 0.57) - sq((v - 0.135) / 0.108)) * 58
          l += cloud * 32 + fine * 35 + grain * 19
          l -= Math.exp(-sq((v - 0.298 - 0.17 * ax) / 0.016) - sq((ax - 0.136) / 0.1)) * 64
          red += socket * 22 + lip * 44
          blue += socket * 11
          l -= clamp((v - 0.73 + cloud * 0.1) * 6) * 37
          gloss += lip * 0.41
        }
        if (kind === 'jaw') {
          const stain = clamp((0.38 + v + cloud * 0.67) * 1.17) * Math.exp(-sq(ax / 1.13))
          l -= stain * 119
          red += stain * 33
          gloss += stain * 0.24
        }
        if (hand) {
          const crease =
            Math.exp(-sq((v - 0.32 - 0.021 * cloud) / 0.019)) +
            0.7 * Math.exp(-sq((v - 0.375 - 0.03 * cloud) / 0.009))
          const palm = Math.exp(-sq((u - .18) / .24))
          const fold = palm * (
            Math.exp(-sq((v - .103 - .064 * Math.cos(8*u) + cloud*.012)/.009)) +
            .74 * Math.exp(-sq((v - .21 + .24 * (u-.16) + cloud*.016)/.006))
          )
          l -= crease * 36 + fold * 32 + 13 * (1 - v)
          h -= crease * 32 + fold * 36
        }
      }
      const m = (1 - gloss + cloud * 0.066 + fine * 0.026) * 255
      al.data[k] = l + red
      al.data[k + 1] = l
      al.data[k + 2] = l + blue
      al.data[k + 3] = 255 * alpha
      for (let j = 0; j < 3; j++) {
        rough.data[k + j] = m
        bump.data[k + j] = h
      }
      rough.data[k + 3] = bump.data[k + 3] = 255
    }
  g.putImageData(al, 0, 0)
  r.putImageData(rough, 0, 0)
  b.putImageData(bump, 0, 0)
  function stroke(ctx, path, color, width) {
    ctx.strokeStyle = color
    ctx.lineCap = 'round'
    ctx.lineWidth = width * n
    ctx.stroke(path)
  }
  function vein(x, y, dx, dy, w, depth) {
    const path = new Path2D()
    path.moveTo(x * n, y * n)
    for (let j = 1; j <= 10; j++) {
      x += dx * 0.1 + (rng() - 0.5) * 0.016
      y += dy * 0.1 + (rng() - 0.5) * 0.016
      path.lineTo(x * n, y * n)
      if (depth && j === 5) vein(x, y, dx * 0.48 + (rng() - 0.5) * 0.23, dy * 0.47, w * 0.52, depth - 1)
    }
    stroke(g, path, sac ? '#273011bb' : '#573e4d51', w * 2)
    stroke(g, path, sac ? '#708639cd' : '#412f3580', w * 0.54)
    if (e) {
      stroke(e, path, '#96ba3573', w * 3)
      stroke(e, path, '#abb752cc', w)
    }
    stroke(b, path, '#eee9', w * 0.83)
  }
  if (e) {
    e.fillStyle = '#20320b'
    e.fillRect(0, 0, n, n)
  }
  if (sac || face || kind === 'skin')
    for (let j = 0; j < (sac ? 24 : 14); j++) {
      const s = j % 2 ? 1 : -1
      vein(
        sac ? rng() : 0.5 + s * (0.1 + rng() * 0.18),
        rng() * 0.73,
        (sac ? 0.21 : -s * 0.094) * rng(),
        0.14 + rng() * 0.34,
        sac ? 0.007 : 0.002,
        2,
      )
    }
  // Feathered stains and interrupted, gravity-drawn runnels, never circular stamps.
  function stain(u, y, width, length, count) {
    for (let i = 0; i < count; i++) {
      let x = u + (rng() + rng() - 1) * width,
        py = y + rng() * 0.042
      const drop = length * (0.12 + rng() ** 2),
        w = 0.001 + rng() ** 3 * 0.018,
        path = new Path2D()
      path.moveTo(x * n, py * n)
      for (let j = 0; j < 9; j++) {
        x += (rng() - 0.52) * 0.008
        py += drop * 0.11
        path.lineTo(x * n, py * n)
      }
      stroke(g, path, '#49202322', w * 2.7)
      stroke(g, path, i % 3 ? '#611b1d51' : '#34151b91', w)
      stroke(r, path, '#8e8e8e76', w * 0.53)
    }
  }
  if (face) {
    stain(0.49, 0.798, 0.093, 0.25, 74)
    stain(0.557, 0.502, 0.026, 0.152, 11)
    stain(0.436, 0.524, 0.037, 0.26, 14)
    stain(0.414, 0.767, 0.029, 0.168, 22)
  }
  if (kind === 'jaw') stain(0.52, 0, 0.13, 0.93, 48)
  if (kind === 'shirt') {
    stain(0.505, 0.015, 0.147, 0.51, 54)
    stain(0.299, 0.59, 0.042, 0.38, 16)
    stain(0.64, 0.51, 0.054, 0.26, 22)
  }
  if (kind === 'skin') {
    stain(0.53, 0.042, 0.185, 0.41, 34)
    stain(0.42, 0.798, 0.21, 0.32, 27)
  }
  if (kind === 'hem') {
    stain(0.54, 0, 0.085, 0.34, 38)
    stain(0.27, 0.68, 0.075, 0.29, 16)
  }
  if (kind === 'cuff') {
    stain(0.44, 0.72, 0.178, 0.26, 37)
    stain(0.77, 0.62, 0.061, 0.26, 16)
  }
  if (kind === 'denim') stain(0.57, 0.51, 0.1, 0.35, 13)
  const maps = { map: texture(g, true) }
  if (!vapor)
    Object.assign(maps, {
      roughnessMap: texture(r),
      bumpMap: texture(b),
      bumpScale: pool ? 0.002 : face || hand ? 0.00027 : sac ? 0.002 : 0.00065,
    })
  if (e) maps.emissiveMap = texture(e, true)
  cache.set(kind, maps)
  return maps
}
const fabrics = {
  cuff: 'cuff',
  farChest: 'shirt',
  farLimb: 'denim',
  skull: 'face',
  farHead: 'face',
  neck: 'skin',
  muscle: 'skin',
  forearm: 'skin',
  palm: 'skin',
  claw: 'skin',
  mandible: 'jaw',
  chest: 'shirt',
  waist: 'hem',
  coat: 'shirt',
  sleeve: 'cuff',
  shin: 'denim',
  trouser: 'denim',
  boot: 'hide',
  hair: 'hair',
  sac: 'bile',
  glob: 'bile',
  spot: 'pool',
  acidSpot: 'acid',
}
export function material(key) {
  if (key === 'shade' || key === 'vapor')
    return new T.MeshBasicMaterial({
      ...surface(key === 'shade' ? 'shadow' : 'mist'),
      transparent: true,
      opacity: key === 'shade' ? 0.77 : 0.33,
      depthWrite: false,
    })
  if (key === 'eye' || key === 'flash' || key === 'core')
    return new T.MeshBasicMaterial({
      toneMapped: false,
      ...(key === 'core'
        ? { transparent: true, opacity: 0.59, depthWrite: false, blending: T.AdditiveBlending }
        : {}),
    })
  // A distant torso is just a few pixels wide. Keep the same albedo and
  // instanced tint while skipping sub-pixel normal, roughness and IBL samples.
  if (key === 'farHead' || key === 'farChest' || key === 'farLimb')
    return new T.MeshLambertMaterial({ map: surface(fabrics[key]).map || null })
  const name = fabrics[key],
    m = new T.MeshStandardMaterial({ roughness: 0.96, ...(name ? surface(name) : {}) })
  if (key === 'hair') m.alphaTest = 0.53
  if (key === 'muscleCut' || key === 'wet' || key === 'drop' || key === 'iris') m.roughness = 0.34
  if (name === 'pool' || name === 'acid')
    Object.assign(m, {
      transparent: true,
      depthWrite: false,
      alphaTest: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  if (name === 'bile') {
    m.emissive.set(0x728725)
    m.emissiveIntensity = key === 'glob' ? 0.69 : 1
    if (key === 'sac') {
      m.transparent = true
      m.opacity = 0.956
      m.onBeforeCompile = (s) => {
        s.fragmentShader = s.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\n totalEmissiveRadiance *= max(0., vColor.g-.46)*2.;',
        )
      }
    }
  }
  return m
}
