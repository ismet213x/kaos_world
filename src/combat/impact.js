import { smooth } from '../core/config.js'
import { Vector3 as V } from 'three'

// Night changes maximum HP continuously. Track thirds, just like the AI tracks
// the remaining health fraction, so dusk cannot add a fourth hit.
export const bloodHeadDamage = (actor) => actor.max / 3
export const resistsGrab = (actor) => actor.type === 'blood' && actor.health > bloodHeadDamage(actor) + 1e-6

// Time values include hit-stop. The tip depth is measured along the penetration axis.
const catches = {
  machete: {
    quick: { stop: 0.052, pull: 0.113, end: 0.181, limit: 0.28, depth: 0.102 },
    full: { stop: 0.084, pull: 0.236, end: 0.354, limit: 0.55, depth: 0.224 },
  },
  mace: {
    quick: { stop: 0.073, pull: 0.151, end: 0.228, limit: 0.3, depth: 0.026 },
    full: { stop: 0.096, pull: 0.262, end: 0.382, limit: 0.45, depth: 0.046 },
  },
}
export function impactProfile(w, zone, lethal, combo = w.index ?? 0) {
  const fist = w.id === 'fists',
    mace = w.id === 'mace'
  const heavy = w.heavy || w.finisher || (!w.beast && combo === 2)
  const head = zone === 'head'
  const full = heavy || (lethal && (head || mace))
  const embed = catches[w.id]?.[full ? 'full' : 'quick']
  const lodge =
    embed && (head || (full && (zone === 'gut' || zone === 'torso' || zone.endsWith('Arm') || mace)))
  const power = w.impact?.power ?? 0.7
  const stop =
    (lethal && (heavy || head)) || w.finisher
      ? mace
        ? 0.102
        : 0.082
      : fist
        ? w.beast
          ? 0.04 + 0.017 * power
          : heavy
            ? 0.039
            : 0.025 + 0.009 * power
        : lodge
          ? embed.stop
          : mace
            ? 0.065 + 0.019 * power
            : w.id === 'machete'
              ? 0.045 + 0.018 * power
              : w.stop
  return {
    stop,
    full,
    catch: lodge ? embed : null,
    mace,
    type: w.id === 'machete' ? 'slash' : mace ? 'puncture' : 'bruise',
    depth: fist ? (w.beast ? 0.124 : heavy ? 0.097 : 0.074) : 0,
    rebound: head ? 0.039 : 0.024,
    power,
    sound: w.grab ? 'tear' : mace ? 'ironCrack' : head ? 'critical' : fist ? 'bodyThud' : 'slice',
  }
}

// Knuckle path is specified relative to the sight line, including vertical
// beats. Weapons use the tangent at their contact marker.
export function impactDirection(ray, w, combo) {
  const right = new V(-ray.z, 0, ray.x).normalize()
  const up = new V().crossVectors(right, ray)
  const side = combo % 2 ? -1 : 1
  const lateral = w.beast
    ? ([0.095, -0.16, 1.75, -1.88, 0.21, -0.26][combo] ?? 0)
    : side * (combo >= 2 ? 1.17 : 0.14)
  const rise = w.beast ? ([0.012, 0.022, 0.13, -0.08, 1.22, -1.4][combo] ?? 0) : combo >= 2 ? 0.16 : 0
  return ray.clone().addScaledVector(right, lateral).addScaledVector(up, rise).normalize()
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
