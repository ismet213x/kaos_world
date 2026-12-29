import { facade, streetBars, awning } from './bars.js'
import * as T from 'three'
import { FLOOR, safeZones, towns, police, farms, random } from '../core/config.js'
import { getTerrainHeight as height } from './terrain.js'
import { homeInterior, workshop, stationInterior } from './interiors.js'
const paint = 0xffa21b,
  rng = random(694)
const colors = [0xaca494, 0xe4c59c, 0x919783, 0xd9d2c6, 0x86939a, 0xbf8362]
function slab(b, x, y, z, X, Z, w, d, hx, hz, hw, hd, m = 'cement', tone = 0xffffff) {
  const l = hx - hw / 2,
    r = hx + hw / 2,
    a = hz - hd / 2,
    c = hz + hd / 2
  for (const [x0, x1, z0, z1] of [
    [X, l, Z, Z + d],
    [r, X + w, Z, Z + d],
    [l, r, Z, a],
    [l, r, c, Z + d],
  ])
    if (x1 - x0 > 0.001 && z1 - z0 > 0.001)
      b.box(m, x + (x0 + x1) / 2, y - 0.21, z + (z0 + z1) / 2, x1 - x0, 0.21, z1 - z0, tone)
}
function safe(b, building) {
  const { x, top: y, z, name } = building
  const X = x - 3,
    Z = z + 1.85
  safeZones.push({ name, zoneType: 'safeZones', x, y, z, radius: 8 })
  b.fires.push({ x: X, y: y + 0.89, z: Z })
  b.prop('fire', X, y, Z, 0.76, 1.07, 0.76)
  for (let j = 0; j < 6; j++)
    b.box('wood', X - 1.16, y, Z + (j - 3) * 0.48, 0.14, 1.75 + 0.24 * Math.cos(j), 0.451, 0xa69882)
  for (const [dx, dz, h] of [
    [0, 1.16, 0.8],
    [1.2, 1.38, 0.64],
    [-0.41, -1.18, 0.54],
  ]) {
    b.prop(h > 0.7 ? 'crate' : 'box', X + dx, y, Z + dz, 0.88, h, 0.78)
    b.anchor(X + dx, y + h, Z + dz, 'safeZones', 'roof', 'supplies', 2, {
      starter: safeZones.length === 1 && h > 0.7,
    })
  }
}
function terraceDetails(b, x, y, z, wide, deep) {
  for (const s of [-1, 1]) {
    b.box('cement', x + s * (wide - 0.12), y, z, 0.24, 0.47, deep * 2, 0xb0a89e)
    for (const t of [-1, 1])
      b.box('cement', x + t * (wide / 2 + 0.56), y, z + s * (deep - 0.12), wide - 1.12, 0.44, 0.24, 0xafa69b)
    for (const t of [-1, 1])
      b.box('plain', x + t * 1.32, y + 0.44, z + s * (deep - 0.12), 0.4, 0.016, 0.25, paint, false)
  }
}
function house(b, p, x, z, floors, industrial = false, camp = false) {
  const zone = p.zoneType,
    y = height(x, z) + (p === towns[1] ? 0.88 : 0.22),
    top = y + floors * FLOOR
  const brick = industrial || rng() < 0.28,
    m = brick ? 'brick' : 'wall',
    t = brick ? 0xc7ada1 : colors[Math.floor(rng() * colors.length)]
  const floorsTint = [0xe5c59e, 0xc6b499, 0xdecfb4, 0xac9073, 0xd6ba95]
  const grain = Math.abs(Math.round(x * 7 + z * 11))
  const building = { name: p.name, x, y, z, top, floors, industrial }
  b.range = 160
  for (const s of [-1, 1]) {
    b.box('cement', x + s * 6.018, y - 0.56, z, 0.09, 0.55, 12.11, 0x897e70, false)
    b.box('cement', x, y - 0.56, z + s * 6.018, 11.94, 0.55, 0.09, 0x918577, false)
  }
  b.box('cement', x, y - 2.1, z, 12, 1.89, 12, 0x807c72)
  b.box(
    industrial ? 'cement' : 'wood',
    x,
    y - 0.21,
    z,
    12,
    0.21,
    12,
    industrial ? 0xabaaa0 : floorsTint[grain % 5],
  )
  for (let i = 0; i < floors; i++) {
    const h = y + i * FLOOR
    if (i && !industrial)
      slab(b, x, h, z, -6, -6, 12, 12, 4.61, 0.4, 2, 5.8, 'wood', floorsTint[(grain + i) % 5])
    const ceiling = industrial && i === 0 ? 3.4 : 3.19
    // Full depth returns, inset window voids and continuous lintels
    for (const s of [-1, 1]) {
      const Z = z + s * 5.88,
        X = x + s * 5.88
      b.range = 180
      const entry = (!i || s === 1) && !(industrial && i),
        gap = entry ? (industrial && s === 1 ? 2.65 : 0.71) : 0
      b.box(m, x, h + 2.32, Z, 12, ceiling - 2.32, 0.24, t)
      if (gap) {
        for (const q of [-1, 1])
          b.box('wood', x + q * (gap + 0.041), h, Z, 0.081, 2.32, 0.314, 0x625246, false)
        b.box('wood', x, h + 2.32, Z, 2 * gap + 0.164, 0.084, 0.315, 0x664e39, false)
      }
      if (gap && (!industrial || s < 0)) b.door(x, h, Z, 1.42, 'wood', i === 0 && s === 1 && rng() < 0.45, s)
      for (const q of [-1, 1]) {
        const off = industrial && s === 1 ? 4.09 : 3.51,
          ww = industrial && s === 1 ? 1.68 : 2.16
        const a = off - ww / 2,
          c = off + ww / 2
        if (a > gap) b.box(m, x + (q * (gap + a)) / 2, h, Z, a - gap, 2.32, 0.24, t)
        b.box(m, x + (q * (6 + c)) / 2, h, Z, 6 - c, 2.32, 0.24, t)
        b.box(m, x + q * off, h, Z, ww, 0.98, 0.24, t)
        b.box('cement', x + q * off, h + 0.98, Z, ww, 0.075, 0.365, 0xb3ab9e, false)
        for (const j of [-1, 1])
          b.box('wood', x + q * off + j * (ww / 2 - 0.035), h + 1.055, Z, 0.07, 1.265, 0.254, 0x544439, false)
        b.box('metal', x + q * off, h + 1.055, Z, 0.065, 1.265, 0.13, 0x443c32, false)
        for (let j = 0; j < (rng() < 0.52 ? 2 : 1); j++) {
          const angle = (rng() - 0.5) * 0.28
          // The exterior ladder takes precedence over the board behind its rungs.
          if (s !== 1 || q !== 1)
            b.space.registerBar({
              x: x + q * off,
              y: h + 1.35 + j * 0.55 + 0.1 / Math.cos(angle),
              rise: s * Math.tan(angle),
              lip: 0.04,
              z: Z + s * 0.16,
              width: ww + 0.26,
              nx: 0,
              nz: s,
              board: true,
            })
          b.instance(
            'cube',
            'wood',
            x + q * off,
            h + 1.35 + j * 0.55,
            Z + s * 0.16,
            ww + 0.26,
            0.2,
            0.08,
            0x806858,
            0,
            0,
            angle,
          )
        }
      }
      // side windows
      b.box(m, X, h, z, 0.24, 1.04, 11.52, t)
      b.box(m, X, h + 2.32, z, 0.24, ceiling - 2.32, 11.52, t)
      for (const q of [-1, 1]) {
        b.box(m, X, h + 1.04, z + q * 4.63, 0.24, 1.28, 2.26, t)
        if (!industrial || i === 0) b.windows.push({ x: X - s * 0.136, y: h, z: z + q * 2.55, nx: s, nz: 0 })
        b.box('cement', X, h + 1.04, z + q * 2.55, 0.375, 0.073, 1.9, 0xb2a496, false)
        for (const j of [-1, 1])
          b.box('wood', X, h + 1.113, z + q * 2.55 + j * 0.92, 0.255, 1.207, 0.06, 0x645647, false)
        b.space.registerBar({
          x: X + s * 0.175,
          y: h + 1.85,
          z: z + q * 2.55,
          width: 2.13,
          lip: 0.055,
          nx: s,
          nz: 0,
          board: true,
        })
        b.box('wood', X + s * 0.175, h + 1.54, z + q * 2.55, 0.11, 0.31, 2.13, 0x684b3b, false)
      }
      b.box(m, X, h + 1.04, z, 0.24, 1.28, 3.2, t)
      b.box('cement', X + s * 0.12, h, z, 0.18, 0.22, 12.15, 0x59554c, false)
      for (const q of [-1, 1])
        b.box('cement', x + q * (3 + gap / 2), h, Z + s * 0.16, 6 - gap, 0.18, 0.098, 0x615a4c, false)
      b.box('cement', x, h + 3.18, Z + s * 0.14, 12.19, 0.22, 0.23, 0xafa896, false)
      b.box('metal', X + s * 0.14, h, z - 5.6, 0.13, 3.4, 0.16, 0x54514b, false)
      for (const q of [-1, 1])
        b.box('cement', x + q * 5.79, h, Z + s * 0.13, 0.38, 3.38, 0.08, 0x857e6e, false)
    }
    if (i && !industrial) {
      b.box('cement', x, h - 0.2, z + 6.89, 5.15, 0.2, 1.78)
      for (const a of [-2.42, 2.42]) b.box('metal', x + a, h, z + 6.89, 0.09, 0.88, 1.55)
      b.box('plain', x, h - 0.17, z + 7.8, 1.84, 0.12, 0.04, paint, false)
    }
    b.range = 34
    if (!industrial) {
      homeInterior(b, x, h, z, zone, i, floors)
      if (i < floors - 1) {
        for (let j = 0; j < 18; j++)
          b.box(
            'wood',
            x + 4.6,
            h + (j * FLOOR) / 18 - 0.08,
            z + 3.14 - j * 0.31,
            1.84,
            0.08 + FLOOR / 18,
            0.313,
            0xb4a086,
          )
        b.box('wood', x + 4.6, h + FLOOR - 0.21, z - 2.39, 1.87, 0.21, 0.29)
        b.beam(new T.Vector3(x + 3.7, h + 0.8, z + 3.1), new T.Vector3(x + 3.7, h + 4.17, z - 2.34), 0.09)
        for (let k = 0; k < 6; k++)
          b.box('metal', x + 3.7, h + k * 0.567, z + 3.1 - k * 0.93, 0.06, 0.92, 0.06, 0xffffff, false)
      }
    } else if (!i) workshop(b, x, y, z, zone)
  }
  b.range = 175
  slab(b, x, top, z, -6, -6, 12, 12, -4.74, -4.58, 1.51, 1.97)
  if (!industrial) b.ladder(x - 4.74, top - FLOOR, z - 5.38, top, 1, true)
  const bottom = height(x + 3.73, z + 6.22)
  b.ladder(x + 3.73, bottom, z + 6.22, top, -1)
  for (let k = 0; k < 2; k++)
    b.box('metal', x + 3.37 + k * 0.72, bottom, z + 6.16, 0.047, top - bottom, 0.055, 0x857465, false)
  for (let i = 0; i < (top - bottom) * 3; i++)
    b.box('metal', x + 3.73, bottom + i / 3, z + 6.15, 0.73, 0.04, 0.05, 0x857465, false)
  terraceDetails(b, x, top, z, 6, 6)
  const route = !camp && zone === 'town' && x === p.x - 13 && z === p.z - Math.floor(p.rows / 2) * 16
  b.prop('crate', x + 3, top, z - 2.95, 1.05, 0.82, 0.94)
  b.anchor(x + 3, top + 0.82, z - 2.95, zone, 'roof', 'reward', route ? 4 : 2, { route })
  if (route) {
    // A short windbreak conceals the sentry from the marked roof approach.
    b.box('wood', x + 1.68, top, z - 1.98, 1.49, 2.2, 0.12, 0x73604b)
    b.box('plain', x + 1.68, top + 1.57, z - 1.91, 1.44, 0.09, 0.024, paint, false)
    b.sign('TEHLİKE  /  İKMAL', x + 1.68, top + 1.33, z - 1.907, 1, 0.21, 0, '#79382e')
  }
  if (!industrial && zone === 'town' && floors >= 3 && !camp && x > p.x) {
    b.box('metal', x + 2.03, top - FLOOR, z + 4.98, 0.95, 1, 0.84, 0x383838)
    b.instance(
      'tube',
      'hardware',
      x + 2.31,
      top - FLOOR + 0.53,
      z + 5.426,
      0.113,
      0.05,
      0.113,
      0x575349,
      0,
      Math.PI / 2,
    )
    b.anchor(x + 2.03, top - FLOOR + 1, z + 4.98, zone, 'bedroom', 'safe', 4)
  }
  b.box('metal', x + 4.61, top, z - 3.22, 1.54, 0.94, 1.41, 0x999181)
  b.box('cement', x + 4.61, top + 0.94, z - 3.22, 1.68, 0.12, 1.56, 0x908780)
  if (rng() < 0.65) {
    b.box('metal', x - 5.34, top, z + 4.88, 0.087, 4.8, 0.087)
    for (let i = 0; i < 4; i++)
      b.box('metal', x - 5.34, top + 3 + i * 0.54, z + 4.88, 2 - i * 0.31, 0.046, 0.052, 0x56534e, false)
  }
  b.box('metal', x, y + 2.52, z + 6.91, industrial ? 6 : 4.93, 0.17, 1.89, 0xb46945)
  for (let j = -10; j <= 10; j++)
    b.box('metal', x + j * 0.23, y + 2.69, z + 6.91, 0.055, 0.045, 1.88, 0x8f6951, false)
  if (floors > 2 || industrial)
    b.sign(
      industrial ? 'ATÖLYE' : rng() < 0.5 ? 'ECZANE' : 'MARKET',
      x,
      y + 2.99,
      z + 6.08,
      4.42,
      0.74,
      0,
      industrial ? '#74421e' : '#833b26',
    )
  if (p === towns[1]) {
    const count = Math.ceil((y - height(x, z + 8.82)) / 0.21)
    for (let j = 0; j < count; j++)
      b.box('cement', x, y - 0.215 * (j + 2), z + 6.17 + j * 0.31, 2.8, 0.215, 0.31)
  } else b.box('cement', x, y - 0.21, z + 6.4, 2.9, 0.12, 0.84)
  const rearCount = Math.ceil((y - height(x, z - 6.5)) / 0.21)
  for (let j = 0; j < rearCount; j++)
    b.box('cement', x, y - 0.205 * (j + 2), z - 6.17 - j * 0.34, 2.16, 0.205, 0.34)
  if (industrial) {
    b.box('metal', x, y + 2.3, z + 5.98, 5.29, 0.54, 0.17, 0x615847)
    for (let j = 0; j < 7; j++)
      b.box('metal', x, y + 2.32 + j * 0.074, z + 6.087, 5.31, 0.043, 0.075, 0x9d8664, false)
  }
  facade(b, building, x <= p.x ? 1 : -1)
  awning(b, x, y, z, floors > 1 && !industrial)
  if (camp) safe(b, building)
  // A low-cost substitute for remote facades.
  const shell = new T.Mesh(
    new T.BoxGeometry(12, top - y, 12),
    new T.MeshLambertMaterial({ color: brick ? 0x744133 : t }),
  )
  shell.position.set(x, (top + y) / 2, z)
  b.scene.add(shell)
  b.levels.push([shell, x, z, 1050, 163])
  return building
}
function bridge(b, a, c) {
  if (a.x === towns.find((t) => t.name === a.name)?.x - 13) {
    for (const s of [-1, 1])
      b.box('plain', c.x + s * 0.24, c.top + 0.009, c.z - 3.85, 0.67, 0.013, 0.1, paint, false, -s * 0.55)
  }
  const mid = (a.z + c.z) / 2,
    delta = c.top - a.top,
    L = Math.abs(a.z - c.z) - 11.48
  b.range = 140
  for (let i = -1; i <= 1; i++) b.ramp(a.x + i * 0.61, a.top + 0.06, mid, 0.59, L, delta)
  for (let s of [-1, 1])
    b.box(
      'plain',
      a.x,
      (s === -1 ? a : c).top + 0.082,
      mid + s * (L / 2 - 0.09),
      1.8,
      0.015,
      0.17,
      paint,
      false,
    )
}
export function buildTowns(b) {
  const buildings = []
  for (const p of towns) {
    for (const dx of p.cols === 4 ? [-29, -13, 13, 29] : [-13, 13]) {
      let previous
      for (let j = 0; j < p.rows; j++) {
        const dz = (j - Math.floor(p.rows / 2)) * 16
        if (p === towns[0] && dx === 13 && [0, 16].includes(dz)) {
          previous = null
          continue
        }
        const camp = dx === -13 && dz === (p === towns[0] ? 16 : 0)
        const floors =
          p === towns[2]
            ? 2
            : dx === -13
              ? p === towns[0]
                ? [2, 3, 3, 3, 3, 2][j]
                : 2
              : 1 + Math.floor(rng() * (p === towns[0] ? 4 : 3))
        const home = house(b, p, p.x + dx, p.z + dz, floors, p === towns[2], camp)
        buildings.push(home)
        if (previous && Math.abs(home.top - previous.top) <= 2.3) bridge(b, previous, home)
        else if (previous && home.top > previous.top)
          b.ramp(home.x + 1.9, previous.top, previous.z + 4.1, 1.58, 3.73, 1.38)
        previous = home
        const X = home.x - 3.75,
          Z = home.z + 6.69,
          Y = height(X, Z)
        b.range = 55
        for (const [id, q, h, w] of [
          ['bin', -1.53, 0.8, 0.72],
          ['crate', -0.52, 1.18, 1.14],
          ['box', 0.55, 1.57, 0.92],
        ]) {
          b.prop(id, X + q, Y, Z, w, h, 1)
          b.anchor(X + q, Y + h, Z, 'town', 'street', id)
        }
      }
    }
  }
  for (const p of farms) buildings.push(house(b, p, p.x, p.z, p.x === 285 ? 2 : 1, p.x === 285))
  for (const town of towns) streetBars(b, buildings, town)
  return buildings
}
export function stations(b) {
  for (const p of police) {
    const x = p.x,
      z = p.z - 3,
      y = p.h + 0.21
    b.range = 260
    b.box('road', x, p.h - 0.13, z + 3, 36, 0.2, 36, 0x999999)
    b.box('cement', x, p.h, z, 28, 0.21, 22)
    for (const s of [-1, 1]) {
      b.box('brick', x + s * 13.87, y, z, 0.26, 4.5, 22)
      const front = (center, base, w, h) =>
        b.box('wall', x + s * center, y + base, z + 10.86, w, h, 0.28, 0xbfb9a5)
      front(7.56, 0, 12.36, 1.23)
      front(7.56, 2.78, 12.36, 1.715)
      for (const [cx, w] of [
        [2.115, 1.47],
        [5.75, 1.2],
        [9.25, 1.2],
        [12.945, 1.59],
      ])
        front(cx, 1.23, w, 1.55)
      b.box('brick', x + s * 7.68, y, z + 11, 12.6, 1, 0.13)
      for (let j = 0; j < 3; j++) {
        const X = x + s * (4 + j * 3.5)
        b.box('metal', X, y + 1.23, z + 10.86, 2.3, 0.081, 0.38, 0x524e42, false)
        for (const dx of [-1.11, 0, 1.11])
          b.box('metal', X + dx, y + 1.31, z + 10.86, 0.08, 1.47, 0.27, 0x524e42, false)
        b.box('wood', X, y + 1.63, z + 11.06, 2.57, 0.23, 0.12, 0x836449, false)
      }
    }
    b.box('brick', x, y, z - 10.87, 28, 4.5, 0.26)
    b.box('wall', x, y + 2.3, z + 10.86, 2.76, 2.2, 0.28)
    b.door(x - 0.69, y, z + 10.86, 1.38, 'wood', true)
    b.box('wood', x + 0.69, y, z + 10.86, 1.38, 2.3, 0.16)
    for (const h of [0.6, 1.6]) b.box('wood', x + 0.69, y + h, z + 11, 1.48, 0.19, 0.11, 0x635140)
    b.sign('KARAKOL', x, y + 3.53, z + 11.11, 6.65, 1.47, 0, '#103b7d', '#ffffff')
    b.sign('KARAKOL', x - 14.05, y + 3.21, z, 6, 1.22, -Math.PI / 2)
    slab(b, x, y + 4.7, z, -14, -11, 28, 22, 12, -3.83, 1.65, 2.13)
    terraceDetails(b, x, y + 4.7, z, 14, 11)
    b.range = 46
    stationInterior(b, x, y, z)
    facade(b, { x, y, z, top: y + 4.7, name: p.name }, 1, 14)
    b.range = 125
    for (let j = -5; j <= 5; j++)
      if (Math.abs(j) > 1) b.box('plain', x + j * 2.7, p.h + 0.076, z + 15, 0.105, 0.014, 5, 0xc1baa4, false)
    for (const side of [-1, 1]) {
      b.prop('barrier', x + side * 4, p.h + 0.07, z + 19.91, 3.2, 1, 0.54)
      b.prop('crate', x + side * 15, p.h + 0.07, z + 13, 1.12, 1.2, 1.2)
      b.anchor(x + side * 15, p.h + 1.27, z + 13, 'police', 'yard', 'crate', 2)
      for (let j = 0; j < 4; j++)
        b.prop('tyre', x + side * 6, p.h + 0.07 + 0.28 * j, z + 19, 0.89, 0.28, 0.89)
      b.box('metal', x + side * 16, p.h, z + 18, 0.18, 7, 0.18)
      b.box('bulb', x + side * 16, p.h + 7, z + 18, 0.85, 0.34, 0.45, 0xffcc83, false)
      b.lamps.push({ x: x + side * 16, z: z + 18, y: p.h + 6.9 })
    }
    function fence(X, Z, L, side) {
      const post = (u, v, w, h, d) =>
        b.box(
          'metal',
          X + (side ? 0 : u),
          p.h + v,
          Z + (side ? u : 0),
          side ? d : w,
          h,
          side ? w : d,
          0x64564c,
          false,
        )
      b.space.box(X, p.h, Z, side ? 0.11 : L, 2.55, side ? L : 0.11, 'metal')
      for (let i = -L / 2; i <= L / 2; i += 0.36) post(i, 0, 0.025, 2.55, 0.025)
      for (let j = 0; j <= 10; j++) post(0, 0.25 * j, L, 0.027, 0.027)
      for (let j = 0; j <= L; j += 3) post(j - L / 2, 0, 0.11, 2.75, 0.11)
    }
    fence(x, z - 14.8, 35.6, false)
    for (let s of [-1, 1]) {
      fence(x + s * 17.8, z - 1, 27.6, true)
      fence(x + s * 10.55, z + 20.8, 14.5, false)
    }
  }
}
