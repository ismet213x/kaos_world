import { clamp, smooth } from '../core/config.js'
import { Quaternion, Vector3 } from 'three'

const { sin, cos, exp, PI } = Math
const settle = (from, to, rate, dt) => to + (from - to) * exp(-rate * dt)

// A damped follower, expressed analytically so a slow frame doesn't amplify recoil.
function spring(s, target, dt, k) {
  const x = s.x - target,
    u = s.v + k * x,
    falloff = exp(-k * dt)
  s.v = (s.v - k * u * dt) * falloff
  return (s.x = target + (x + u * dt) * falloff)
}
const axis = () => ({ x: 0, v: 0 })

// Only touch the common parent on two-handed weapons. This keeps the contact
// points on the string, fore-end and magazine in the same space as the fingers.
export function carryMotion(vm, p, c, dt, independent) {
  const m = (vm.inertia ??= { yaw: axis(), pitch: axis(), fly: 0, slide: 0, land: axis() })
  const weight = c.slot === 2 || c.slot === 6 ? 1 : c.slot === 1 || c.bow ? 0.69 : 0.31
  const aim = clamp(Math.max(c.zoom || 0, c.bow ? c.drawAmount : 0))
  const free = (1 - aim) * (c.attack ? 0.08 : 1) * (1 - vm.block)
  const breath = sin(c.time * 2.18) * (0.0058 - 0.0028 * weight)
  const sprint = vm.run * free,
    step = p.walk - 0.49
  const yaw = spring(m.yaw, vm.sway.x, dt, 34 - weight * 14)
  const pitch = spring(m.pitch, vm.sway.y, dt, 31 - weight * 11)
  const squash = spring(m.land, vm.land, dt, 27)
  m.fly = settle(m.fly, +!!p.flying, 18, dt)
  m.slide = settle(m.slide, +!!(p.slide || p.rolling), 16, dt)
  m.x = free * (yaw * 0.21 + 0.0021 * cos(c.time * 1.09)) + 0.011 * sprint * sin(step)
  m.y = free * (breath + 0.18 * pitch - squash * 0.35) + sprint * 0.009 * sin(2 * step)
  m.roll = (yaw * 0.92 + 0.075 * m.slide) * free + 0.044 * sprint * cos(step)
  if (independent) return
  const g = vm.grip
  g.position.x += m.x
  g.position.y += m.y - 0.021 * m.fly * free
  g.position.z += sprint * 0.016 * cos(2 * step) + m.slide * free * 0.027
  g.rotateZ(m.roll)
  g.rotateX(free * (pitch * 0.49 + breath * 0.8 + squash * 0.88))
}

export function handMotion(vm, p, c, a) {
  if (p.hang || p.mantle || p.leap || p.ladder || a.hand.parent !== vm.scene) return
  const m = vm.inertia,
    s = a.s,
    h = a.hand
  const free = (1 - vm.block) * (c.attack ? 0 : 1) * (p.wrap ? 0 : 1)
  const float = m.fly * free
  h.position.x += m.x + s * (0.009 * vm.run * cos(p.walk * 2) - float * 0.016)
  h.position.y += m.y * (1 + 0.16 * s) - 0.017 * m.slide * free
  h.position.z += 0.013 * s * vm.run * sin(p.walk - 0.41)
  h.rotation.z += m.roll - s * 0.16 * float
  h.rotation.x += 0.19 * float + free * 0.07 * s * vm.run * sin(p.walk - 0.67)
}

// Mixers sometimes skip rewriting an unchanged track. Restore that track's
// previous base instead of accumulating the additive pose on repeated frames.
function layer(bone) {
  if (!bone) return null
  return { bone, base: bone.quaternion.clone(), last: bone.quaternion.clone() }
}
function bend(layer, x, y, z) {
  if (!layer) return
  const { bone, base, last } = layer
  if (last.equals(bone.quaternion)) bone.quaternion.copy(base)
  else base.copy(bone.quaternion)
  bone.rotateX(x)
  bone.rotateY(y)
  bone.rotateZ(z)
  last.copy(bone.quaternion)
}

const from = new Vector3(),
  to = new Vector3(),
  inverse = new Quaternion(),
  strike = new Quaternion()
function driveArm(layer, root, side, slam, slash, amount) {
  if (!layer) return
  bend(layer, 0, 0, 0)
  if (amount <= 0) return
  const { bone, last } = layer
  bone.parent.getWorldQuaternion(inverse).invert()
  from.set(0, 1, 0).applyQuaternion(bone.quaternion)
  to.set(slash ? -0.36 * side : side * (slam ? 0.32 : 0.64), slam ? -1.12 : -0.18, 0.78)
    .normalize()
    .applyQuaternion(root.quaternion)
    .applyQuaternion(inverse)
  strike.setFromUnitVectors(from, to).multiply(bone.quaternion)
  bone.quaternion.slerp(strike, amount)
  last.copy(bone.quaternion)
}

export function bossMotion(b, dt) {
  const root = b.actor.root
  const m = (b.motion ??= {
    chest: layer(root.getObjectByName('Chest')),
    neck: layer(root.getObjectByName('Neck')),
    spine: layer(root.getObjectByName('Spine')),
    left: layer(root.getObjectByName('ArmL')),
    right: layer(root.getObjectByName('ArmR')),
    x: b.x,
    z: b.z,
    speed: 0,
    step: 0,
    roll: 0,
    tilt: 0,
    twist: 0,
    lag: 0,
  })
  const d = Math.hypot(b.x - m.x, b.z - m.z)
  m.speed = settle(m.speed, b.phase === 'hunt' ? clamp(d / Math.max(0.001, dt * 2)) : 0, 12, dt)
  m.step += d * (b.lord ? 2.32 : 3.4)
  m.x = b.x
  m.z = b.z
  const t = b.t,
    walk = m.speed * sin(m.step)
  const fall = b.phase === 'fall' ? smooth(t / 0.9) * (1 - smooth((t - 0.9) / 1.42)) : 0
  const arrival = b.phase === 'rise' ? sin(PI * smooth((t - 0.98) / 0.78)) : 0
  const action = b.wind && !b.dead && b.phase !== 'hunt' && b.phase !== 'rise'
  const aim = action ? smooth(t / (b.wind - 0.14)) * (1 - smooth((t - b.wind + 0.14) / 0.16)) : 0
  const impact = action ? smooth((t - b.wind + 0.12) / 0.15) * (1 - smooth((t - b.wind - 0.12) / 0.46)) : 0
  const slash = b.phase === 'slash',
    rush = b.phase === 'rush'
  const hurt = (b.stagger || 0) * (b.dead ? 0 : 1)
  b.stagger = hurt * exp(-8 * dt)
  const breath = b.dead ? 0 : 0.021 * sin(b.clock * (b.lord ? 2.13 : 2.63))
  const load = aim * (rush ? 0.13 : -0.16)
  m.tilt = settle(m.tilt, load + 0.21 * impact + 0.19 * arrival - 0.32 * hurt + 0.17 * fall, 26, dt)
  m.twist = settle(m.twist, (aim - impact) * (slash ? 0.38 : 0.09) + 0.115 * walk + 0.21 * fall, 29, dt)
  m.roll = settle(m.roll, walk * 0.055 - 0.09 * hurt + fall * 0.16, 15, dt)
  m.lag = settle(m.lag, -m.twist * 0.57, 14, dt)
  bend(m.spine, m.tilt * 0.45, m.twist * 0.42, m.roll)
  bend(m.chest, m.tilt * 0.55 + breath, m.twist * 0.58, -m.roll * 0.33)
  bend(m.neck, -m.tilt * 0.42 - hurt * 0.26 + fall * 0.17, m.lag, -m.roll * 0.72)
  // The source special holds the blades aloft past the gameplay contact.
  // Direct the upper arms through impact and blend back into the authored tail.
  const slam = b.phase === 'wave'
  driveArm(m.left, root, 1, slam, slash, impact * (b.lord ? (slam ? 0.94 : 0.58) : 0.45))
  driveArm(m.right, root, -1, slam, slash, impact * (b.lord && !rush ? 0.91 : 0.73))
}
