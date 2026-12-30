import { arenaRadius, lairs, containerAnchors, towns, police, random } from '../core/config.js'
import { nearRoad, getTerrainHeight as H } from '../world/terrain.js'
import { safeAt, clearAt, floorAt, V } from '../combat/queries.js'
import { makeRig, pose } from './rig.js'
import { maxHealth } from './damage.js'
export function district(p) {
  const station = police.find((a) => Math.hypot(p.x - a.x, p.z - a.z) < 54)
  const town = towns.find((a) => Math.hypot(p.x - a.x, p.z - a.z) < 88)
  const poi = station || town
  return { poi, density: station ? 0.32 : town ? 1 : nearRoad(p.x, p.z) < 12 ? 0.29 : 0.21 }
}
function weights(night) {
  return [0.7 - 0.15 * night, 0.22 + 0.1 * night, 0.08 + 0.05 * night]
}
export function archetype(n, night) {
  const [walk, run] = weights(night)
  return n < walk ? 'walker' : n < walk + run ? 'runner' : 'spitter'
}
export function spawn(type, x, y, z, seed = 221, uniform = false, night = 0, reuse = {}) {
  const rng = random(seed),
    a = reuse
  Object.assign(a, {
    type,
    x,
    y,
    z,
    seed,
    pending: 0,
    path: null,
    routeCooldown: 0,
    travel: null,
    landing: 0,
    knock: 0,
    reaction: null,
    immediateCollapse: false,
    snag: 0,
    faceHit: false,
    clutch: 0,
    twist: 0,
    tornHead: null,
    police: uniform,
    guard: false,
    yaw: rng() * 6.28,
    rig: makeRig(seed, type, uniform),
    vy: 0,
    speed: 0,
    side: rng() > 0.5 ? 1 : -1,
    age: 0,
    time: rng() * 10,
    phase: rng() * 6,
    alert: 0,
    roar: 0,
    rallied: false,
    roarCooldown: 0,
    aggro: 0,
    dead: false,
    pendingPool: false,
    looted: false,
    stun: 0,
    action: null,
    cool: 0,
    think: 0,
    dir: new V(),
    push: new V(),
    springs: {},
    missing: {},
    crawler: false,
    limp: false,
    sleeping: false,
    sight: false,
    attackIndex: Math.floor(rng() * 3),
    stuck: 0,
    trail: 0,
    wounds: {},
    bleed: 0,
    integrityBase: {
      head: uniform ? 145 : type === 'spitter' ? 136 : 112,
      leftArm: uniform ? 126 : 100,
      rightArm: uniform ? 126 : 100,
      leftLeg: 100,
      rightLeg: 100,
    },
  })
  if (type === 'blood') for (const key of Object.keys(a.integrityBase)) a.integrityBase[key] *= 2.55
  a.limbIntegrity = { ...a.integrityBase }
  a.health = a.max = maxHealth(a, night)
  pose(a, 0, night)
  return a
}
// Conservative visibility check for drawing and despawning only.
export function inView(p, x, z, camera, y = p.y) {
  const dx = x - p.x,
    dz = z - p.z,
    d = Math.hypot(dx, dz)
  const half = Math.atan(
    Math.tan((Math.max(camera?.fov || 0, 83) * Math.PI) / 360) * Math.max(1, camera?.aspect || 16 / 9),
  )
  const margin = 0.24 + Math.asin(Math.min(1, 1.6 / Math.max(1, d)))
  const yaw = p.yaw || 0
  const forward = -Math.sin(yaw) * dx - Math.cos(yaw) * dz
  if (forward >= d * Math.cos(Math.min(half + margin, Math.PI / 2))) return true
  // A high roof behind the player can still be in frame when looking up.
  // The diagonal cone encloses all four corners, even during a roll.
  const pitch = (p.pitch || 0) - 0.44 * Math.sin((Math.PI * (p.rolling || 0)) / 0.49),
    dy = y + 0.95 - p.y - (p.eye ?? 1.62)
  const along = forward * Math.cos(pitch) + dy * Math.sin(pitch)
  const slope = Math.hypot(Math.tan(half), Math.tan((83 * Math.PI) / 360))
  return along + 2.1 >= Math.hypot(d, dy) / Math.hypot(1, slope)
}
export class Population {
  rng = random(796)
  spare = []
  stations = new Map()
  stationKill(actor, time) {
    const { poi } = district(actor)
    if (poi?.zoneType === 'police') this.stations.set(poi, { next: time + 120, reinforcing: true })
  }
  constructor(world, camera) {
    this.camera = camera
    this.world = world
  }
  place(p, night, i, live, time = 0) {
    const { poi } = district(p),
      r = this.rng,
      station = poi?.zoneType === 'police'
    const gate = station && this.stations.get(poi)
    if (gate && time < gate.next) return
    const homes = this.world.buildings.filter((a) => Math.hypot(a.x - p.x, a.z - p.z) < 84)
    const space = this.world.space
    for (let tries = 0; tries < 38; tries++) {
      let x,
        z,
        y,
        inside = false
      if (gate?.reinforcing) {
        // Reinforcements approach on foot from beyond the police yard.
        const angle = r() * Math.PI * 2
        x = poi.x + Math.cos(angle) * 35
        z = poi.z + Math.sin(angle) * 35
        y = H(x, z)
        if (Math.hypot(x - p.x, z - p.z) < 24) continue
      } else if (station && r() < 0.79) {
        inside = r() < 0.48
        x = poi.x + (r() - 0.5) * (inside ? 24 : 32)
        z = poi.z + (inside ? r() * 13 - 6 : 10 + r() * 6)
        y = poi.h + (inside ? 0.21 : 0.07)
      } else if (homes.length && r() < 0.29) {
        const h = homes[Math.floor(r() * homes.length)]
        x = h.x + (r() - 0.5) * 9
        z = h.z + (r() - 0.5) * 9
        inside = r() < 0.61
        y = inside ? h.y : h.top
      } else {
        const angle = r() * 6.28,
          d = 10 + r() * (poi ? 59 : 92)
        x = p.x + d * Math.cos(angle)
        z = p.z + d * Math.sin(angle)
        y = H(x, z)
      }
      if (
        lairs.some((s) => Math.hypot(x - s.x, z - s.z) <= arenaRadius) ||
        (!station && police.some((s) => Math.hypot(x - s.x, z - s.z) < 54)) ||
        Math.max(Math.abs(x), Math.abs(z)) > 740 ||
        Math.hypot(x - p.x, z - p.z) < (station ? 10 : 15) ||
        live.some((a) => Math.hypot(a.x - x, a.z - z) < 1.8)
      )
        continue
      const near = space.nearby(x, z, 1)
      y = floorAt(space, x, y + 0.31, z, 0.28, near)
      if (
        !clearAt(near, x, y, z, 2, 0.4) ||
        safeAt({ x, y, z }) ||
        H(x + 0.4, z) > y + 0.3 ||
        H(x, z + 0.4) > y + 0.3
      )
        continue
      // Fill the largest population deficit first to keep even small districts balanced.
      const order = ['walker', 'runner', 'spitter']
      const weight = weights(night)
      const deficits = order.map(
        (key, j) => weight[j] * (i + 1) - live.filter((o) => o.type === key).length + r() * 0.14,
      )
      let type = order[deficits.indexOf(Math.max(...deficits))]
      if (!station && live.filter((a) => a.type === 'reaper').length < (night > 0.6 ? 2 : 1)) {
        const industrial = Math.hypot(x - towns[2].x, z - towns[2].z) < 98
        const rooftop =
          y > H(x, z) + 2.6 &&
          containerAnchors.some(
            (c) => c.tier >= 3 && Math.abs(c.y - y) < 3 && Math.hypot(c.x - x, c.z - z) < 18,
          )
        if (
          r() <
          0.001 +
            0.007 * night +
            (industrial ? 0.011 + 0.027 * night : 0) +
            (rooftop ? 0.055 + 0.09 * night : 0)
        )
          type = 'reaper'
      }
      // One roaming heavy at most. Only place it on open ground outside
      // encounter guards, rooms, safe zones and the player's immediate reach.
      if (
        type === 'walker' &&
        !station &&
        !inside &&
        y - H(x, z) < 0.45 &&
        Math.hypot(x - p.x, z - p.z) > 24 &&
        !live.some((a) => a.type === 'blood') &&
        clearAt(near, x, y, z, 2.68, 0.6) &&
        r() < 0.032 + 0.018 * night
      )
        type = 'blood'
      const a = spawn(
        type,
        x,
        y,
        z,
        Math.floor(r() * 1e8),
        station && (gate?.reinforcing || Math.hypot(x - poi.x, z - poi.z) < 28) && type !== 'spitter',
        night,
        this.spare.pop(),
      )
      if (station)
        this.stations.set(poi, {
          next: time + (gate?.reinforcing ? 20 : 1.5),
          reinforcing: !!gate?.reinforcing,
        })
      a.sleeping = inside
      a.think = r() * 0.17
      return a
    }
  }
}
