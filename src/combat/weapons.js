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
export function swing(attack) {
  const { weapon: w, combo, t } = attack
  const u = clamp(t / attack.duration),
    peak = [0.38, 0.42, 0.47][combo],
    start = peak - 0.22
  const power = combo === 2,
    thrust = power && w.id === 'machete'
  const f = 0.5 * smooth((u - start) / 0.22) + 0.5 * smooth((u - peak) / 0.225)
  const drag = attack.contact ? 0.64 : 1
  const sweep = (1 - 2 * f) * (f > 0.5 ? drag : 1)
  const weight = w.id === 'mace' ? 1.24 : w.id === 'pick' ? 1.12 : 1
  const side = combo === 1 ? -1 : 1
  const blend = (attack.linked ? 1 : smooth(u / start)) * (1 - smooth((u - peak - 0.2) / (0.8 - peak)))
  const forward = thrust ? Math.sin(f * Math.PI) : 0
  const drive = Math.sin(f * Math.PI)
  const direction = new V(
    (power ? 0.15 : side * weight) * sweep - (power ? 0.15 : side * 0.34) * drive,
    0.22 +
      (power ? (thrust ? 0.21 : 1.35) : side * 0.65) * sweep +
      attack.tilt +
      drive * (thrust ? 0.19 : w.id === 'pick' ? 0.11 : 0.26),
    -1 - forward * 0.82,
  ).normalize()
  return { direction, blend, forward, active: u >= peak, contactTime: t - peak * attack.duration, f }
}
