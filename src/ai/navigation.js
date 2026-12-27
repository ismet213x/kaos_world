import { clamp, mix, smooth } from '../core/config.js'
import { intersects, surface } from '../player/space.js'
import { getTerrainHeight as terrain } from '../world/terrain.js'
import { clearAt, safeAt } from '../combat/queries.js'

const snap = (n) => Math.round(n * 2) / 2
const key = (x, z) => x * 8192 + z * 2
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const offsets = [
  [0.5, 0],
  [-0.5, 0],
  [0, 0.5],
  [0, -0.5],
  [0.5, 0.5],
  [-0.5, 0.5],
  [0.5, -0.5],
  [-0.5, -0.5],
]

class Frontier {
  nodes = []
  push(node) {
    const h = this.nodes
    let i = h.length
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (h[parent].score <= node.score) break
      h[i] = h[parent]
      i = parent
    }
    h[i] = node
  }
  pop() {
    const h = this.nodes,
      first = h[0],
      last = h.pop()
    if (!h.length) return first
    let i = 0
    while (i * 2 + 1 < h.length) {
      let child = i * 2 + 1
      if (h[child + 1]?.score < h[child].score) child++
      if (h[child].score >= last.score) break
      h[i] = h[child]
      i = child
    }
    h[i] = last
    return first
  }
}

// Half-metre columns can contain a street, several interior floors and a roof.
// Only static surfaces are cached. Door leaves are checked at search time.
export class Navigator {
  columns = new Map()
  links = new Map()
  constructor(world) {
    this.space = world.space
    for (const l of this.space.ladders) {
      const x = snap(l.x)
      const bottom = { x, z: snap(l.z + 0.48), y: l.y }
      const top = { x, z: snap(l.z + l.dir * (l.inside ? 2.28 : 1.24)), y: l.top }
      this.connect(bottom, top, 'ladder')
    }
    const houses = world.buildings || []
    for (const a of houses)
      for (const b of houses) {
        if (a.x >= b.x || b.x - a.x !== 16 || a.z !== b.z || Math.abs(a.top - b.top) > 0.4) continue
        // Adjacent rows already have plank crossings. Side alleys need a running jump.
        for (const offset of [-1, 1]) {
          this.connect(
            { x: a.x + 5, y: a.top, z: a.z + offset },
            { x: b.x - 5, y: b.top, z: b.z + offset },
            'jump',
          )
        }
      }
  }
  connect(from, to, kind) {
    for (const [a, b] of [
      [from, to],
      [to, from],
    ]) {
      const k = key(a.x, a.z)
      if (!this.links.has(k)) this.links.set(k, [])
      this.links.get(k).push({ from: a, to: b, kind })
    }
  }
  column(x, z) {
    const k = key(x, z)
    if (this.columns.has(k)) return this.columns.get(k)
    const boxes = [],
      ground = terrain(x, z),
      levels = new Set([ground])
    this.space.visit(x - 0.29, z - 0.29, x + 0.29, z + 0.29, (id) => {
      for (const b of this.space.cells.get(id) || []) {
        if (!intersects(b, x, z, 0.28)) continue
        boxes.push(b)
        const h = surface(b, x, z)
        if (h >= ground) levels.add(h)
      }
    })
    const doors = this.space.doors
      .filter((d) => Math.abs(d.x - x) < 2.18 && Math.abs(d.z - z) < 2.18)
      .map((d) => d.body)
    const column = []
    for (const y of levels) {
      const node = { x, y, z, doors }
      if (!safeAt(node) && clearAt(boxes, x, y, z, 1.8, 0.28)) column.push(node)
    }
    this.columns.set(k, column)
    return column
  }
  at(x, z, y, limit = 0.32) {
    let best
    for (const n of this.column(x, z)) {
      const d = Math.abs(n.y - y)
      if (d <= limit && clearAt(n.doors, x, n.y, z, 1.79, 0.27)) {
        limit = d
        best = n
      }
    }
    return best
  }
  nearest(p) {
    let best,
      cost = Infinity
    for (const [dx, dz] of [[0, 0], ...offsets]) {
      const n = this.at(snap(p.x) + dx, snap(p.z) + dz, p.y, 0.53)
      if (!n) continue
      const d = distance(n, p) + Math.abs(n.y - p.y)
      if (d < cost) {
        best = n
        cost = d
      }
    }
    return best
  }
  canTravel(from, to, kind) {
    const steps = kind === 'jump' ? 32 : Math.ceil(Math.abs(to.y - from.y) * 5) + 12
    for (let i = 1; i <= steps; i++) {
      const p = trajectory(from, to, kind, i / steps)
      if (safeAt(p) || !clearAt(this.space.nearby(p.x, p.z, 0.32), p.x, p.y, p.z, 1.77, 0.265)) return false
    }
    return true
  }
  find(actor, target) {
    if (this.columns.size > 44000) this.columns.clear()
    const start = this.nearest(actor),
      goal = this.nearest(target)
    if (!start || !goal) return null
    const open = new Frontier(),
      costs = new Map()
    function add(node, prev, cost, kind) {
      if ((costs.get(node) ?? Infinity) <= cost) return
      costs.set(node, cost)
      const score = cost + 1.22 * distance(node, goal) + Math.abs(node.y - goal.y) * 1.18
      open.push({ node, prev, cost, score, kind })
    }
    add(start, null, 0)
    for (let i = 0; i < 3600 && open.nodes.length; i++) {
      const curr = open.pop(),
        n = curr.node
      if (curr.cost > costs.get(n)) continue
      if (n === goal || (distance(n, goal) <= 0.52 && Math.abs(n.y - goal.y) < 0.25)) {
        const path = []
        for (let step = curr; step; step = step.prev)
          path.push({ x: step.node.x, y: step.node.y, z: step.node.z, kind: step.kind })
        return path.reverse()
      }
      for (const [dx, dz] of offsets) {
        const next = this.at(n.x + dx, n.z + dz, n.y)
        if (!next) continue
        if (dx && dz && (!this.at(n.x + dx, n.z, n.y) || !this.at(n.x, n.z + dz, n.y))) continue
        add(next, curr, curr.cost + (dx && dz ? 0.7072 : 0.5) + Math.abs(next.y - n.y) * 0.33)
      }
      if (!actor.crawler)
        for (const link of this.links.get(key(n.x, n.z)) || []) {
          if (
            Math.abs(n.y - link.from.y) > 0.29 ||
            (link.kind === 'ladder' && actor.missing.leftArm && actor.missing.rightArm)
          )
            continue
          const dest = this.at(link.to.x, link.to.z, link.to.y)
          if (dest && this.canTravel(n, dest, link.kind))
            add(dest, curr, curr.cost + distance(n, dest) + 0.7 * Math.abs(dest.y - n.y), link.kind)
        }
    }
    return null
  }
}

export function trajectory(from, to, kind, t) {
  if (kind === 'jump')
    return { x: mix(from.x, to.x, t), z: mix(from.z, to.z, t), y: mix(from.y, to.y, t) + 7.6 * t * (1 - t) }
  const up = to.y > from.y,
    low = up ? from : to,
    high = up ? to : from,
    f = up ? t : 1 - t
  const across = smooth((f - 0.78) / 0.18)
  const y =
    f < 0.78 ? mix(low.y, high.y + 0.59, f / 0.78) : mix(high.y + 0.59, high.y, smooth((f - 0.96) / 0.04))
  return { x: mix(low.x, high.x, across), z: mix(low.z, high.z, across), y }
}
export function traverse(a, dt) {
  const tr = a.travel
  tr.elapsed += dt
  const t = clamp((tr.elapsed - tr.prep) / tr.duration)
  const p = trajectory(tr.from, tr.to, tr.kind, t)
  // Reverse the hand/foot cycle on descent. Don't pedal during jump preparation.
  if (tr.kind === 'ladder') a.phase += (p.y - a.y) * 5.5
  a.x = p.x
  a.y = p.y
  a.z = p.z
  a.speed = a.vy = 0
  const facing =
    Math.atan2(tr.to.x - tr.from.x, tr.to.z - tr.from.z) +
    (tr.kind === 'ladder' && tr.to.y < tr.from.y ? Math.PI : 0)
  const delta = facing - a.yaw
  a.yaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-17 * dt))
  if (t >= 1) {
    a.travel = null
    a.landing = 1
    a.think = 0
    a.stuck = 0
  }
}
export function steer(a, p, ai, dt) {
  a.routeCooldown = Math.max(0, a.routeCooldown - dt)
  if (!a.aggro || a.action || a.crawler || a.stun || a.vy || a.push.lengthSq() > 0.12) {
    if (!a.aggro || a.crawler) a.path = null
    return
  }
  const d = distance(a, p)
  if (
    (d < 1.35 && Math.abs(a.y - p.y) < 1 && a.sight) ||
    (a.type === 'spitter' && !a.missing.sac && a.sight && d < 22)
  ) {
    a.path = null
    return
  }
  if (a.path && (a.stuck > 0.39 || distance(a.routeGoal, p) > 2.6 || Math.abs(a.routeGoal.y - p.y) > 2.1))
    a.path = null
  if (
    !a.path &&
    !a.routeCooldown &&
    ai.time >= ai.nextSearch &&
    d < 45 &&
    (Math.abs(p.y - a.y) > 0.52 || !a.sight || a.stuck > 0.19 || ai.onRoof(a))
  ) {
    ai.nextSearch = ai.time + 0.047
    a.path = ai.nav.find(a, p)
    a.routeCooldown = a.path ? 0.32 : 1.26
    a.routeGoal = { x: p.x, y: p.y, z: p.z }
    a.stuck = 0
  }
  if (!a.path) return
  a.aggro = Math.max(a.aggro, 2)
  while (a.path.length && !a.path[0].kind && distance(a, a.path[0]) < 0.09) a.path.shift()
  const node = a.path[0]
  if (!node) {
    a.path = null
    a.think = 0
    return
  }
  if (node.kind) {
    if (!ai.nav.canTravel(a, node, node.kind)) {
      a.path = null
      return
    }
    a.path.shift()
    a.travel = {
      kind: node.kind,
      from: { x: a.x, y: a.y, z: a.z },
      to: node,
      elapsed: 0,
      prep: node.kind === 'jump' ? 0.16 : 0,
      duration: node.kind === 'jump' ? 0.92 : Math.abs(node.y - a.y) / 2.9 + 0.55,
    }
    a.dir.set(0, 0, 0)
    return
  }
  a.dir.set(node.x - a.x, 0, node.z - a.z).normalize()
}
