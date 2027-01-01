import * as T from 'three'
import { decorate, fixture, mark } from './rooms.js'
import { FLOOR, armoryRooms } from '../core/config.js'
// Decoration never inherits a search prompt. This is the complete list of
// searchable furniture; roof supplies, street caches and racks are explicit.
const storage = new Set([
  'crate',
  'cabinet',
  'drawer',
  'nightstand',
  'dresser',
  'wardrobe',
  'locker',
  'reinforcedLocker',
  'filingCabinet',
  'bin',
  'container',
  'evidence',
  'ammoCrate',
  'closet',
])
const pi = Math.PI
export function furnish(b, x, y, z, zone, room, tier = 1) {
  function place(type, X, Z, w, h, d, m = 'wood', t = 0xaa9074, dy = 0, solid = true, yaw = 0) {
    if (dy < 0.01 && solid && m !== '@crate') mark(b, 'contact', x + X, y + 0.018, z + Z, w * 1.45, d * 1.45)
    if (storage.has(type)) {
      b.storageParts = []
      const side = ['locker', 'filingCabinet', 'reinforcedLocker', 'dresser'].includes(type)
      const front = side ? Math.sign(-X) * pi / 2 : ['drawer', 'nightstand'].includes(type) && Z > 2 ? pi : yaw
      b.anchor(x + X, y + dy + h, z + Z, zone, room, type, tier, { parts: b.storageParts, front })
    }
    if (m.startsWith('@')) b.prop(m.slice(1), x + X, y + dy, z + Z, w, h, d, solid, yaw)
    else if (type === 'pillow' || type === 'mattress') {
      b.instance('cushion', m, x + X, y + dy + h * 0.5, z + Z, w, h, d, t)
      if (solid) b.space.box(x + X, y + dy, z + Z, w, h, d, m)
    } else if (['chair', 'bench', 'cot', 'bed'].includes(type)) {
      const lip = type === 'bed' ? 0.16 : 0.085
      b.box(m, x + X, y + dy + h - lip, z + Z, w, lip, d, t, false)
      for (const s of [-1, 1])
        for (const q of [-1, 1])
          b.box(
            m,
            x + X + s * (w / 2 - 0.072),
            y + dy,
            z + Z + q * (d / 2 - 0.072),
            0.081,
            h - lip,
            0.081,
            t,
            false,
          )
      b.space.box(x + X, y + dy, z + Z, w, h, d, m)
    } else b.box(m, x + X, y + dy, z + Z, w, h, d, t, solid)
    if (m.startsWith('@')) {
      b.storageParts = null
      return
    }
    const old = b.range
    b.range = 22
    if (type === 'cabinet' || type === 'closet') {
      const count = Math.max(1, Math.round(w / 0.57))
      const panel = w / count
      for (let j = 0; j < count; j++) {
        const cx = x + X - w * 0.5 + panel * (j + 0.5)
        b.box(
          'enamel',
          cx,
          y + dy + 0.085,
          z + Z + d * 0.5 + 0.014,
          panel - 0.019,
          h - 0.136,
          0.026,
          t,
          false,
        )
        b.box(
          'hardware',
          cx + panel * (j % 2 ? -0.32 : 0.32),
          y + dy + h - 0.3,
          z + Z + d * 0.5 + 0.049,
          0.034,
          0.162,
          0.039,
          0xccb17f,
          false,
        )
      }
      b.box('tile', x + X, y + dy + h - 0.032, z + Z, w + 0.044, 0.041, d + 0.089, 0xdacfb8, false)
    }
    if (type === 'terminal') {
      b.box(
        'glass',
        x + X,
        y + dy + 0.05,
        z + Z + d * 0.5 + 0.005,
        w - 0.068,
        h - 0.089,
        0.014,
        0x354341,
        false,
      )
      b.box('hardware', x + X, y + dy + 0.021, z + Z + d * 0.5 + 0.008, 0.046, 0.009, 0.013, 0xe7b96e, false)
    }
    if (['drawer', 'nightstand', 'dresser'].includes(type)) {
      const side = type === 'dresser' ? Math.sign(-X) : 0,
        front = Z > 2 ? -1 : 1
      const panel = (u, v, width, height, c, offset, finish) => {
        const wx = side ? side * (w / 2 + offset) : u,
          wz = side ? u : front * (d / 2 + offset)
        b.box(
          finish,
          x + X + wx,
          y + dy + v,
          z + Z + wz,
          side ? 0.029 : width,
          height,
          side ? width : 0.029,
          c,
          false,
        )
      }
      const span = side ? d : w
      for (let j = 0; j < 3; j++) {
        const slice = (h - 0.11) / 3
        panel(0, 0.058 + j * slice, span - 0.069, slice - 0.014, 0x926b49, 0.012, 'veneer')
        panel(0, 0.045 + (j + 0.5) * slice, 0.156, 0.026, 0xc4ab77, 0.043, 'hardware')
      }
      b.box('veneer', x + X, y + dy + h - 0.036, z + Z, w + 0.04, 0.047, d + 0.043, 0x81593e, false)
    }
    if (type === 'locker' || type === 'reinforcedLocker' || type === 'filingCabinet') {
      const s = Math.sign(-X)
      b.box(
        'hardware',
        x + X + s * (w / 2 + 0.004),
        y + 0.066,
        z + Z,
        0.012,
        h - 0.124,
        d - 0.087,
        0x706e61,
        false,
      )
      for (let j = 0; j < 4; j++)
        b.box(
          'plain',
          x + X + s * (w / 2 + 0.016),
          y + h - 0.16 - j * 0.054,
          z + Z,
          0.018,
          0.021,
          d * 0.46,
          0x211f1b,
          false,
        )
      b.box(
        'metal',
        x + X + s * (w / 2 + 0.02),
        y + 0.92,
        z + Z + d * 0.28,
        0.049,
        0.19,
        0.054,
        0xa68e6a,
        false,
      )
    }
    if (type === 'chair') {
      const sign = room === 'interrogation' ? Math.sign(Z + 8) : room === 'kitchen' ? 1 : -1
      b.box(m, x + X, y + h, z + Z + sign * (d / 2 - 0.036), w, 0.46, 0.069, 0x594e45, false)
    }
    b.storageParts = null
    b.range = old
  }
  function rack(X, Z, w = 2) {
    mark(b, 'contact', x + X, y + 0.012, z + Z, w * 1.4, 0.95)
    mark(b, 'contact', x + X, y + 0.012, z + Z, w * 1.39, 1.09)
    // Open display shelving is scenery. Only the armory mounts carry weapons.
    for (const end of [-1, 1])
      for (const edge of [-1, 1])
        b.box(
          'metal',
          x + X + end * (w / 2 - 0.041),
          y,
          z + Z + edge * 0.265,
          0.082,
          1.85,
          0.064,
          0x534b43,
          false,
        )
    for (const h of [0.28, 0.97, 1.67]) {
      b.box('wood', x + X, y + h, z + Z, w, 0.075, 0.535, 0xa89b80, false)
      const level = y + h + 0.075
      const old = b.range
      b.range = 22
      for (let i = -1; i <= 1; i++) {
        const seed = Math.sin(x * 2.31 + X + Z + z * 0.86 + i * 37 + h * 84)
        if (seed > 0.85 && i !== 0) continue
        const centre = x + X + i * w * 0.288 + 0.048 * seed
        if ((room === 'living' || room === 'office') && i !== 1) {
          for (let j = -2; j <= 2; j++) {
            const height = 0.24 + 0.038 * ((i + j + 5) % 4)
            b.box(
              'plain',
              centre + j * 0.063,
              level,
              z + Z,
              0.058,
              height,
              0.231,
              [0x605847, 0x743a2d, 0x71745d, 0x936047, 0x464f50][j + 2],
              false,
            )
            b.box(
              'plain',
              centre + j * 0.063,
              level + height * 0.72,
              z + Z + 0.117,
              0.043,
              0.028,
              0.01,
              0xcab896,
              false,
            )
          }
        } else {
          if ((Math.abs(Math.round(x + X + z + Z)) + i + Math.floor(h * 6)) % 4 === 0) continue
          const count = room === 'market' && i === 0 ? 3 : 1
          for (let j = 0; j < count; j++) {
            const cx = centre + j * 0.108 - (count - 1) * 0.054,
              H = 0.184 + seed * 0.042 + 0.061 * ((i + 2 + j + Math.floor(h * 3)) % 3)
            b.box(
              'wall',
              cx,
              level,
              z + Z + seed * 0.041,
              0.339 / count - 0.01,
              H,
              0.27,
              [0xaa936b, 0x788176, 0x965c44][(i + 1 + Math.floor(h * 3)) % 3],
              false,
              seed * 0.17,
            )
            b.box(
              'plain',
              cx + 0.137 * Math.sin(seed * 0.17),
              level + H * 0.43,
              z + Z + 0.137 + seed * 0.041,
              0.147 / count,
              0.054,
              0.007,
              0xb7ac96,
              false,
              seed * 0.17,
            )
          }
        }
      }
      b.range = old
    }
    b.space.box(x + X, y, z + Z, w, 1.85, 0.59, 'metal')
  }
  function bed(X, Z) {
    place('bed', X, Z, 1.7, 0.33, 2.14)
    place('mattress', X, Z, 1.62, 0.2, 2.04, 'textile', 0xc7b89e, 0.33)
    mark(b, 'ring', x + X + 0.46, y + 0.533, z + Z - 0.27, 0.53, 0.46)
    b.instance('cushion', 'textile', x + X, y + 0.565, z + Z + 0.46, 1.68, 0.103, 1.07, 0x626f64)
    b.instance('cushion', 'textile', x + X, y + 0.624, z + Z + 0.04, 1.66, 0.057, 0.19, 0x899080)
    b.box('wood', x + X, y + 0.33, z + Z - 1.045, 1.7, 0.56, 0.05, 0x674631, false)
    place('pillow', X, Z - 0.7, 0.84, 0.13, 0.44, 'textile', 0xb5ab96, 0.53, false)
  }
  function table(X, Z, w = 1.6, m = 'veneer', height = 0.76, d = 0.78) {
    mark(b, 'contact', x + X, y + 0.017, z + Z, w * 1.47, d * 1.6)
    const top = 0.074
    if (m === 'veneer')
      b.box('wood', x + X, y + height - 0.014, z + Z, w + 0.012, 0.014, d + 0.01, 0xa88b6f, false)
    if (m === 'veneer') {
      for (const s of [-1, 1]) {
        b.box(
          'wood',
          x + X,
          y + height - 0.108,
          z + Z + s * (d / 2 - 0.043),
          w - 0.07,
          0.045,
          0.046,
          0x765539,
          false,
        )
        b.box(
          'wood',
          x + X + s * (w / 2 - 0.051),
          y + height - 0.148,
          z + Z,
          0.073,
          0.08,
          d - 0.155,
          0x926e48,
          false,
        )
      }
    }
    b.box(m, x + X, y + height - top, z + Z, w, m === 'veneer' ? top - 0.014 : top, d, 0xa78966, false)
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        mark(b, 'contact', x + X + sx * (w / 2 - 0.092), y + 0.019, z + Z + sz * (d / 2 - 0.09), 0.38, 0.34)
    for (const s of [-1, 1])
      for (const q of [-1, 1])
        b.box(
          m,
          x + X + s * (w / 2 - 0.092),
          y,
          z + Z + q * (d / 2 - 0.09),
          0.082,
          height - top,
          0.082,
          0x846951,
          false,
        )
    b.box(m, x + X, y + height - 0.172, z + Z - d / 2 + 0.089, w - 0.15, 0.087, 0.067, 0x8d7257, false)
    b.space.box(x + X, y, z + Z, w, height, d, m)
    if (room === 'bedroom' || (room === 'workshop' && x > 300 && z < -310))
      b.looseSpots.push({ x: x + X, y: y + height, z: z + Z, id: room === 'workshop' ? 'pick' : 'cloth' })
  }
  return { place, rack, bed, table }
}
function bathtub(b, x, y, z, accent) {
  // One solid footprint, with a recessed enamel basin and wall shower.
  b.space.box(x, y, z, 0.73, 0.52, 1.88, 'tile')
  b.box('enamel', x, y, z, 0.73, 0.25, 1.88, 0xa6afa5, false)
  for (const s of [-1, 1]) {
    b.box('enamel', x + s * 0.3275, y + 0.25, z, 0.075, 0.27, 1.88, 0xd9d6c6, false)
    b.box('enamel', x, y + 0.25, z + s * 0.895, 0.58, 0.27, 0.09, 0xd9d6c6, false)
  }
  const old = b.range
  b.range = 22
  const metal = 0x665d50
  b.box('tile', x + 0.38, y + 0.1, z, 0.022, 2.11, 2.02, 0x98a9a4, false)
  b.box('tile', x + 0.366, y + 1.68, z, 0.012, 0.078, 2.02, accent, false)
  b.instance('tube', 'hardware', x, y + 0.254, z - 0.56, 0.07, 0.008, 0.07, metal)
  b.instance('tube', 'hardware', x + 0.321, y + 1.45, z - 0.56, 0.026, 1.41, 0.026, metal)
  b.box('hardware', x + 0.312, y + 0.705, z - 0.56, 0.12, 0.07, 0.34, metal, false)
  b.box('hardware', x + 0.191, y + 0.706, z - 0.56, 0.24, 0.038, 0.05, metal, false)
  b.box('hardware', x + 0.166, y + 2.13, z - 0.56, 0.33, 0.03, 0.03, metal, false)
  b.instance('tube', 'hardware', x + 0.02, y + 2.11, z - 0.56, 0.176, 0.042, 0.176, metal)
  b.range = old
}

function sittingRoomDetails(b, x, y, z, accent, alternate) {
  const old = b.range
  b.range = 22
  // Pleated panels stay clear of the boarded window and the armchair.
  b.box('hardware', x - 5.66, y + 2.39, z + 2.55, 0.034, 0.034, 2.46, 0x574533, false)
  for (const s of [-1, 1]) {
    for (let j = 0; j < 5; j++)
      b.box(
        'textile',
        x - 5.66 + 0.026 * (j % 2),
        y + 0.84,
        z + 2.55 + s * (0.79 + j * 0.088),
        0.054,
        1.56,
        0.109,
        accent,
        false,
        s * (j % 2 ? 0.47 : -0.47),
      )
  }
  for (let i = 0; i < (alternate ? 1 : 2); i++) {
    const top = y + 0.46 + 0.042 * i
    const rot = i ? 0.21 : -0.14
    b.box('veneer', x - 3.44, top, z + 2.69, 0.223, 0.04, 0.292, i ? 0x665741 : 0x465453, false, rot)
    b.box('plain', x - 3.44, top + 0.006, z + 2.69, 0.225, 0.027, 0.294, 0xb9ab8d, false, rot)
  }
  const tableZ = z + (alternate ? -0.98 : -1.51)
  b.instance('tube', 'enamel', x + 2.01, y + 0.772, tableZ + 0.08, 0.27, 0.024, 0.27, 0xbfb69e)
  b.instance('tube', 'enamel', x + 2.3, y + 0.817, tableZ, 0.098, 0.114, 0.098, accent)
  b.instance('tube', 'hardware', x + 2.3, y + 0.875, tableZ, 0.081, 0.004, 0.081, 0x322926)
  b.box('enamel', x + 2.359, y + 0.789, tableZ, 0.038, 0.052, 0.018, accent, false)
  b.range = old
}

export function homeInterior(b, x, y, z, zone, i, floors) {
  // Keep the central north/south route, the east stair landing and the
  // north-west hatch clear. All dimensions below are in the house's local frame.
  const shop = !i && floors >= 3,
    kind = shop ? 'market' : i ? (floors >= 3 ? 'apartment' : 'bedroom') : 'living'
  const variant = Math.abs(Math.round(x * 13 + z * 7 + i * 19)) % 5
  const alternate = variant % 2 === 1
  const plaster = [0xb7aa96, 0xadb5ab, 0xa7b0b2, 0xc9b693, 0xbcb5a5][variant]
  const accent = [0x804d3b, 0x505d56, 0x686d79, 0x896847, 0x874c41][variant]
  const { place, rack, table } = furnish(b, x, y, z, zone, shop ? 'market' : i ? 'bedroom' : 'living')
  const bedroom = furnish(b, x, y, z, zone, 'bedroom')
  const kitchen = furnish(b, x, y, z, zone, 'kitchen')
  decorate(b, x, y, z, kind, i)
  const wall = (X, Z, w, d) => {
    b.box('wall', x + X, y, z + Z, w, FLOOR - 0.21, d, plaster)
    b.box('veneer', x + X, y + 0.004, z + Z, w + 0.024, 0.098, d + 0.024, 0x614f3d, false)
  }
  function partition(X, from, to, opening) {
    // A header closes each wall over a 1.6 m clear opening.
    for (const [a, c] of [
      [from, opening - 0.8],
      [opening + 0.8, to],
    ])
      if (c > a) wall(X, (a + c) / 2, 0.15, c - a)
    b.box('wall', x + X, y + 2.35, z + opening, 0.15, 0.84, 1.6, plaster)
    for (const s of [-1, 1])
      b.box('veneer', x + X, y, z + opening + s * 0.805, 0.186, 2.36, 0.046, 0x796652, false)
    b.box('veneer', x + X, y + 2.31, z + opening, 0.19, 0.068, 1.68, 0x796652, false)
  }
  function rug(X, Z, w, d) {
    b.box('textile', x + X, y + 0.003, z + Z, w, 0.009, d, accent, false)
    for (const s of [-1, 1]) {
      b.box('textile', x + X, y + 0.012, z + Z + s * (d / 2 - 0.12), w - 0.17, 0.003, 0.046, 0xd0b180, false)
      b.box('textile', x + X + s * (w / 2 - 0.11), y + 0.012, z + Z, 0.046, 0.003, d - 0.27, 0xd0b180, false)
    }
  }
  function rearRoom() {
    partition(-1.18, -5.76, 0, -1.94)
    wall(-3.508, -0.075, 4.505, 0.15)
    const bx = alternate ? -2.36 : -2.69
    bedroom.bed(bx, -4.42)
    bedroom.place('nightstand', bx - 1.21, -5.11, 0.55, 0.56, 0.63, 'veneer', 0x976744)
    bedroom.place('wardrobe', alternate ? -4.1 : -3.28, -0.63, 1.19, 2.03, 0.83, '@cabinet', 0, 0, true, pi)
    bedroom.place('dresser', -5.3, -1.12, 0.68, 0.97, 0.95, 'veneer', 0x826c56)
    rug(-3.95, -2.51, 1.54, 1.12)
  }
  if (shop) {
    const offset = alternate ? 0.52 : 0
    for (const Z of [-5.32, -2.32, 0.56, 5.29]) rack(-3.7 + offset, Z, 2.65)
    table(2.13, 1.58, 1.68, 'wood')
    b.box('hardware', x + 2.28, y + 0.765, z + 1.81, 0.391, 0.021, 0.151, 0x786f5e, false)
    for (let j = 0; j < 4; j++)
      b.box('plain', x + 2.28, y + 0.787, z + 1.757 + j * 0.035, 0.34, 0.008, 0.026, 0x3e3a35, false)
    place('terminal', 2.3, 1.44, 0.43, 0.35, 0.34, 'hardware', 0x53534b, 0.76)
    place('container', 2.57, 3.92, 0.68, 0.72, 0.6, '@box')
    rack(1.95, -4.97, 1.88)
    place('crate', 2.63, -2.58, 1.21, 0.73, 0.82, '@crate')
    return
  }
  if (i) {
    rearRoom()
    partition(-1.18, 0, 5.76, 2.08)
    const px = alternate ? -4.58 : -4.21
    bedroom.bed(px, 4.34)
    bedroom.place('nightstand', px + 1.24, 3.71, 0.58, 0.6, 0.56, 'veneer', 0x9f845e)
    bedroom.place('wardrobe', alternate ? -2.25 : -3.15, 0.55, 1.16, 2.02, 0.83, '@cabinet')
    table(-2.08, 5.23, 1.26)
    rug(-3.48, 2.22, 2.46, 1.45)
    place('crate', -5.02, 0.66, 1.1, 0.69, 0.78, '@crate')
    // Bathroom entry faces the hall. Keep 1.35 m between the shower
    // screen and the landing leading to the balcony.
    partition(1.14, 0.04, 3.21, 1.78)
    wall(3.19, 1.625, 0.15, 3.17)
    wall(2.165, 3.285, 2.2, 0.15)
    wall(2.165, -0.035, 2.2, 0.15)
    b.box('tile', x + 2.16, y + 0.001, z + 1.62, 1.9, 0.007, 3.16, 0xb4c0ba, false)
    bathtub(b, x + 2.72, y + 0.008, z + 1.11, accent)
    rug(0, 1.55, 1.28, 3.65)
    place('sink', 1.89, 2.87, 0.75, 0.99, 0.52, '@sink', 0, 0.008, true, pi)
    place('mirror', 1.89, 3.18, 0.79, 0.82, 0.036, 'glass', 0x7d8e92, 1.15, false)
    if (floors >= 3) {
      kitchen.place('cabinet', 1.46, -5.28, 1.37, 0.88, 0.73, 'enamel', 0xa09373)
      kitchen.place('sink', 2.58, -5.32, 0.78, 1, 0.61, '@sink')
      kitchen.place('bin', 2.62, -3.55, 0.56, 0.81, 0.55, '@bin')
    } else {
      const office = furnish(b, x, y, z, zone, 'office')
      office.table(1.92, -5.14, 1.91)
      office.place('drawer', 2.8, -4.19, 0.59, 0.67, 0.61, 'veneer')
      office.place('seat', 1.96, -3.54, 0.88, 0.88, 0.86, '@lounge', 0, 0, true, pi)
    }
    return
  }
  if (floors === 1) rearRoom()
  else {
    wall(-3.48, -0.58, 4.56, 0.15)
    rack(-3.96, -1.15, 2.65)
    const office = furnish(b, x, y, z, zone, 'office')
    office.table(-3.1, -5.13, 2.15)
    office.place('drawer', -1.52, -5.13, 0.69, 0.72, 0.71, 'veneer')
    office.place('seat', -3.25, -3.6, 0.92, 0.9, 0.88, '@lounge', 0, 0, true, pi)
    place('crate', -5.02, -4.99, 1.15, 0.72, 0.8, '@crate')
  }
  // Furniture faces into the sitting area, with an open route along the hall.
  const sofaZ = alternate ? 4.96 : 0.79,
    tvZ = alternate ? 0.57 : 5.2
  const tvX = alternate ? -3.56 : -3.14
  place('sofa', -3.96, sofaZ, 2.26, 0.96, 1.04, '@sofa', 0, 0, true, alternate ? pi : 0)
  place(
    'seat',
    -5.04,
    alternate ? 2.16 : 3.32,
    1.02,
    variant < 3 ? 1.16 : 0.93,
    1.03,
    variant < 3 ? '@chair' : '@lounge',
    0,
    0,
    true,
    pi / 2,
  )
  rug(-3.22, 2.74, 2.51, 2.29)
  table(-3.19, 2.72, 1.18, 'veneer', 0.46, 0.61)
  table(tvX, tvZ, 1.52, 'veneer', 0.72, 0.8)
  place('tv', tvX, tvZ, 0.78, 0.595, 0.613, '@tv', 0, 0.72, true, alternate ? 0 : pi)
  place('nightstand', -1.57, sofaZ, 0.72, 0.62, 0.73, 'veneer', 0xa18361)
  const kitchenTone = alternate ? 0x9ca192 : 0xbaac93
  b.box('tile', x + 3.25, y + 0.001, z - 4.38, 4.65, 0.006, 2.69, kitchenTone, false)
  kitchen.place('cabinet', 1.8, -5.24, 1.74, 0.91, 0.79, 'enamel', kitchenTone, 0.007)
  kitchen.place('sink', 3.15, -5.31, 0.89, 1.04, 0.68, '@sink', 0, 0.007)
  kitchen.place('cabinet', 4.07, -5.24, 0.81, 0.91, 0.79, 'enamel', kitchenTone, 0.007)
  kitchen.place('fridge', 5.08, -5.16, 0.91, 1.96, 0.9, 'enamel', 0xb3b7a7, 0.007)
  b.box('hardware', x + 5.08, y + 1.36, z - 4.697, 0.87, 0.032, 0.024, 0x443528, false)
  b.box('hardware', x + 4.78, y + 0.76, z - 4.678, 0.042, 0.47, 0.061, 0x756954, false)
  kitchen.place('cabinet', 1.7, -5.49, 1.32, 0.67, 0.44, 'enamel', kitchenTone, 1.54)
  kitchen.place('bin', 1.24, -3.8, 0.56, 0.8, 0.57, '@bin', 0, 0.007)
  kitchen.table(2.1, alternate ? -0.98 : -1.51, 1.51)
  sittingRoomDetails(b, x, y, z, accent, alternate)
  kitchen.place('chair', 1.99, alternate ? -0.12 : -0.65, 0.52, 0.46, 0.49, 'veneer')
  if (variant === 1 || variant === 4) {
    b.instance('cube', 'veneer', x + 2.74, y + 0.255, z + 0.48, 0.48, 0.52, 0.074, 0x775845, 0.22)
    for (const j of [-1, 1])
      b.instance(
        'cube',
        'veneer',
        x + 2.74 + j * 0.172,
        y + 0.057,
        z + 0.78,
        0.06,
        0.09,
        0.65,
        0x735434,
        0.22,
      )
  }
}
export function workshop(b, x, y, z, zone) {
  const { place, table, rack } = furnish(b, x, y, z, zone, 'workshop', 2)
  decorate(b, x, y, z, 'workshop', 0)
  b.box('cement', x - 3, y, z + 1, 4, 0.006, 6, 0x635c52, false)
  const alternate = Math.round(x + z) % 3 === 0
  table(-3.62, alternate ? 3.31 : 2.45, 3, 'hardware')
  place('locker', -5.15, -1.01, 0.76, 1.89, 0.73, 'hardware', 0x71796d)
  rack(-3.48, -5.32, 3.62)
  rack(1.68, -5.31, 1.48)
  for (let i = 0; i < 3; i++) place('tyre', 4.8, 4, 0.87, 0.27, 0.87, '@tyre', 0, i * 0.27)
  place('stove', -5.12, 4.88, 0.72, 1, 0.72, '@fire')
  for (let i = 0; i < 3; i++) place('crate', -4.54 + i * 1.16, -3.2, 1.13, 0.79, 0.88, '@crate')
  place('crate', -3.38, -3.2, 1.12, 0.79, 0.88, '@crate', 0, 0.79)
  b.box('metal', x - 5, y + 3.17, z + 0.865, 1.71, 0.23, 10.02)
  b.box('metal', x - 1.4475, y + 3.17, z - 5, 8.815, 0.23, 1.71)
  b.box('metal', x + 4.45, y + 3.17, z - 4.55, 2.98, 0.23, 2.55)
  for (let i = 0; i < 18; i++) {
    b.box(
      'metal',
      x + 4.45,
      y + (i * 3.4) / 18 - 0.08,
      z + 2.1 - i * 0.31,
      1.76,
      0.08 + 3.4 / 18,
      0.311,
      0x918579,
    )
  }
  b.beam(new T.Vector3(x + 3.57, y + 0.88, z + 2.1), new T.Vector3(x + 3.57, y + 4.24, z - 3.24), 0.069)
  for (let i = 0; i < 4; i++)
    b.box('metal', x - 4.19, y + 3.4, z - 2 + i * 2, 0.07, 0.91, 0.07, 0xc39661, false)
  b.box('metal', x - 4.19, y + 4.31, z + 1, 0.07, 0.073, 6, 0xe59c43, false)
  b.ladder(x - 4.77, y + 3.4, z - 5.36, y + 6.8, 1, true)
}
export function stationInterior(b, x, y, z) {
  const wall = (X, Z, w, d, m = 'cement') => b.box(m, x + X, y, z + Z, w, 4.5, d, 0xa89e8f)
  const label = (txt, X, Z, w = 2.8) => b.sign(txt, x + X, y + 2.83, z + Z, w, 0.48)
  const room = (name, tier = 2) => furnish(b, x, y, z, 'police', name, tier)
  const { place, table, rack } = room('lobby')
  decorate(b, x, y, z, 'police', 0)
  table(0.2, 5.25, 5.3, 'veneer', 0.88)
  place('terminal', 1, 5.26, 0.62, 0.53, 0.3, 'plain', 0x222826, 0.88)
  for (const X of [-2.38, -1.8, -1.2, 1.8, 2.7]) b.box('metal', x + X, y + 0.88, z + 5.3, 0.057, 2, 0.07)
  place('bench', -4.24, 8.73, 3, 0.52, 0.62)
  place('bench', 4.24, 8.73, 3, 0.52, 0.62)
  b.sign('DUYURULAR', x - 5.26, y + 3.41, z + 10.671, 2.1, 0.86, Math.PI, '#6b4129')
  for (let j = 0; j < 17; j++)
    b.box(
      'plain',
      x + Math.cos(j) * 3,
      y + 0.002 + j * 0.00025,
      z + 6 + Math.sin(j * 6) * 3,
      0.23,
      0.002,
      0.32,
      0xc7bd9f,
      false,
      j,
    )
  for (const side of [-1, 1]) {
    wall(side * 6.6, 9.39, 0.19, 2.66)
    wall(side * 6.6, 3.29, 0.19, 6.02)
    if (side > 0) wall(10.17, 0.33, 7.14, 0.18)
    b.box('cement', x + side * 6.6, y + 2.38, z + 7.18, 0.19, 2.11, 1.76, 0xa89e8f)
    const o = room('office')
    const shift = z < -300 ? 0.42 : z > 0 ? -0.32 : 0
    o.table(side * 10.48, 4.3 + shift, 2.5, 'hardware')
    o.place('drawer', side * 8.79, 4.3 + shift, 0.72, 0.74, 0.72, 'enamel', 0x898a79)
    if (side < 0) o.rack(-12.64, 2.02, 1.45)
    else o.rack(10, 1.15, 3.1)
    o.place('filingCabinet', side * 12.95, 7.51, 0.96, 1.92, 0.87, 'metal')
    o.place('locker', side * 12.95, 8.51, 0.96, 2.28, 0.95, 'metal')
    o.place('chair', side * 10, 3.3 + shift, 0.78, 0.56, 0.64, 'metal')
    label('BÜRO', side * 6.6, 6.37, 1.25)
    fixture(b, x + side * 9, y + 4.49, z + 5.7, true)
    mark(b, 'paper', x + side * 10, y + 0.004, z + 5.7, 2.15, 1.34)
  }
  // Three secure rooms share the back corridor.
  wall(-4, -7.9, 0.22, 6)
  wall(4, -7.9, 0.22, 6)
  b.box('cement', x, y + 2.3, z - 4.95, 27.7, 2.2, 0.24, 0xa89e8f)
  b.box('veneer', x + 0.2, y, z + 5.25, 4.99, 0.788, 0.64, 0x996d55, false)
  b.instance('tube', 'hardware', x - 1.1, y + 0.902, z + 5.24, 0.26, 0.044, 0.26, 0x464135)
  b.instance('tube', 'hardware', x - 1.1, y + 1.105, z + 5.24, 0.039, 0.37, 0.039, 0xb39f77)
  b.instance('tube', 'enamel', x - 1.1, y + 1.34, z + 5.24, 0.32, 0.18, 0.32, 0x657361, 0, pi)
  b.instance('tube', 'bulb', x - 1.1, y + 1.242, z + 5.24, 0.303, 0.024, 0.303, 0xffe2a2)
  for (const s of [-1, 1])
    b.box('hardware', x + 0.2, y + (s < 0 ? 0.09 : 0.67), z + 5.583, 4.98, 0.044, 0.043, 0x766951, false)
  b.sign('DANIŞMA', x + 0.2, y + 0.395, z + 5.584, 1.48, 0.302, 0, '#203546')
  for (const [X, W] of [
    [-11.75, 3.98],
    [-6.125, 4.25],
    [-2.39, 3.22],
    [2.39, 3.22],
    [6.11, 4.22],
    [11.76, 3.96],
  ])
    b.box('cement', x + X, y, z - 4.95, W, 2.3, 0.2, 0xa89e8f)
  b.door(x - 9, y, z - 4.95, 1.5)
  b.door(x, y, z - 4.95, 1.56)
  b.door(x + 9, y, z - 4.95, 1.56, 'lockedArmory')
  label('KANIT ODASI', -9, -4.79)
  label('SORGULAMA', 0, -4.79)
  const door = b.space.doors.at(-1)
  door.lockedSign = b.sign('KİLİTLİ — SİLAH ODASI', x + 9, y + 2.86, z - 4.77, 5, 0.68, 0, '#782814')
  door.openSign = b.sign('SİLAH ODASI', x + 9, y + 2.86, z - 4.77, 5, 0.68, 0, '#224534')
  const ev = room('evidence', 3)
  ev.rack(-10, -10, 5)
  ev.rack(-6, -8, 2)
  for (let i = 0; i < 3; i++) ev.place('evidence', -12.41 + i, -8, 0.94, 0.74, 0.8, i ? '@box' : '@crate')
  const q = room('interrogation')
  q.table(0, -8, 2.1, 'metal')
  for (const v of [-1, 1]) q.place('chair', 0, -8 + v, 0.54, 0.57, 0.55, 'metal')
  b.box('metal', x, y + 3.15, z - 8, 0.05, 1.35, 0.05, 0xffffff, false)
  b.lamps.push({ x, y: y + 2.96, z: z - 8, power: 9 })
  b.box('bulb', x, y + 3.04, z - 8, 0.72, 0.13, 0.37, 0xffdd98, false)
  const a = room('armoryRoom', 4)
  armoryRooms.push({ x: x + 9, y, z: z - 8, roomType: 'armoryRoom', lockedArmory: true })
  b.box('hardware', x + 8.5, y + 0.4, z - 10.55, 5.35, 1.6, 0.12, 0x4e524e, false)
  a.table(6.29, -6.02, 1.23, 'cement')
  for (let j = 0; j < 4; j++) {
    a.place('reinforcedLocker', 13, -6 - j, 1, 2.13, 0.99, 'metal')
    a.place('ammoCrate', 4.92, -6 - j, 0.89, 0.58, 0.78, '@crate')
    b.box('metal', x + 7 + j, y + 0.42, z - 9.675, 0.068, 1.38, 0.084, 0x4b463d, false)
    b.box('metal', x + 7 + j, y + 1.22, z - 9.5, 0.86, 0.05, 0.36, 0x484841, false)
    b.anchor(x + 7 + j, y + 1.27, z - 9.5, 'police', 'armoryRoom', 'weaponRack', 4, {
      item: j % 2 ? 'ammo' : 'pistol',
    })
  }
  for (let i = 0; i < 2; i++) {
    const X = -11.9 + i * 3.7
    wall(X - 1.85, -1.25, 0.18, 3.5)
    wall(X, -3, 3.7, 0.18)
    for (let j = 0; j <= 16; j++)
      if (Math.abs(j - 8) > 3)
        b.box('metal', x + X + (j - 8) * 0.222, y, z + 0.48, 0.062, 4.5, 0.075, 0x736454)
    b.door(x + X, y, z + 0.48, 1.6, 'cell')
    room('cell').place('cot', X, -2.4, 2.54, 0.46, 0.83, 'cement')
    b.box('metal', x + X, y + 0.01, z - 2.63, 0.45, 0.02, 0.45, 0x392e28, false)
  }
  wall(-6.35, -1.25, 0.19, 3.5)
  b.box('metal', x - 10.05, y + 2.34, z + 0.477, 7.3, 0.68, 0.1, 0x51493c, false)
  label('NEZARETHANE', -10, 0.59)
  b.ladder(x + 12, y, z - 4.65, y + 4.7, 1, true)
}
