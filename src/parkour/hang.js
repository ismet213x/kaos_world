import { clamp, mix, smooth } from '../core/config.js'
import { emit } from '../core/state.js'
import { getTerrainHeight } from '../world/terrain.js'

const reach = 1.65,
  drop = 1.96,
  standOff = 0.54
export const timberTop = (b, offset) => b.y + (b.board ? offset * (b.rise || 0) : 0.084)
const limit = (b) => b.width * 0.5 - 0.43
const dot = (p, b) => p.fx * b.nx + p.fz * b.nz
function clearPath(p, x, y, z) {
  const n = Math.ceil(Math.hypot(p.x - x, p.y - y, p.z - z) / 0.11)
  for (let i = 1; i <= n; i++) {
    const u = i / n
    if (!p.clear(mix(p.x, x, u), mix(p.y, y, u), mix(p.z, z, u), 1.78)) return false
  }
  return true
}
function gripPoint(p, b, offset, side) {
  const x = b.x + b.ax * offset + b.nx * side * standOff,
    z = b.z + b.az * offset + b.nz * side * standOff,
    y = b.board ? Math.max(getTerrainHeight(x, z) + 0.055, timberTop(b, offset) - 1.81) : b.y - drop
  if (b.board && timberTop(b, offset) - y < 1.3) return null
  if (y < getTerrainHeight(x, z) || !clearPath(p, x, y, z)) return null
  return { x, y, z, bar: b, offset, side }
}
export function inReach(p) {
  let result = null,
    best = Infinity
  p.space.barsNear(p.x, p.z, 3.25, (b) => {
    const h = b.y - p.y
    if (h < (b.board ? 0.15 : 1.14) || h > 2.62 || p.leap?.from === b) return
    const dx = p.x - b.x,
      dz = p.z - b.z,
      face = dot(p, b)
    const depth = dx * b.nx + dz * b.nz
    if (b.board && (depth < 0.15 || face > -0.45)) return
    if (!b.open && (depth < -0.61 || face > 0.32)) return
    const offset = clamp(b.ax * dx + b.az * dz, -limit(b), limit(b))
    const X = b.ax * offset - dx,
      Z = b.az * offset - dz,
      d = X * X + Z * Z
    if (d > reach * reach || d >= best || (d > 0.44 && X * p.fx + Z * p.fz < 0.23 * Math.sqrt(d))) return
    const g = gripPoint(p, b, offset, b.open && face > 0 ? -1 : 1)
    if (g) {
      result = g
      best = d
    }
  })
  return result
}
function grip(p, h) {
  p.hang = h
  p.leap = null
  p.jumped = p.ground = p.sprint = false
  p.height = 1.78
  p.eye = 1.62
  p.vx = p.vy = p.vz = p.coyote = p.buffer = p.airTime = p.slide = p.rolling = 0
  p.prompt = ''
  p.onGrip?.(h.bar)
  emit('sound', 'grip')
  emit('sound', 'creak')
}
export function catchBar(p, g, previous = null) {
  const h = {
    ...g,
    state: 'HANGING',
    time: 0,
    step: 0,
    shimmy: 0,
    previous,
    age: previous?.age || 0,
    velocity: Math.min(0.108, 0.035 + 0.008 * Math.hypot(p.vx, p.vz)),
    from: { x: p.x, y: p.y, z: p.z },
  }
  grip(p, h)
}
export function release(p) {
  if (p.hang) {
    p.vx = p.vy = p.vz = 0
    p.ground = p.jumped = false
    p.buffer = p.coyote = 0
    p.hang = null
    p.prompt = ''
    p.cool = 0.32
  }
  p.leap = null
}
// Narrow boards support the toes, leaving the capsule outside the wall.
function mountTimber(p, h) {
  const b = h.bar,
    inset = b.board ? 0.305 : 0
  const x = b.x + b.ax * h.offset + b.nx * inset
  const z = b.z + b.az * h.offset + b.nz * inset
  const y = timberTop(b, h.offset)
  if (!clearPath(p, p.x, y, p.z)) return
  for (let i = 1; i <= 10; i++) if (!p.clear(mix(p.x, x, i / 10), y, mix(p.z, z, i / 10), 1.78)) return
  return { roof: true, timber: true, x, y, z }
}
function upper(p, h, stand) {
  const b = h.bar
  if (b.open ? p.pitch < 0.58 : dot(p, b) > 0.28) return
  if (b.board || (stand && b.building)) return mountTimber(p, h)
  let next = b.chainHint
  if (!next)
    p.space.barsNear(b.x, b.z, 1.24, (v) => {
      if (v.y - b.y >= 1 && v.y - b.y < 3.6 && (!next || v.y < next.y)) next = v
    })
  if (!next || next.y - b.y > 3.61) return
  if (next.canMountTop) {
    const x = next.x + b.ax * h.offset,
      z = next.z + b.az * h.offset,
      y = next.y
    if (!clearPath(p, p.x, y, p.z)) return
    for (let f = 0; f <= 1; f += 0.05) if (!p.clear(mix(p.x, x, f), y, mix(p.z, z, f), 1.78)) return
    return { roof: true, x, y, z }
  }
  return gripPoint(p, next, clamp(h.offset, -limit(next), limit(next)), h.side)
}
function launch(p, h) {
  let x = p.fx,
    z = p.fz,
    best = 0.91,
    dx = 0,
    dz = 0
  // Shortlist bars and solid edges, then reject arcs outside the actual ballistic envelope.
  function consider(X, Y, Z) {
    const ax = X - p.x,
      az = Z - p.z,
      d2 = ax * ax + az * az
    if (d2 < 16 || d2 > 110.25) return
    const d = Math.sqrt(d2),
      score = (x * ax + z * az) / d,
      t = (d - 0.95) / 9.8
    const height = p.y + 6.32 * t - 10.5 * t * t
    if (score <= best || Y - height > 2.62 || Y - height < -0.85) return
    best = score
    dx = ax / d
    dz = az / d
  }
  p.space.barsNear(p.x, p.z, 10.5, (v) => consider(v.x, v.y, v.z))
  for (const b of p.space.nearby(p.x, p.z, 10.5)) {
    if (b.door || b.slope || Math.max(b.w, b.d) < 1.2) continue
    consider(clamp(p.x, b.x0, b.x1), b.top, clamp(p.z, b.z0, b.z1))
  }
  if (best > 0.91) {
    x = mix(x, dx, 0.37)
    z = mix(z, dz, 0.37)
  }
  const speed = 9.8 / Math.hypot(x, z)
  p.hang = null
  p.prompt = ''
  p.vx = x * speed
  p.vz = z * speed
  p.vy = 6.32
  p.jumped = true
  p.ground = false
  p.airTime = 0
  p.leap = { time: 0, from: h.bar, buffer: 0 }

  p.onGrip?.(h.bar, true)
  emit('sound', 'leap')
}
export function hanging(p, dt, input, jump, dropKey) {
  const h = p.hang,
    b = h.bar
  if (dropKey) {
    release(p)
    return
  }
  h.time += dt
  h.age += dt
  const u = smooth(h.time / (h.previous ? 0.41 : 0.22))
  const action = h.action
  if (action) {
    action.time += dt
    const coil = clamp(action.time / 0.098)
    p.y = Math.max(getTerrainHeight(p.x, p.z), h.y - 0.098 * Math.sin(coil * Math.PI * 0.5))
    if (coil >= 1) {
      const next = action.dest
      h.previous = null
      if (!next) launch(p, h)
      else if (next.roof) {
        p.hang = null
        if (next.timber) p.releaseForward = true
        p.hoist(next, 0.64)
        p.mantle.bar = h
      } else catchBar(p, next, h)
    }
    return
  }
  if (h.age > 16) p.stamina = Math.max(0, p.stamina - 1.52 * dt)
  const moving = +input.down('KeyD') - +input.down('KeyA')
  if (u >= 1) {
    const offset = clamp(h.offset + moving * dt * 1.65 * (dot(p, b) > 0 ? -1 : 1), -limit(b), limit(b))
    const delta = offset - h.offset
    const nextY = b.board
      ? Math.max(
          getTerrainHeight(h.x + b.ax * delta, h.z + b.az * delta) + 0.055,
          timberTop(b, offset) - 1.81,
        )
      : h.y
    if (
      delta &&
      (!b.board || timberTop(b, offset) - nextY >= 1.3) &&
      p.clear(h.x + b.ax * delta, nextY, h.z + b.az * delta)
    ) {
      h.y = nextY
      h.x += b.ax * delta
      h.z += b.az * delta
      h.offset = offset
      const before = Math.floor(h.step / Math.PI)
      h.step += delta * 8.5
      if (before !== Math.floor(h.step / Math.PI)) emit('sound', 'creak')
      h.shimmy = 1
    } else h.shimmy = Math.max(0, h.shimmy - dt * 9)
  }
  const swing =
    h.side * (Math.sin(h.time * 17) * Math.exp(-h.time * 5) * h.velocity + 0.009 * Math.sin(h.age * 2.8))
  const X = mix(h.from.x, h.x, u) + swing * b.nx,
    Z = mix(h.from.z, h.z, u) + swing * b.nz
  const Y = mix(h.from.y, h.y, u) + 0.009 * Math.sin(h.age * 3.25) - 0.022 * h.shimmy * Math.sin(h.step * 2)
  if (p.clear(X, Y, Z)) {
    p.x = X
    p.y = Y
    p.z = Z
  } else if (u >= 1 && b.board) {
    release(p)
    return
  }
  const climb = b.open ? p.pitch >= 0.58 && !!b.chainHint : dot(p, b) <= 0.28 && (b.board || !!b.chainHint)
  p.prompt =
    (h.age > 16 || p.stamina < 30 ? 'Kollar yoruluyor  ·  ' : '') +
    (climb ? '[SPACE] Üste Tırman' + (b.building ? ' · [W+SPACE] Tahtaya Çık' : '') : '[SPACE] Fırla') +
    '  ·  [A/D] Kay  ·  [S/C] Bırak'
  if (jump) h.press = 0.145
  if (h.press > 0) h.press -= dt
  if (h.press > 0 && u >= 1) {
    const dest = upper(p, h, input.down('KeyW'))
    if (!dest && climb && b.board) return
    h.action = { time: 0, dest }
    p.stamina = Math.max(0, p.stamina - (dest ? 4 : 6))
    emit('sound', 'heave')
  }
}
