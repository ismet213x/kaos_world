import { mark } from './rooms.js'
import * as T from 'three'
import { random, towns, police } from '../core/config.js'
import { getTerrainHeight as H } from './terrain.js'
const V = T.Vector3,
  rng = random(21527)
function wreck(b, x, z, paint) {
  const y = H(x, z)
  mark(b, 'contact', x, y + 0.069, z, 3.42, 6.1)
  for (const side of [-1, 1]) mark(b, 'contact', x, y + 0.071, z + side * 1.41, 3.3, 1.46)
  const box = (dx, h, dz, w, l, d, tint, m = 'metal') => b.box(m, x + dx, y + h, z + dz, w, l, d, tint, false)
  box(0, 0.32, 0, 1.91, 0.57, 4.25, paint)
  box(0, 0.88, -0.15, 1.67, 0.77, 2.37, 0x182021, 'plain')
  box(0, 1.64, -0.15, 1.79, 0.089, 2.45, paint)
  box(0, 0.29, 2.13, 2, 0.19, 0.16, 0x92918a)
  box(0, 0.61, 2.14, 0.76, 0.2, 0.04, 0x171a19, 'plain')
  for (const s of [-1, 1]) {
    for (const r of [-1, 1]) {
      box(0.83 * s, 0.83, -0.15 + 1.14 * r, 0.095, 0.84, 0.096, paint)
      b.instance(
        'tube',
        'plain',
        x + s * 0.92,
        y + 0.34,
        z + r * 1.41,
        0.69,
        0.24,
        0.69,
        0x191c1c,
        0,
        0,
        Math.PI / 2,
      )
      b.instance(
        'tube',
        'metal',
        x + s * 1.061,
        y + 0.34,
        z + r * 1.41,
        0.36,
        0.04,
        0.36,
        0x8c837c,
        0,
        0,
        Math.PI / 2,
      )
    }
    box(0.83 * s, 0.88, 0.18, 0.092, 0.76, 0.12, paint)
    box(0.71 * s, 0.61, 2.14, 0.36, 0.19, 0.04, 0xc93b1c, 'plain')
  }
  b.space.box(x, y, z, 1.99, 0.89, 4.27, 'metal')
  b.space.box(x, y + 0.89, z, 1.8, 0.84, 2.44, 'metal')
}
function flags(b, x, z, y) {
  const pt = (f) => new V(x - 7 + f * 14, y - 7 * f * (1 - f), z + f * 4)
  const triangles = [],
    colors = []
  for (let i = 0; i < 26; i++) {
    const a = pt(i / 26),
      c = pt((i + 1) / 26)
    b.beam(a, c, 0.029, 'plain', 0x36291d)
    if (i % 7 === 0 || i === 15) continue
    const mid = a.clone().lerp(c, 0.46)
    mid.y -= 0.49 + rng() * 0.86
    mid.z -= 0.22 + rng() * 0.42
    triangles.push(...a.toArray(), ...c.toArray(), ...mid.toArray())
    const col = new T.Color([0xea9327, 0x92341c, 0xd3ae79, 0x953a19][i % 4])
    for (let j = 0; j < 3; j++) colors.push(...col.toArray())
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(triangles, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  const mesh = new T.Mesh(geo, new T.MeshBasicMaterial({ side: T.DoubleSide, vertexColors: true }))
  b.scene.add(mesh)
  b.levels.push([mesh, x, z, 150])
}
function hotel(b) {
  const top = 23.82
  b.box('metal', 7.6, top, -12.2, 0.14, 1.7, 0.13)
  for (let j = 0; j < 2; j++) b.box('metal', 6.7, top - 5.5 + j * 5, -11.33, 2.81, 0.12, 0.18)
  b.box('metal', 5.79, top - 6.8, -11.31, 1.63, 7.6, 0.48, 0x442e29)
  for (let i = 0; i < 4; i++)
    b.sign('OTEL'[i], 5.79, top - 0.34 - i * 1.78, -11.03, 1.49, 1.8, 0, '#9e2c16', '#ffd594')
  for (const s of [-1, 1])
    for (let i = 0; i < 32; i++)
      if (i % 7)
        b.box(
          'glow',
          5.79 + s * 0.8,
          top - 6.65 + 0.23 * i,
          -11.04,
          0.043,
          0.054,
          0.056,
          i % 5 === 0 ? 0xc47715 : 0xffc351,
          false,
        )
  for (let i = 0; i < 3; i++) {
    const y = 13.62 + i * 3.4
    for (let j = 0; j <= 12; j++)
      b.box('metal', 10.46 + j * 0.42, y, -8.29, 0.037, 0.88, 0.05, 0x6f6257, false)
    b.box('metal', 13, y + 0.84, -8.29, 5.19, 0.076, 0.09, 0x493421)
  }
  // Elevated water tank on steel bracing
  for (const s of [-1, 1])
    for (const t of [-1, 1]) {
      b.box('metal', 13 + s * 1.4, top, -17 + t * 1.4, 0.13, 2.56, 0.13, 0x675546)
      b.beam(new V(13 + s * 1.4, top, -17 + t * 1.4), new V(13 - s * 1.4, top + 2.56, -17 + t * 1.4), 0.074)
    }
  b.instance('tube', 'metal', 13, top + 4.11, -17, 4.6, 3.2, 4.6, 0xb15435)
  b.space.box(13, top + 2.51, -17, 4.2, 3.2, 4.2)
  for (let i = 0; i < 4; i++) b.instance('tube', 'metal', 13, top + 2.6 + i, -17, 4.77, 0.11, 4.77, 0x685648)
  b.instance('tube', 'metal', 13, top + 5.76, -17, 4.78, 0.17, 4.78, 0x443d36)
}
export function details(b) {
  b.range = 105
  hotel(b)
  for (const [x, z] of [
    [-18, -24],
    [7, 7],
    [15, 12],
    [-5, -43],
    [27, 15],
    [6, -30],
  ]) {
    const y = H(x, z)
    for (let j = 0; j < 22; j++) {
      const dx = rng() * 2 - 1,
        dz = rng() * 2 - 1
      b.beam(
        new V(x + dx, y, z + dz),
        new V(x + dx * 1.38, y + 0.19 + 0.54 * rng(), z + dz * 1.4),
        0.048,
        'plain',
        0x746033,
      )
    }
  }
  flags(b, 0, -15.8, 19.4)
  flags(b, 0, -35, 15)
  for (const p of towns) {
    wreck(b, p.x - 2.8, p.z - 11, 0x628084)
    wreck(b, p.x + 2.94, p.z + 9, 0x9f4f35)
    wreck(b, p.x + 3, p.z - 34, 0x847969)
    for (let s of [-1, 1])
      for (let j = 0; j < 4; j++) {
        const x = p.x + 5.03 * s,
          z = p.z + j * 21 - 35,
          y = H(x, z)
        b.box('metal', x, y, z, 0.114, 6.7, 0.114, 0x604f44)
        b.beam(new V(x, y + 6.68, z), new V(x - s * 1.46, y + 7.03, z), 0.09)
        b.box('metal', x - 1.62 * s, y + 6.91, z, 0.92, 0.15, 0.32, 0x4c4b46, false)
        if (j % 3 === 0) b.lamps.push({ x: x - 1.62 * s, y: y + 6.66, z, power: 30 })
        b.box(
          j % 3 === 0 ? 'bulb' : 'plain',
          x - 1.62 * s,
          y + 6.86,
          z,
          0.72,
          0.06,
          0.27,
          j % 3 === 0 ? 0xffb95c : 0x575c54,
          false,
        )
      }
    for (let j = 0; j < 110; j++) {
      const x = p.x + (rng() < 0.5 ? -1 : 1) * (3.7 + rng() * 0.97),
        z = p.z - 43 + rng() * 78
      b.box(
        'wood',
        x,
        H(x, z) + 0.02,
        z,
        0.095 + rng() * 0.12,
        0.044,
        rng() * 0.76 + 0.12,
        0x837669,
        false,
        rng() * 3,
      )
    }
  }
  for (const p of police) {
    b.box('metal', p.x - 13, p.h, p.z + 13, 0.12, 9, 0.12)
    b.sign('KARAKOL', p.x - 11.66, p.h + 8.1, p.z + 13, 2.54, 1.38, 0, '#183e69')
    for (let s of [-1, 1])
      for (let j = 0; j < 4; j++)
        for (let i = 0; i < 2; i++)
          b.box(
            'wall',
            p.x + s * (8 + j * 0.94 + i * 0.13),
            p.h + 0.07 + i * 0.31,
            p.z + 16.5,
            0.92,
            0.31,
            0.59,
            0x918162,
          )
  }
  for (const a of b.buildings) {
    const { x, y, z, top } = a
    for (let j = 0; j < 6; j++)
      b.box('plain', x + 4.6, top + 0.12 + 0.13 * j, z - 2.5, 1.16, 0.069, 0.035, 0x2b302c, false)
    if (rng() < 0.5) {
      b.box('metal', x + 4.3, top, z + 2, 0.09, 1.36, 0.09)
      b.instance('tube', 'cement', x + 4.3, top + 1.43, z + 2, 1.25, 0.089, 1.25, 0xb1aea8, 0.55, 1.03)
    }
    for (const s of [-1, 1]) {
      for (let j = 0; j < 8; j++) {
        const w = 0.13 + rng() * 0.53,
          h = 0.5 + rng() * (top - y) * 0.61
        b.box('wall', x + s * 5.4 - s * j * 0.24, top - h, z + 6.026, w, h, 0.016, 0x575643, false)
      }
    }
  }
}
