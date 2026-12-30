import { impactDirection, punchReach, resistsGrab } from './impact.js'
import { clamp, mix, smooth } from '../core/config.js'
import { emit, state } from '../core/state.js'
import { trace, visible, V } from './queries.js'

const grabPoint = new V(),
  otherShoulder = new V()
const limit = 50,
  duration = 45
const ease = (t, a, b) => smooth((t - a) / (b - a))
const pulse = (t, a, b, c, d) => ease(t, a, b) * (1 - ease(t, c, d))

export function transform(c, on, permanent = false) {
  const p = c.p
  c.cancel()
  c.permanentBeast = permanent
  c.beastTime = on ? duration : 0
  c.rage = on ? limit : 0
  p.beast = on
  p.dizzy = on ? 0 : 1.65
  p.stamina = on ? p.maxStamina : 0
  p.exhausted = !on
  c.reload = c.drawAmount = c.aimTime = c.zoom = c.equip = c.cool = c.flash = c.recoil = 0
  c.requested = c.selected
  c.lamp.intensity = 0
  c.input.take('Attack')
  c.input.take('Block')
  c.syncWeapon()
  c.shake = on ? 0.23 : 0.09
  c.beastIntro = on ? 0.82 : 0
  emit('sound', on ? 'lord' : 'blunt')
}

export function beastTick(c, dt) {
  const p = c.p
  p.dizzy = Math.max(0, (p.dizzy || 0) - dt)
  c.beastIntro = Math.max(0, (c.beastIntro || 0) - dt)
  if (c.input.take('KeyB') && !p.beast && c.rage >= limit && !p.hang && !p.mantle && !p.ladder)
    transform(c, true)
  if (!p.beast) return
  if (!c.permanentBeast && (c.beastTime -= dt) <= 0) transform(c, false)
  else p.stamina = p.maxStamina
}

// Left hook, cross, uppercut, overhand. Load, extension and recovery in seconds.
const beats = [
  [0.27, 0.16, 0.35],
  [0.235, 0.145, 0.34],
  [0.31, 0.175, 0.39],
  [0.365, 0.18, 0.45],
]
function target(c, reach) {
  const from = c.origin(),
    dir = c.direction()
  return c.ai.closest(from, dir, trace(c.space, from, dir, reach).distance, false, 0, null, true)
}
function heldHead(c, a) {
  const actor = a.victim
  if (!actor || actor.rig !== a.rig || actor.dead || actor.missing.head || !c.ai.live.includes(actor)) return
  const from = c.origin(),
    point = actor.rig.bones.head.localToWorld(new V(0, 0.075, 0))
  const offset = point.clone().sub(from),
    distance = offset.length()
  // Track movement of the victim independently of the head's animated recoil.
  // Only an established hold can use the extra 15 cm of neck travel.
  const reach = a.captureOffset ? grabPoint.copy(a.captureOffset).add(actor).distanceTo(from) : distance
  if (
    reach > 1.8 ||
    distance > 1.95 ||
    offset.normalize().dot(c.direction()) < 0.925 ||
    !visible(c.space, from, point)
  )
    return
  return { actor, zone: 'head', point, distance }
}
export function startBeast(c, secondary) {
  const h = secondary && !c.p.flying ? target(c, 1.75) : null
  const head = h?.zone === 'head' ? h.actor : null
  const resistant = head && (head.boss || resistsGrab(head)) ? head : null
  const victim = resistant ? null : head
  const contact = victim && heldHead(c, { victim, rig: victim.rig })
  const grab = !!contact
  const whiff = secondary && !grab && !resistant
  const i = secondary ? 1 : c.time - c.lastPunch < 1.05 ? c.combo % 4 : 0
  const [wind, extension, recover] = grab ? [0.29, 0.22, 0.246] : secondary ? [0.08, 0.12, 0.21] : beats[i]
  const w = {
    id: 'fists',
    index: i,
    damage: 68,
    force: 8.2,
    heavy: true,
    wear: 0,
    stop: 0.058,
    beast: true,
    grab,
  }
  const a = (c.attack = {
    punch: true,
    beast: true,
    grab,
    whiff,
    boss: resistant?.boss ? resistant : null,
    resistant,
    victim: grab ? victim : null,
    captureOffset: grab ? contact.point.sub(victim) : null,
    rig: victim?.rig,
    combo: i,
    t: 0,
    coil: 0,
    drive: 0,
    arc: 0,
    retract: 0,
    wind,
    impact: wind + extension,
    duration: wind + extension + recover,
    weapon: w,
  })
  if (grab) {
    const bones = victim.rig.bones
    // Pick the shoulder on the viewer's left once; do not swap during the twist.
    bones.rightUpperArm.getWorldPosition(grabPoint)
    bones.leftUpperArm.getWorldPosition(otherShoulder)
    const right = otherShoulder.sub(grabPoint)
    a.shoulder =
      right.x * Math.cos(c.p.yaw) - right.z * Math.sin(c.p.yaw) > 0 ? bones.rightUpperArm : bones.leftUpperArm
    victim.stun = Math.max(victim.stun, 0.57)
    victim.action = null
    victim.roar = 0
    victim.push.multiplyScalar(0.04)
  } else if (!secondary) c.combo = (i + 1) % 4
  else if (whiff) c.say('Yaklaş ve başa nişan al', 0.7)
  emit('sound', 'leather')
}
export function strikeBeast(c, dt) {
  const a = c.attack,
    t = (a.t += dt)
  a.arc = clamp((t - a.wind) / (a.impact - a.wind))
  const drive = smooth(a.arc ** 1.34)
  a.retract = clamp((t - a.impact) / (a.duration - a.impact))
  a.coil = ease(t, 0, a.wind) * (1 - drive)
  a.drive = drive * (1 - ease(a.retract, 0.065, 0.94))
  let lock
  if (a.grab && !a.contact) {
    lock = heldHead(c, a)
    if (!lock) {
      c.cancel()
      return
    }
    a.victim.clutch = ease(t, 0.085, 0.17)
    a.victim.twist = ease(t, 0.254, 0.51)
    if (t >= 0.134 && !a.braced) {
      a.braced = true
      c.shake = 0.104
      emit('sound', 'grip')
    }
  }
  if (!a.sent && t >= a.wind) {
    a.sent = true
    emit('sound', a.grab ? 'heave' : a.combo === 3 ? 'swing3' : 'swing2')
  }
  if (!a.sampled && t >= a.impact) {
    a.sampled = true
    const h = a.whiff ? null : lock || target(c, a.resistant ? 1.75 : 2.27)
    if (h && (!a.resistant || h.actor === a.resistant)) {
      const w = a.weapon
      if (h.actor.boss) {
        w.damage = 132
        w.force = 5
      } else if (h.zone === 'head') {
        if (h.actor.type !== 'blood') w.damage = 1600
        w.force = a.grab ? 1.1 : resistsGrab(h.actor) ? 1.8 : 7.3
      } else if (h.zone.endsWith('Arm')) {
        w.damage = 65
        w.force = 5.7
      } else w.force = h.zone === 'gut' ? 3 : 6.2
      c.confirmHit(h, w, a.grab ? c.direction() : impactDirection(c.direction(), w, a.combo))
      if (a.grab && h.actor.missing.head && state.gore) {
        const piece = c.fx.pieces.find((v) => v.node === h.actor.tornHead)
        if (piece) {
          piece.carried = true
          piece.carryOrigin = piece.root.position.clone()
          a.piece = piece
        }
        h.actor.tornHead = null
      }
    }
  }
  if (t >= a.duration) {
    c.attack = null
    c.model.releaseGrip()
    c.lastPunch = c.time
  }
}

// Camera assistance never changes the player's input angles.
export function frameGrab(c, camera) {
  const a = c.attack
  if (!a?.grab || a.rig !== a.victim.rig) return
  const k = pulse(a.t, 0, 0.15, 0.43, 0.69)
  if (!k) return
  const p = a.rig.bones.head.localToWorld(grabPoint.set(0, 0.04, 0)).sub(camera.position)
  const yaw = Math.atan2(-p.x, -p.z) - camera.rotation.y
  camera.rotation.y += Math.atan2(Math.sin(yaw), Math.cos(yaw)) * 0.43 * k
  camera.rotation.x += (Math.atan2(p.y, Math.hypot(p.x, p.z)) - camera.rotation.x) * 0.46 * k
  camera.rotation.z += 0.009 * Math.sin(a.t * 65) * k
}

// The world-layer arm shares the world lens and follows the actual shoulder.
export function gripWorld(arm, c, cam) {
  const a = c.attack,
    left = arm.s < 0,
    t = a.t,
    h = arm.hand
  const k = left ? pulse(t, 0, 0.138, 0.505, 0.71) : pulse(t, 0.085, 0.277, 0.65, 0.756)
  // Match the viewmodel silhouette while moving between the two camera lenses.
  const ratio = Math.tan((cam.fov * Math.PI) / 360) / Math.tan((c.model.camera.fov * Math.PI) / 360)
  h.position.x *= ratio
  h.position.y *= ratio
  h.scale.multiplyScalar(ratio)
  const palm = left ? a.shoulder : a.rig.bones.head
  if (!left && a.contact && a.piece) {
    grabPoint.copy(a.piece.root.position)
    grabPoint.y += 0.087
  } else palm.localToWorld(grabPoint.set(0, left ? 0.009 : 0.082, 0))
  cam.worldToLocal(grabPoint)
  const tension = ease(t, 0.28, 0.51)
  h.scale.setScalar(mix(h.scale.x, 1.65, k))
  grabPoint.x += left ? -0.012 : 0.072
  grabPoint.y += left ? 0.038 : 0.072
  grabPoint.z += left ? 0.039 : 0.056
  h.position.lerp(grabPoint, k)
  h.position.y += 0.078 * Math.sin(Math.PI * k)
  h.rotation.set(
    mix(h.rotation.x, left ? 0.3 : 0.23, k),
    mix(h.rotation.y, arm.s * 0.21, k),
    arm.s * (1.84 + 0.29 * tension * k),
    'YXZ',
  )
}

export function beastPose(arm, c) {
  const h = arm.hand,
    s = arm.s,
    a = c.attack
  const flex = Math.sin((Math.PI * (c.beastIntro || 0)) / 0.82)
  if (!a?.beast) {
    h.position.y += flex * 0.106
    h.position.x -= s * 0.053 * flex
    h.rotation.z += s * 0.21 * flex
    return flex * 0.65
  }
  const t = a.t
  if (a.grab)
    return s < 0
      ? 0.48 * pulse(t, 0, 0.094, 0.52, 0.65) + 0.39 * pulse(t, 0, 0.059, 0.095, 0.164)
      : 0.53 * pulse(t, 0.086, 0.231, 0.625, 0.756) +
          0.37 * pulse(t, 0.08, 0.17, 0.224, 0.315) +
          0.39 * pulse(t, 0.59, 0.65, 0.665, 0.745)
  const load = a.coil,
    drive = a.drive,
    cut = a.combo,
    side = cut % 2 ? 1 : -1
  const arc = Math.sin(Math.PI * a.arc),
    stop = pulse(a.retract, 0, 0.225, 0.23, 0.72)
  const settle = Math.sin(Math.PI * ease(a.retract, 0.46, 1))
  if (s !== side) {
    h.position.x -= s * (0.035 * load + 0.049 * drive)
    h.position.y += 0.063 * load + 0.092 * drive - 0.012 * settle
    h.position.z += 0.039 * load + 0.052 * drive
    h.rotation.z += s * (0.11 * load + 0.07 * drive)
    return 0
  }
  const rise = cut === 2,
    over = cut === 3,
    hook = cut === 0
  h.position.x += s * (hook ? 0.053 : 0.027) * load
  h.position.y += (rise ? -0.035 : over ? 0.104 : hook ? 0.029 : 0.012) * load
  h.position.z += (rise ? 0.045 : 0.069) * load
  const sweep = (a.contact ? 0.034 : 0.118) * stop
  h.position.x =
    mix(h.position.x, -s * (0.012 + sweep), drive) +
    s * ((hook ? 0.074 : rise ? 0.029 : 0.015) * arc - 0.03 * settle)
  h.position.y =
    mix(h.position.y, -0.035 + (rise ? 0.062 : over ? -0.092 : -0.009) * stop, drive) +
    (over ? 0.095 : rise ? -0.073 : 0.009) * arc -
    0.028 * settle
  h.position.z = mix(h.position.z, (a.whiff ? -0.54 : -0.66) - punchReach(a), drive) + 0.03 * settle
  h.rotation.z = mix(h.rotation.z, s * (rise ? 2.08 : hook ? 1.98 : 1.68), drive) + s * 0.114 * arc
  h.rotation.x = mix(h.rotation.x, 0.48, drive) + 0.15 * settle
  h.rotation.y = mix(h.rotation.y, s * (hook ? 0.72 : 0.49), drive)
  return a.whiff ? 0.54 * drive : 0
}
