import { Quaternion } from 'three'
import { clamp, smooth } from '../core/config.js'
import { V } from './queries.js'
export const arsenal = [
  {
    id: 'machete',
    label: 'Pala',
    damage: 51,
    wear: 51,
    cost: 9,
    duration: 0.462,
    force: 1.9,
    reach: 2.26,
    stop: 0.038,
  },
  {
    id: 'pick',
    label: 'Kazma',
    damage: 86,
    wear: 62,
    cost: 19,
    duration: 0.365,
    force: 4.7,
    reach: 2.74,
    stop: 0.061,
  },
  {
    id: 'mace',
    label: 'Ortaçağ Gürzü',
    damage: 104,
    wear: 89,
    cost: 25,
    duration: 0.38,
    force: 6.84,
    reach: 2.42,
    stop: 0.065,
  },
  {
    id: 'pistol',
    label: 'Tabanca',
    ammoId: 'ammo',
    magazine: 15,
    damage: 57,
    wear: 39,
    force: 2.55,
    reach: 140,
  },
]
// Index 4 is reserved for bare hands.
export const weaponSlots = [
  ...arsenal,
  null,
  {
    id: 'bow',
    label: 'Av Yayı',
    damage: 32,
    wear: 0,
    force: 2.3,
    reach: 180,
    duration: 1.5,
    ammoId: 'arrow',
  },
  {
    id: 'shotgun',
    label: 'Pompalı',
    damage: 29,
    wear: 54,
    force: 4.8,
    reach: 60,
    duration: 0.92,
    ammoId: 'shells',
    magazine: 5,
  },
]
// The glTF blade extends along +Y and the sharpened bevel is on its +Z side.
export const bladeMount = 1.15 - Math.PI
const up = new V(0, 1, 0)
const pose = (x, y, z, dx, dy, dz) => ({
  hand: new V(x, y, z),
  shaft: new V(dx, dy, dz).normalize(),
})

// A stroke is two joined cubic arcs. The shared tangent defines both the
// displayed edge velocity and the camera-local impulse used by hit detection.
function stroke(id, duration, peak, speed, radius, wind, axis, vector, exit) {
  const shaft = new V(...axis).normalize()
  const attackVector = new V(...vector).normalize()
  const hand = shaft.clone().multiplyScalar(-radius)
  hand.z = id === 'thrust' ? -0.762 : id === 'short' ? -0.59 : -0.689
  const angular = attackVector.clone().projectOnPlane(shaft)
  const bevel = angular.clone().applyQuaternion(new Quaternion().setFromUnitVectors(shaft, up))
  let roll = Math.atan2(bevel.x, bevel.z) - bladeMount
  if (roll < -Math.PI) roll += 2 * Math.PI
  if (roll > Math.PI) roll -= 2 * Math.PI
  if (id === 'thrust') roll = 0.39
  // The tip travels faster than the hand. Subtract the tip's angular velocity
  // to get a consistent translational contribution at impact.
  angular.multiplyScalar(((id === 'thrust' ? 0.1 : 0.57) * speed) / radius)
  const linear = attackVector.clone().multiplyScalar(speed).addScaledVector(angular, -radius)
  return { id, duration, peak, radius, wind, shaft, hand, attackVector, speed, angular, linear, exit, roll }
}
const crown = 0.548
const blade = [
  stroke(
    'cross',
    0.462,
    0.38,
    8.3,
    0.436,
    pose(0.389, -0.133, -0.485, 0.86, 0.38, -0.39),
    [-0.692, 0.309, -0.651],
    [-1, -0.045, -0.4],
    pose(-0.245, -0.186, -0.551, -0.92, 0.18, -0.49),
  ),
  stroke(
    'reverse',
    0.483,
    0.42,
    8.5,
    0.436,
    pose(-0.241, -0.187, -0.545, -0.92, 0.18, -0.49),
    [0.606, 0.349, -0.716],
    [1, 0.052, -0.39],
    pose(0.39, -0.145, -0.523, 0.87, 0.32, -0.5),
  ),
  stroke(
    'diagonal',
    0.557,
    0.47,
    9.8,
    0.46,
    pose(0.365, -0.098, -0.487, 0.61, 0.88, -0.41),
    [-0.54, 0.204, -0.821],
    [-0.85, -0.68, -0.36],
    pose(-0.236, -0.206, -0.571, -0.88, -0.51, -0.44),
  ),
  stroke(
    'rising',
    0.525,
    0.427,
    8.1,
    0.451,
    pose(-0.207, -0.297, -0.498, -0.72, -0.35, -0.58),
    [0.433, 0.509, -0.75],
    [0.89, 0.62, -0.42],
    pose(0.377, -0.08, -0.495, 0.61, 0.69, -0.36),
  ),
  stroke(
    'thrust',
    0.483,
    0.41,
    4.5,
    0.596,
    pose(0.272, -0.192, -0.355, -0.11, 0.441, -0.897),
    [-0.226, 0.214, -0.95],
    [-0.18, 0.13, -1],
    pose(0.106, -0.11, -0.808, -0.152, 0.137, -1),
  ),
  stroke(
    'overhead',
    0.63,
    0.49,
    9.6,
    0.468,
    pose(0.225, 0.155, -0.407, 0.202, 0.961, -0.172),
    [-0.406, -0.134, -0.9],
    [-0.28, -1, -0.38],
    pose(0.04, -0.298, -0.571, -0.49, -0.81, -0.427),
  ),
  stroke(
    'cleave',
    0.683,
    0.476,
    10.6,
    0.479,
    pose(0.392, 0.061, -0.424, 0.71, 0.764, -0.096),
    [-0.607, 0.211, -0.766],
    [-1, -0.462, -0.46],
    pose(-0.265, -0.294, -0.546, -0.96, -0.28, -0.25),
  ),
]
const club = [
  stroke(
    'swing',
    0.47,
    0.44,
    8.6,
    crown,
    pose(0.394, -0.162, -0.438, 0.928, 0.37, -0.314),
    [-0.499, 0.308, -0.816],
    [-1, -0.09, -0.47],
    pose(-0.248, -0.245, -0.54, -0.96, 0.061, -0.282),
  ),
  stroke(
    'reverse',
    0.516,
    0.449,
    8.9,
    crown,
    pose(-0.245, -0.225, -0.5, -0.948, 0.101, -0.301),
    [0.39, 0.305, -0.87],
    [1, 0.06, -0.418],
    pose(0.431, -0.162, -0.527, 0.916, 0.242, -0.239),
  ),
  stroke(
    'smash',
    0.63,
    0.494,
    10.6,
    crown,
    pose(0.144, 0.14, -0.466, 0.105, 0.961, -0.104),
    [-0.292, -0.085, -0.949],
    [-0.11, -1, -0.31],
    pose(0.02, -0.35, -0.511, -0.218, -0.976, -0.326),
  ),
  stroke(
    'diagonal',
    0.56,
    0.463,
    9.8,
    crown,
    pose(0.368, 0.042, -0.474, 0.81, 0.68, -0.293),
    [-0.47, 0.164, -0.867],
    [-0.724, -0.751, -0.443],
    pose(-0.226, -0.311, -0.572, -0.68, -0.562, -0.374),
  ),
  stroke(
    'short',
    0.418,
    0.406,
    6.5,
    crown,
    pose(0.061, -0.271, -0.42, -0.466, 0.49, -0.664),
    [-0.249, 0.44, -0.862],
    [0.39, 0.22, -0.85],
    pose(0.185, -0.173, -0.667, 0.29, 0.37, -0.901),
  ),
  stroke(
    'crush',
    0.672,
    0.488,
    11.5,
    crown,
    pose(0.164, 0.183, -0.474, 0.115, 0.95, -0.226),
    [-0.33, 0.098, -0.922],
    [-0.483, -1, -0.372],
    pose(-0.174, -0.36, -0.478, -0.515, -0.841, -0.245),
  ),
]
const maceDurationScale = 1.75
function arc(a, index = a.sequence ?? a.combo) {
  const list = a.weapon.id === 'machete' ? blade : club
  return list[a.charged ? list.length - 1 : index % (list.length - 1)]
}
export function setStroke(a, sequence = a.combo) {
  if (a.weapon.id !== 'machete' && a.weapon.id !== 'mace') return
  const s = arc(a, sequence)
  const duration = s.duration * (a.weapon.id === 'mace' ? maceDurationScale : 1)
  if (a.charged && a.duration) a.t *= duration / a.duration
  a.sequence = sequence
  a.stroke = s.id
  a.peak = s.peak
  a.duration = duration
}

// At the shared knot both the position and its derivative are continuous.
// On resistance, brake only after contact; misses continue to full extension.
function cut(a, t, u, out) {
  const s = arc(a)
  const heavy = a.weapon.id === 'mace'
  const delta = t - s.peak * a.duration
  const active = delta >= 0
  const span = active ? (heavy ? 0.241 : 0.229) : heavy ? 0.224 : 0.206
  const r = clamp(Math.abs(u - s.peak) / span)
  const f = active ? 0.5 + 0.5 * r : 0.5 - 0.5 * r
  const end = active ? s.exit : s.wind
  const brake = active && a.contact ? (heavy ? 0.66 : 0.79) : 1
  const distance = smooth(r) * brake
  const time = delta * (1 - r) ** 2 * brake / (heavy ? maceDurationScale : 1)
  const handle = (out.handle ??= new V())
  const direction = (out.direction ??= new V())
  const impulse = (out.attackVector ??= new V())
  handle.lerpVectors(s.hand, end.hand, distance).addScaledVector(s.linear, time)
  direction.lerpVectors(s.shaft, end.shaft, distance).addScaledVector(s.angular, time).normalize()
  impulse.copy(s.attackVector)
  const finish = s.peak + (heavy ? 0.209 : 0.195)
  out.blend = smooth(u / (s.peak - span)) * (1 - smooth((u - finish) / (1 - finish)))
  out.f = f
  out.radius = s.radius
  out.active = active
  out.contactTime = delta
  out.roll = heavy ? (f - 0.5) * 0.72 : s.roll * (1 - 0.37 * distance)
  out.velocity = s.speed * (1 - r * r) * brake
  return out
}

export function swing(attack, t = attack.t, out = {}) {
  const { weapon: w, combo } = attack
  if (w.id === 'machete' || w.id === 'mace') return cut(attack, t, clamp(t / attack.duration), out)
  const u = clamp(t / attack.duration),
    peak = [0.38, 0.42, 0.47][combo],
    start = peak - 0.22
  const power = combo === 2
  const f = 0.5 * smooth((u - start) / 0.22) + 0.5 * smooth((u - peak) / 0.225)
  const drag = attack.contact ? 0.64 : 1
  const sweep = (1 - 2 * f) * (f > 0.5 ? drag : 1)
  const weight = w.id === 'pick' ? 1.12 : 1
  const side = combo === 1 ? -1 : 1
  const blend = (attack.linked ? 1 : smooth(u / start)) * (1 - smooth((u - peak - 0.2) / (0.8 - peak)))
  const drive = Math.sin(f * Math.PI)
  const direction = new V(
    (power ? 0.15 : side * weight) * sweep - (power ? 0.15 : side * 0.34) * drive,
    0.22 + (power ? 1.35 : side * 0.65) * sweep + attack.tilt + drive * (w.id === 'pick' ? 0.11 : 0.26),
    -1,
  ).normalize()
  return { direction, blend, active: u >= peak, contactTime: t - peak * attack.duration, f }
}
