import * as T from 'three'
import { bladeRoll } from './weapons.js'
import { anchor } from './arrows.js'
import { emit, state } from '../core/state.js'
import { smooth } from '../core/config.js'
import { visible } from './queries.js'
import { knockOff } from '../ai/damage.js'

const V = T.Vector3,
  up = new V(0, 1, 0),
  front = new V(0, 0, 1),
  pos = new V(),
  axis = new V()
const correction = new V(),
  eyeLine = new V(),
  sideways = new V(),
  turn = new T.Quaternion()
const materials = new Map()
const sheet = new T.PlaneGeometry()
const limit = () => (state.quality === 'ultraLow' ? 8 : state.quality === 'low' ? 14 : 32)

// Small alpha masks shared by the whole pool. The centre is always at the hit.
function stain(kind) {
  if (materials.has(kind)) return materials.get(kind)
  const n = 64,
    data = new Uint8Array(n * n * 4)
  for (let j = 0; j < n * n; j++) {
    const x = ((j % n) - 32) / 32,
      y = ((j >> 6) - 32) / 32
    const noise = Math.sin(x * 21 + Math.cos(6 * y)) * Math.cos(y * 38 + 7 * x)
    const r = Math.hypot(x, y) + 0.088 * noise
    const cut = Math.abs(y + 0.053 * Math.sin(7 * x) + 0.02 * noise)
    const hole = Math.min(
      r,
      Math.hypot(x - 0.38, y + 0.29),
      Math.hypot(x + 0.32, y - 0.36),
      Math.hypot(x + 0.29, y + 0.32),
    )
    const core =
      kind === 'puncture'
        ? smooth((0.188 - hole) * 9)
        : kind === 'slash'
          ? smooth((0.15 - cut) * 12)
          : smooth((0.65 - r) * 2)
    data.set(
      [46 + 65 * core, 9 + 6 * core, 19, Math.round(244 * smooth((1 - r) * 4) * (0.42 + core * 0.58))],
      4 * j,
    )
  }
  const map = new T.DataTexture(data, n, n)
  map.colorSpace = T.SRGBColorSpace
  map.magFilter = map.minFilter = T.LinearFilter
  map.needsUpdate = true
  const mat = new T.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  })
  materials.set(kind, mat)
  return mat
}
function tracked(h) {
  const bone = anchor(h)
  return {
    bone,
    actor: h.actor,
    rig: h.actor.rig,
    zone: h.zone,
    local: bone.worldToLocal(h.point.clone()),
    age: 0,
  }
}
function present(c, s) {
  const a = s.actor
  return s.rig === a.rig && !a.missing[s.zone] && (a.dead ? c.ai.corpses : c.ai.live).includes(a)
}
function follow(s) {
  s.node.position.copy(s.local).applyMatrix4(s.bone.matrixWorld)
  s.bone.getWorldQuaternion(s.node.quaternion).multiply(s.localRotation)
}

export class ContactFX {
  constructor(scene) {
    this.scene = scene
    this.marks = []
    this.spare = []
    this.weapons = new Map()
    this.latch = null
  }
  releaseMark(i) {
    const mark = this.marks.splice(i, 1)[0]
    mark.node.removeFromParent()
    this.spare.push(mark.node)
  }
  clear() {
    this.end()
    while (this.marks.length) this.releaseMark(0)
  }
  mark(h, dir, profile, combo) {
    if (!state.gore || h.actor.missing[h.zone]) return
    while (this.marks.length >= limit()) this.releaseMark(0)
    const s = tracked(h),
      mat = stain(profile.type)
    const mesh = (s.node = this.spare.pop() || new T.Mesh(sheet, mat))
    mesh.material = mat
    const normal = h.normal || axis.copy(dir).negate()
    mesh.quaternion.setFromUnitVectors(front, normal)
    mesh.rotateZ(combo % 2 ? 0.63 : -0.63)
    const size = (h.zone === 'head' ? 0.093 : 0.135) * (0.84 + 0.16 * profile.power)
    mesh.scale.set(size, profile.type === 'slash' ? size * 0.43 : size, 1)
    s.localRotation = s.bone.getWorldQuaternion(new T.Quaternion()).invert().multiply(mesh.quaternion)
    s.local.copy(s.bone.worldToLocal(pos.copy(h.point).addScaledVector(normal, 0.003)))
    follow(s)
    this.scene.add(mesh)
    this.marks.push(s)
  }
  begin(c, h, w, dir, profile) {
    if (h.actor.boss || h.actor.missing[h.zone]) return
    this.mark(h, dir, profile, c.attack?.combo || 0)
    if (!profile.catch || !c.attack || c.p.flying) return
    const model = c.model.models[c.slot]
    if (!model || model !== c.model.models[w.id === 'mace' ? 2 : 0]) return
    this.end()
    const s = tracked(h)
    const timing = profile.catch
    const key = w.id
    // Only the art is cloned. Never inherit the camera/grip transform.
    if (!this.weapons.has(key)) {
      const art = model.group.clone(true)
      art.position.set(0, 0, 0)
      art.quaternion.identity()
      art.scale.setScalar(1)
      const box = new T.Box3().setFromObject(art, true)
      const length = box.max.y - box.min.y
      art.scale.setScalar(0.755 / length)
      this.weapons.set(key, { art, tip: box.max.y * art.scale.y })
    }
    const { art, tip } = this.weapons.get(key)
    const node = (s.node = new T.Group())
    node.name = 'meleeContact'
    node.add(art)
    art.visible = true
    art.position.y = timing.depth - tip
    const ray = c.direction()
    // Keep most of the handle on the near side, angling it into the swing.
    const side = c.attack.combo === 1 ? -1 : 1
    const entry = ray.clone().lerp(dir, profile.mace ? 0.71 : 0.91)
    entry.y += profile.mace ? 0.61 : 0.31 + side * 0.105
    if (h.normal) entry.addScaledVector(h.normal, profile.mace ? -0.31 : -0.115)
    entry.normalize()
    node.quaternion.setFromUnitVectors(up, entry)
    node.rotateY(profile.mace ? side * 1.07 : bladeRoll(c.attack.combo))
    s.localRotation = s.bone.getWorldQuaternion(new T.Quaternion()).invert().multiply(node.quaternion)
    Object.assign(s, {
      art,
      model,
      tip,
      timing,
      entry,
      side,
      entryRotation: node.quaternion.clone(),
      start: ray,
      slot: c.slot,
      dead: h.actor.dead,
      attack: c.attack,
      mace: profile.mace,
      full: profile.full,
      draw: 0,
    })
    follow(s)
    this.latch = s
    this.scene.add(node)
    model.group.visible = false
    if (state.gore) c.fx.puff(h.point, 0x852025, profile.full ? 12 : 5, dir, 0.014, 0.26, 8, 'drop')
  }
  end(c, eject = false) {
    const s = this.latch
    if (!s) return
    this.latch = null
    if (s.rig === s.actor.rig) s.actor.snag = 0
    s.node.removeFromParent()
    s.art.removeFromParent()
    s.model.group.visible = true
    if (!eject) return
    if (state.gore) {
      c.fx.puff(
        s.node.position,
        0x84121b,
        s.full ? 14 : 5,
        axis.copy(s.entry).negate(),
        0.016,
        0.31,
        8,
        'drop',
      )
      if (s.dead && s.zone === 'head' && !s.actor.missing.head) {
        // The knees have already started buckling while the weapon was lodged.
        s.actor.immediateCollapse = true
        knockOff(s.actor, 'head', s.entry, c.fx, true)
        c.lootWorld.stats.limbs++
        c.severKick = 0.18
      }
    }
    emit('sound', s.full ? 'tear' : 'pluck')
    c.shake = Math.max(c.shake, s.full ? 0.135 : 0.061)
    s.attack.extracted = true
    c.model.pullback = 0.095
  }
  alignToPose() {
    // The render pose can advance after the simulation has resolved a hit.
    for (const mark of this.marks) follow(mark)
    const s = this.latch
    if (s) s.node.position.copy(s.local).applyMatrix4(s.bone.matrixWorld)
  }
  tick(c, dt) {
    for (let i = this.marks.length - 1; i >= 0; i--) {
      const m = this.marks[i]
      if (!state.gore || !present(c, m) || (m.age += dt) > 45 || i >= limit()) this.releaseMark(i)
    }
    const s = this.latch
    if (!s) return
    const age = (s.age += dt),
      tm = s.timing
    if (
      c.p.flying ||
      c.p.health <= 0 ||
      c.slot !== s.slot ||
      s.attack !== c.attack ||
      !present(c, s) ||
      s.dead !== s.actor.dead ||
      c.direction().dot(s.start) < 0.57 ||
      age >= tm.limit
    ) {
      this.end()
      return
    }
    follow(s)
    const eye = c.origin()
    if (
      s.node.position.distanceTo(eye) > s.attack.weapon.reach + 0.48 ||
      !visible(c.space, eye, s.node.position)
    ) {
      this.end()
      return
    }
    if (age >= tm.end) {
      this.end(c, true)
      return
    }
    const lift = smooth((age - tm.pull) / (tm.end - tm.pull))
    const tug = smooth(
      (age - (s.full && s.mace ? 0.165 : tm.stop)) / (tm.pull - (s.full && s.mace ? 0.165 : tm.stop)),
    )
    s.draw = lift
    s.actor.snag = tug * (1 - lift) * (s.full ? 1 : 0.54)
    if (!s.mace) {
      // Keep the edge planted as the victim turns. Lever sideways, then
      // draw the cutting edge free on a short curve toward the shoulder.
      const lever = s.actor.snag
      const flick = Math.sin(Math.PI * lift)
      s.node.quaternion.slerp(s.entryRotation, 0.82)
      s.node.rotateZ(s.side * (0.17 * lever - 0.21 * flick))
      s.node.rotateY(s.side * (0.09 * lever - 0.14 * lift))
      s.node.rotateX(-0.09 * lever + 0.12 * flick)
      s.art.position.y = tm.depth - s.tip - (tm.depth + 0.082) * lift
      return
    }
    s.art.position.y = tm.depth - s.tip - (tm.depth + 0.13) * lift
    // Keep the handle in the player's grasp even when the contact bone whips sideways.
    s.node.rotateX((s.full ? 0.112 : 0.065) * s.actor.snag)
    s.node.rotateZ(-0.12 * lift)
    const expected = axis.copy(up).applyQuaternion(s.node.quaternion)
    const bend = expected.angleTo(s.entry)
    correction
      .copy(s.entry)
      .lerp(expected, Math.min(1, 0.22 / Math.max(0.001, bend)))
      .normalize()
    // Keep the two points on the shaft distinct on screen even as the victim recoils.
    eyeLine.subVectors(s.node.position, eye).normalize()
    sideways.crossVectors(eyeLine, up).normalize()
    if (s.entry.dot(sideways) > 0) sideways.negate()
    const clearance = 0.44
    correction.addScaledVector(sideways, Math.min(0, -clearance - correction.dot(sideways))).normalize()
    s.node.quaternion.premultiply(turn.setFromUnitVectors(expected, correction))
  }
}
