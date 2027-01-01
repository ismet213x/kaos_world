import { impactProfile, bloodHeadDamage } from '../combat/impact.js'
import { detachSkin } from './skins.js'
import { V } from '../combat/queries.js'
import { emit, state } from '../core/state.js'
import { clamp } from '../core/config.js'
import { joint, part } from './shapes.js'
import { impulse, limbRoot } from './rig.js'
export const hp = { walker: 100, runner: 80, spitter: 90, reaper: 205, blood: 450 }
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
      if (c.visible && !c.contactOnly && c.name !== 'wound') {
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
function stump(node, width, tint, sign, head, leg, paired = false) {
  const end = joint(node)
  if (sign < 0) end.rotation.x = Math.PI
  part(end, 'cuff', tint, 0, 0, 0, width, 0.052, width)
  part(end, 'muscleCut', 0x58141c, 0, 0, 0, width, 0.048, width)
  for (const side of paired ? [-1, 1] : [0]) {
    const w = width * (paired ? 0.13 : leg ? 0.24 : 0.2)
    const shaft = joint(end, side * width * 0.12, 0, 0)
    shaft.rotation.z = 0.1 + side * 0.08
    const length = head ? 0.049 : leg ? 0.061 : 0.046
    part(shaft, 'tube', 0xc7b490, 0, length / 2, 0, w, length, w * 0.92)
    part(shaft, 'pin', 0x582728, 0, length, 0, w * 0.59, 0.003, w * 0.53)
    part(shaft, 'pin', 0xe1ccaa, w * 0.31, length, 0, w * 0.26, 0.012, w * 0.46)
    if (head) for (const y of [0.022, 0.038]) part(shaft, 'tube', 0xaf9879, 0, y, 0, w * 1.48, 0.01, w * 1.23)
  }
  return end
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
// A detached section inherits the strike once. It never samples camera or weapon
// transforms again. Pivot the skull at its centre, not at the end of the neck.
export function knockOff(a, zone, vector, fx, heavy = false, distal = false, impact, point) {
  const cap = zone === 'cap',
    head = zone === 'head',
    leg = zone.endsWith('Leg')
  if (a.missing[zone]) return
  const side = zone.startsWith('left') ? 'left' : 'right'
  distal = distal && (leg || zone.endsWith('Arm'))
  const key = distal ? side + (leg ? 'Shin' : 'Forearm') : limbRoot[zone]
  const node = a.rig.bones[cap ? 'cap' : key]
  if (!node?.visible) return
  const copy = snapshot(node)
  const measured = !cap && detachSkin(a, zone, node, copy, distal)
  const velocity = new V().copy(vector).normalize()
  let center, spin
  if (head || (!cap && impact)) {
    const energy = clamp(impact?.impulse ?? 1, 0.55, 1.65)
    const speed = (heavy ? 4.2 : 3.35) * (0.67 + energy * 0.33)
    velocity.multiplyScalar(speed)
    velocity.y = clamp(velocity.y + 0.16 * a.vy, -5, 2.5)
    if (head) {
      center = a.rig.bones.head.localToWorld(new V(0, 0.089, 0))
      // Tangential contact spins the section around the impact lever arm.
      spin = new V(-velocity.z, 0.38 * velocity.x, velocity.x).multiplyScalar(1.17)
      if (point)
        spin.add(new V().subVectors(point, center).clampLength(0, 0.18).cross(velocity).multiplyScalar(12))
      spin.clampLength(0, 12)
    }
  } else {
    velocity.y = 0
    velocity.normalize().multiplyScalar(heavy ? 5 : 2.6 + Math.random() * 1.6)
    velocity.y = cap ? 3.5 : heavy ? 6.2 : 4.25 + Math.random()
  }
  if (!cap) {
    a.missing[zone] = true
    if (distal) {
      a.rig.distal = (a.rig.distal || 0) | (1 << ((side === 'left' ? 7 : 9) + Number(leg)))
      if (a.wounds[zone]) a.wounds[zone].visible = false
    }
    const socket = joint(node.parent, ...node.position.toArray())
    const model = a.rig.model
    const diameter = node.children.find((c) => c.zone === zone)?.scale.x ?? 0.13
    const width = Math.min(head ? 0.135 : leg ? 0.156 : 0.15, diameter * 0.94, measured || diameter)
    const tint =
      model === 'reaper'
        ? 0x7d6557
        : model === 'spitter'
          ? 0x935643
          : model === 'blood'
            ? leg
              ? 0x454738
              : 0x827961
            : head || (distal && !leg)
              ? 0x706353
              : a.police
                ? 0x26364c
                : leg
                  ? 0x343738
                  : 0x686258
    if (!head) socket.quaternion.copy(node.quaternion)
    const wound = head
      ? cut(socket, 0.13, 1, true)
      : stump(socket, width, tint, -1, false, leg, distal && !leg)
    stump(copy, width, tint, head ? -1 : 1, head, leg, distal && !leg)
    fx.jet(wound, velocity)
    fx.puff(copy.position, 0x78181c, heavy ? 11 : 7, velocity, 0.019, 0.34, 12)
    if (!head && !a.dead && a.health > 0) fx.stain(new V(a.x, a.y, a.z), 0.27)
    if (leg) a.crawler = true
    if (head) {
      a.health = 0
      if (a.rig.cap) a.rig.cap.visible = false
    }
    a.action = null
    emit('sound', 'break')
  }
  const radius = cap ? 0.058 : head ? (a.type === 'spitter' ? 0.219 : 0.122 * a.rig.size) : 0.095
  fx.fly(copy, velocity, radius, cap ? 45 : Infinity, cap ? 'cap' : 'piece', center, spin)
  return copy
}
const local = new V(),
  spray = new V()
function recoil(a, zone, point, vector, weapon, profile) {
  const m = a.rig.motion,
    impact = weapon.impact
  const mace = weapon.id === 'mace'
  const gut = zone === 'gut' && a.health > 0
  const glancing = weapon.id === 'machete' && !profile.full && a.health > 0 && !gut
  const power = clamp(impact?.power ?? profile.power)
  const energy = clamp(impact?.impulse ?? 1, 0.55, 1.65)
  const head = zone === 'head'
  // Torque at the actual contact, in the target's frame, differentiates a
  // centred shove from a strike glancing off the far side of the shoulder.
  const bone = a.rig.bones[head ? 'head' : zone === 'gut' ? 'lowerSpine' : 'chest']
  bone.getWorldPosition(local).sub(point)
  const torque = clamp((local.x * vector.z - local.z * vector.x) * (head ? 6 : 3), -1, 1)
  const side = zone.startsWith('left') ? 1 : zone.startsWith('right') ? -1 : Math.sign(m.impactX) || a.side
  const brace =
    mace &&
    !a.crawler &&
    !a.vy &&
    zone.endsWith('Leg') &&
    (weapon.heavy || impact?.finishing || (power > 0.62 && (a.limp || a.health / a.max < 0.44)))
  const duration = brace ? 0.86 : glancing ? 0.31 : 0.45 + power * 0.285
  a.reaction = {
    age: 0,
    zone,
    side,
    torque,
    power,
    energy,
    duration,
    brace,
    x: m.impactX,
    y: vector.y,
    z: m.impactZ,
    mace,
    beast: !!weapon.beast,
  }
  if (a.action?.launched) a.push.multiplyScalar(0.26)
  if (gut || brace) a.action = null
  const force = weapon.force || 1
  impulse(a, zone, vector, gut ? 1.08 * energy : Math.min(6.1, force * 1.9 * energy))
  // Integrate only horizontal push as ground motion. An actual upward strike
  // may lift the target briefly, using the normal gravity and ceiling checks.
  const drive = gut
    ? 1.64 + power * 1.18
    : glancing
      ? force * 0.19
      : mace && !weapon.heavy
        ? force * 0.7
        : force
  a.push.addScaledVector(vector, drive * energy)
  a.push.y = 0
  a.push.clampLength(0, gut ? 3.1 : a.health > 0 && a.type === 'blood' ? 3.5 : 8.1)
  if (!a.crawler && !gut && (weapon.beast || mace) && !a.vy && vector.y > 0.34 && power > 0.6)
    a.vy = clamp((vector.y - 0.19) * 4 * energy, 0, a.type === 'blood' ? 1.35 : 2.6)
}

export function hit(a, zone, point, vector, weapon, fx, night, range, distal = false) {
  if (a.missing[zone]) return
  const gun = !!weapon.magazine || weapon.id === 'pistol' || weapon.id === 'bow',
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
  const bloodHead = weapon.beast && fist && zone === 'head' && a.type === 'blood'
  const damage = bloodHead ? bloodHeadDamage(a) : weapon.damage * multiplierHit
  const physical = !gun && (fist || mace || weapon.id === 'machete' || weapon.id === 'pick')
  const profile = physical && impactProfile(weapon, zone, corpse || a.health <= damage + 1e-6)
  if (!corpse) {
    a.health -= damage
    if (bloodHead && a.health < 1e-6) a.health = 0
    const motion = a.rig.motion
    motion.melee = physical
    motion.impactX = vector.x * Math.cos(a.yaw) - vector.z * Math.sin(a.yaw)
    motion.impactZ = vector.z * Math.cos(a.yaw) + vector.x * Math.sin(a.yaw)
    motion.flinch = physical ? 0 : 1
    a.reaction = null
    a.faceHit = zone === 'head' && fist
    if (physical) recoil(a, zone, point, vector, weapon, profile)
    else {
      impulse(a, zone, vector, weapon.force * 4.6)
      a.push.addScaledVector(vector, weapon.force)
    }
    motion.power = heavy || weapon.id === 'pick' || mace || zone === 'head' ? 1 : 0.31
  }
  if (zone === 'sac' && !fist) {
    a.rig.sac.visible = false
    a.missing.sac = true
    a.action = null
    fx.puff(point, 0x657820, 17, vector, 0.015, 0.46, 8, 'drop')
    fx.puff(point, 0x819442, 4, undefined, 0.21, 0.54, -0.08, 'vapor')
    emit('sound', 'acid')
  } else {
    if (physical) {
      const power = weapon.impact?.power ?? profile.power
      const n = state.gore ? Math.round((fist ? 2 : 4) + power * (a.health <= 0 ? 6 : 3)) : 2
      spray.copy(vector).multiplyScalar(0.83 + power * 1.62)
      fx.puff(
        point,
        state.gore ? 0x812629 : 0x493535,
        n,
        spray,
        fist ? 0.011 : 0.015,
        0.21 + power * 0.12,
        10,
        'drop',
      )
    } else fx.puff(point, state.gore ? 0x812629 : 0x493535, state.gore ? 8 : 3, vector, 0.031)
    if (state.gore && (heavy || mace || gun) && !corpse) fx.wallMark(point, vector, 1.25)
    if (base && !fist) {
      const fraction = a.limbIntegrity[zone] / base
      const weakened = fraction < 0.99 || before < 0.42
      const lethal = a.health <= 0
      const critical = gun && weapon.id !== 'bow' && zone === 'head' && lethal && (range <= 7 || weakened)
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
      const headStrike = zone === 'head' && (mace || weapon.id === 'machete') && !corpse
      // Separation happens at contact, before the weapon recovers. Never
      // re-parent a detached piece to the player or the withdrawing blade.
      if (state.gore && (headStrike ? lethal : left <= 0)) {
        if (headStrike) a.immediateCollapse = true
        knockOff(a, zone, vector, fx, heavy || mace, distal, weapon.impact, point)
      } else if (left < base * 0.6) {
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
          mark.name = 'wound'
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
  if (weapon.beast && !corpse) {
    a.roar = 0
    a.action = null
    if (zone === 'head' && a.health <= 0 && state.gore) {
      a.immediateCollapse = true
      knockOff(a, zone, vector, fx, true, false, weapon.impact, point)
    } else if (zone.endsWith('Arm') && state.gore)
      knockOff(a, zone, vector, fx, true, false, weapon.impact, point)
  }
  if (zone === 'head' && a.rig.cap && !a.missing.head) knockOff(a, 'cap', vector, fx)
  if (corpse) return 0
  if (
    a.action &&
    (a.action.arm === zone || (zone.endsWith('Arm') && ['smash', 'double'].includes(a.action.name)))
  ) {
    a.action = null
    a.cool = 0.58
  }
  a.stun = gun ? 0.14 : 0.21
  if (fist) {
    a.stun = heavy ? 0.78 : zone === 'head' ? 0.47 : 0.13 + (weapon.index ?? 0) * 0.083
    if (heavy || (weapon.index === 2 && a.health < a.max * 0.42)) {
      a.knock = 0.76
      a.action = null
    }
  }
  if (mace) {
    a.action = null
    const r = a.reaction
    a.knock = a.stun = r.brace ? 0.74 : clamp((heavy ? 0.76 : 0.58) * r.energy, 0.34, 0.84)
    a.cool = Math.max(a.cool, r.duration)
  }
  // Knockback is a standing stagger. Preserve real jump velocity and horizontal push.
  if (a.reaction && zone === 'gut' && a.health > 0) {
    a.knock = 0
    a.stun = 0.115
    a.cool = Math.max(a.cool, a.reaction.duration)
  }
  if (a.knock) a.stun = Math.max(a.stun, a.knock)
  a.aggro = 8
  if (physical) {
    if (!weapon.heldStrike) emit('sound', profile.sound)
  } else emit('sound', weapon.id === 'bow' ? 'arrowHit' : zone === 'head' ? 'critical' : 'impact')
  if (a.health <= 0) {
    a.roar = 0
    a.dead = true
    a.knock = 0
    a.age = 0
    a.action = null
    a.speed = 0
    a.push.multiplyScalar(physical ? 1.12 : 1.48)
    if (a.type === 'runner' && !physical)
      a.push.addScaledVector(new V(Math.sin(a.yaw), 0, Math.cos(a.yaw)), 3)
    if (a.type === 'spitter' && !a.missing.sac && !a.missing.head) {
      a.rig.sac.visible = false
      const at = a.rig.pouch.getWorldPosition(new V())
      fx.puff(at, 0x849843, 5, undefined, 0.26, 0.53, -0.09, 'vapor')
      fx.puff(at, 0x586913, 9, undefined, 0.014, 0.39, 8, 'drop')
    }
    a.pendingPool = state.gore
    emit('kill', { type: a.type, police: a.police, zone })
  }
  return damage
}
