import { V, clearAt, floorAt, trace } from './queries.js'
import { part, joint, bottom } from '../ai/shapes.js'
import { emit, state } from '../core/state.js'
import { random, smooth } from '../core/config.js'
const rng = random(960)
const next = new V(),
  axis = new V(),
  flat = new V(),
  up = new V(0, 1, 0),
  normal = new V(),
  tmp = new V()
function settle(piece, space) {
  const { root, node } = piece,
    p = root.position
  axis.copy(up).applyQuaternion(node.quaternion)
  flat.set(axis.x, 0, axis.z)
  if (flat.lengthSq() < 0.001) flat.set(1, 0, 0)
  node.quaternion.premultiply(root.quaternion.setFromUnitVectors(axis, flat.normalize()))
  root.rotation.set(0, piece.spin.y * 2, 0)
  root.updateMatrixWorld(true)
  // Settle against the lowest rendered part, including bent elbows and boots.
  let shift = -Infinity
  root.traverseVisible((o) => {
    if (o.isMesh) {
      const positions = o.geometry.attributes.position
      const floor = floorAt(space, p.x, p.y + 0.15, p.z)
      for (let i = 0; i < positions.count; i++)
        shift = Math.max(shift, floor - tmp.fromBufferAttribute(positions, i).applyMatrix4(o.matrixWorld).y)
      return
    }
    if (!o.shape) return
    const m = o.matrixWorld.elements
    const floor = floorAt(space, m[12], p.y + 0.15, m[14])
    shift = Math.max(shift, floor - bottom(o))
  })
  if (isFinite(shift)) p.y += shift
}

export function recycle(list, max, player, forward) {
  if (list.length < max) return
  let index = 0,
    best = -Infinity
  for (let i = 0; i < list.length; i++) {
    const a = list[i],
      p = a.root.position,
      dx = p.x - player.x,
      dz = p.z - player.z
    const score =
      (a.looted ? 10000 : 0) +
      (dx * forward.x + dz * forward.z < 0 ? 500 : 0) +
      Math.hypot(dx, dz) +
      (a.age || 0) * 2
    if (score > best) {
      best = score
      index = i
    }
  }
  list.splice(index, 1)
}
export class Effects {
  pieces = []
  nearby = []
  particles = []
  marks = []
  jets = []
  spare = []
  retire(p) {
    if (p.mesh && this.spare.length < 280) this.spare.push(p)
  }
  constructor(space, player) {
    this.space = space
    this.player = player
  }
  discard(i) {
    const [piece] = this.pieces.splice(i, 1)
    piece.root.removeFromParent()
    piece.root.traverse((o) => {
      if (o.isMesh) o.geometry.dispose()
    })
  }
  clear() {
    while (this.pieces.length) this.discard(this.pieces.length - 1)
    this.pieces.length = this.particles.length = this.marks.length = this.jets.length = 0
  }
  trim(list, n) {
    const p = this.player
    recycle(list, n, p, new V(-Math.sin(p.yaw), 0, -Math.cos(p.yaw)))
  }
  fly(node, velocity, radius = 0.1, life = 42, kind = 'piece') {
    if (this.pieces.length >= 50) {
      const i = this.pieces.findIndex((a) => a.kind !== 'piece')
      this.discard(i < 0 ? 0 : i)
    }
    node.updateWorldMatrix(true, true)
    const root = joint(null)
    root.attach(node)
    root.position.copy(node.position)
    node.position.set(0, 0, 0)
    const ribbons = []
    if (kind === 'piece')
      node.traverse((o) => {
        if (o.name === 'ribbon') ribbons.push(o)
      })
    this.pieces.push({
      ribbons,
      trail: 0,
      root,
      node,
      v: velocity.clone(),
      radius,
      life,
      kind,
      age: 0,
      spin: new V(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize().multiplyScalar(7 + rng() * 7),
      rest: false,
    })
  }
  releaseCarry() {
    for (const part of this.pieces)
      if (part.carried) {
        part.carried = false
        part.v.set(0, -1, 0)
      }
  }
  puff(p, color, n = 6, impulse = new V(), size = 0.044, life = 0.35, gravity = 8, shape) {
    const low = state.quality === 'ultraLow' ? 0.36 : state.quality === 'low' ? 0.59 : 1
    n = Math.ceil(n * low)
    for (let j = 0; j < n; j++) {
      while (this.particles.length >= Math.round(280 * low)) this.retire(this.particles.shift())
      const reused = this.spare.pop(),
        root = reused?.root || joint(null),
        s = (rng() + 0.45) * size
      root.position.copy(p)
      root.scale.setScalar(1)
      const mesh = reused?.mesh || part(root, 'ball', color, 0, 0, 0, s, s, s)
      mesh.shape = shape || (color === 0xffc35a ? 'flash' : 'ball')
      mesh.scale.set(s, s * 1.3, s)
      mesh.tint.set(color)
      const v = (reused?.v || new V())
        .set(rng() - 0.5, rng() - 0.25, rng() - 0.5)
        .multiplyScalar(shape === 'vapor' ? 0.42 : shape === 'drop' && n === 1 ? 0.16 : 3)
        .addScaledVector(impulse, shape === 'drop' || shape === 'vapor' ? 1 : 0.3)
      if (shape === 'vapor') v.y += 0.29
      root.quaternion.identity()
      this.particles.push(
        Object.assign(reused || {}, {
          root,
          mesh,
          v,
          age: 0,
          life: life * (rng() * 0.6 + 0.7),
          gravity,
          streak: shape === 'drop' || color === 0x651e1c,
        }),
      )
    }
  }
  tracer(a, b) {
    const root = joint(null)
    root.position.lerpVectors(a, b, 0.5)
    root.lookAt(b)
    part(root, 'flash', 0xffe0a3, 0, 0, 0, 0.014, 0.014, a.distanceTo(b))
    this.particles.push({ root, v: new V(), age: 0, life: 0.054, gravity: 0 })
  }
  stain(p, size = 0.47, color = 0x511819) {
    this.trim(this.marks, 108)
    const y = floorAt(this.space, p.x, p.y + 0.12, p.z, 0.01)
    const root = joint(null, p.x, y + 0.012, p.z)
    const spot = part(root, 'spot', color, 0, 0, 0, size, size * 0.66, 1)
    spot.rotation.set(-Math.PI / 2, 0, rng() * 6)
    const h = (x, z) => floorAt(this.space, x, y + 0.1, z, 0.01)
    normal.set(h(p.x - 0.07, p.z) - h(p.x + 0.07, p.z), 0.14, h(p.x, p.z - 0.07) - h(p.x, p.z + 0.07))
    if (Math.abs(normal.x) + Math.abs(normal.z) < 0.2)
      root.quaternion.setFromUnitVectors(up, normal.normalize())
    this.marks.push({ root, age: 0, pool: size >= 0.78 })
    return root
  }
  wallMark(p, v, reach) {
    const dir = tmp.set(v.x, 0, v.z).normalize()
    const h = trace(this.space, p, dir, reach),
      b = h.solid
    if (!b || b.door || !h.material) return false
    const root = joint(null)
    root.position.copy(h.point)
    const isX = Math.min(Math.abs(h.point.x - b.x0), Math.abs(h.point.x - b.x1)) < 0.004
    normal.set(isX ? -Math.sign(v.x) : 0, 0, isX ? 0 : -Math.sign(v.z))
    root.position.addScaledVector(normal, 0.009)
    root.quaternion.setFromUnitVectors(axis.set(0, 0, 1), normal)
    part(root, 'spot', 0x701e1a, 0, 0, 0, 0.61, 0.37, 1).rotation.z = v.y * 0.1
    this.trim(this.marks, 108)
    this.marks.push({ root, age: 0, wall: true })
    return true
  }
  jet(node, velocity) {
    this.jets.push({ node, velocity, life: 1.86, next: 0 })
  }
  tick(dt) {
    for (const a of this.jets) {
      a.life -= dt
      a.next -= dt
      if (a.next < 0) {
        this.puff(a.node.getWorldPosition(tmp), 0x812929, 3, a.velocity, 0.033)
        a.next = 0.095 + 0.06 * Math.sin(12 * a.life)
      }
    }
    for (let i = this.jets.length - 1; i >= 0; i--) if (this.jets[i].life <= 0) this.jets.splice(i, 1)
    for (const a of this.particles) {
      a.age += dt
      if (a.mesh?.shape === 'vapor') a.root.rotation.y = this.player.yaw || 0
      a.v.y -= a.gravity * dt
      if (a.streak) {
        a.root.quaternion.setFromUnitVectors(up, tmp.copy(a.v).normalize())
        a.mesh.scale.y = a.mesh.scale.x * 3.8
      }
      a.root.position.addScaledVector(a.v, dt)
      a.root.scale.setScalar(Math.max(0.01, 1 - a.age / a.life))
    }
    let alive = 0
    for (const a of this.particles) {
      if (a.age < a.life) this.particles[alive++] = a
      else this.retire(a)
    }
    this.particles.length = alive
    for (const a of this.marks) {
      a.age += dt
      if (a.pool) a.root.scale.setScalar(0.18 + 0.82 * Math.min(1, a.age / 3.2))
    }
    while (this.marks.length && this.marks[0].age >= 150) this.marks.shift()
    for (const a of this.pieces) {
      a.age += dt
      if (a.carried) {
        const p = this.player,
          x = Math.sin(p.yaw),
          z = Math.cos(p.yaw)
        const pull = smooth(a.age / 0.13),
          drop = smooth((a.age - 0.126) / 0.075)
        const reach = 0.84 * Math.cos(p.pitch) + 0.08 * drop
        const side = 0.216 + 0.08 * drop
        next.set(
          p.x - reach * x + side * z,
          p.y + p.eye - 0.105 + 0.84 * Math.sin(p.pitch) + 0.18 * Math.sin(pull * Math.PI) - 0.181 * drop,
          p.z - reach * z - side * x,
        )
        a.root.position.lerpVectors(a.carryOrigin, next, pull)
        a.root.rotation.set(-0.19 * pull + 0.27 * drop, 0.36 * pull, -0.23 * pull + 0.24 * drop)
        if (a.age >= 0.18 || !p.beast) {
          a.carried = false
          a.v.set(2 * z - 3 * x, -3.6, -2 * x - 3 * z)
        }
        continue
      }
      if (a.rest) continue
      const p = a.root.position,
        r = a.radius,
        v = a.v
      v.y -= 15 * dt
      next.copy(p).addScaledVector(v, dt)
      for (const o of a.ribbons) o.rotation.x = Math.sin(22 * a.age) * 0.56
      const near = this.space.nearby(next.x, next.z, r + 0.17, this.nearby)
      let floor = floorAt(this.space, next.x, p.y + 0.014, next.z, r, near)
      if (!clearAt(near, next.x, Math.max(p.y - r, floor), next.z, r * 1.9, r)) {
        floor = floorAt(this.space, p.x, p.y + 0.014, p.z, r, near)
        if (a.kind === 'piece' && !a.wall && Math.hypot(v.x, v.z) > 1) {
          // A sphere can graze the top/bottom edge before the centre reaches the wall.
          for (const offset of [0, -r, r]) {
            const contact = flat.copy(p)
            contact.y += offset
            if (this.wallMark(contact, v, r * 2 + 0.09)) {
              a.wall = true
              break
            }
          }
        }
        v.x *= -0.35
        v.z *= -0.35
      } else {
        p.x = next.x
        p.z = next.z
      }
      a.root.rotation.y += a.spin.y * dt
      a.root.rotation.x += a.spin.x * dt
      a.root.rotation.z += a.spin.z * dt
      if (next.y <= floor + r && v.y < 0) {
        p.y = floor + r
        if (a.kind === 'brass' && Math.abs(v.y) > 2) emit('sound', 'ping')
        if (a.kind === 'piece' && !a.bounced) {
          a.bounced = true
          this.stain(p, 0.28, 0x721d1b)
          this.puff(p, 0x651e1c, 9, up, 0.017, 0.26)
          emit('sound', 'splat')
        }
        v.y *= -0.33
        const friction = v.y < 0.43 ? Math.exp(-dt * 10) : 0.58
        v.x *= friction
        v.z *= friction
        a.spin.multiplyScalar(0.6)
        if (v.y < 0.43 && Math.hypot(v.x, v.z) < 0.33) {
          v.set(0, 0, 0)
          a.rest = true
          a.root.rotation.set(0, a.spin.y * 2, 0)
          if (a.kind === 'piece') {
            settle(a, this.space)
            this.stain(p, 0.78, 0x591411)
            this.marks.at(-1).pool = true
          } else if (a.kind === 'brass') a.root.rotation.z = Math.PI / 2
        }
      } else {
        if (v.y > 0 && trace(this.space, p, up, r + v.y * dt).material) v.y *= -0.45
        else p.y = next.y
      }
      if (a.kind === 'piece' && !a.rest && v.lengthSq() > 1 && (a.trail -= dt) <= 0) {
        this.puff(p, 0x651e1c, 2, tmp.copy(v).multiplyScalar(-0.68), 0.016, 0.42, 12)
        a.trail = 0.039
      }
    }
    for (let i = this.pieces.length - 1; i >= 0; i--)
      if (this.pieces[i].age >= this.pieces[i].life) this.discard(i)
  }
  draw(batch) {
    for (const a of this.pieces) {
      if (a.kind === 'piece' && !a.root.parent && a.node.children.some((o) => o.isMesh))
        batch.scene.add(a.root)
      batch.submit(a.root, false, false, 0.92)
    }
    for (const a of this.marks) batch.submit(a.root, false, false, 1)
    for (const a of this.particles)
      batch.submit(a.root, false, false, a.mesh?.shape === 'vapor' ? 0.61 : a.mesh ? 0.25 : 0)
  }
}
