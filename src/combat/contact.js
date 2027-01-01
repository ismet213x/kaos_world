import * as T from 'three'
import { swing } from './weapons.js'
import { anchor } from './arrows.js'
import { emit, state } from '../core/state.js'
import { smooth } from '../core/config.js'
import { visible } from './queries.js'

const V = T.Vector3,
  up = new V(0, 1, 0),
  front = new V(0, 0, 1),
  pos = new V(),
  axis = new V()
const tangent = new V(),
  turn = new T.Quaternion()
const materials = new Map()
const sheet = new T.PlaneGeometry()
const limit = () =>
  state.quality === 'ultraLow' ? 8 : state.quality === 'low' ? 14 : state.quality === 'high' ? 40 : 28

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
  mark(h, dir, profile) {
    if (!state.gore || h.actor.missing[h.zone]) return
    while (this.marks.length >= limit()) this.releaseMark(0)
    const s = tracked(h),
      mat = stain(profile.type)
    const mesh = (s.node = this.spare.pop() || new T.Mesh(sheet, mat.clone()))
    mesh.material.map = mat.map
    mesh.material.opacity = 1
    const normal = h.normal || axis.copy(dir).negate()
    mesh.quaternion.setFromUnitVectors(front, normal)
    // Use the strike tangent in the surface plane, including backhand cuts.
    tangent.copy(dir).applyQuaternion(turn.copy(mesh.quaternion).invert())
    mesh.rotateZ(Math.atan2(tangent.y, tangent.x) + (Math.random() - 0.5) * 0.16)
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
    this.mark(h, dir, profile)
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
      const node = new T.Group()
      node.name = 'meleeContact'
      this.weapons.set(key, { art, node, tip: box.max.y * art.scale.y })
    }
    const { art, node, tip } = this.weapons.get(key)
    s.node = node
    node.add(art)
    art.visible = true
    art.position.set(0, timing.depth - tip, 0)
    const ray = c.direction()
    const hitPose = swing(c.attack, c.attack.duration * (c.attack.peak ?? 0.4))
    const entry = hitPose.direction
    // Use the same shaft and bevel as the animated strike in the world lens.
    // Never align the shaft to the impact vector: slashes travel edge-first.
    node.quaternion.setFromUnitVectors(up, entry)
    node.rotateY(hitPose.roll)
    if (c.camera && c.camera.position.distanceTo(c.origin()) < 0.45)
      node.quaternion.premultiply(c.camera.quaternion)
    else node.quaternion.premultiply(turn.setFromUnitVectors(front, axis.copy(ray).negate()))
    entry.copy(up).applyQuaternion(node.quaternion)
    const slide = dir.clone().applyQuaternion(turn.copy(node.quaternion).invert())
    slide.y = 0
    if (c.attack.stroke === 'thrust') slide.multiplyScalar(0)
    s.localRotation = s.bone.getWorldQuaternion(new T.Quaternion()).invert().multiply(node.quaternion)
    Object.assign(s, {
      art,
      model,
      tip,
      timing,
      entry,
      slide,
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
        axis
          .copy(s.entry)
          .negate()
          .addScaledVector(tangent.copy(s.slide).applyQuaternion(s.node.quaternion), 0.68)
          .normalize(),
        0.016,
        0.31,
        8,
        'drop',
      )
    }
    emit('sound', s.full ? 'tear' : 'pluck')
    c.shake = Math.max(c.shake, s.full ? 0.135 : 0.061)
    s.attack.extracted = true
    c.model.pullback = s.mace ? 0.119 : 0.079
    c.model.pullbackDuration = c.model.pullback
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
      else if (m.age > 39) m.node.material.opacity = smooth((45 - m.age) / 6)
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
    const withdraw = smooth((age - tm.pull) / (tm.end - tm.pull))
    const tug = smooth((age - tm.stop) / (tm.pull - tm.stop))
    s.draw = withdraw
    s.actor.snag = tug * (1 - withdraw) * (s.full ? 1 : 0.54)
    // Let the target drag the weapon a little, but do not inherit the head's
    // entire flinch. Draw along the incoming cut instead of levering upward.
    s.node.quaternion.slerp(s.entryRotation, s.mace ? 0.76 : 0.84)
    const drag = (s.mace ? 0.014 : 0.033) * tug + (s.mace ? 0.043 : 0.117) * withdraw
    s.art.position.copy(s.slide).multiplyScalar(drag)
    s.art.position.y = tm.depth - s.tip - (tm.depth + (s.mace ? 0.087 : 0.042)) * withdraw
  }
}
