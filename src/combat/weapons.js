import { clamp, mix, smooth } from '../core/config.js'
import { V } from './queries.js'
export const arsenal = [
  {
    id: 'machete',
    label: 'Pala',
    damage: 51,
    wear: 51,
    cost: 9,
    duration: 0.425,
    force: 1.9,
    reach: 2.26,
    stop: 0.038,
    arcs: [
      [1, 0.74, -1, -0.77],
      [-1.28, 0.05, 1.25, -0.08],
      [-0.92, -0.83, 0.93, 0.8],
      [0.63, 0.33, -0.62, -0.42],
    ],
  },
  {
    id: 'pick',
    label: 'Kazma',
    damage: 86,
    wear: 62,
    cost: 19,
    duration: 0.81,
    force: 4.7,
    reach: 2.74,
    stop: 0.061,
    arcs: [
      [0.23, 1.23, -0.16, -1.1],
      [1.57, 0.27, -1.61, -0.26],
      [-1.26, 0.11, 1.28, -0.12],
      [-0.25, -0.17, 0.25, 0.17],
    ],
  },
  {
    id: 'mace',
    label: 'Ortaçağ Gürzü',
    damage: 104,
    wear: 89,
    cost: 25,
    duration: 0.94,
    force: 6.84,
    reach: 2.42,
    stop: 0.065,
    arcs: [
      [1.75, 0.22, -1.65, -0.22],
      [0.43, 1.4, -0.52, -1.35],
      [-1.26, -0.84, 1.27, 0.78],
      [0.34, -0.39, -0.31, 0.35],
    ],
  },
  { id: 'pistol', label: 'Tabanca', damage: 57, wear: 39, force: 2.55, reach: 140 },
]
export function swing(attack) {
  const { weapon: w, combo, t } = attack
  const [x, y, X, Y] = w.arcs[combo]
  const u = t / attack.duration,
    start = w.id === 'machete' ? 0.21 : 0.34,
    end = start + 0.32
  const f = clamp((u - start) / (end - start))
  const blend = smooth(u / start) * (1 - smooth((u - end - 0.095) / (1 - end - 0.095)))
  const forward = combo === 3 ? Math.sin(f * Math.PI) : 0
  const direction = new V(mix(x, X, f), mix(y, Y, f) + attack.tilt, -1 - forward * 0.65).normalize()
  return { direction, blend, forward, active: u >= start && u <= end, f }
}
