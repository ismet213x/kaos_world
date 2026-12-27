import { V } from '../combat/queries.js'
import { emit, state } from '../core/state.js'
import { joint, part } from './shapes.js'
import { impulse, limbRoot } from './rig.js'
export const hp = { walker: 100, runner: 80, spitter: 90, reaper: 205 }
export function maxHealth(a, night) {
  return hp[a.type] * (1 + 0.9 * night)
}
export function multiplier(zone, gun, vest) {
  if (zone === 'head') return gun ? 2.8 : 2.3
  if (zone === 'sac') return gun ? 2 : 1.8
  if (zone === 'torso') return vest ? 0.8 : 1
  if (zone === 'gut') return 0.95
  return 0.7
}
// Preserve the current pose independently of subsequent survivor animation.
function snapshot(node) {
  const root = joint(null)
  node.updateWorldMatrix(true, true)
  node.matrixWorld.decompose(root.position, root.quaternion, root.scale)
  const copy = (src, parent) => {
    for (const c of src.children)
      if (c.visible) {
        const o = c.shape ? part(parent, c.shape, c.tint, 0, 0, 0, 1, 1, 1) : joint(parent)
        o.position.copy(c.position)
        o.quaternion.copy(c.quaternion)
        o.scale.copy(c.scale)
        copy(c, o)
      }
  }
  copy(node, root)
  node.visible = false
  return root
}
function cut(node, width, sign, head) {
  const end = joint(node)
  end.rotation.x = sign < 0 ? Math.PI : 0
  part(end, 'tube', 0x651b20, 0, 0, 0, width, 0.039, width)
  part(end, 'wet', 0x932c2e, 0, 0.009, 0, width * 0.76, 0.046, width * 0.76)
  for (let i = 0; i < 7; i++)
    part(
      end,
      'pin',
      0x782026,
      Math.cos(i * 0.9) * width * 0.42,
      0.011,
      Math.sin(i * 0.9) * width * 0.42,
      width * 0.21,
      0.026 + (i % 3) * 0.012,
      width * 0.21,
    )
  for (let i = 0; i < (head ? 3 : 1); i++)
    part(end, 'tube', 0xc3ac85, 0, 0.037 + i * 0.016, 0, width * 0.23, head ? 0.012 : 0.039, width * 0.21)
  for (let i = 0; i < 3; i++) {
    const ribbon = part(end, 'pin', 0x672121, (i - 1) * 0.031, 0.043, 0.027, 0.012, 0.076 - i * 0.013, 0.007)
    ribbon.name = 'ribbon'
    ribbon.rotation.z = i * 0.3 - 0.3
  }
  return end
}
export function knockOff(a, zone, vector, fx, heavy = false) {
  const cap = zone === 'cap',
    head = zone === 'head',
    leg = zone.endsWith('Leg')
  const node = a.rig.bones[cap ? 'cap' : limbRoot[zone]]
  if (!node?.visible) return
  const copy = snapshot(node)
  const velocity = new V(vector.x, 0, vector.z)
  if (velocity.lengthSq() < 0.001) velocity.set(0, 0, -1)
  velocity.normalize().multiplyScalar(heavy ? 5 : 2.6 + Math.random() * 1.6)
  velocity.y = cap ? 3.5 : heavy ? 6.2 : head ? 5.7 : 4.25 + Math.random()
  if (!cap) {
    a.missing[zone] = true
    const socket = joint(node.parent, ...node.position.toArray())
    const wound = cut(socket, leg ? 0.16 : 0.13, head ? 1 : -1, head)
    cut(copy, leg ? 0.16 : 0.13, head ? -1 : 1, head)
    fx.jet(wound, velocity)
    fx.puff(copy.position, 0x78181c, 19, velocity, 0.022, 0.43, 12)
    fx.stain(new V(a.x, a.y, a.z))
    if (leg) a.crawler = true
    if (head) a.health = 0
    a.action = null
    emit('sound', 'break')
  }
  fx.fly(copy, velocity, cap ? 0.058 : head ? 0.12 : 0.095, cap ? 45 : Infinity, cap ? 'cap' : 'piece')
}
export function hit(a, zone, point, vector, weapon, fx, night, range) {
  if (a.missing[zone]) return
  const gun = weapon.id === 'pistol',
    fist = weapon.id === 'fists',
    heavy = weapon.heavy,
    mace = weapon.id === 'mace'
  const corpse = a.dead,
    base = a.integrityBase[zone]
  const before = a.health / a.max
  if (corpse && (!state.gore || !base || gun || fist)) return
  const multiplierHit =
    zone === 'head' && !gun && !fist
      ? mace
        ? 1.8
        : weapon.id === 'pick'
          ? 1.1
          : 1.2
      : multiplier(zone, gun, a.rig.vest)
  const damage = weapon.damage * multiplierHit
  if (!corpse) {
    a.health -= damage
    impulse(a, zone, vector, weapon.force * 4.6)
    const motion = a.rig.motion
    motion.impactX = vector.x * Math.cos(a.yaw) - vector.z * Math.sin(a.yaw)
    motion.impactZ = vector.z * Math.cos(a.yaw) + vector.x * Math.sin(a.yaw)
    motion.flinch = 1
    motion.power = heavy || weapon.id === 'pick' || mace || zone === 'head' ? 1 : 0.31
    a.push.addScaledVector(vector, weapon.force)
  }
  if (zone === 'head' && a.rig.cap) knockOff(a, 'cap', vector, fx)
  if (zone === 'sac' && !fist) {
    a.rig.sac.visible = false
    a.missing.sac = true
    a.action = null
    fx.puff(point, 0x657820, 17, vector, 0.015, 0.46, 8, 'drop')
    fx.puff(point, 0x819442, 4, undefined, 0.21, 0.54, -0.08, 'vapor')
    emit('sound', 'acid')
  } else {
    fx.puff(
      point,
      state.gore ? 0x812629 : 0x493535,
      state.gore && !fist ? 8 : 3,
      vector,
      fist ? 0.022 : 0.031,
    )
    if (state.gore && (heavy || mace || gun) && !corpse) fx.wallMark(point, vector, 1.25)
    if (base && !fist) {
      const fraction = a.limbIntegrity[zone] / base
      const weakened = fraction < 0.99 || before < 0.42
      const lethal = a.health <= 0
      const critical = gun && zone === 'head' && lethal && (range <= 7 || weakened)
      const brute = mace && (heavy || (zone === 'head' && lethal))
      const strength =
        (weapon.wear * (corpse ? 1.55 : heavy ? 1.65 : 1) * (gun && range > 7 ? 0.83 : 1)) /
        (1 + 0.23 * night)
      const finisher = zone === 'head' && !gun && before < 0.4 && lethal && !corpse
      let left = a.limbIntegrity[zone] - strength
      if (critical || finisher || (brute && weapon.wear > 65) || (heavy && weakened && weapon.wear >= 50))
        left = 0
      else if (fraction === 1 && !corpse && !brute) left = Math.max(1, left)
      a.limbIntegrity[zone] = Math.max(0, left)
      if (zone.endsWith('Leg') && left < base * 0.65) a.limp = true
      if (left <= 0 && state.gore) knockOff(a, zone, vector, fx, heavy || mace)
      else if (left < base * 0.6) {
        const limb = a.rig.bones[limbRoot[zone]]
        if (!a.wounds[zone]) {
          const head = zone === 'head',
            leg = zone.endsWith('Leg')
          const mark = part(
            limb,
            'wet',
            0x601e24,
            0,
            head ? 0.085 : -0.13,
            0,
            head ? 0.205 : leg ? 0.178 : 0.13,
            0.042,
            head ? 0.204 : leg ? 0.174 : 0.138,
          )
          mark.rotation.z = 0.32
          a.wounds[zone] = mark
        }
        a.wounds[zone].visible = state.gore
        if (!corpse) impulse(a, zone, vector, 2.2)
        if (left < base * 0.3 && state.gore) {
          a.wounds[zone].scale.y = 0.084
          emit('sound', 'splat')
        }
      }
    }
  }
  if (corpse) return 0
  if (
    a.action &&
    (a.action.arm === zone || (zone.endsWith('Arm') && ['smash', 'double'].includes(a.action.name)))
  ) {
    a.action = null
    a.cool = 0.58
  }
  a.stun = weapon.id === 'mace' ? 0.79 : gun ? 0.14 : 0.21
  if (fist) {
    a.stun = heavy ? 0.78 : zone === 'head' ? 0.47 : 0.13 + weapon.index * 0.083
    if (heavy || (weapon.index === 2 && a.health < a.max * 0.42)) {
      a.knock = 0.76
      a.action = null
    }
  }
  if (weapon.id === 'mace') {
    a.action = null
    a.knock = 0.76
  }
  // Knockback is a standing stagger. Preserve real jump velocity and horizontal push.
  if (a.knock) a.stun = Math.max(a.stun, a.knock)
  a.aggro = 8
  emit('sound', fist ? 'blunt' : zone === 'head' ? 'critical' : weapon.id === 'machete' ? 'slice' : 'impact')
  if (fist && (heavy || zone === 'head')) emit('sound', 'critical')
  if (a.health <= 0) {
    a.dead = true
    a.knock = 0
    a.age = 0
    a.action = null
    a.speed = 0
    a.push.multiplyScalar(1.48)
    if (a.type === 'runner') a.push.addScaledVector(new V(Math.sin(a.yaw), 0, Math.cos(a.yaw)), 3)
    if (a.type === 'spitter' && !a.missing.sac && !a.missing.head) {
      a.rig.sac.visible = false
      const at = a.rig.pouch.getWorldPosition(new V())
      fx.puff(at, 0x849843, 5, undefined, 0.26, 0.53, -0.09, 'vapor')
      fx.puff(at, 0x586913, 9, undefined, 0.014, 0.39, 8, 'drop')
    }
    if (state.gore) fx.stain(new V(a.x, a.y, a.z), 1.32, 0x57151f)
    emit('kill', { type: a.type, police: a.police, zone })
  }
  return damage
}
