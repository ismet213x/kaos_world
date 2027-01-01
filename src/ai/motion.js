import { bloodMotion, bloodStrike } from './bloodMotion.js'
import { applyClip, supportOffset } from './skins.js'
import { Quaternion, Matrix4 } from 'three'
import { clamp, mix, random, smooth } from '../core/config.js'
import { V, floorAt } from '../combat/queries.js'
import { bottom } from './shapes.js'
const { sin, cos, PI, abs, hypot, atan2, acos, exp } = Math,
  tau = PI * 2
const up = new V(0, 1, 0),
  normal = new V(),
  turn = new Quaternion(),
  local = new V(),
  inverse = new Matrix4()
const ramp = (x, start, end) => smooth((x - start) / (end - start))
const pulse = (x, start, peak, end) => ramp(x, start, peak) * (1 - ramp(x, peak, end))
const wrap = (a) => atan2(sin(a), cos(a))
const chase = (x, y, rate, dt) => mix(x, y, dt ? 1 - exp(-rate * dt) : 1)
const woundBones = {
  leftArm: 'leftUpperArm',
  rightArm: 'rightUpperArm',
  leftLeg: 'leftThigh',
  rightLeg: 'rightThigh',
  head: 'neck',
}
export function createMotion(seed, b, sides) {
  const rng = random(seed ^ 0x58ca)
  const joints = Array.from(new Set(Object.values(b)), (node) => ({
    node,
    origin: node.position.clone(),
    last: new V(),
    previous: node.position.clone(),
  }))
  const contact = [b.pelvis, b.lowerSpine, b.chest, b.neck, b.head]
  for (const s of sides) contact.push(s.upper, s.fore, s.hand, s.thigh, s.shin, s.foot)
  return {
    joints,
    contact,
    near: [],
    cadence: 0.9 + rng() * 0.22,
    bad: rng() < 0.5 ? -1 : 1,
    carry: rng() * 0.34,
    tilt: rng() * 0.28 - 0.14,
    rest: rng(),
    drift: rng() * tau,
    twitchPeriod: 3.32 + rng() * 1.96,
    slump: 0.015 + rng() * 0.024,
    lag: 0,
    x: NaN,
    z: 0,
    yaw: 0,
    gait: 0,
    bank: 0,
    track: 0,
    look: 0,
    focus: 0,
    crawl: 0,
    fore: 1,
    side: 0,
    action: null,
    clock: 0,
    started: false,
    flinch: 0,
    power: 0,
    impactX: 0,
    impactZ: 0,
    brace: 0,
    sprint: 0,
  }
}

// Normalized cycle with a constant-speed contact interval and a faster eased return.
// Solve the two leg segments against the ankle target in the direction of travel.
function stride(a, side, m, length, sprint, wide, stepX = 0, stepZ = 0, stepLift = 0) {
  const { s, thigh, shin, foot } = side,
    b = a.rig.bones
  const slow = (a.type === 'walker' || a.limp) && s === m.bad,
    spit = a.type === 'spitter'
  const phase = (((a.phase / tau + (s > 0 ? 0 : 0.5)) % 1) + 1) % 1
  // Delay toe clearance, not the progress of a planted foot along the street.
  const contact = spit ? 0.63 : 0.59 - 0.258 * sprint,
    swing = clamp((phase - contact) / (1 - contact)),
    drag = slow ? 0.31 - 0.15 * sprint : 0
  const raise = sin(PI * swing),
    f = m.gait,
    reach = (phase < contact ? 0.5 - phase / contact : smooth(swing) - 0.5) * contact * length
  const heel = pulse(phase, 0, 0.048, 0.15),
    toe = pulse(phase, contact - 0.17, contact + 0.035, contact + 0.19)
  const pitch = f * (toe * (slow ? 0.23 : 0.47) - heel * 0.17 + 0.21 * raise)
  const lift =
    f *
    (sin(PI * clamp((swing - drag) / (1 - drag))) ** 1.55 *
      (slow ? 0.048 + 0.09 * sprint : spit ? 0.076 : 0.129 + 0.184 * sprint) +
      Math.max(0, 0.159 * sin(pitch), -0.07 * sin(pitch)))
  const z = f * reach * m.fore + 0.093 * s * sin(b.pelvis.rotation.y) + 0.032 * s * (1 - f) + stepZ
  const x =
    f * reach * m.side + s * (wide + 0.025 + (slow ? 0.083 * raise : 0)) - 0.7 * b.pelvis.position.x + stepX
  const height = Math.max(
    0.23,
    b.pelvis.position.y - 0.044 - 0.076 + 0.092 * s * sin(b.pelvis.rotation.z) - lift - stepLift,
  )
  const dist = clamp(hypot(z, x, height), 0.04, 0.785)
  const knee = acos(clamp((dist * dist - 0.387 ** 2 - 0.398 ** 2) / (2 * 0.387 * 0.398), -1, 1))
  const hip = -atan2(z, height) - atan2(0.398 * sin(knee), 0.387 + 0.398 * cos(knee))
  thigh.rotation.set(hip, -0.6 * b.pelvis.rotation.y + s * 0.088, atan2(x, height) - b.pelvis.rotation.z)
  shin.rotation.x = knee
  foot.rotation.set(pitch - hip - knee, s * 0.055, -thigh.rotation.z - b.pelvis.rotation.z)
}
// The damage window, planted feet and pose recovery use one clock.
const recovery = { swipe: 0.56, smash: 0.62, bite: 0.64, leap: 0.48, double: 0.65, spit: 0.57, spray: 0.57 }
export function attackRecovery(ac) {
  return ac.name === 'swipe' && ac.wind > 0.6 ? 0.68 : (recovery[ac.name] ?? 0.57)
}

function attack(a, m, dt, n) {
  const ac = a.action
  if (ac) {
    m.action = ac
    m.clock = ac.time - ac.wind
    if (ac.name === 'leap' && ac.count && !ac.contactTime)
      ac.contactTime = ac.time - (a.type === 'runner' ? 0.055 : 0)
  } else if (m.action) {
    if (!m.action.count || a.travel || a.stun || a.dead || (a.crawler && m.action.name !== 'bite'))
      m.action = null
    else m.clock += dt * (1 + n * 0.33)
  }
  if (!m.action) return
  const { name, wind, arm } = m.action,
    t = m.clock,
    u = clamp((t + wind) / wind)
  const combo = name === 'double',
    slam = name === 'smash',
    leap = name === 'leap',
    spit = name === 'spit',
    spray = name === 'spray'
  const brute = name === 'swipe' && (a.type === 'spitter' || a.type === 'reaper')
  const extra = combo ? 0.24 : leap ? 0.39 : 0,
    end = leap ? 0.93 : attackRecovery(m.action)
  if (t > end) {
    m.action = null
    return
  }
  const { bones: b, sides } = a.rig
  if (a.type === 'blood' && (name === 'swipe' || slam)) {
    bloodStrike(a, b, m.action, t)
    return
  }
  const weight = ramp(u, 0, 0.68) * (1 - ramp(t, extra + (brute ? 0.28 : slam ? 0.22 : 0.18), end))
  const pass = combo && t > 0.076 ? 1 : 0,
    localTime = t - pass * 0.24
  // Put the wrist across the centre line at t=0, accounting for joint damping.
  const cut =
    name === 'swipe' || combo || slam
      ? ramp(
          localTime,
          combo ? -0.061 : brute ? -0.129 : slam ? -0.112 : -0.1,
          combo ? 0.036 : brute ? 0.074 : 0.06,
        )
      : ramp(localTime, -0.164, 0.027)
  const windup = weight * (1 - cut),
    strike = weight * cut
  const push = weight * pulse(localTime, -0.076, 0.076, 0.43)
  const second = pass ? 1 - ramp(t, 0.076, 0.165) : 0
  const sign = combo ? (pass ? -1 : 1) : arm === 'leftArm' ? 1 : -1
  if (name === 'swipe' || combo) {
    const turn = sign * (windup * 0.88 - strike * 0.83 - push * 0.18)
    b.chest.rotation.y = mix(b.chest.rotation.y, turn, weight)
    b.neck.rotation.y -= turn * 0.53
    b.pelvis.position.x -= sign * 0.044 * (windup - strike)
    b.lowerSpine.rotation.x += push * 0.2 + (brute ? 0.21 * windup - 0.19 * strike : 0)
    b.lowerSpine.rotation.z += sign * (brute ? 0.23 : 0.1) * (windup - strike)
    b.pelvis.position.y -= (brute ? 0.089 : 0.039) * windup
    b.pelvis.position.z += push * 0.055 - 0.034 * windup
    b.jaw.rotation.x += weight * 0.38
    for (const l of sides) {
      const main = l.s === sign
      const f = main ? weight * (1 - second) : Math.max(weight * 0.25, second)
      const arc = main ? cut : 1
      const pitch = brute ? -0.18 - 1.95 * arc : -1.28 - 0.16 * arc + (combo ? 0.46 * (arc - 0.5) * l.s : 0)
      l.upper.rotation.set(
        mix(l.upper.rotation.x, pitch, f),
        mix(l.upper.rotation.y, l.s * (0.65 - 1.48 * arc), f),
        mix(l.upper.rotation.z, 0.14 * l.s, f),
        'YXZ',
      )
      l.fore.rotation.x = mix(l.fore.rotation.x, -1.39 + 0.36 * arc + 0.4 * sin(arc * PI), f)
      l.hand.rotation.z -= l.s * f * (0.34 - 0.58 * arc)
    }
  } else if (slam) {
    b.pelvis.position.y -= 0.164 * strike
    b.lowerSpine.rotation.x += -0.51 * windup + 0.61 * strike
    b.chest.rotation.x += 0.23 * push
    b.jaw.rotation.x += windup * 0.48
    for (const l of sides) {
      l.upper.rotation.x = mix(l.upper.rotation.x, -2.94 + 2.28 * cut, weight)
      l.upper.rotation.z = l.s * (0.26 + 0.22 * windup)
      l.fore.rotation.x = mix(l.fore.rotation.x, -1.29 + 0.52 * cut, weight)
    }
  } else if (spit || spray) {
    const release = ramp(t, -0.069, 0.025),
      arch = ramp(u, 0, 0.42) * (1 - release),
      toss = ramp(u, 0.22, 0.75) * (1 - release)
    const cough = pulse(t, 0.095, 0.185, 0.29) + pulse(t, 0.31, 0.41, 0.58)
    const swell = ramp(u, 0.16, 0.959) * (1 - release)
    b.pelvis.position.y -= weight * 0.093
    b.lowerSpine.rotation.x += -0.324 * arch + 0.37 * strike + 0.16 * cough
    b.chest.rotation.x += -0.186 * toss + 0.15 * push + 0.11 * cough
    b.neck.rotation.x += -0.245 * toss + 0.22 * strike
    b.jaw.rotation.x = mix(b.jaw.rotation.x, 0.73 - 0.48 * release + 0.29 * cough, weight)
    for (const l of sides) {
      l.shoulder.position.z -= 0.029 * arch
      l.upper.rotation.x = mix(
        l.upper.rotation.x,
        spray ? -1.04 - 0.94 * release : -0.14 - 0.71 * release,
        weight,
      )
      l.fore.rotation.x = mix(l.fore.rotation.x, spray ? -1.54 + 0.74 * release : -0.83, weight)
      l.upper.rotation.z += l.s * (spray ? 0.14 : 0.51) * weight
    }
    if (a.rig.sac) {
      const size = 1 + swell * (0.73 + 0.035 * sin(t * 74)) - 0.29 * pulse(t, -0.031, 0.056, 0.33)
      a.rig.sac.scale.set(size, 1 + (size - 1) * 0.64, size)
      a.rig.sac.position.z += 0.014 * swell
      a.rig.sac.position.y -= 0.047 * swell
      a.rig.sac.rotation.x = 0.49 * swell
      a.rig.pouch.tint.g += swell * 0.354 + 0.11 * cough
    }
  } else {
    const close = leap
      ? m.action.count
        ? ramp(m.action.time - (m.action.contactTime || 0) + Math.max(0, t - 0.48), -0.04, 0.074)
        : 0
      : ramp(t, -0.052, 0.006)
    if (leap && m.action.missed) {
      const follow = pulse(t, 0.416, 0.61, 0.92)
      b.chest.rotation.x += 0.39 * follow
      b.chest.rotation.z += 0.15 * follow * sin(19 * t)
      for (const l of sides) {
        const knee = Math.max(0, l.s * sin((t - 0.42) * 22)) * follow
        l.thigh.rotation.x -= knee * 0.61
        l.shin.rotation.x += knee * 0.59
      }
    }
    const lunge = leap ? weight * ramp(t, -0.042, 0.067) : strike
    b.pelvis.position.y -= leap ? 0.154 * windup : 0.086 * windup
    b.lowerSpine.rotation.x += leap ? 0.32 * windup : -0.39 * windup + 0.25 * lunge
    b.pelvis.position.z += 0.121 * lunge - 0.04 * windup
    b.neck.position.z += 0.018 * lunge * (1 + n * 0.16)
    b.neck.rotation.x -= 0.28 * lunge
    b.jaw.rotation.x = mix(b.jaw.rotation.x, 0.714 - 0.69 * close, weight)
    b.head.rotation.x += 0.13 * windup - 0.24 * push
    for (const l of sides) {
      l.upper.rotation.set(
        mix(l.upper.rotation.x, -0.59 - 1.19 * lunge, weight),
        l.s * (0.56 - 0.94 * close) * weight,
        l.s * 0.28 * weight,
        'YXZ',
      )
      l.fore.rotation.x = mix(l.fore.rotation.x, -1.48 + 0.68 * lunge, weight)
      l.hand.rotation.y = -l.s * (0.29 + close * 0.44)
    }
  }
  for (const l of sides)
    for (const finger of l.fingers) finger.rotation.z += l.s * (0.34 * windup - 0.31 * strike)
}
function travelPose(a) {
  const { bones: b, sides } = a.rig,
    tr = a.travel,
    ladder = tr?.kind === 'ladder',
    jump = tr?.kind === 'jump'
  const air = jump
    ? sin(PI * clamp((tr.elapsed - tr.prep) / tr.duration))
    : a.action?.name === 'leap' && a.vy
      ? clamp(1 - abs(a.vy) / 5)
      : 0
  const squat = (jump ? sin(PI * clamp(tr.elapsed / tr.prep)) * 0.87 : 0) + sin(PI * a.landing) * 0.66
  if (!ladder && !air && !squat) return
  b.pelvis.position.y -= squat * 0.18
  b.lowerSpine.rotation.x = ladder ? 0.19 : 0.34 + 0.25 * air + 0.35 * squat
  for (const l of sides) {
    const phase = sin(a.phase) * l.s,
      knee = ladder ? 0.6 + phase * 0.47 : squat * 0.69 + air * (l.s > 0 ? 0.62 : 1.27)
    l.thigh.rotation.x = -knee
    l.shin.rotation.x = knee * 1.74
    l.foot.rotation.x = -0.64 * knee
    if (a.action?.name !== 'leap') {
      l.upper.rotation.x = ladder
        ? -2.28 + phase * 0.62
        : -0.86 + (l.s > 0 ? 0.99 : -1.19) * air + squat * 0.67
      l.fore.rotation.x = ladder ? -0.52 : -0.78
    }
  }
}
function dragging(a, m, t) {
  const { bones: b, sides } = a.rig,
    f = m.crawl,
    one = +!!a.missing.rightArm - +!!a.missing.leftArm,
    pull = sin(a.phase * (one ? 1 : 2)) * m.gait
  b.pelvis.position.y = mix(b.pelvis.position.y, 0.157 + 0.014 * pull, f)
  b.pelvis.position.z -= 0.28 * f
  b.pelvis.rotation.set(1.47 * f, 0.09 * sin(a.phase) * f, 0)
  b.lowerSpine.rotation.set(-0.27 * f, 0.19 * sin(a.phase) * f * m.gait, one * (0.19 + 0.11 * pull) * f)
  b.chest.rotation.x = -0.074 * f
  b.neck.rotation.x = -0.94 * f
  b.jaw.rotation.x += 0.11 * f
  for (const l of sides) {
    const reach = l.s * sin(a.phase) * m.gait,
      grip = l.s * cos(a.phase) * m.gait
    l.upper.rotation.set(-2.09 - 0.31 * reach, 0.13 * l.s, 0.41 * l.s)
    l.fore.rotation.set(-0.64 + 0.26 * reach, 0, -l.s * 0.25)
    l.hand.rotation.x = 0.47 + 0.26 * grip
    for (const finger of l.fingers) finger.rotation.z = -l.s * (0.24 + 0.28 * grip)
    l.thigh.rotation.set(-0.084 + 0.07 * sin(t * 9), 0, l.s * 0.22)
    l.shin.rotation.x = 0.22 + 0.17 * sin(a.phase + l.s)
  }
}
function collapse(a, m, t, progress) {
  const { bones: b, sides } = a.rig,
    spit = a.type === 'spitter',
    runner = a.type === 'runner' || a.type === 'reaper'
  const blind = a.missing.head && !a.immediateCollapse ? 0.65 + 0.16 * m.rest : 0
  const u =
    progress ?? clamp((a.age - blind) / (a.type === 'blood' ? 1.09 : spit ? 1.03 : runner ? 0.74 : 0.91))
  const directed = a.immediateCollapse || a.faceHit || m.melee || a.carFall
  const side = directed
    ? !a.crawler && abs(m.impactX) > 0.51
    : spit || a.type === 'blood' || a.missing.head || (!a.faceHit && !runner && m.rest < 0.34)
  const prone = a.crawler || (directed ? m.impactZ > 0.03 : runner && !a.faceHit)
  const f = ramp(u, 0.12, 0.87),
    floor = ramp(u, 0.245, 0.89),
    buckle = pulse(u, 0, 0.29, 0.71),
    bounce = pulse(u, 0.81, 0.88, 0.986)
  const sign = abs(m.impactX) > 0.16 ? -Math.sign(m.impactX) : a.side
  const twist = pulse(u, 0.16, 0.5, 0.86) * sign
  const trail = ramp(u, 0.33, 0.91)
  if (a.age < blind) {
    b.chest.rotation.z += 0.26 * sin(t * 9)
    for (const l of sides) l.upper.rotation.x -= 0.53 + 0.43 * sin(t * 14 + l.s)
  }
  b.pelvis.position.y = mix(b.pelvis.position.y, side ? 0.17 : 0.134, f) - 0.216 * buckle + 0.034 * bounce
  const step = pulse(u, 0, 0.2, 0.62)
  b.pelvis.position.x += m.impactX * step * 0.085
  b.pelvis.position.z += m.impactZ * step * 0.084
  b.pelvis.position.z += (prone ? 0.109 : -0.048) * f
  b.pelvis.rotation.set(
    mix(b.pelvis.rotation.x, side ? 0 : prone ? PI * 0.5 : -PI * 0.5, floor),
    0,
    side ? sign * 1.57 * floor : 0.041 * f,
  )
  b.lowerSpine.rotation.set(
    mix(b.lowerSpine.rotation.x, side ? 0.34 : prone ? 0.032 : -0.051, f) + 0.46 * buckle,
    0,
    0.071 * sign * f,
  )
  b.chest.rotation.set(
    mix(b.chest.rotation.x, side ? 0.12 : 0, f),
    0.105 * f * sign + twist * 0.41,
    -0.092 * f * sign + twist * 0.19,
  )
  b.neck.rotation.set(mix(b.neck.rotation.x, 0, f), 0, 0)
  b.head.rotation.set(0, sign * (side ? 0.26 : 1.13) * ramp(f, 0.52, 1), 0.14 * sign * bounce)
  b.jaw.rotation.x = mix(b.jaw.rotation.x, 0.23, f)
  if (a.faceHit) {
    // Head recoils ahead of the shoulders, then the knees give way.
    const whip = pulse(u, 0, 0.103, 0.34)
    const recoil = pulse(u, 0.049, 0.204, 0.48)
    b.neck.rotation.x -= 0.27 * whip
    b.chest.rotation.x -= 0.38 * recoil
    b.chest.rotation.y += 0.22 * recoil * sign
    b.head.rotation.x += -0.38 * whip + 0.21 * recoil + 0.16 * bounce
    b.head.rotation.y = sign * (0.28 * f + 0.48 * whip - 0.12 * recoil)
    b.head.rotation.z += sign * (0.24 * recoil + 0.11 * f)
    b.jaw.rotation.x += 0.19 * recoil
  }
  for (const l of sides) {
    const near = l.s === sign,
      knee = pulse(u, near ? 0.039 : 0.125, 0.37, 0.76)
    const flare = near ? 0.36 + 0.39 * m.rest : 1.19 - 0.48 * m.rest
    const reach = side ? (near ? -1.01 : -1.68) : prone ? (near ? -2.85 : -0.08) : 0.11
    l.thigh.rotation.set(
      mix(l.thigh.rotation.x, side ? (near ? -1.16 : -0.53) : prone ? -0.08 : near ? -0.84 : -0.21, f) -
        1.04 * knee,
      0,
      side ? 0 : l.s * f * (near ? 0.59 : 0.13),
    )
    if (near) l.thigh.rotation.x -= step * m.impactZ * 0.29
    l.shin.rotation.x =
      mix(l.shin.rotation.x, side ? (near ? 1.47 : 0.78) : near ? (prone ? 0.52 : 1.37) : 0.21, f) +
      1.61 * knee
    if (!side && near) {
      l.thigh.rotation.order = 'ZYX'
      l.thigh.rotation.y = -l.s * 1.18 * f
    }
    // Roll onto the toes while the knees fold; let the ankle go slack on impact.
    l.foot.rotation.set(
      mix(-l.thigh.rotation.x - l.shin.rotation.x + 0.25 * knee, -0.42, floor),
      l.s * 0.25,
      0,
    )
    if (spit) {
      l.upper.rotation.x = mix(l.upper.rotation.x, -1.26, buckle)
      l.fore.rotation.x = mix(l.fore.rotation.x, -2, buckle)
    }
    l.upper.rotation.set(
      mix(l.upper.rotation.x, reach, trail) + 0.35 * twist * l.s,
      0,
      l.s * (0.29 * (1 - f) + (side ? (near ? -0.46 : 0.085) : flare) * f + 0.39 * buckle),
    )
    l.fore.rotation.set(
      mix(l.fore.rotation.x, side ? -0.86 : -0.38, trail),
      0,
      l.s * f * (near ? 0.76 : -0.69) * (side ? 0.05 : 1),
    )
    l.hand.rotation.set(-0.23 * f, l.s * 0.38, 0.11)
  }
  return floor
}
// Use the same floor query as actor physics. Resolve contact in parent space, in order
// from hips to extremities, so a child's adjustment includes the parent's correction.
function offsetAt(j, space, a, near, nx, nz) {
  let offset = -Infinity
  for (const o of j.children) {
    if (!o.visible) continue
    if (!o.shape) {
      if (o.name === 'jaw' || o.name === 'cap' || o.name.endsWith('Thumb') || o.name.includes('Finger'))
        offset = Math.max(offset, offsetAt(o, space, a, near, nx, nz))
      continue
    }
    if (!o.zone) continue
    const mat = o.matrixWorld.elements
    const y = space ? floorAt(space, mat[12], a.y + 0.45, mat[14], 0.026, near) : a.y
    const plane = a.y - nx * (mat[12] - a.x) - nz * (mat[14] - a.z)
    offset = Math.max(offset, (abs(y - plane) > 0.41 ? plane : y) - bottom(o, nx, nz))
  }
  return offset
}
function settle(a, m, space, amount) {
  const { root } = a.rig
  normal.copy(up)
  const near = space?.nearby(a.x, a.z, 1.7, m.near)
  if (space) {
    const y = a.y + 0.24
    const dx =
      floorAt(space, a.x - 0.15, y, a.z, 0.023, near) - floorAt(space, a.x + 0.15, y, a.z, 0.023, near)
    const dz =
      floorAt(space, a.x, y, a.z - 0.15, 0.023, near) - floorAt(space, a.x, y, a.z + 0.15, 0.023, near)
    if (hypot(dx, dz) < 0.42) {
      normal.set(dx * amount, 0.3, dz * amount).normalize()
      root.quaternion.setFromUnitVectors(up, normal).multiply(turn.setFromAxisAngle(up, a.yaw))
    }
  }
  root.updateMatrixWorld(true)
  const f = ramp(amount, 0.65, 1)
  const nx = normal.x / normal.y,
    nz = normal.z / normal.y
  for (const j of m.contact) {
    if (
      !j.visible ||
      !j.parent.visible ||
      (a.missing.head && (j === a.rig.bones.head || j === a.rig.bones.neck))
    )
      continue
    const e = j.matrixWorld.elements
    const plane = a.y - nx * (e[12] - a.x) - nz * (e[14] - a.z)
    const offset = Math.max(
      offsetAt(j, space, a, near, nx, nz),
      supportOffset(a.rig, j, nx, nz, plane) + 0.001,
    )
    if (!Number.isFinite(offset)) continue
    // Contact starts with the knee buckle. Only the final settle pulls
    // limbs down to rest, while positive corrections operate throughout.
    const dy = clamp(offset, -0.26 * f, 0.355)
    if (!dy || (a.crawler && !a.dead && dy < 0)) continue
    const inv = inverse.copy(j.parent.matrixWorld).invert().elements
    j.position.add(local.set(inv[4] * dy, inv[5] * dy, inv[6] * dy))
    j.updateWorldMatrix(false, true)
  }
}
// A short impulse over the current gait. The shoulder girdle lags the
// waist by 48 ms and both return to the moving base pose, never a prone pose.
function recoilPose(a, b, sides, dt, length, sprint) {
  const r = a.reaction,
    t = (r.age += dt)
  if (t >= r.duration) {
    a.reaction = null
    return
  }
  const force =
    (0.46 + 0.54 * r.power) *
    (0.68 + 0.32 * r.energy) *
    (a.crawler ? 0.36 : a.dead ? 1 - ramp(a.age, 0.15, 0.46) : 1)
  const body = force * pulse(t, 0, r.mace ? 0.103 : 0.071, r.duration)
  const lag = force * pulse(t, 0.048, r.mace ? 0.168 : 0.132, r.duration)
  const catchStep = pulse(t, 0.072, r.mace ? 0.26 : 0.18, r.duration)
  const drop = r.brace ? pulse(t, 0.095, 0.34, 0.81) : 0
  const side = r.x,
    hit = r.side
  const leg = r.zone.endsWith('Leg')
  if (r.zone === 'gut') {
    b.lowerSpine.rotation.x += body * (r.mace ? 0.52 : 0.48)
    b.lowerSpine.rotation.z -= body * side * (r.mace ? 0.61 : 0.42)
    b.chest.rotation.x += lag * 0.24
    b.chest.rotation.z += lag * side * 0.27
    b.neck.rotation.x += lag * 0.22
  } else if (r.zone === 'head') {
    const jaw = clamp(r.torque + side, -1, 1)
    b.chest.rotation.x += body * 0.19 * r.z
    b.chest.rotation.z -= body * jaw * 0.18
    b.neck.rotation.x += lag * 0.31 * r.z
    b.head.rotation.x += lag * (0.5 - 0.25 * abs(jaw)) * r.z
    b.head.rotation.y += lag * 0.71 * jaw
    b.head.rotation.z -= lag * 0.33 * jaw
  } else {
    b.lowerSpine.rotation.z -= body * side * (r.mace ? 0.55 : 0.26)
    b.lowerSpine.rotation.x += body * r.z * (leg ? 0.08 : 0.24)
    b.chest.rotation.y += lag * (side * (r.mace ? 0.48 : 0.32) + 0.29 * r.torque + 0.09 * hit)
    b.chest.rotation.x += lag * r.z * 0.28
    b.neck.rotation.z += lag * side * 0.26
  }
  // Let the waist lead, then the chest and finally the head. Momentum
  // changes pitch as well as yaw on uppercuts and downward smashes.
  b.chest.rotation.x -= r.y * lag * 0.21
  b.neck.rotation.x -= r.y * lag * 0.17
  b.lowerSpine.rotation.y += r.torque * body * 0.17
  b.head.rotation.z -= r.x * lag * (r.mace ? 0.212 : 0.103)
  if (a.dead && r.beast && r.zone === 'torso') b.lowerSpine.rotation.x += 0.76 * body
  if (!a.dead && !a.crawler) {
    b.pelvis.position.y -= body * ((leg ? 0.092 : 0.052) - r.y * 0.057) + drop * 0.292
    b.pelvis.position.x += side * (0.044 * body + 0.047 * catchStep)
    b.pelvis.position.z += r.z * (0.046 * body + 0.032 * catchStep)
    b.pelvis.rotation.z -= side * catchStep * 0.085
    b.lowerSpine.rotation.x += 0.18 * drop
    for (const l of sides) {
      const same = leg ? l.leg === r.zone : l.s === hit
      if (!a.vy && !a.travel) {
        // The near foot catches the stumble first. Re-solve the ankle
        // targets so the opposite boot remains planted through compression.
        const step = same ? catchStep : pulse(t, 0.135, 0.31, r.duration)
        const travel = step * (same ? 0.14 : -0.074) * force
        const wide = a.type === 'blood' || a.type === 'spitter' ? 0.063 : 0
        stride(
          a,
          l,
          a.rig.motion,
          length,
          sprint,
          wide + 0.048 * step,
          r.x * travel,
          r.z * travel + (same ? -0.313 : 0.173) * drop,
          0.051 * force * pulse(t, same ? 0.016 : 0.143, same ? 0.103 : 0.23, same ? 0.21 : 0.328),
        )
      }
      if (same) {
        l.upper.rotation.x += lag * (r.zone === 'gut' ? -0.38 : 0.6)
        l.upper.rotation.z += l.s * lag * 0.24
      } else {
        l.fore.rotation.x -= 0.25 * lag
        l.upper.rotation.z += l.s * (0.49 * drop + catchStep * (r.mace ? 0.23 : 0.08))
      }
    }
  }
}
export function pose(a, dt, night = 0, player, space) {
  const { bones: b, root, sides, motion: m, eyes, sac, shade, pouch } = a.rig
  const runner = a.type === 'runner' || a.type === 'reaper',
    pale = a.type === 'reaper',
    blood = a.type === 'blood',
    spit = a.type === 'spitter',
    dead = a.dead
  const dx = a.x - m.x,
    dz = a.z - m.z,
    dist = hypot(dx, dz)
  const moving =
    dt > 0 &&
    dist > 1e-6 &&
    dist < dt * (blood ? 15 : 9) &&
    !a.travel &&
    !dead &&
    !a.knock &&
    !a.stun &&
    !a.vy &&
    (!a.action || a.action.rush)
  const speed = moving ? dist / dt : 0,
    yaw = a.yaw
  const pace = blood
    ? clamp((speed - 0.88) / 7)
    : runner
      ? clamp(speed * 0.28)
      : pale
        ? clamp((speed - 0.4) * 1.13)
        : 0
  const sprint = (m.sprint = chase(m.sprint, pace, 17, dt))
  // Keep low-speed patrol steps separate from each variant's chase stride.
  const patrol = 0.455 + 0.38 * clamp((speed - 0.33) / 0.88)
  const length =
    (((a.crawler
      ? 0.96
      : blood
        ? 0.84 + 2.1 * pace
        : runner
          ? patrol + 1.89 * pace
          : spit
            ? 0.98
            : pale
              ? patrol
              : 0.455 + 0.8 * clamp((speed - 0.33) / 0.88)) *
      a.rig.size) /
      m.cadence) *
    (1 + 0.063 * night)
  if (moving) {
    a.phase += (dist * tau) / length
    m.fore = chase(m.fore, (dx * sin(yaw) + dz * cos(yaw)) / dist, 18, dt)
    m.side = chase(m.side, (dx * cos(yaw) - dz * sin(yaw)) / dist, 18, dt)
  }
  const range = player ? hypot(player.x - a.x, player.z - a.z) : 0
  m.brace = chase(m.brace, spit && !dead && a.sight && !a.action && range >= 9 && range <= 24 ? 1 : 0, 13, dt)
  m.gait = chase(m.gait, clamp(speed / 0.29), 16, dt)
  m.bank = chase(m.bank, clamp(wrap(yaw - m.yaw) / Math.max(dt, 0.001), -4, 4) * 0.042, 12, dt)
  m.x = a.x
  m.z = a.z
  m.yaw = yaw
  m.focus = chase(m.focus, a.aggro && !dead ? 1 : 0, 15, dt)
  m.crawl = chase(m.crawl, +a.crawler, 13, dt)
  const t = (a.time + (dead ? Math.min(a.age, 1.78) : 0)) * m.cadence + m.drift
  const f = m.gait,
    cycle = sin(a.phase) * f,
    sway = cos(a.phase) * f,
    focus = m.focus
  const alert = a.alert ? 1 - clamp(a.alert / (runner ? 0.61 : 0.76)) : 1
  const recoil = pulse(alert, 0.13, 0.48, 0.96),
    freeze = 1 - ramp(alert, 0.41, 0.95)
  const chaseReach = focus * (1 - freeze)
  const kink = Math.max(0, sin((t * tau) / m.twitchPeriod)) ** 61
  const twitch = sin(t * 25) * (runner || pale ? 0.032 : 0.009) * (1 + night) + kink * (pale ? 0.25 : 0.16)
  const breath = sin(t * (blood ? 2.03 : spit ? 1.73 : runner ? 5.69 : 2.18)),
    rest = sin(t * 1.45) * (1 - f) * (1 - freeze)
  const tracking = player && focus > 0.01 && !a.travel && !dead
  let relative = tracking ? wrap(atan2(player.x - a.x, player.z - a.z) - yaw) : 0
  // Don't flip the head between left and right at the rear angle seam.
  if (abs(relative) > 2.8 && abs(m.track) > 0.15) relative = Math.sign(m.track) * abs(relative)
  const elevation = tracking
    ? atan2(
        a.y + (a.crawler ? 0.43 : blood ? 2.15 : 1.51) - player.y - (player.height || 1.7) * 0.89,
        hypot(player.x - a.x, player.z - a.z),
      )
    : 0
  m.track = chase(m.track, clamp(relative, -0.91, 0.91) * focus, 18 + night * 5, dt)
  m.look = chase(m.look, clamp(elevation, -0.62, 0.54) * focus, 12, dt)
  for (const j of m.joints) {
    j.node.position.copy(j.origin)
    j.node.rotation.set(0, 0, 0, 'XYZ')
  }
  root.position.set(a.x, a.y, a.z)
  root.rotation.set(0, yaw, 0)
  shade.visible = a.vy === 0 && !a.travel
  const lying = a.dead
    ? ramp(
        a.age,
        a.missing.head && !a.immediateCollapse ? 0.88 : 0.23,
        a.missing.head && !a.immediateCollapse ? 1.5 : 0.88,
      )
    : m.crawl
  shade.scale.set((blood ? 1.49 : spit ? 1.34 : 1.02) + 0.46 * lying, 0.83 + 1.32 * lying, 1)
  shade.position.z = 0.125 * lying
  if (a.limp) m.bad = a.limbIntegrity.leftLeg < a.limbIntegrity.rightLeg ? 1 : -1
  const dip = Math.max(0, cycle * m.bad) * (a.limp ? 0.089 : !runner && !spit ? 0.038 : 0)
  const stumble =
    runner || spit || pale ? 0 : Math.max(0, cos((a.phase + m.drift) / 3)) ** 49 * f * chaseReach
  m.lag = chase(m.lag, sway, 16, dt)
  const absent = +!!a.missing.leftArm - +!!a.missing.rightArm
  const hip = b.pelvis
  hip.position.set(
    (spit ? 0.055 : 0.029) * cycle + 0.021 * rest,
    0.889 -
      (runner ? 0.067 : spit ? 0.042 : 0.024) -
      dip -
      0.051 * stumble -
      0.026 * cos(a.phase * 2) * f +
      0.043 * sprint * Math.max(0, -cos(2 * a.phase)) -
      0.078 * recoil * +runner +
      0.005 * breath,
    0,
  )
  hip.rotation.set(0, -sway * 0.139, (spit ? 0.169 : 0.048) * cycle + 0.034 * rest)
  const shuffle = sin(t * 2.51) * m.brace * (1 - f)
  hip.position.x += 0.049 * shuffle
  hip.rotation.z += 0.074 * shuffle
  const pitch =
    (runner ? 0.45 + 0.257 * sprint : spit ? 0.4 + 0.076 * f : 0.228 + (pale ? 0.304 : 0.158) * chaseReach) +
    night * focus * 0.052 +
    0.13 * stumble
  b.lowerSpine.rotation.set(0.63 * pitch + 0.11 * recoil, +sway * 0.098, 0.038 * rest - m.bank * sprint)
  b.chest.rotation.set(
    0.37 * pitch + 0.03 * breath - recoil * (runner ? 0.32 : 0.09),
    sway * 0.227 + 0.073 * rest + m.track * 0.17 * (1 - freeze),
    (spit ? -0.042 : -0.055) * cycle + 0.113 * absent + 0.036 * m.bad,
  )
  b.chest.position.y += breath * (spit ? 0.021 : runner ? 0.006 : 0.012)
  b.neck.position.z += runner ? 0.009 + 0.009 * focus + 0.008 * recoil : 0.006
  b.neck.rotation.set(
    -pitch * 0.71 + 0.09 + m.look * 0.47 - 0.23 * recoil,
    m.track * 0.57 - 0.126 * m.lag + 0.103 * rest,
    m.tilt + 0.45 * twitch,
  )
  b.head.rotation.set(
    -pitch * 0.3 + 0.026 * breath + m.look * 0.53 - 0.166 * focus + 0.064 * recoil + 0.069 * m.lag,
    m.track * 0.43 + twitch + (pale ? 0.12 * sin(t * 12) * f : 0),
    0.33 * m.tilt - 0.053 * rest + twitch,
  )
  b.jaw.rotation.x =
    0.116 +
    0.042 * sin(8 * t) +
    0.126 * focus +
    0.27 * recoil +
    (spit ? 0.24 * Math.max(0, sin(t * 2.75)) ** 8 : 0.034 * breath)
  if (sac) {
    sac.scale.setScalar(1 + 0.049 * sin(t * 2.98 - 0.4))
    pouch.tint.setRGB(0.59, 0.465 + night * 0.218 + 0.039 * focus + 0.025 * sin(t * 3.6), 0.34)
  }
  for (const eye of eyes) {
    eye.visible = night > 0.12 && !dead
    eye.tint.set(spit ? 0xb0ff36 : runner ? 0xff5623 : 0xffa03a).multiplyScalar(night)
  }
  for (const l of sides) {
    const s = l.s,
      armCycle = s * (0.7 * m.lag + 0.3 * sway),
      bad = s === m.bad
    stride(a, l, m, length / a.rig.size, sprint, spit ? 0.061 + focus * 0.041 : 0)
    if (a.missing[l.arm] && l.fore.visible) l.upper.visible = false
    if (a.missing[l.leg] && l.shin.visible) l.thigh.visible = false
    if (spit) {
      const shift = Math.max(0, -s * shuffle)
      l.thigh.rotation.z += s * shift * 0.105 - hip.rotation.z * 0.32
      l.thigh.rotation.x -= 0.18 * shift
      l.shin.rotation.x += 0.34 * shift
      l.foot.rotation.x -= 0.16 * shift
    }
    l.shoulder.position.y +=
      breath * (spit ? 0.02 : 0.006) +
      twitch * 0.028 +
      (runner ? 0.023 : 0) +
      (bad ? -m.slump : 0.008) +
      0.027 * recoil +
      (spit ? 0.022 * s * cycle : 0)
    l.shoulder.position.z += 0.012 + 0.012 * s * cycle
    l.shoulder.rotation.y = s * (0.14 + 0.045 * armCycle)
    const carry = bad ? m.carry : -0.14
    const raise = chaseReach * (1 - 0.59 * m.flinch)
    const arm =
      runner || pale
        ? -0.74 - 0.28 * raise + armCycle * (0.39 + 0.58 * sprint) + (pale ? 0.15 * sin(t * 13 + s) : 0)
        : spit
          ? -0.49 - 0.26 * raise + 0.235 * armCycle + 0.033 * breath
          : -0.29 + carry - raise * 1.033 + armCycle * (0.41 - 0.19 * raise)
    l.upper.rotation.set(
      arm + 0.092 * sin(2 * t + s) + 0.15 * recoil,
      s * (0.066 + 0.24 * recoil),
      s * ((spit ? 0.43 + 0.11 * raise : 0.15) + recoil * (runner ? 0.46 : 0.19) + twitch),
      'YXZ',
    )
    l.fore.rotation.x =
      runner || pale
        ? -1.18 + 0.27 * armCycle
        : spit
          ? -1.21 + carry
          : -0.573 + 0.102 * sin(t * 2.71 + s) + carry * 0.23 - 0.593 * raise
    l.fore.rotation.z = -s * (spit ? 0.42 : 0.154)
    l.hand.rotation.set(0.26 + 0.12 * sin(t * 2.5 + s) + twitch * 0.5, -s * 0.18, -s * (0.116 + 0.18 * raise))
    if (a.rig.model === 'human') {
      // The scan has both sleeves pointing forwards. Roll the elbow
      // crease inward and keep the wrists ahead of the elbow on return.
      l.shoulder.rotation.y = s * (0.045 + 0.031 * armCycle)
      l.upper.rotation.y = -s * (0.062 + 0.11 * raise)
      l.upper.rotation.z = s * (0.177 + 0.074 * raise + 0.053 * armCycle + 0.14 * recoil)
      l.fore.rotation.y = -s * (0.069 + 0.12 * raise)
      l.fore.rotation.z = -s * (0.067 + 0.052 * raise)
      if (!runner) {
        l.upper.rotation.x =
          -0.215 + 0.42 * carry + 0.244 * armCycle - raise * (0.94 - 0.053 * armCycle) + 0.061 * breath
        l.fore.rotation.x = -0.65 + 0.088 * armCycle - 0.32 * raise - 0.12 * carry
        l.hand.rotation.x = 0.27 + 0.094 * armCycle + 0.095 * raise
      }
    }
    for (let j = 0; j < 4; j++)
      l.fingers[j].rotation.z = -s * (0.22 + j * 0.071 + raise * 0.22 * sin(t * 6 + s + j * 0.34) + twitch)
    l.thumb.rotation.set(-0.77, 0.065, -s * 0.48)
  }
  if (blood) {
    bloodMotion(a, b, m, t, breath, cycle, sway)
    for (const l of sides) stride(a, l, m, length / a.rig.size, sprint, 0.054 + 0.04 * (a.roar ? 1 : 0))
  }
  if (m.flinch > 0 && !dead) {
    m.flinch = Math.max(0, m.flinch - dt / (a.knock ? 0.72 : 0.38))
    const kick = pulse(1 - m.flinch, 0, 0.18, 1) * m.power * (a.crawler ? 0.24 : 1)
    hip.position.y -= kick * (a.knock ? 0.108 : 0.052)
    hip.position.z += m.impactZ * kick * 0.083
    b.chest.rotation.x += m.impactZ * kick * 0.262
    b.lowerSpine.rotation.z += m.impactX * kick * 0.09
    b.chest.rotation.z -= m.impactX * kick * 0.14
    b.head.rotation.x += m.impactZ * kick * 0.19
    b.head.rotation.y += m.impactX * kick * 0.19
    for (const l of sides) {
      l.upper.rotation.z += l.s * (l.s === m.bad ? 0.28 : 0.18) * kick
      if (!a.crawler && !a.vy)
        stride(a, l, m, length / a.rig.size, sprint, (spit ? 0.087 : 0.016) + 0.025 * kick)
      l.fore.rotation.x -= kick * (l.s === m.bad ? 0.23 : 0.1)
    }
  }
  if (m.crawl > 0.001) dragging(a, m, t)
  const standingHeight = hip.position.y
  attack(a, m, dt, night)
  if (m.action && !a.crawler && !a.vy && standingHeight !== hip.position.y) {
    const brace = clamp((standingHeight - hip.position.y) * 6)
    for (const l of sides)
      stride(a, l, m, length / a.rig.size, sprint, (blood ? 0.069 : spit ? 0.078 : 0) + brace * 0.064)
  }
  if (!dead && !a.crawler) travelPose(a)
  if (a.clutch && !dead) {
    const brace = a.clutch,
      twist = a.twist
    b.chest.rotation.x += 0.16 * brace - 0.3 * twist
    b.chest.rotation.z += 0.13 * brace
    b.chest.rotation.y -= 0.2 * twist
    b.neck.rotation.x -= 0.21 * twist
    b.head.rotation.y += 0.51 * twist
    b.head.rotation.z -= 0.29 * twist
    b.jaw.rotation.x += 0.2 * brace
    for (const l of sides) {
      l.upper.rotation.x -= (0.44 + 0.18 * l.s) * brace
      l.fore.rotation.x -= 0.53 * brace
    }
  }
  // A surviving road casualty braces on the ground and rises without
  // ever becoming a corpse or entering the loot pool.
  const falling = !dead && a.carFall > 0
  const down = dead ? collapse(a, m, t) : falling
    ? collapse(a, m, t, Math.min(1, (1.92 - a.carFall) / .5, a.carFall / .88)) : 0
  if (falling && a.carFall < .88) {
    const brace = Math.sin(Math.PI * a.carFall / .88)
    b.chest.rotation.x += .36 * brace
    sides[0].fore.rotation.x -= .55 * brace
  }
  if (a.reaction) recoilPose(a, b, sides, dt, length / a.rig.size, sprint)
  if (a.snag) {
    b.chest.rotation.x += 0.11 * a.snag
    b.neck.rotation.x += 0.12 * a.snag
    b.head.rotation.y -= 0.09 * a.snag
  }
  m.settled = dead && down >= 1
  for (const zone in a.wounds) {
    if (a.missing[zone] || a.limbIntegrity[zone] >= a.integrityBase[zone] * 0.3 || dead) continue
    const bone = b[woundBones[zone]]
    if (zone.endsWith('Arm')) bone.rotation.x *= 0.34
    if (zone.endsWith('Leg')) bone.rotation.x *= 0.89
    bone.rotation.z += sin(t * 34) * 0.038
  }
  // Damp the base pose only. Spring displacements are additive, never integrated back into it.
  const fast = m.action && m.clock > -0.13 && m.clock < 0.35
  for (const j of m.joints) {
    const node = j.node,
      r = node.rotation
    const rate = fast ? 76 : dead ? 24 : node === b.head || node === b.neck ? 14 + recoil * 16 : 22 + f * 19
    const k = m.started && dt ? 1 - exp(-rate * dt) : 1
    r.set(mix(j.last.x, r.x, k), mix(j.last.y, r.y, k), mix(j.last.z, r.z, k))
    j.last.set(r.x, r.y, r.z)
    node.position.lerp(j.previous, 1 - k)
    j.previous.copy(node.position)
  }
  m.started = true
  applyClip(a, dt)
  for (const name in a.springs) {
    const spring = a.springs[name]
    spring.v.addScaledVector(spring.x, -132 * dt).multiplyScalar(exp(-10 * dt))
    // Bound additive impulses, including successive hits on the same joint.
    const limit = name === 'neck' ? 0.38 : name === 'chest' || name === 'lowerSpine' ? 0.32 : 0.49
    spring.x.addScaledVector(spring.v, dt).clampLength(0, limit)
    const r = b[name].rotation
    r.x += spring.x.x
    r.y += spring.x.y
    r.z += spring.x.z
  }
  // Last constraint pass is essential: imported walk clips and damage impulses
  // both arrive after procedural posing and could straighten an elbow again.
  if (!dead && !a.crawler) {
    const flex = a.travel ? 0.44 : m.action ? 0.78 : 0.45 + 0.42 * chaseReach
    for (const l of sides) {
      l.fore.rotation.x = clamp(l.fore.rotation.x, -1.61, -flex)
      // YXZ flips its roll by π past 90° of pitch. Constrain lateral
      // extension in local vector space instead of clamping Euler roll.
      local.set(0, -1, 0).applyQuaternion(l.upper.quaternion)
      if (abs(local.x) > 0.79) {
        normal.copy(local)
        normal.x = 0
        normal.setLength(0.6131)
        normal.x = Math.sign(local.x) * 0.79
        l.upper.quaternion.premultiply(turn.setFromUnitVectors(local, normal.normalize()))
      }
    }
  }
  if ((dead || m.crawl || falling) && !a.vy) settle(a, m, space, Math.max(down, m.crawl))
  else {
    root.updateMatrixWorld(true)
    // Correct tiny sole penetration after damping, keeping the runner's flight phase.
    if (!a.vy && !dead && !a.travel && !a.crawler && (!player || range < 15)) {
      let correction = 0
      const near = space?.nearby(a.x, a.z, 0.86, m.near)
      for (const l of sides) {
        const sole = l.sole,
          mat = sole.matrixWorld.elements
        const support = space ? floorAt(space, mat[12], a.y + 0.086, mat[14], 0.045, near) : a.y
        correction = Math.max(correction, support - bottom(sole))
      }
      if (correction > 0.0005) {
        hip.position.y += Math.min(0.058, correction) / a.rig.size
        hip.updateWorldMatrix(false, true)
      }
    }
  }
}
