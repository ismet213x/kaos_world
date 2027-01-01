import { Vector3 as V, Quaternion, Matrix4 } from 'three'
import { clamp } from '../core/config.js'
import { state } from '../core/state.js'
import { trace } from './queries.js'
import { impactDirection } from './impact.js'
import { hitRig } from '../ai/shapes.js'
import { swing } from './weapons.js'

// Collision is evaluated at the crossing of the animation marker, independently
// of the render frame rate. Local +Y along the shaft ends at the cutting edge
// or centre of the striking head. The first-person camera has its own FOV.
// Match its apex to the sight line and keep offsets in world metres.
const up = new V(0, 1, 0)
function path(a, w, ray) {
  if (w.id === 'fists') {
    const dir = impactDirection(ray, w, a.combo)
    const speed = (w.beast ? 11 : 7.5) * (a.slow ?? 1) * (w.heavy ? 1.12 : 1)
    return { dir, speed, end: new V(), start: dir.clone().multiplyScalar(-speed * 0.016), radius: 0.049 }
  }
  if (w.id === 'pick') {
    const side = a.combo === 1 ? 1 : -1
    const right = new V(-ray.z, 0, ray.x).normalize()
    const dir = ray.clone().addScaledVector(right, a.combo === 2 ? -0.17 : side * 0.92)
    dir.y += a.combo === 2 ? -0.8 : side * 0.22
    dir.normalize()
    return { dir, speed: 9, end: new V(), start: dir.clone().multiplyScalar(-0.15), radius: 0.04 }
  }
  const apex = a.duration * a.peak
  const pose = swing(a, apex)
  const earlier = swing(a, Math.max(0, apex - 0.018))
  const rotation = new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(new V(), ray, up))
  const tip = (pose) =>
    pose.handle.clone().addScaledVector(pose.direction, pose.radius).applyQuaternion(rotation)
  const end = tip(pose),
    start = tip(earlier)
  const speed = pose.velocity || end.distanceTo(start) / 0.018
  const dir = pose.attackVector.clone().applyQuaternion(rotation).normalize()
  // Discard viewmodel depth only, retaining actual motion into the target.
  start.sub(end)
  end.addScaledVector(ray, -ray.dot(end))
  start.add(end)
  return { start, end, dir, speed, radius: w.id === 'mace' ? 0.097 : 0.033 }
}

export function sweepHit(c, a, w) {
  const eye = c.origin(),
    ray = c.direction()
  const { start, end, dir, speed, radius } = path(a, w, ray)
  a.strikeSpeed = speed
  const wall = trace(c.space, eye, ray, w.reach)
  a.wallContact = wall.material ? wall : null
  // First solve how far to extend the arm. Give the exact apex priority over
  // peripheral limbs, then sweep the outer edge between consecutive poses.
  const at = eye.clone().add(end)
  const limit = wall.distance
  let h = c.ai.closest(at, ray, limit, false, 0, a.hits, true)
  if (!h && limit > 0.1) {
    const chord = end.clone().sub(start)
    const length = chord.length()
    if (length > 0.0001) {
      chord.multiplyScalar(1 / length)
      // Project the swept strip onto planes at each nearby actor. Test the
      // capsule in the direction of travel, never along the handle.
      for (const actor of c.ai.live) {
        if (a.hits?.has(actor)) continue
        const dx = actor.x - eye.x,
          dz = actor.z - eye.z
        if (dx * dx + dz * dz > (limit + 1.3) ** 2) continue
        const dy = actor.y + (actor.crawler ? 0.35 : actor.type === 'blood' ? 1.35 : 1.04) - eye.y
        const depth = clamp(dx * ray.x + dy * ray.y + dz * ray.z, 0.1, limit)
        const from = eye.clone().addScaledVector(ray, depth).add(start).addScaledVector(chord, -radius)
        const candidate = hitRig(actor, from, chord, length + 2 * radius, radius)
        if (!candidate) continue
        // Resolve the visible surface and occlusion from the player, so an
        // oblique sweep cannot reach through a door or around a wall.
        // Aim a little inside the proxy shell to resolve grazing contacts
        // against the actual deformed surface instead of its padded proxy.
        const axis = candidate.point
          .clone()
          .addScaledVector(chord, radius * 0.64)
          .sub(eye)
        const distance = axis.length()
        if (!distance || distance > w.reach + radius || (h && distance >= h.distance)) continue
        axis.divideScalar(distance)
        const range = trace(c.space, eye, axis, w.reach).distance
        const visible = c.ai.closest(eye, axis, range, false, 0, a.hits, true)
        if (visible && visible.actor === candidate.actor && (!h || visible.distance < h.distance)) h = visible
      }
    }
  }
  if (!h && state.gore && w.id !== 'fists') h = c.ai.closest(at, ray, limit, true, 0, a.hits, true)
  if (h) {
    h.dir = dir
    a.hits?.add(h.actor)
  }
  return h
}

// Resolve momentum separately from damage. A target running into the cut
// absorbs more than one already being driven away from the player.
export function contactDynamics(a, w, h, dir) {
  const target = h.actor
  const mass = target.boss
    ? 3.2
    : target.type === 'blood'
      ? 1.68
      : target.type === 'reaper'
        ? 1.29
        : target.type === 'runner'
          ? 0.9
          : 1
  const speed = a?.strikeSpeed ?? (w.grab ? 11 : 8)
  const approach =
    (target.speed || 0) * ((target.dir?.x || 0) * dir.x + (target.dir?.z || 0) * dir.z) +
    (target.push?.dot(dir) || 0)
  const closing = clamp((speed - approach * 0.55) / 10, 0.48, 1.58)
  const finishing = !!(w.finisher || w.heavy || (!w.beast && a?.combo === 2))
  const health = clamp((target.health || 0) / (target.max || target.site?.hp || 100))
  const resistance = target.boss ? 0.48 : target.police ? 0.92 : target.type === 'blood' ? 0.85 : 1
  const weight =
    w.id === 'mace' ? 1.19 : w.id === 'pick' ? 1.08 : w.beast ? 1.15 : w.id === 'machete' ? 0.94 : 0.85
  const offset = h.point ? (h.point.x - target.x) * dir.z - (h.point.z - target.z) * dir.x : 0
  const torque = Number.isFinite(offset) ? clamp(offset, -0.45, 0.45) : 0
  const power = clamp((0.39 + closing * 0.29 + (finishing ? 0.18 : 0) + Math.abs(torque) * 0.18) * weight)
  const impulse = clamp(
    ((0.48 + power * 0.75 + (1 - health) * 0.13 + (finishing ? 0.18 : 0)) * resistance) / Math.sqrt(mass),
    target.boss ? 0.2 : 0.55,
    1.65,
  )
  return {
    power,
    impulse,
    speed,
    finishing,
    torque,
    style: a?.stroke || (w.beast ? 'beast' : 'fists') + (a?.combo ?? 0),
  }
}
