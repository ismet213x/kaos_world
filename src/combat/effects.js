import { V, clearAt, floorAt, trace } from './queries.js'
import { part, joint, bottom } from '../ai/shapes.js'
import { emit, state } from '../core/state.js'
import { random, smooth } from '../core/config.js'
const rng = random(960)
const next = new V(),
  axis = new V(),
  flat = new V(),
  up = new V(0, 1, 0),
  front = new V(0, 0, 1),
  facing = new V(),
  zero = new V(),
  normal = new V(),
  tmp = new V()
function quality() {
  return state.quality === 'ultraLow'
    ? 0.36
    : state.quality === 'low'
      ? 0.59
      : state.quality === 'high'
        ? 1.17
        : 1
}
function settle(piece, space) {
  const { root, node } = piece,
    p = root.position
  // Keep the actual final orientation of a rolling skull. Long sections
  // settle on their side with their existing yaw, not a random new yaw.
  if (!piece.head) {
    axis.copy(up).applyQuaternion(node.quaternion).applyQuaternion(root.quaternion)
    flat.set(axis.x, 0, axis.z)
    if (flat.lengthSq() < 0.001) flat.set(1, 0, 0)
    node.quaternion.premultiply(root.quaternion)
    node.quaternion.premultiply(root.quaternion.setFromUnitVectors(axis, flat.normalize()))
    root.quaternion.identity()
  }
  root.updateMatrixWorld(true)
  // Settle against the lowest rendered part, including bent elbows and boots.
  const height = floorAt(space, p.x, p.y + 0.15, p.z)
  const dx = floorAt(space, p.x + 0.1, p.y + 0.15, p.z) - floorAt(space, p.x - 0.1, p.y + 0.15, p.z)
  const dz = floorAt(space, p.x, p.y + 0.15, p.z + 0.1) - floorAt(space, p.x, p.y + 0.15, p.z - 0.1)
  const slope = Math.hypot(dx, dz) < 0.24 ? -5 : 0
  const nx = dx * slope,
    nz = dz * slope
  let shift = -Infinity
  root.traverseVisible((o) => {
    const matrix = o.matrixWorld.elements
    const y = height - nx * (matrix[12] - p.x) - nz * (matrix[14] - p.z)
    if (o.isMesh) {
      const positions = o.geometry.attributes.position
      const ax = matrix[1] + nx * matrix[0] + nz * matrix[2]
      const ay = matrix[5] + nx * matrix[4] + nz * matrix[6]
      const az = matrix[9] + nx * matrix[8] + nz * matrix[10]
      let low = Infinity
      for (let i = 0; i < positions.count; i++)
        low = Math.min(low, ax * positions.getX(i) + ay * positions.getY(i) + az * positions.getZ(i))
      shift = Math.max(shift, y - matrix[13] - low)
      return
    }
    if (!o.shape) return
    shift = Math.max(shift, y - bottom(o, nx, nz))
  })
  if (isFinite(shift)) {
    if (piece.head) piece.settleY = shift
    else p.y += shift
  }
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
  return list.splice(index, 1)[0]
}
export class Effects {
  pieces = []
  nearby = []
  particles = []
  marks = []
  jets = []
  spare = []
  freePieces = []
  freeMarks = []
  retire(p) {
    if (p.mesh && this.spare.length < 330) this.spare.push(p)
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
    piece.root.clear()
    piece.ribbons.length = 0
    piece.node = null
    this.freePieces.push(piece)
  }
  clear() {
    while (this.pieces.length) this.discard(this.pieces.length - 1)
    for (const p of this.particles) this.retire(p)
    for (const mark of this.marks) this.freeMarks.push(mark)
    this.particles.length = this.marks.length = this.jets.length = 0
  }
  trim(list, n) {
    const p = this.player
    return recycle(list, n, p, facing.set(-Math.sin(p.yaw), 0, -Math.cos(p.yaw)))
  }
  fly(node, velocity, radius = 0.1, life = 42, kind = 'piece', center, spin) {
    const cap = state.quality === 'ultraLow' ? 16 : state.quality === 'low' ? 28 : 50
    while (this.pieces.length >= cap) {
      const i = this.pieces.findIndex((a) => a.kind !== 'piece')
      this.discard(i < 0 ? 0 : i)
    }
    node.updateWorldMatrix(true, true)
    const piece = this.freePieces.pop() || { root: joint(null), ribbons: [], v: new V(), spin: new V() }
    const { root, ribbons } = piece
    root.quaternion.identity()
    root.position.set(0, 0, 0)
    root.attach(node)
    root.position.copy(center || node.position)
    node.position.sub(root.position)
    if (kind === 'piece')
      node.traverse((o) => {
        if (o.name === 'ribbon') ribbons.push(o)
      })
    piece.v.copy(velocity)
    if (spin) piece.spin.copy(spin)
    else
      piece.spin
        .set(rng() - 0.5, rng() - 0.5, rng() - 0.5)
        .normalize()
        .multiplyScalar(7 + rng() * 7)
    Object.assign(piece, {
      trail: 0,
      node,
      radius,
      life: Math.min(life, quality() < 1 ? 40 : 240),
      kind,
      head: !!center,
      bounced: false,
      bounces: 0,
      wall: false,
      settleY: 0,
      settleTime: 0,
      age: 0,
      rest: false,
    })
    this.pieces.push(piece)
  }
  puff(p, color, n = 6, impulse = zero, size = 0.044, life = 0.35, gravity = 8, shape) {
    const low = quality()
    n = low > 1 ? Math.round(n * low) : Math.ceil(n * low)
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
  acquireMark(color, wall = false) {
    const limit = Math.min(108, Math.ceil(108 * quality()))
    while (this.marks.length > limit) this.freeMarks.push(this.marks.shift())
    let m = this.trim(this.marks, limit) || this.freeMarks.pop()
    if (!m) {
      const root = joint(null)
      m = { root, spot: part(root, 'spot', color, 0, 0, 0, 1, 1, 1) }
    }
    m.age = 0
    m.pool = false
    m.wall = wall
    m.spot.tint.set(color)
    m.root.quaternion.identity()
    m.root.scale.setScalar(1)
    this.marks.push(m)
    return m
  }
  stain(p, size = 0.47, color = 0x511819) {
    const m = this.acquireMark(color),
      { root, spot } = m
    const y = floorAt(this.space, p.x, p.y + 0.12, p.z, 0.01)
    root.position.set(p.x, y + 0.012, p.z)
    spot.scale.set(size, size * 0.66, 1)
    spot.rotation.set(-Math.PI / 2, 0, rng() * 6)
    const h = (x, z) => floorAt(this.space, x, y + 0.1, z, 0.01)
    normal.set(h(p.x - 0.07, p.z) - h(p.x + 0.07, p.z), 0.14, h(p.x, p.z - 0.07) - h(p.x, p.z + 0.07))
    if (Math.abs(normal.x) + Math.abs(normal.z) < 0.2)
      root.quaternion.setFromUnitVectors(up, normal.normalize())
    m.pool = size >= 0.78
    if (m.pool) root.scale.setScalar(0.18)
    return root
  }
  wallMark(p, v, reach) {
    const dir = tmp.set(v.x, 0, v.z).normalize()
    if (dir.lengthSq() < 0.01) return false
    const h = trace(this.space, p, dir, reach),
      b = h.solid
    if (!b || b.door || !h.material) return false
    const { root, spot } = this.acquireMark(0x701e1a, true)
    root.position.copy(h.point)
    const isX = Math.min(Math.abs(h.point.x - b.x0), Math.abs(h.point.x - b.x1)) < 0.004
    normal.set(isX ? -Math.sign(v.x) : 0, 0, isX ? 0 : -Math.sign(v.z))
    root.position.addScaledVector(normal, 0.009)
    root.quaternion.setFromUnitVectors(front, normal)
    spot.scale.set(0.49 + rng() * 0.19, 0.32 + rng() * 0.11, 1)
    spot.rotation.set(0, 0, v.y * 0.1 + rng() * 0.22)
    return true
  }
  jet(node, velocity) {
    if (this.jets.length >= Math.ceil(12 * quality())) this.jets.shift()
    this.jets.push({ node, velocity, life: 0.77, next: 0 })
  }
  tick(dt) {
    for (const a of this.jets) {
      a.life -= dt
      a.next -= dt
      if (a.next < 0) {
        this.puff(a.node.getWorldPosition(tmp), 0x812929, 2, a.velocity, 0.021, 0.27)
        a.next = (0.08 + 0.12 * rng()) / quality()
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
    const markLife = quality() < 1 ? 42 : 150
    for (const a of this.marks) {
      a.age += dt
      if (a.pool) a.root.scale.setScalar(0.18 + 0.82 * Math.min(1, a.age / 3.2))
      if (a.age > markLife - 4) a.root.scale.setScalar(smooth((markLife - a.age) / 4))
    }
    while (this.marks.length && this.marks[0].age >= markLife) this.freeMarks.push(this.marks.shift())
    const detail = quality()
    const steps = Math.max(1, Math.min(8, Math.ceil(dt * (detail > 1 ? 120 : detail < 1 ? 30 : 60))))
    for (const a of this.pieces) {
      a.age += dt
      if (a.rest && a.settleTime < 1 && a.settleY) {
        const t = Math.min(1, a.settleTime + dt * 10)
        a.root.position.y += (smooth(t) - smooth(a.settleTime)) * a.settleY
        a.settleTime = t
      }
      for (let s = 0; s < steps && !a.rest; s++) this.stepPiece(a, dt / steps, detail)
    }
    for (let i = this.pieces.length - 1; i >= 0; i--)
      if (this.pieces[i].age >= this.pieces[i].life) this.discard(i)
  }
  stepPiece(a, dt, detail) {
    const p = a.root.position,
      r = a.radius,
      v = a.v
    const y0 = p.y,
      vy0 = v.y
    next.copy(p).addScaledVector(v, dt)
    next.y -= 7.5 * dt * dt
    v.y -= 15 * dt
    for (const o of a.ribbons) o.rotation.x = Math.sin(22 * a.age) * 0.56
    const near = this.space.nearby(next.x, next.z, r + 0.17, this.nearby)
    let floor = floorAt(this.space, next.x, p.y + 0.014, next.z, r, near)
    const blocked = !clearAt(near, next.x, Math.max(p.y - r, floor), next.z, r * 1.9, r)
    if (blocked) {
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
    const speed = a.spin.length()
    if (speed > 0.01) a.root.rotateOnWorldAxis(axis.copy(a.spin).divideScalar(speed), speed * dt)
    if (next.y <= floor + r && v.y < 0) {
      // Resolve the sub-frame landing time before applying restitution.
      // This keeps the resting point stable at both 30 Hz and 144 Hz.
      const fall = Math.max(0, y0 - (floor + r))
      const hitTime = Math.min(dt, (vy0 + Math.sqrt(vy0 * vy0 + 30 * fall)) / 15)
      const rollTime = dt - hitTime
      v.y = vy0 - 15 * hitTime
      p.y = floor + r
      if (a.kind === 'brass' && Math.abs(v.y) > 2) emit('sound', 'ping')
      if (a.kind === 'piece' && !a.bounced) {
        a.bounced = true
        this.stain(p, 0.28, 0x721d1b)
        this.puff(p, 0x651e1c, 9, up, 0.017, 0.26)
        emit('sound', 'splat')
      }
      // Restitution is applied only on hard contacts. A rolling piece
      // loses linear and angular speed continuously, independent of FPS.
      const bounce = v.y < -1.55 && a.bounces < (detail < 1 ? 1 : 2)
      if (bounce) a.bounces++
      v.y *= bounce ? (a.head ? -0.24 : -0.33) : 0
      if (bounce) {
        p.y += Math.max(0, rollTime * (v.y - 7.5 * rollTime))
        v.y -= 15 * rollTime
      }
      const friction = bounce ? (a.head ? 0.67 : 0.58) : Math.exp(-rollTime * 9)
      if (!blocked) {
        const correction = (bounce ? friction * rollTime : (1 - friction) / 9) - rollTime
        p.x += v.x * correction
        p.z += v.z * correction
      }
      v.x *= friction
      v.z *= friction
      a.spin.multiplyScalar(bounce ? 0.74 : friction)
      if (!bounce && Math.hypot(v.x, v.z) < 0.3) {
        v.set(0, 0, 0)
        a.spin.set(0, 0, 0)
        a.rest = true
        if (a.kind === 'piece') {
          settle(a, this.space)
          this.stain(p, 0.78, 0x591411)
        } else if (a.kind === 'brass') a.root.rotation.z = Math.PI / 2
      }
    } else {
      if (v.y > 0 && trace(this.space, p, up, r + v.y * dt).material) v.y *= -0.45
      else p.y = next.y
    }
    if (a.kind === 'piece' && !a.rest && v.lengthSq() > 1 && (a.trail -= dt) <= 0) {
      this.puff(p, 0x651e1c, 2, tmp.copy(v).multiplyScalar(-0.68), 0.016, 0.42, 12)
      a.trail = 0.061 / detail
    }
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
