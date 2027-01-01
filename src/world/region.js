import * as T from 'three'
import { buildLairs } from '../encounters/sites.js'
import { lairs, towns, police, farms, random } from '../core/config.js'
import { terrain, generate, roads, getTerrainHeight as H, nearRoad } from './terrain.js'
import { details } from './details.js'
import { buildFuelStops, onForecourt } from './fuelStops.js'
import { Builder } from './builder.js'
import { buildTowns, stations } from './buildings.js'
const rng = random(773),
  V = T.Vector3
function streets(b) {
  b.range = 260
  let prev
  const road = roads[0]
  for (let i = 0; i < road.length - 1; i++) {
    const { x, z } = road[i],
      next = road[i + 1],
      theta = Math.atan2(next.x - x, next.z - z)
    const dir = new V(Math.sin(theta), 0, Math.cos(theta)),
      side = new V(-dir.z, 0, dir.x)
    const at = (n, k = 0, h = 0) => {
      const p = new V(x, 0, z).addScaledVector(side, n).addScaledVector(dir, k)
      p.y = H(p.x, p.z) + h
      return p
    }
    if (i % 4 < 2) b.beam(at(0, -0.78, -0.025), at(0, 0.78, -0.025), 0.14, 'plain', 0xd6c29a)
    if (i % 2 === 0)
      for (const s of [-1, 1])
        b.beam(at(s * 4.1, -1.6, -0.017), at(s * 4.1, 1.6, -0.017), 0.095, 'plain', 0xb2aa94)
    const inTown = towns.some((p) => Math.hypot(x - p.x, z - p.z) < 64)
    if (onForecourt(x,z,24)) {
      prev = null
      continue
    }
    if (i % 17 === 0) {
      const p = at(-5.72),
        h = 10 + rng() * 2
      b.box('wood', p.x, p.y - 0.21, p.z, 0.22, h + 0.21, 0.22, 0x594634)
      for (let j = 0; j < 2; j++)
        b.box('wood', p.x, p.y + h - j * 0.65, p.z, 3.1, 0.14, 0.15, 0x63472d, false, theta)
      const tips = [-1.26, 0, 1.26].map((n) => at(-5.72 + n, 0, 0))
      tips.forEach((t, j) => {
        t.y = p.y + h + 0.31
        b.box('plain', t.x, t.y - 0.19, t.z, 0.12, 0.24, 0.12, 0x202126, false)
        if (!prev) return
        let last = prev[j]
        for (let k = 1; k <= 9; k++) {
          const f = k / 9,
            q = prev[j].clone().lerp(t, f)
          q.y -= 5 * f * (1 - f)
          b.beam(last, q, 0.034, 'plain', 0x191f21)
          last = q
        }
      })
      prev = tips
    }
    if (inTown) continue
    if (i % 3 === 0 && H(x, z) > 39) {
      const p = at(5.37)
      b.box('metal', p.x, p.y, p.z, 0.12, 0.92, 0.12)
      b.beam(at(5.37, -2.42, 0.81), at(5.37, 2.42, 0.81), 0.21)
    }
    if (i % 83 === 14) {
      const p = at(3)
      b.range = 64
      b.prop('barrier', p.x, p.y, p.z, 2.6, 0.94, 0.5)
      const t = at(5.41)
      for (let j = 0; j < 3; j++) b.prop('tyre', t.x, t.y + 0.25 * j, t.z, 0.9, 0.25, 0.9)
      b.range = 260
    }
    if (i % 68 === 9) {
      const p = at(-5.33)
      const target = [...towns].sort((a, c) => Math.hypot(a.x - x, a.z - z) - Math.hypot(c.x - x, c.z - z))[0]
      b.box('metal', p.x, p.y, p.z, 0.123, 3.2, 0.123)
      b.sign(target.name.toLocaleUpperCase('tr') + '  ↑', p.x, p.y + 2.94, p.z, 3.3, 0.78, theta + Math.PI)
      b.sign('KARAKOL  ↑', p.x, p.y + 2.07, p.z, 3.3, 0.78, theta + Math.PI, '#1d4076')
    }
  }
  for (const p of towns) {
    for (const dir of [-1, 1])
      for (let j = -44; j <= 40; j += 2) {
        const x = p.x + dir * 5.63,
          z = p.z + j
        b.box('cement', x, H(x, z) - 0.16, z, 2.12, 0.29, 1.991, 0xafa99b)
      }
    if (p !== towns[1]) {
      for (const dz of p === towns[0] ? [-40, -24, -8, 8, 24, 40] : [-24, -8, 8, 24]) {
        for (const s of [-1, 1])
          b.box('road', p.x + s * 20.43, p.h + 0.006, p.z + dz, 31.7, 0.026, 3.86, 0x818181, false)
      }
    } else
      for (const side of [-1, 1])
        for (let i = -22; i < 23; i++)
          b.box(
            'cement',
            p.x + side * 21,
            H(p.x + side * 21, p.z + i * 1.6) - 0.38,
            p.z + i * 1.6,
            3.76,
            0.57,
            1.6,
          )
  }
  b.box('cement', 14, 9.94, 8, 18, 0.17, 28, 0xa69c89)
  for (const x of [9, 19]) for (const z of [-2, 18]) b.box('cement', x, 10.11, z, 5, 0.62, 0.62, 0x82786a)
  for (let i = 0; i < 3; i++)
    b.instance('tube', 'cement', 14, 10.45 + i * 0.44, 8, 6 - i * 2, 0.45, 6 - i * 2, 0xb9ab9b)
  for (let i = 0; i < 3; i++) b.space.box(14, 10.225 + i * 0.44, 8, 6 - i * 2, 0.45, 6 - i * 2)
  for (const x of [-2.94, 1.93]) b.prop('barrier', x, 10, -21, 3, 0.93, 0.51)
}
function tree(b, x, y, z, h) {
  const p = new V(x, y - 0.46, z),
    q = new V(x + 0.61, y + h, z + 0.3)
  const branch = (a, d, l, depth) => {
    const end = a.clone().addScaledVector(d, l)
    b.beam(a, end, 0.035 + l * 0.047, 'plain', 0x382e25)
    if (depth > 0)
      for (let j = 0; j < 2; j++)
        branch(
          end.clone().lerp(a, j * 0.35),
          new V(d.x + rng() - 0.5, rng() * 0.8, d.z + rng() - 0.5).normalize(),
          l * 0.66,
          depth - 1,
        )
  }
  b.beam(p, q, h * 0.048, 'wood', 0x50432d)
  for (let j = 0; j < 5; j++)
    branch(
      p.clone().lerp(q, 0.42 + j * 0.127),
      new V(Math.sin(j * 2.3), 0.5 + rng(), Math.cos(j * 2.3)).normalize(),
      h * (0.37 - j * 0.046),
      2,
    )
}
function wilderness(b) {
  const vegetation = random(8732)
  b.range = 89
  for (let i = 0; i < 3800; i++) {
    const a = vegetation(),
      p = roads[0][Math.floor(a * roads[0].length)]
    const x = p.x + vegetation() * 86 - 43,
      z = p.z + vegetation() * 86 - 43
    if (
      lairs.some((s) => Math.hypot(x - s.x, z - s.z) < 35) ||
      nearRoad(x, z) < 7 || onForecourt(x,z) ||
      [...towns, ...police, ...farms].some(
        (o) =>
          Math.max(Math.abs(o.x - x), Math.abs(o.z - z)) <
          (o.zoneType === 'town' ? 46 : o.zoneType === 'police' ? 21 : 10),
      )
    )
      continue
    const size = 0.25 + vegetation() * 0.79
    for (let j = 0; j < 6; j++) {
      const X = x + vegetation() * 2.42,
        Z = z + vegetation() * 1.87,
        h = size * (0.52 + vegetation() * 0.48)
      b.instance(
        'stone',
        'grass',
        X,
        H(X, Z) + h * 0.08,
        Z,
        h * 0.65,
        h * (0.32 + 0.12 * (j % 3)),
        h * 0.55,
        [0x72724f, 0x767769, 0x757557][j % 3],
        j,
        0,
        j,
      )
    }
  }

  for (let i = 0; i < 3100; i++) {
    const x = (rng() - 0.5) * 1440,
      z = (rng() - 0.5) * 1440,
      y = H(x, z)
    if (
      lairs.some((s) => Math.hypot(x - s.x, z - s.z) < 35) ||
      nearRoad(x, z) < 9 || onForecourt(x,z) ||
      [...towns, ...police, ...farms].some(
        (p) =>
          Math.max(Math.abs(p.x - x), Math.abs(p.z - z)) <
          (p.zoneType === 'town' ? 49 : p.zoneType === 'police' ? 22 : 11),
      )
    )
      continue
    if (i % 6 === 0) {
      b.range = 180
      tree(b, x, y, z, rng() * 5 + 4)
    } else if (i % 7 === 0) {
      b.range = 39
      b.prop('log', x, y, z, 3.76, 0.66, 0.72)
    } else {
      b.range = 310
      const r = (0.48 + rng() * 2.6) * (y > 60 ? 1.76 : 0.69)
      b.instance('stone', 'rock', x, y, z, r, r * 0.89, r * 0.84, 0x988978, rng() * 2, rng(), rng())
      b.space.box(x, y - r * 0.7, z, r * 1.56, r * 1.49, r * 1.48, 'rock')
    }
  }
  b.range = 200
  for (const [x, z, h] of [
    [12, -1, 7],
    [19, 15, 10],
    [-6, -52, 11],
    [-23, -51, 9],
    [7, -63, 8],
    [5.6, 35, 8],
  ])
    tree(b, x, H(x, z), z, h)
  for (const p of farms)
    for (let i = 0; i < 13; i++)
      if (i % 6 !== 0) b.box('rock', p.x - 7 + i * 1.18, p.h, p.z + 9, 1.18, 0.34 + rng(), 0.42, 0x978b75)
}
function skyline(b) {
  b.range = 650
  for (const [x, z] of [
    [31, -66],
    [-41, -87],
    [384, -362],
    [-319, -441],
    [462, -228],
  ]) {
    const y = H(x, z)
    for (const i of [-1, 1])
      for (const j of [-1, 1]) {
        b.box('metal', x + 2 * i, y, z + 2 * j, 0.25, 15, 0.25, 0x635448)
        for (let k = 0; k < 3; k++) {
          b.beam(new V(x + i * 2, y + k * 5, z + j * 2), new V(x - i * 2, y + k * 5 + 5, z + j * 2), 0.12)
          b.beam(new V(x + i * 2, y + k * 5, z + j * 2), new V(x + i * 2, y + k * 5 + 5, z - j * 2), 0.12)
        }
      }
    b.instance('tube', 'metal', x, y + 17, z, 7.12, 5.61, 7.12, 0xb46340)
    for (const h of [14.24, 16.9, 19.78]) b.instance('tube', 'metal', x, y + h, z, 7.43, 0.26, 7.43, 0x574539)
    b.space.box(x, y + 14.1, z, 6.55, 5.82, 6.55, 'metal')
  }
  for (const [x, z] of [
    [-57, -118],
    [88, -205],
    [-402, -420],
    [419, -345],
  ]) {
    const y = H(x, z)
    for (let j = 0; j < 12; j++) {
      const r = 2.07 - j * 0.145
      for (let s of [-1, 1]) {
        b.beam(new V(x + s * r, y + j * 4, z), new V(x - s * (r - 0.145), y + j * 4 + 4, z), 0.087)
        b.beam(new V(x + s * r, y + j * 4, z), new V(x + s * (r - 0.145), y + j * 4 + 4, z), 0.15)
        b.beam(new V(x, y + j * 4, z + s * r), new V(x, y + j * 4 + 4, z - s * (r - 0.145)), 0.11)
      }
      b.box('metal', x, y + j * 4, z, r * 2, 0.16, 0.19, 0xb5a891, false)
    }
    b.box('glow', x, y + 48, z, 0.37, 0.52, 0.37, 0xff4509, false)
  }
}
export function region(scene) {
  generate()
  const b = new Builder(scene)
  b.lod = terrain(scene)
  b.buildings = buildTowns(b)
  stations(b)
  streets(b)
  wilderness(b)
  skyline(b)
  details(b)
  buildLairs(b)
  buildFuelStops(b)
  b.finish()
  return b
}
