import { impactDirection, punchReach, resistsGrab } from './impact.js'
import { clamp, mix, smooth } from '../core/config.js'
import { emit } from '../core/state.js'
import { trace, visible, V } from './queries.js'
import { clearBeastFX } from './beastFX.js'

const grabPoint = new V(),
  otherShoulder = new V()
const limit = 50,
  duration = 45
const ease = (t, a, b) => smooth((t - a) / (b - a))
const pulse = (t, a, b, c, d) => ease(t, a, b) * (1 - ease(t, c, d))

function resetIntensity(c) {
  c.beastIntensity = c.beastPulse = c.beastStreak = c.beastHold = 0
}

// Death & respawn must not start the normal exhaustion sequence. The persistent
// setting survives and is applied by the owner of the new player state.
export function clearBeast(c) {
  resetIntensity(c)
  c.rage = c.beastTime = c.beastIntro = c.model.beastWeight = 0
  c.p.beast = false
  c.p.dizzy = 0
  clearBeastFX(c)
}

export function transform(c, on, permanent = false) {
  const p = c.p
  c.cancel()
  resetIntensity(c)
  if (!on) clearBeastFX(c)
  c.permanentBeast = permanent
  c.beastTime = on ? duration : 0
  c.rage = on ? limit : 0
  p.beast = on
  p.dizzy = on ? 0 : 1.65
  p.stamina = on ? p.maxStamina : 0
  p.exhausted = !on
  c.reload = c.drawAmount = c.aimTime = c.zoom = c.equip = c.cool = c.flash = c.recoil = c.hitstop = 0
  c.requested = c.selected
  c.lamp.intensity = 0
  c.input.take('Attack')
  c.input.take('Block')
  c.syncWeapon()
  c.shake = on ? 0.23 : 0.09
  c.beastIntro = on ? 0.82 : 0
  emit('sound', on ? 'beastOn' : 'beastOff')
}

export function beastTick(c, dt) {
  const p = c.p
  p.dizzy = Math.max(0, (p.dizzy || 0) - dt)
  c.beastIntro = Math.max(0, (c.beastIntro || 0) - dt)
  if (c.input.take('KeyB') && !p.beast && c.rage >= limit && !p.hang && !p.mantle && !p.ladder)
    transform(c, true)
  if (!p.beast) return
  if (!c.permanentBeast && (c.beastTime -= dt) <= 0) return transform(c, false)
  p.stamina = p.maxStamina
  c.beastPulse = Math.max(0, c.beastPulse - dt)
  c.beastHold = Math.max(0, c.beastHold - dt)
  if (!c.beastHold) {
    c.beastStreak = 0
    c.beastIntensity = Math.max(0, c.beastIntensity - dt * 0.34)
  }
}

// Wind-up, drive and full return in seconds. Held punches start the other
// shoulder during the final third of the return, never during contact.
const beats = [
  [0.044, 0.057, 0.113], // jab
  [0.058, 0.063, 0.122], // cross
  [0.065, 0.061, 0.131], // short left hook
  [0.072, 0.061, 0.142], // wide right hook
  [0.079, 0.069, 0.153], // rising left
  [0.084, 0.073, 0.155], // descending right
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
export function startBeast(c, secondary, previous = null) {
  const h = secondary && !c.p.flying ? target(c, 1.75) : null
  const head = h?.zone === 'head' ? h.actor : null
  const resistant = head && (head.boss || resistsGrab(head)) ? head : null
  const victim = resistant ? null : head
  const contact = victim && heldHead(c, { victim, rig: victim.rig })
  const grab = !!contact
  const whiff = secondary && !grab && !resistant
  const i = secondary ? 1 : c.time - c.lastPunch < 0.52 ? c.combo % beats.length : 0
  const finisher = grab || (!secondary && i >= 4 && c.beastStreak >= 4)
  const intensity = c.beastIntensity
  const variation = Math.sin(27 * c.time + i * 1.43)
  const tempo = secondary ? 1 : 1.12 * (1 - 0.086 * intensity + variation * 0.02)
  const [wind, extension, recover] = grab ? [0.29, 0.22, 0.246] : secondary ? [0.08, 0.12, 0.21] : beats[i]
  const load = (wind + (finisher && !grab ? 0.034 : 0)) * tempo
  const impact = load + extension * tempo
  const w = {
    id: 'fists',
    index: i,
    damage: 68,
    force: 8.2,
    heavy: finisher || secondary || i > 1,
    finisher,
    intensity,
    reach: secondary ? 1.75 : 2.27,
    wear: 0,
    stop: finisher ? 0.084 : 0.043 + 0.003 * i,
    beast: true,
    grab,
  }
  const a = (c.attack = {
    punch: true,
    beast: true,
    grab,
    secondary,
    finisher,
    variation,
    previous,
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
    wind: load,
    impact,
    duration: impact + recover * tempo,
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
  } else if (!secondary) c.combo = (i + 1) % beats.length
  else if (whiff) c.say('Yaklaş ve başa nişan al', 0.7)
  if (secondary) emit('sound', 'leather')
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
    emit(
      'sound',
      a.grab
        ? 'heave'
        : {
            kind: 'swing',
            weapon: 'fists',
            heavy: a.weapon.heavy,
            beast: true,
            finisher: a.finisher,
            intensity: a.weapon.intensity,
          },
    )
  }
  if (!a.sampled && t >= a.impact) {
    a.sampled = true
    const w = a.weapon
    const h = a.whiff ? null : lock || (a.secondary ? target(c, w.reach) : c.sweepHit(a, w))
    if (h && (!a.resistant || h.actor === a.resistant)) {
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
      if (!h.actor.boss && !a.grab && !(h.zone === 'head' && resistsGrab(h.actor)))
        w.force *= a.finisher ? 1.55 : 0.84 + 0.066 * a.combo + 0.1 * c.beastIntensity
      // Release at the jaw. The separated piece belongs to world physics from here on.
      if (a.grab) a.releasePoint = h.point.clone()
      c.confirmHit(h, w, h.dir ?? (a.grab ? c.direction() : impactDirection(c.direction(), w, a.combo)))
      c.beastIntensity = Math.min(1, c.beastIntensity + (a.finisher ? 0.31 : 0.21))
      c.beastHold = 0.82
      c.beastStreak = a.finisher ? 0 : Math.min(5, c.beastStreak + 1)
      if (a.finisher) c.beastPulse = 0.26
    } else c.beastStreak = 0
  }
  if (!a.secondary && a.retract >= (a.finisher ? 0.76 : 0.64) && (c.queue || c.input.down('Attack'))) {
    // Consume at most one new punch this tick, retaining one outgoing pose.
    c.lastPunch = c.time
    c.queue = 0
    a.previous = null
    startBeast(c, false, a)
    return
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
  const p = (
    a.releasePoint ? grabPoint.copy(a.releasePoint) : a.rig.bones.head.localToWorld(grabPoint.set(0, 0.04, 0))
  ).sub(camera.position)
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
  if (!left && a.releasePoint) grabPoint.copy(a.releasePoint)
  else palm.localToWorld(grabPoint.set(0, left ? 0.009 : 0.082, 0))
  cam.worldToLocal(grabPoint)
  const tension = ease(t, 0.28, 0.51)
  h.scale.setScalar(mix(h.scale.x, 1.65, k))
  grabPoint.x += left ? -0.012 : 0.072
  grabPoint.y += left ? 0.038 : 0.072
  grabPoint.z += left ? 0.039 : 0.056
  if (!left && a.releasePoint) {
    const recoil = ease(t, 0.51, 0.655)
    grabPoint.x += 0.132 * recoil
    grabPoint.y += 0.083 * recoil
    grabPoint.z += 0.18 * recoil
  }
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
  if (!a?.beast) {
    if (!c.beastIntro) return 0
    // Fingers unfurl, close against the palm, then the wrists recoil outward.
    const t = 0.82 - c.beastIntro - (s > 0 ? 0.035 : 0)
    const lift = pulse(t, 0, 0.245, 0.41, 0.765)
    const clench = pulse(t, 0.29, 0.407, 0.442, 0.627)
    h.position.y += lift * 0.106 - 0.04 * clench
    h.position.x += s * (0.032 * clench - 0.044 * lift)
    h.position.z += 0.044 * clench - 0.027 * lift
    h.rotation.z += s * (0.14 * lift - 0.23 * clench)
    return pulse(t, 0.055, 0.205, 0.268, 0.386) * 0.68
  }
  const t = a.t
  if (a.grab)
    return s < 0
      ? 0.48 * pulse(t, 0, 0.094, 0.52, 0.65) + 0.39 * pulse(t, 0, 0.059, 0.095, 0.164)
      : 0.53 * pulse(t, 0.086, 0.231, 0.625, 0.756) +
          0.37 * pulse(t, 0.08, 0.17, 0.224, 0.315) +
          0.39 * pulse(t, 0.59, 0.65, 0.665, 0.745)
  // Continue the previous recovery into the new load. Blend relative to this
  // frame's guard, so sprint sway and camera movement never get baked in.
  if (a.previous && a.t < a.wind) {
    const x = h.position.x,
      y = h.position.y,
      z = h.position.z
    const rx = h.rotation.x,
      ry = h.rotation.y,
      rz = h.rotation.z
    const blend = smooth(a.t / a.wind)
    punchPose(h, s, a.previous)
    h.position.set(mix(h.position.x, x, blend), mix(h.position.y, y, blend), mix(h.position.z, z, blend))
    h.rotation.set(mix(h.rotation.x, rx, blend), mix(h.rotation.y, ry, blend), mix(h.rotation.z, rz, blend))
  }
  return punchPose(h, s, a)
}

function punchPose(h, s, a) {
  const load = a.coil,
    drive = a.drive,
    cut = a.combo,
    side = cut % 2 ? 1 : -1
  const arc = Math.sin(Math.PI * smooth(a.arc)),
    stop = pulse(a.retract, 0, 0.225, 0.23, 0.72)
  const settle = Math.sin(Math.PI * ease(a.retract, 0.46, 1))
  if (s !== side) {
    const tuck = 0.73 * load + drive
    h.position.x -= s * (0.044 * tuck + (a.finisher ? 0.028 : 0.009) * arc)
    h.position.y += (0.081 + a.variation * 0.009) * tuck - 0.012 * settle
    h.position.z += 0.05 * tuck
    h.rotation.z += s * (0.116 * load + 0.07 * drive)
    return 0
  }
  const rise = cut === 4,
    over = cut === 5,
    hook = cut === 2 || cut === 3
  const strength = a.finisher ? 1.28 : 1
  h.position.x += s * (hook ? 0.071 : rise ? -0.033 : cut === 0 ? 0.005 : 0.034) * load
  h.position.y += (rise ? -0.081 : over ? 0.126 : hook ? 0.031 : 0.013) * load * strength
  h.position.z += (cut === 0 ? 0.046 : 0.072) * load * strength
  h.rotation.z += s * (over ? -0.24 : hook ? 0.16 : -0.11) * load
  const sweep = (a.contact ? 0.031 : 0.123) * stop * (hook ? 1 : 0.19)
  h.position.x =
    mix(h.position.x, -s * (0.006 + sweep), drive) +
    s * ((hook ? (cut === 2 ? 0.057 : 0.08) : rise ? -0.024 : 0.009) * arc - 0.022 * settle)
  h.position.y =
    mix(h.position.y, -0.031 + (rise ? 0.09 : over ? -0.102 : -0.009) * stop * strength, drive) +
    ((over ? 0.098 : rise ? -0.076 : hook ? 0.028 : 0.009) * strength + 0.01 * a.variation) * arc -
    0.022 * settle
  const reach = a.whiff ? 0.54 : hook ? 0.597 : cut === 1 ? 0.699 : 0.644
  h.position.z = mix(h.position.z, -reach - punchReach(a), drive) + 0.03 * settle
  h.rotation.z = mix(h.rotation.z, s * (rise ? 2.21 : hook ? 1.97 : 1.67), drive) + s * 0.1 * arc
  h.rotation.x = mix(h.rotation.x, rise ? 0.64 : over ? 0.34 : 0.48, drive) + 0.124 * settle
  h.rotation.y = mix(h.rotation.y, s * (hook ? 0.78 : 0.38), drive)
  return a.whiff ? 0.54 * drive : 0
}
