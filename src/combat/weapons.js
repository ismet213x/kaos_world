import { clamp, mix, smooth } from '../core/config.js'
import { V } from './queries.js'
export const arsenal = [
  {
    id: 'machete',
    label: 'Pala',
    damage: 51,
    wear: 51,
    cost: 9,
    duration: 0.34,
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
// Rotate the bevel toward the light without presenting a paper-thin edge.
export const bladeRoll = (combo) => (combo === 1 ? 0.64 : 0.51)

// Adjacent cuts share exit and entry poses so buffered attacks reverse
// the cutting edge at the side of the body without lifting it overhead.
function macheteCut(a, u, peak) {
  const wide = a.combo === 2 || a.charged
  const side = a.combo === 1 ? -1 : 1
  const start = peak - 0.225
  const f = smooth((u - start) / 0.45)
  const sweep = side * (1 - 2 * f)
  const drive = Math.sin(Math.PI * f)
  const blend = (a.linked ? 1 : smooth(u / start)) * (1 - smooth((u - 0.71) / 0.29))
  const direction = new V(
    0.69 * sweep - side * drive * (wide ? 0.94 : 0.76),
    0.36 + 0.115 * sweep + (wide ? -0.06 : 0.04) * drive,
    -0.68 - 0.18 * drive,
  ).normalize()
  const centre = drive * drive
  const radius = wide ? 0.46 : 0.436
  const handle = new V(
    0.05 + 0.29 * sweep + (wide ? 0.043 * sweep * drive : 0),
    -0.18 + 0.041 * sweep,
    -0.51 - 0.166 * drive,
  )
  const edge = wide ? 0.94 : 0.76
  const incline = wide ? 0.3 : 0.4
  const size = radius / Math.hypot(edge, incline, 0.86)
  handle.x += (side * size * edge - 0.05) * centre
  handle.y += (0.18 - size * incline) * centre
  return {
    direction,
    handle,
    blend,
    f,
    roll: bladeRoll(a.combo) * drive,
    active: u >= peak,
    contactTime: a.t - peak * a.duration,
  }
}

export function swing(attack) {
  const { weapon: w, combo, t } = attack
  const u = clamp(t / attack.duration),
    peak = [0.38, 0.42, 0.47][combo],
    start = peak - 0.22
  if (w.id === 'machete') return macheteCut(attack, u, peak)
  const power = combo === 2
  const f = 0.5 * smooth((u - start) / 0.22) + 0.5 * smooth((u - peak) / 0.225)
  const drag = attack.contact ? 0.64 : 1
  const sweep = (1 - 2 * f) * (f > 0.5 ? drag : 1)
  const weight = w.id === 'mace' ? 1.24 : w.id === 'pick' ? 1.12 : 1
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
