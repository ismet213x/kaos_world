import * as T from 'three'
import { safeZones } from '../core/config.js'
import { getTerrainHeight as terrain } from '../world/terrain.js'
import { intersects, surface } from '../player/space.js'

export const V = T.Vector3
export const safeAt = (p) =>
  safeZones.some((s) => Math.hypot(p.x - s.x, p.z - s.z) < s.radius && Math.abs(p.y - s.y) < 1.2)
export const eyes = (p, offset = p.eye) => new V(p.x, p.y + offset, p.z)
const aimAngle = new T.Euler()
export const aim = (p) => new V(0, 0, -1).applyEuler(aimAngle.set(p.pitch, p.yaw, 0, 'YXZ'))
export function floorAt(space, x, y, z, r = 0.07, near = space.nearby(x, z, r + 0.1)) {
  let floor = terrain(x, z)
  for (const b of near)
    if (intersects(b, x, z, r)) {
      const h = surface(b, x, z)
      if (h <= y + 0.001 && h > floor) floor = h
    }
  return floor
}
export function clearAt(near, x, y, z, h = 1.83, r = 0.32) {
  return !near.some((b) => {
    if (!intersects(b, x, z, r)) return false
    const top = surface(b, x, z)
    return top > y + 0.005 && top - b.h < y + h - 0.005
  })
}
const leafRay = new T.Raycaster(),
  leafHits = []
const sharedRay = new T.Ray()
const box = new T.Box3(),
  pt = new V()
// Clip the segment against nearby solid cells and live door leaves before testing actors.
export function trace(space, from, dir, length) {
  const ray = sharedRay.set(from, dir)
  let distance = length,
    material = null,
    solid = null
  function check(b) {
    const rise = Math.abs(b.slope || 0) / 2
    box.min.set(b.x0, b.y - rise, b.z0)
    box.max.set(b.x1, b.top + rise, b.z1)
    if (!ray.intersectBox(box, pt)) return
    let d = pt.distanceTo(from)
    if (b.slope) {
      const slope = b.slope / (b.axis === 'x' ? b.w : b.d)
      const rate = dir.y - slope * dir[b.axis]
      const plane = b.top + slope * (from[b.axis] - b[b.axis])
      if (Math.abs(rate) > 0.00001) d = Math.max(d, (plane - (rate > 0 ? b.h : 0) - from.y) / rate)
      ray.at(d, pt)
      if (
        !box.containsPoint(pt) ||
        pt.y < surface(b, pt.x, pt.z) - b.h - 0.001 ||
        pt.y > surface(b, pt.x, pt.z) + 0.001
      )
        return
    }
    if (d < distance) {
      distance = d
      material = b.material
      solid = b
    }
  }
  for (const door of space.doors) {
    if (Math.abs(door.x - from.x) > length + 2 || Math.abs(door.z - from.z) > length + 2) continue
    if (!door.pivot) {
      check(door.body)
      continue
    }
    const b = door.body
    box.min.set(b.x0 - 0.06, b.y, b.z0 - 0.06)
    box.max.set(b.x1 + 0.06, b.top, b.z1 + 0.06)
    if (!ray.intersectBox(box, pt)) continue
    leafRay.set(from, dir)
    leafRay.far = distance
    leafHits.length = 0
    door.pivot.updateMatrixWorld()
    leafRay.intersectObjects(door.pivot.children, false, leafHits)
    if (leafHits.length) {
      distance = leafHits[0].distance
      solid = door.body
      material = solid.material
    }
  }
  let last = -Infinity
  for (let d = 0; d <= distance + 0.25; d += 0.25) {
    ray.at(Math.min(distance, d), pt)
    if (pt.y <= terrain(pt.x, pt.z)) {
      distance = Math.min(distance, d)
      material = 'rock'
      solid = null
      break
    }
    const key = Math.floor(pt.x / 8) * 1000 + Math.floor(pt.z / 8)
    if (key !== last) {
      last = key
      const list = space.cells.get(key)
      if (list) for (const b of list) check(b)
    }
  }
  return { distance, material, solid, point: ray.at(distance, new V()) }
}
export function visible(space, a, b) {
  const v = b.clone().sub(a),
    d = v.length()
  return !trace(space, a, v.normalize(), d - 0.01).material
}
