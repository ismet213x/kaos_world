import * as T from 'three'
import { random } from '../core/config.js'
import { materials } from '../core/assets.js'

export function decal(kind) {
  const c = document.createElement('canvas')
  c.width = c.height = 192
  const g = c.getContext('2d'),
    rng = random(23)
  if (kind === 'contact') {
    const gradient = g.createRadialGradient(96, 96, 16, 96, 96, 96)
    gradient.addColorStop(0, '#100b08a5')
    gradient.addColorStop(0.62, '#140c0968')
    gradient.addColorStop(1, '#100b0800')
    g.fillStyle = gradient
    g.fillRect(0, 0, 192, 192)
    return new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), transparent: true, depthWrite: false })
  }
  const paper = kind === 'paper',
    peel = kind === 'peel',
    boot = kind === 'boot',
    ring = kind === 'ring'
  for (let i = 0; i < (paper ? 9 : 220); i++) {
    const a = rng() * 6.283,
      r = ring ? 55 + 12 * rng() : rng() * 65
    g.save()
    if (boot) {
      const j = i % 6
      g.translate(80 + (j % 2) * 34 + rng() * 11, j * 31 + 7 + rng() * 22)
      g.rotate(-0.34 + 0.44 * (j % 2))
    } else {
      g.translate(96 + Math.cos(a) * r, 96 + Math.sin(a) * r)
      g.rotate(a)
    }
    g.fillStyle = paper
      ? ['#baae94', '#aa9d88', '#c8bfa6'][i % 3]
      : peel
        ? '#5549392f'
        : boot
          ? '#21170823'
          : '#301c0e18'
    if (paper) {
      g.beginPath()
      g.moveTo(-9, -16)
      g.lineTo(10, -16)
      g.lineTo(9, 10)
      g.lineTo(4, 15)
      g.lineTo(-10, 15)
      g.fill()
      g.fillStyle = '#52483e88'
      for (let j = -9; j <= 6; j += 2) g.fillRect(-6, j, 5 + 8 * rng(), 0.8)
    } else if (boot) g.fillRect(-2, 0, 6, 1.8)
    else if (peel) g.fillRect(0, 0, 5 * rng() + 1, 21 * rng())
    else {
      g.beginPath()
      g.ellipse(0, 0, 3 + rng() * 11, 4 + 18 * rng(), 0, 0, Math.PI * 2)
      g.fill()
    }
    g.restore()
  }
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  return new T.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  })
}
export function mark(b, kind, x, y, z, w, d, rx = -Math.PI / 2, ry = 0) {
  if (typeof document === 'undefined') return
  materials[kind] ??= decal(kind)
  const old = b.range
  b.range = kind === 'contact' ? 25 : 16
  b.instance('plane', kind, x, y, z, w, d, 1, 0xffffff, ry, rx)
  b.range = old
}
export function fixture(b, x, y, z, on) {
  b.box('metal', x, y - 0.29, z, 0.025, 0.29, 0.025, 0x443e33, false)
  b.instance('tube', 'metal', x, y - 0.325, z, 0.36, 0.081, 0.36, 0x51483d)
  b.instance('tube', on ? 'bulb' : 'plain', x, y - 0.412, z, 0.115, 0.105, 0.115, 0xffd197)
  if (on) b.lamps.push({ x, y: y - 0.57, z, power: 12, interior: true })
}
export function decorate(b, x, y, z, kind, i) {
  const range = b.range
  b.range = 22
  const police = kind === 'police',
    industrial = kind === 'workshop',
    shop = kind === 'market',
    home = kind === 'living' || kind === 'bedroom'
  const ceiling = police ? 4.49 : industrial ? 6.59 : 3.19
  const trim = (X, Y, Z, w, h, d, c, m = 'plain') => b.box(m, x + X, y + Y, z + Z, w, h, d, c, false)
  fixture(b, x - (home ? 3.22 : 0.8), y + ceiling, z + (police ? 6.52 : 1.12), true)
  if (home) fixture(b, x + 2.18, y + ceiling, z - 2.66, true)
  mark(b, 'ring', x - 1.15, y + ceiling - 0.007, z + 3.17, 2.3, 1.65, Math.PI / 2)
  mark(b, 'boot', x + 0.11, y + 0.005, z + (police ? 8.3 : 4.52), 1.72, 2.38)
  if (police) {
    trim(0.2, 2.85, 5.3, 5.32, 0.095, 0.092, 0x625e55, 'metal')
    for (const s of [-1, 1]) {
      trim(s * 4.24, 0.52, 9, 3, 0.52, 0.085, 0x63554a, 'wood')
      trim(s * 10.05, 0.004, 10.68, 7.12, 0.18, 0.064, 0x4f4f46)
      trim(s * 10.5, 1.7, 10.67, 1.56, 0.76, 0.075, 0x805944, 'wood')
      for (let k = 0; k < 4; k++)
        trim(s * 10.5 - 0.52 + k * 0.32, 1.87 + (k % 2) * 0.12, 10.625, 0.23, 0.35, 0.019, 0xd2c2a7)
    }
    mark(b, 'oil', x + 1, y + 0.004, z - 8, 3, 2.4)
    b.range = range
    return
  }
  for (const s of [-1, 1]) {
    trim(s * 5.73, 0.003, 0, 0.044, 0.139, 11.5, 0x463d32, 'wood')
    for (const q of [-1, 1]) {
      trim(s * 3.25, 0.003, q * 5.73, 4.95, 0.139, 0.042, 0x493e30, 'wood')
      mark(b, 'peel', x + s * 5.749, y + 0.68, z + q * 4.55, 1.38, 0.75, 0, (-s * Math.PI) / 2)
    }
  }
  if (industrial) {
    mark(b, 'oil', x - 3.25, y + 0.012, z + 2.35, 3, 2.2)
  } else if (shop) {
    mark(b, 'paper', x + 0.31, y + 0.006, z + 1.82, 2.5, 1.6)
  } else {
    // Small landscape print on the solid pier, away from the two side windows.
    const pictureZ = kind === 'living' ? 0.53 : home ? 1.04 : -1.04
    trim(-5.718, 1.52, pictureZ, 0.064, 1.05, 1.07, 0x563826, 'wood')
    trim(-5.681, 1.595, pictureZ, 0.016, 0.89, 0.96, 0xa49d82)
    trim(-5.67, 1.632, pictureZ, 0.014, 0.38, 0.93, 0x646e65)
    for (let j = 0; j < 12; j++) {
      const height = 0.14 + 0.145 * Math.sin(0.43 * j) + 0.079 * Math.sin(j)
      trim(-5.659, 1.64, pictureZ - 0.418 + 0.076 * j, 0.008, Math.max(0.04, height), 0.09, 0x434e47)
    }
    b.instance(
      'tube',
      'plain',
      x - 5.65,
      y + 2.246,
      z + pictureZ + 0.284,
      0.146,
      0.01,
      0.146,
      0xcc9457,
      0,
      0,
      Math.PI / 2,
    )
  }
  b.range = range
}
