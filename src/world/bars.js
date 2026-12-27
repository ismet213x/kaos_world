import { Vector3 } from 'three'
import { getTerrainHeight } from './terrain.js'

function timber(b, x, y, z, nx, open = false) {
  const width = open ? 2.8 : 2.4
  const bar = b.space.registerBar({ x, y, z, width, nx, nz: 0, open, canMountTop: false })
  bar.segments = []
  b.instance('cube', 'wood', x, y, z, 0.14, 0.15, width, 0x926d4b).push(bar)
  b.instance('cube', 'wood', x, y + 0.0795, z, 0.117, 0.009, width * 0.72, 0xdac597).push(bar)
  for (const side of [-1, 1]) {
    const Z = z + side * (width / 2 - 0.09)
    b.box('metal', x, y - 0.085, Z, 0.163, 0.18, 0.122, 0x584433, false)
    b.box('plain', x, y - 0.078, Z - side * 0.185, 0.146, 0.16, 0.107, 0xd99531, false)
    if (!open) {
      b.box('wood', x - 0.45 * nx, y - 0.08, Z, 0.84, 0.16, 0.128, 0x775138, false)
      b.box('metal', x - 0.842 * nx, y - 0.58, Z, 0.09, 0.77, 0.23, 0x433e37, false)
      b.beam(
        new Vector3(x - 0.82 * nx, y - 0.51, Z),
        new Vector3(x - 0.065 * nx, y - 0.07, Z),
        0.093,
        'wood',
        0x795940,
      )
      for (const dy of [-0.48, 0.11])
        b.box('metal', x - 0.78 * nx, y + dy, Z, 0.076, 0.068, 0.068, 0x978670, false)
    }
  }
  return bar
}
export function facade(b, house, nx, half = 6) {
  const { x, z, y, top } = house
  const previous = b.range
  b.range = 60
  const X = x + nx * (half + 0.88)
  const n = Math.max(1, Math.round((top - y + 0.25) / 2.58) - 1)
  let last
  for (let i = 0; i < n; i++) {
    const bar = timber(b, X, y + 2.46 + i * ((top - y + 0.36 - 2.46) / n), z, nx)
    bar.building = house
    if (last) last.chainHint = bar
    last = bar
  }
  last.chainHint = { x: x + nx * (half - 0.48), z, y: top + 0.49, canMountTop: true }
  b.box('plain', x + nx * (half + 0.002), top + 0.27, z, 0.013, 0.117, 1.51, 0xe49939, false)
  b.range = previous
}
export function streetBars(b, homes, town) {
  // The centre timber hangs from a shop gantry, with equal length jumps to both rows.
  const { x, z } = town
  const left = homes.find((a) => a.x === x - 13 && a.z === z - 16)
  const right = homes.find((a) => a.x === x + 13 && a.z === z - 16)
  if (!left || !right) return
  const Z = left.z,
    range = b.range
  b.range = 75
  const y = Math.min(left.y, right.y) + 2.46
  const high = Math.max(y + 2.5, Math.min(left.top, right.top) + 0.97)
  const levels = Math.max(1, Math.round((high - y) / 2.54))
  let previous
  for (let i = 0; i <= levels; i++) {
    const current = timber(b, x, y + ((high - y) * i) / levels, Z, 1, true)
    if (previous) previous.chainHint = current
    previous = current
  }
  for (const s of [-1, 1]) {
    const ground = getTerrainHeight(x + s * 5.43, Z + 1.31)
    b.box('metal', x + s * 5.43, ground, Z + 1.31, 0.15, high + 0.68 - ground, 0.15, 0x645047)
    b.box('metal', x, y - 0.02, Z + s * 1.31, 0.092, high - y + 0.73, 0.09, 0x4e493b, false)
    b.box('metal', x, high + 0.63, Z + s * 1.31, 11.18, 0.15, 0.15, 0x655648, false)
    b.box('metal', x + s * 5.43, high + 0.61, Z, 0.16, 0.16, 2.79, 0x605242, false)
  }
  b.sign('ÇARŞI', x + 2.9, high + 0.22, Z + 1.32, 3.7, 0.74, 0, '#674536')
  b.range = range
}
export function awning(b, x, y, z, balcony) {
  // The solid top still uses the ordinary mantle path when there is headroom.
  b.box('wood', x, y + 2.46, z + 7.89, 2.66, 0.15, 0.14, 0xae8763, false)
  const bar = b.space.registerBar({
    x,
    y: y + 2.535,
    z: z + 7.89,
    width: 2.66,
    nx: 0,
    nz: 1,
    open: false,
    canMountTop: true,
  })
  bar.chainHint = { x, y: y + (balcony ? 3.423 : 2.744), z: z + 7.31, canMountTop: true }
}
