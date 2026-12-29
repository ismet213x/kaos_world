import { V, trace, eyes, safeAt, floorAt } from '../combat/queries.js'
import { joint, part } from './shapes.js'
import { emit } from '../core/state.js'
const up = new V(0, 1, 0),
  dir = new V(),
  point = new V(),
  still = new V()
export class Acid {
  shots = []
  pools = []
  constructor(space, fx) {
    this.space = space
    this.fx = fx
  }
  launch(origin, p) {
    if (safeAt(p)) return
    const root = joint(null, ...origin.toArray())
    part(root, 'glob', 0x98b333, 0, 0, 0, 0.146, 0.342, 0.142)
    part(root, 'core', 0xb5ea27, 0.019, 0.036, 0.018, 0.106, 0.221, 0.111)
    for (let i = 0; i < 12; i++) {
      const r = 0.046 + 0.009 * i,
        w = 0.006 + (0.009 * (i % 3)) / 2
      part(
        root,
        'drop',
        i % 3 ? 0x627e1b : 0xa2bd33,
        r * Math.cos(i * 2.4),
        -0.084 - 0.022 * i,
        r * Math.sin(i * 2.4),
        w,
        w * 4.8,
        w,
      )
    }
    const t = Math.max(0.46, origin.distanceTo(eyes(p)) / 16)
    const v = eyes(p, 0.84)
      .sub(origin)
      .multiplyScalar(1 / t)
    // Snapshot the target once. Only gravity acts on the shot after release.
    v.y += 5 * t
    root.quaternion.setFromUnitVectors(up, dir.copy(v).normalize())
    this.shots.push({ root, v, age: 0, trail: 0 })
    emit('sound', 'spit')
  }
  splash(p) {
    emit('sound', 'acid')
    this.fx.puff(p, 0x87a82a, 29, up, 0.017, 0.46, 8, 'drop')
    this.fx.puff(p, 0x94af45, 5, still, 0.46, 0.75, -0.6, 'vapor')
    const y = floorAt(this.space, p.x, p.y + 0.08, p.z)
    if (y < p.y - 3 || safeAt({ x: p.x, y, z: p.z })) return
    const root = joint(null, p.x, y + 0.038, p.z)
    const h = (x, z) => floorAt(this.space, x, y + 0.35, z, 0.018)
    const dx = h(p.x - 0.31, p.z) - h(p.x + 0.31, p.z)
    const dz = h(p.x, p.z - 0.31) - h(p.x, p.z + 0.31)
    if (Math.hypot(dx, dz) < 0.83) root.quaternion.setFromUnitVectors(up, dir.set(dx, 0.62, dz).normalize())
    const decal = part(root, 'acidSpot', 0x708624, 0, 0, 0, 5.86, 5.73, 1)
    decal.rotation.set(-Math.PI / 2, 0, Math.random() * 6)
    for (let i = 0; i < 38; i++) {
      const r = 1.79 * Math.sqrt(i / 38)
      part(
        root,
        'drop',
        i % 3 ? 0x9fb844 : 0x4e6b24,
        r * Math.sin(i * 2.4),
        0.004,
        r * Math.cos(i * 2.4),
        0.021 + 0.009 * (i % 3),
        0.022,
        0.028,
      )
    }
    this.pools.push({ root, age: 0, tick: 0, bubble: 0 })
    if (this.pools.length > 14) this.pools.shift()
  }
  tick(dt, p, damage) {
    for (const s of this.shots) {
      s.age += dt
      s.trail -= dt
      const pos = s.root.position
      s.v.y -= 10 * dt
      const ray = trace(this.space, pos, dir.copy(s.v).normalize(), s.v.length() * dt)
      pos.copy(ray.point)
      s.root.quaternion.setFromUnitVectors(up, dir)
      if (s.trail <= 0) {
        this.fx.puff(pos, 0x69851a, 3, dir, 0.012, 0.225, 4, 'drop')
        this.fx.puff(pos, 0xa9c26d, 1, still, 0.205, 0.249, -0.4, 'vapor')
        s.trail = 0.023
      }
      const impact = Math.hypot(pos.x - p.x, pos.z - p.z) < 0.38 && pos.y >= p.y && pos.y <= p.y + p.height
      if (safeAt(pos) || (safeAt(p) && impact)) s.age = 6
      else if (ray.material || impact) {
        if (impact) damage(15)
        this.splash(pos)
        s.age = 6
      }
    }
    this.shots = this.shots.filter((s) => s.age < 5)
    for (const a of this.pools) {
      a.age += dt
      a.tick -= dt
      a.bubble -= dt
      const q = a.root.position
      for (let j = 1; j < a.root.children.length; j++)
        a.root.children[j].scale.y = 0.007 + 0.024 * Math.max(0, Math.sin(a.age * 13 + j * 4.64))
      if (a.bubble <= 0) {
        point
          .set(Math.sin(a.age * 4) * 1.42, 0.074, Math.cos(a.age * 8))
          .applyQuaternion(a.root.quaternion)
          .add(q)
        this.fx.puff(point, 0xa6b93b, 2, still, 0.009, 0.33, 9, 'drop')
        this.fx.puff(point, 0x9ba751, 1, still, 0.32, 0.81, -0.27, 'vapor')
        a.bubble = 0.127
      }
      if (a.tick <= 0) {
        if (Math.hypot(q.x - p.x, q.z - p.z) < 1.91 && Math.abs(q.y - p.y) < 0.47 && !safeAt(p)) damage(3)
        a.tick = 0.5
      }
    }
    this.pools = this.pools.filter((a) => a.age < 4.5)
  }
}
