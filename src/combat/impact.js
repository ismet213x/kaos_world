import { smooth } from '../core/config.js'
import { Vector3 as V } from 'three'

// Night changes maximum HP continuously. Track thirds, just like the AI tracks
// the remaining health fraction, so dusk cannot add a fourth hit.
export const bloodHeadDamage = (actor) => actor.max / 3
export const resistsGrab = (actor) => actor.type === 'blood' && actor.health > bloodHeadDamage(actor) + 1e-6

// Time values include hit-stop. The tip depth is measured along the penetration axis.
const catches = {
  machete: {
    quick: { stop: 0.036, pull: 0.098, end: 0.164, limit: 0.28, depth: 0.088 },
    full: { stop: 0.066, pull: 0.242, end: 0.352, limit: 0.55, depth: 0.202 },
  },
  mace: {
    quick: { stop: 0.054, pull: 0.139, end: 0.212, limit: 0.3, depth: 0.019 },
    full: { stop: 0.091, pull: 0.285, end: 0.397, limit: 0.45, depth: 0.039 },
  },
}
export function impactProfile(w, zone, lethal, combo = w.index ?? 0) {
  const fist = w.id === 'fists',
    mace = w.id === 'mace'
  const heavy = w.heavy || combo === 2
  const head = zone === 'head'
  const full = heavy || (lethal && (head || mace))
  const embed = catches[w.id]?.[full ? 'full' : 'quick']
  const lodge =
    embed && (head || (full && (zone === 'gut' || zone === 'torso' || zone.endsWith('Arm') || mace)))
  const stop = fist
    ? lethal
      ? 0.077
      : w.beast
        ? 0.058
        : heavy
          ? 0.039
          : combo === 0
            ? 0.026
            : 0.032
    : lodge
      ? embed.stop
      : mace
        ? 0.062
        : w.id === 'machete'
          ? 0.03
          : w.stop
  return {
    stop,
    full,
    catch: lodge ? embed : null,
    mace,
    type: w.id === 'machete' ? 'slash' : mace ? 'puncture' : 'bruise',
    depth: fist ? (w.beast ? 0.124 : heavy ? 0.097 : 0.074) : 0,
    rebound: head ? 0.039 : 0.024,
    power: w.beast ? 1 : mace ? 0.94 : heavy ? 0.83 : fist ? 0.56 : 0.67,
    sound: w.grab ? 'tear' : mace ? 'ironCrack' : head ? 'critical' : fist ? 'bodyThud' : 'slice',
  }
}

// Detection always uses the sight ray. Transfer momentum along the actual arc.
export function impactDirection(ray, w, combo) {
  const side = combo % 2 ? -1 : 1
  const right = new V(-ray.z, 0, ray.x).normalize()
  if (w.id === 'machete') {
    const impulse = ray.clone().addScaledVector(right, -side * (combo === 2 ? 1.65 : 1.24))
    impulse.y -= side * (combo === 2 ? 0.055 : 0.17)
    return impulse.normalize()
  }
  const fist = w.id === 'fists',
    hook = fist && (w.beast ? combo === 0 : combo >= 2)
  const cross = fist && !hook
  const lateral = fist
    ? hook
      ? 1.17
      : combo === 2
        ? 0.34
        : combo === 3
          ? 0.15
          : 0.14
    : combo === 2
      ? 0.17
      : w.id === 'mace'
        ? 1.32
        : 0.89
  const d = ray.clone().addScaledVector(right, (fist ? side : -side) * lateral)
  d.y +=
    cross && w.beast
      ? combo === 2
        ? 0.86
        : combo === 3
          ? -0.75
          : 0
      : hook
        ? 0.16
        : fist
          ? 0
          : combo === 2
            ? -0.61
            : -0.23 * side
  return d.normalize()
}

export function punchReach(a) {
  const t = a.retract
  // Apex coincides with maximum compression, then unload a few cm.
  const depth = a.depth ?? (a.beast ? 0.124 : a.weapon.heavy ? 0.097 : 0.074)
  const travel = depth * smooth((a.arc - 0.36) / 0.64)
  return (
    travel +
    (a.contact
      ? -(a.rebound || 0) * Math.sin(Math.PI * Math.min(1, t * 3))
      : 0.052 * Math.sin(Math.PI * Math.min(1, t * 2.6)))
  )
}
