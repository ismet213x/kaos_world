import * as T from 'three'
import { weapons } from '../core/assets.js'
import { emit } from '../core/state.js'
import { V, trace } from './queries.js'

const forward = new V(0, 0, -1),
  dir = new V(),
  delta = new V()
const local = new T.Matrix4()
export function anchor(hit) {
  const a = hit.actor
  if (a.boss) return a.actor.root.getObjectByName(hit.zone === 'head' ? 'Head' : 'Chest')
  const bones = a.rig.bones
  const side = hit.zone.startsWith('left') ? 'left' : 'right'
  const candidates = hit.zone.endsWith('Arm')
    ? ['UpperArm', 'Forearm', 'Hand']
    : hit.zone.endsWith('Leg')
      ? ['Thigh', 'Shin', 'Foot']
      : null
  if (!candidates) return bones[{ head: 'head', gut: 'lowerSpine', sac: 'neck' }[hit.zone] || 'chest']
  let best,
    dist = Infinity
  for (const k of candidates) {
    const joint = bones[side + k]
    const d = joint.getWorldPosition(delta).distanceToSquared(hit.point)
    if (d < dist) {
      dist = d
      best = joint
    }
  }
  return best
}
// Keep the projectile outside the instanced zombie rig. Its transform is stored
// relative to a joint and follows the same joint during the collapse.
export class Arrows {
  constructor(scene) {
    this.scene = scene
    this.list = []
  }
  clear() {
    for (const s of this.list) s.mesh.removeFromParent()
    this.list.length = 0
  }
  launch(c, draw) {
    if (!c.inventory.take('arrow')) return
    const mesh = weapons.arrow?.clone() ?? new T.Group()
    if (this.list.length >= 64) this.list.shift().mesh.removeFromParent()
    this.scene.add(mesh)
    const w = c.weapon()
    const v = c.direction().multiplyScalar(11 + 54 * draw)
    const pos = c.origin()
    mesh.position.copy(pos)
    mesh.visible = false
    this.list.push({ mesh, v, w: { ...w, damage: w.damage * (0.105 + 0.895 * draw) }, pos, range: 0, age: 0 })
    c.wear(0.48)
    c.cool = 0.46
    c.recoil = 0.32
    emit('sound', 'looseArrow')
  }
  tick(c, dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const s = this.list[i],
        m = s.mesh
      s.age += dt
      if (s.anchor) {
        const a = s.actor
        if (
          (a.boss
            ? c.ai.encounters?.active === a || (c.ai.encounters?.shield === a && a.active && !a.dead)
            : a.rig === s.rig && (a.dead ? c.ai.corpses : c.ai.live).includes(a)) &&
          !a.missing[s.zone]
        ) {
          local.multiplyMatrices(s.anchor.matrixWorld, s.offset).decompose(m.position, m.quaternion, m.scale)
          m.visible = a.boss || c.ai.skins.used.has(a.rig)
          continue
        }
      } else if (s.stuck) {
        if (s.age < 18) continue
      } else if (s.age < 6 && s.range < s.w.reach) {
        const { pos, v } = s
        delta.copy(v).multiplyScalar(dt)
        delta.y -= 4.905 * dt * dt
        v.y -= 9.81 * dt
        dir.copy(delta).normalize()
        const wall = trace(c.space, pos, dir, delta.length())
        const h = c.ai.closest(pos, dir, wall.distance, false, 0, null, true)
        s.range += h?.distance ?? wall.distance
        m.quaternion.setFromUnitVectors(forward, dir)
        m.position.copy(h?.point ?? wall.point)
        m.visible = s.range > 0.86 || !!h
        if (h) {
          h.distance = s.range
          if (h.blocked) {
            c.confirmHit(h, s.w, dir)
            m.removeFromParent()
            this.list.splice(i, 1)
            continue
          }
          s.anchor = anchor(h)
          s.actor = h.actor
          s.rig = h.actor.rig
          s.zone = h.zone
          m.position.addScaledVector(dir, 0.112)
          m.updateMatrix()
          s.anchor.updateWorldMatrix(true, false)
          s.offset = s.anchor.matrixWorld.clone().invert().multiply(m.matrix)
          c.confirmHit(h, s.w, dir)
        } else if (wall.material) {
          m.position.addScaledVector(dir, 0.05)
          s.stuck = true
          emit('sound', 'arrowWood')
        } else pos.copy(wall.point)
        continue
      }
      m.removeFromParent()
      this.list.splice(i, 1)
    }
  }
}
