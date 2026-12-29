import { V, trace } from './queries.js'
import { smooth } from '../core/config.js'
import { joint, part } from '../ai/shapes.js'
import { emit } from '../core/state.js'

export const shellTime = 0.56
export function rack(t) {
  return smooth((t - 0.19) / 0.17) * (1 - smooth((t - 0.43) / 0.14))
}

// One centre pellet and a sunflower pattern. Resolve both contacts before
// damaging anyone, so a kill cannot change the collision pose mid-blast.
export function scatter(c, w, origin, axis, q, start) {
  const right = new V(1, 0, 0).applyQuaternion(q),
    up = new V(0, 1, 0).applyQuaternion(q)
  const hits = new Map(),
    skip = new Set()
  function collect(hit, ray, power) {
    const amount = power * (1 - 0.68 * smooth((hit.distance - 7) / 31))
    const entry = hits.get(hit.actor)
    if (entry) entry.weight += amount
    else hits.set(hit.actor, { hit, ray, weight: amount })
  }
  for (let i = 0; i < 13; i++) {
    const r = (0.105 - 0.024 * c.zoom) * Math.pow(i / 12, 0.89),
      a = i * 2.39996 + c.time * 3
    const ray = axis
      .clone()
      .addScaledVector(right, r * Math.cos(a))
      .addScaledVector(up, r * Math.sin(a))
      .normalize()
    const wall = trace(c.space, origin, ray, w.reach)
    const h = c.ai.closest(origin, ray, wall.distance, false, 0, null, !i)
    if (h) {
      collect(h, ray, 1)
      if (!h.actor.boss && h.distance < 12) {
        skip.clear()
        skip.add(h.actor)
        const behind = c.ai.closest(origin, ray, Math.min(wall.distance, h.distance + 5), false, 0, skip)
        if (behind) collect(behind, ray, 0.7)
      }
    } else if (wall.material && i % 3 === 0)
      c.fx.puff(wall.point, 0xaa967c, 3, ray.clone().negate(), 0.018, 0.25)
    if (i % 4 === 0) c.fx.tracer(start, h?.point ?? wall.point)
  }
  for (const { hit, ray, weight } of hits.values())
    c.confirmHit(
      hit,
      {
        ...w,
        damage: w.damage * weight,
        force: w.force * Math.min(2, weight * 0.38),
        wear: w.wear * Math.min(1, weight * 0.3),
      },
      ray,
    )
  c.ai.noise(100)
  c.fx.puff(start, 0xbab4a8, 7, axis, 0.136, 0.52, -0.68, 'vapor')
  c.shake = 0.18
  c.ejection = { t: c.time + 0.345 }
  emit('sound', 'shotgun')
}

export function pumpTick(c) {
  if (!c.ejection || c.time < c.ejection.t) return
  const spent = c.ejection
  if (!spent.back) {
    spent.back = true
    spent.t += 0.207
    if (c.shotgun) {
      const right = new V(Math.cos(c.p.yaw), 0, -Math.sin(c.p.yaw))
      const pos = c.origin().addScaledVector(c.direction(), 0.44).addScaledVector(right, 0.135)
      const shell = joint(null, pos.x, pos.y - 0.095, pos.z)
      part(shell, 'tube', 0x832e20, 0, 0, 0, 0.023, 0.061, 0.023)
      part(shell, 'tube', 0xcba255, 0, -0.027, 0, 0.025, 0.012, 0.025)
      c.fx.fly(shell, right.multiplyScalar(2.35).setY(1.62), 0.02, 5, 'brass')
      emit('sound', 'rack')
    }
  } else {
    c.ejection = null
    if (c.shotgun) emit('sound', 'mag')
  }
}
