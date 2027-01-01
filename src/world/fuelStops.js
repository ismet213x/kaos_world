import * as T from 'three'
import { fuelStops } from '../core/config.js'
export const onForecourt = (x, z, r = 19) =>
  fuelStops.some((p) => Math.max(Math.abs(x - p.x), Math.abs(z - p.z)) < r)
export function buildFuelStops(b) {
  const old = b.range
  for (const p of fuelStops) {
    const s = p.side,
      red = s === 1 ? 0xc33424 : 0x10645f,
      ink = s === 1 ? '#992516' : '#075349'
    const cream = 0xf2e8d3,
      black = 0x292d31,
      gold = 0xffb63c
    const X = (x) => p.x + s * x,
      Z = (z) => p.z + s * z,
      Y = (y) => p.h + 0.055 + y
    const box = (x, y, z, w, h, d, c, solid = true, m = 'plain') =>
      b.box(m, X(x), Y(y), Z(z), w, h, d, c, solid)
    const sign = (t, x, y, z, w, h, bg = ink, fg = '#fff1cf', side = -s) =>
      b.sign(t, X(x), Y(y), Z(z), w, h, side === 1 ? 0 : Math.PI, bg, fg)
    b.range = 180
    box(0, -0.21, 0, 31, 0.21, 29, 0xc7bfaf, true, 'road')
    // Keep a straight drive-through lane on either side of the islands.
    for (const x of [-6, 6]) {
      box(x, 0, -4, 1.3, 0.15, 5, 0xb1ada0, true, 'cement')
      box(x, 0.15, -4, 0.42, 4, 0.5, cream)
      box(x, 0.15, -4, 0.45, 1, 0.54, red, false)
    }
    box(0, 4.05, -4, 21, 0.54, 9, cream)
    box(0, 4.22, -4, 21.1, 0.29, 9.1, red, false)
    box(0, 4.12, -4, 21.08, 0.07, 9.08, gold, false)
    sign(p.name.toLocaleUpperCase('tr-TR'), 0, 4.41, -8.61, 6, 0.86)
    for (const x of [-9, -3, 3, 9]) {
      box(x, 4, -4, 2.5, 0.05, 0.33, cream, false)
      for (const z of [-8, 0]) box(x, 0.006, z, 0.11, 0.008, 2.5, 0xc9b891, false)
    }
    box(13, 0, -11, 0.42, 6, 0.43, black)
    for (const a of [s, -s]) {
      sign('PETROL', 13, 5.65, -11 + 0.05 * a * s, 3.4, 1.12, ink, '#fff1cf', a)
      sign('95  •  DİZEL', 13, 4.55, -11 + 0.05 * a * s, 3.2, 0.94, '#222527', '#ffbf41', a)
    }
    // Open shop front with raised window sills and a central entrance.
    box(0, 0, 8, 15, 0.12, 9, cream, true, 'cement')
    box(0, 0.12, 12.4, 15, 3.42, 0.2, cream, true, 'wall')
    for (const a of [-1, 1]) {
      box(a * 7.4, 0.12, 7.9, 0.2, 3.42, 8.8, cream, true, 'wall')
      box(a * 4.25, 0.12, 3.6, 6.1, 0.89, 0.2, red)
      for (const x of [1.21, 4.3, 7.31]) box(a * x, 0.12, 3.6, 0.14, 3.42, 0.23, black)
      box(a * 4.25, 2.88, 3.6, 6.2, 0.66, 0.2, cream)
    }
    box(0, 3.43, 8, 15.7, 0.27, 10, 0x958d80, true, 'cement')
    box(0, 3.12, 3.15, 15.7, 0.51, 0.31, red, false)
    sign('YOL MARKET', 0, 3.31, 2.91, 5.8, 0.82)
    b.range = 70
    for (const x of [-6, 6])
      for (const a of [-1, 1]) {
        const z = -4 + a * 1.56
        box(x, 0.15, z, 0.87, 1.06, 0.58, red)
        box(x, 1.21, z, 0.97, 0.71, 0.62, cream)
        box(x, 1.92, z, 1, 0.1, 0.66, black)
        for (const d of [-1, 1]) {
          sign(a === 1 ? 'DİZEL' : '95', x, 1.62, z + d * 0.354, 0.74, 0.34, '#15211e', '#c3eac2', d * s)
          box(x, 1.32, z + d * 0.315, 0.66, 0.09, 0.03, black, false)
        }
        let last
        for (const [u, v] of [
          [0.44, 1.74],
          [0.7, 1.43],
          [0.77, 0.62],
          [0.69, 0.38],
          [0.54, 0.42],
          [0.5, 1.17],
        ]) {
          const q = new T.Vector3(X(x + a * u), Y(v), Z(z))
          if (last) b.beam(last, q, 0.052, 'plain', black)
          last = q
        }
        box(x + a * 0.51, 1.16, z, 0.1, 0.28, 0.16, a === 1 ? gold : 0x488252, false)
      }
    for (const x of [-4, 0, 4]) {
      box(x, 3.34, 8, 2, 0.08, 0.25, cream, false, 'bulb')
      b.lamps.push({ x: X(x), y: Y(2.86), z: Z(8), power: 18, interior: true })
    }
    b.lamps.push({ x: p.x, y: Y(3.87), z: Z(-4), power: 38 })
    box(3.9, 0.12, 6, 4, 0.92, 0.84, 0x886644, { checkout: true }, 'wood')
    box(3.9, 1.04, 6, 4.14, 0.09, 0.94, black, { checkout: true })
    box(3.2, 1.13, 6, 0.7, 0.4, 0.36, black, { checkout: true })
    sign('SARGI  •  2 HURDA', 3.9, 0.69, 5.52, 3, 0.45)
    b.range = 35
    const colors = [0xab392b, 0x448672, 0xcfa140, 0x566582, 0xc9c1a2]
    for (const [x, z, w] of [
      [-4.6, 7.2, 3.8],
      [-3.9, 11.8, 5.6],
      [3.7, 11.8, 5.6],
    ]) {
      const water = x < 0
      const checkout = water ? ['water', 1, 'Su Şişesi'] : ['food', 2, 'Konserve Yiyecek']
      b.space.box(X(x), Y(0.12), Z(z), w, 1.87, 0.64, 'metal', { checkout })
      sign(water ? 'SU  •  1 HURDA' : 'KONSERVE  •  2 HURDA', x, 1.99, z - 0.35, 2.6, 0.34)
      for (const a of [-1, 1]) box(x + a * (w / 2 - 0.04), 0.12, z, 0.08, 2, 0.64, black, false)
      for (let j = 0; j < 4; j++) {
        box(x, 0.19 + j * 0.47, z, w, 0.06, 0.63, 0x90897b, false)
        for (let i = 1; i < w / 0.32 - 1; i++) {
          if ((i + 3 * j) % 7 === 1) continue
          const k = (i + j * 3) % 5,
            u = x - w / 2 + i * 0.32
          box(u, 0.25 + j * 0.47, z, 0.24, 0.24 + 0.035 * k, 0.34, colors[k], false)
          box(u, 0.31 + j * 0.47, z, 0.242, 0.065, 0.345, cream, false)
        }
      }
    }
  }
  b.range = old
}
