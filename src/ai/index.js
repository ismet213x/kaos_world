import { attackRecovery } from './motion.js'
import { skinHit } from './sections.js'
import { Navigator, steer, traverse } from './navigation.js'
import { getTerrainHeight } from '../world/terrain.js'
import { emit, state } from '../core/state.js'
import { aim, eyes, safeAt, visible, V, clearAt, floorAt } from '../combat/queries.js'
import { CrowdRenderer, hitRig } from './shapes.js'
import { pose } from './rig.js'
import { maxHealth, hit } from './damage.js'
import { district, Population, inView } from './population.js'
import { SkinPool } from './skins.js'
import { Acid } from './acid.js'
import { recycle } from '../combat/effects.js'
export const names = {
  blood: 'Kan Yırtıcısı',
  walker: 'Gezgin',
  reaper: 'Biçici',
  runner: 'Koşucu',
  spitter: 'Tüküren',
}
export const label = (a) => (a.police ? 'Polis Zombi' : names[a.type])
const runnerGap = 1.25
const attacks = {
  swipe: [0.48, 1.77, 13],
  smash: [0.6, 1.91, 15],
  bite: [0.48, 1.58, 12],
  leap: [0.3, 1.9, 16],
  double: [0.22, 1.78, 14],
  spit: [0.85, 26, 15],
  spray: [0.45, 3.05, 12],
}
function plan(a, d) {
  const index = a.attackIndex++,
    hands = ['rightArm', 'leftArm'].filter((k) => !a.missing[k])
  let name
  if (a.crawler || !hands.length) name = 'bite'
  else if (a.type === 'blood') name = hands.length === 2 && index % 2 ? 'smash' : 'swipe'
  else if (a.type === 'reaper')
    name = d > 2.05 ? 'leap' : hands.length === 2 && index % 2 ? 'double' : 'swipe'
  else if (hands.length === 1 && a.type === 'runner') name = d > 1.84 ? 'leap' : 'swipe'
  else if (a.type === 'runner') name = d > 1.84 || index % 2 === 0 ? 'leap' : 'double'
  else if (a.type === 'spitter' && !a.missing.sac)
    name = d < 2.1 && index % 2 && hands.includes('rightArm') ? 'swipe' : d < 2.8 ? 'spray' : 'spit'
  else name = d < 1.4 && index % 3 === 2 ? 'bite' : index % 2 || hands.length < 2 ? 'swipe' : 'smash'
  // A retreating player can outrun a stationary wind-up. Carry the charge
  // through a running swipe, then commit to its heading so it can be dodged.
  const rush = a.type === 'blood' && hands.length && !a.crawler && a.speed > 7 && d > 1.65
  if (rush) name = 'swipe'
  const [wind, reach, damage] = attacks[name]
  a.action = {
    name,
    rush,
    wind:
      a.type === 'blood'
        ? name === 'smash'
          ? 0.79
          : 0.63
        : name === 'swipe' && (a.type === 'reaper' || a.type === 'spitter')
          ? 0.68
          : wind,
    reach:
      a.type === 'runner' && !a.crawler
        ? 1.5
        : reach + (a.type === 'blood' ? 0.73 : a.type === 'reaper' ? 0.38 : 0),
    damage: damage * (a.type === 'blood' ? 2.42 : a.type === 'reaper' ? 1.6 : 1),
    arm:
      a.type === 'spitter' && name === 'swipe' && hands.includes('rightArm')
        ? 'rightArm'
        : hands[index % hands.length],
    time: 0,
    count: 0,
  }
  if (d < 26)
    emit('sound', a.type === 'blood' ? 'heave' : name === 'spit' || name === 'spray' ? 'swell' : a.type)
}
export class AI {
  delta = new V()
  local = []
  live = []
  corpses = []
  spawnTimer = 0
  shake = 0
  time = 0
  constructor({ world, player, scene, camera, fx }) {
    this.camera = camera
    this.nav = new Navigator(world)
    this.nextSearch = 0
    this.world = world
    this.p = player
    this.space = world.space
    this.fx = fx
    this.skins = new SkinPool(scene)
    this.batch = new CrowdRenderer(scene)
    this.population = new Population(world, camera)
    this.acid = new Acid(world.space, fx)
  }
  reset() {
    this.live.length = this.corpses.length = this.acid.shots.length = this.acid.pools.length = 0
    this.nextSearch = 0
    this.population = new Population(this.world, this.camera)
    this.spawnTimer = this.shake = this.time = 0
  }
  maintain() {
    if (this.encounters?.active) return
    const p = this.p,
      n = state.night,
      list = this.live
    for (let i = list.length - 1; i >= 0; i--) {
      const a = list[i]
      if (Math.hypot(a.x - p.x, a.z - p.z) > 148) {
        this.population.spare.push(a)
        list.splice(i, 1)
      }
    }
    const target = Math.round((31 + 16 * n) * district(p).density)
    if (list.length > target) {
      const far = list.findIndex(
        (a) =>
          !a.guard &&
          !a.aggro &&
          !inView(p, a.x, a.z, this.camera, a.y) &&
          Math.hypot(a.x - p.x, a.z - p.z) > 41,
      )
      if (far >= 0) this.population.spare.push(...list.splice(far, 1))
    }
    for (let i = 0; i < 5 && list.length < target; i++) {
      const a = this.population.place(p, n, list.length, list, this.time)
      if (a) list.push(a)
    }
  }
  forgetPlayer() {
    for (const a of this.live) {
      a.aggro = a.alert = a.think = a.roar = 0
      a.sight = false
      a.action = a.path = null
      if (a.travel) {
        a.travel = null
        a.vy = -0.1
      }
      a.dir.set(0, 0, 0)
    }
  }
  noise(radius = 45 + 30 * state.night) {
    if (this.p.flying) return
    for (const a of this.live) {
      if (Math.hypot(a.x - this.p.x, a.y - this.p.y, a.z - this.p.z) < radius && !safeAt(this.p)) {
        if (!a.aggro) a.alert = a.type === 'runner' || a.type === 'reaper' ? 0.61 : 0.76
        a.aggro = 11
        a.sleeping = false
        a.think = 0
      }
    }
  }
  rally(source) {
    emit('sound', 'bloodRoar')
    for (const a of this.live) {
      if (a === source || a.dead || Math.hypot(a.x - source.x, a.y - source.y, a.z - source.z) > 62) continue
      if (!a.aggro) a.alert = 0.34
      a.sleeping = false
      a.aggro = Math.max(a.aggro, 12)
      a.think = a.routeCooldown = 0
      a.path = null
    }
  }
  closest(origin, dir, max, dead = false, inflate = 0, skip, useSkin = false) {
    let best = null
    for (const a of dead ? this.corpses : this.live) {
      if (skip?.has(a)) continue
      if (
        dead &&
        !skip &&
        (a.x - origin.x) ** 2 + (a.z - origin.z) ** 2 + (a.y + 0.29 - origin.y) ** 2 > 12.25
      )
        continue
      const center = eyes(a, a.dead || a.crawler ? 0.29 : 0.94)
      const distance = center.distanceTo(origin)
      if (
        distance > max + (a.type === 'blood' ? 2.3 : 1.55) ||
        newRayDistance(center, origin, dir) > (a.type === 'blood' ? 5 : 2.15)
      )
        continue
      let h = hitRig(a, origin, dir, max, inflate)
      if (useSkin && h?.zone !== 'sac' && !h?.node?.parent?.name?.startsWith('cap')) {
        const instance = this.skins.show(a, distance)
        // An open seam or back-facing triangle must not erase an exact centre-ray contact.
        if (instance) h = skinHit(a, instance, origin, dir, max) ?? h
      }
      if (h) {
        best = h
        max = h.distance
      }
    }
    return (!dead && this.encounters?.closest(origin, dir, max, skip)) || best
  }
  strike(h, direction, weapon) {
    if (h.actor.boss) return this.encounters.strike(h, direction, weapon)
    const a = h.actor
    // A partial cut leaves a hittable upper limb, without a second sever.
    if (a.missing[h.zone] && a.rig.distal && !a.dead) {
      const side = h.zone.startsWith('left') ? 'left' : 'right'
      if (h.zone.endsWith('Arm') && a.rig.bones[side + 'UpperArm'].visible) h.zone = 'torso'
      if (h.zone.endsWith('Leg') && a.rig.bones[side + 'Thigh'].visible) h.zone = 'gut'
    }
    const wasDead = a.dead
    hit(
      a,
      h.zone,
      h.point,
      direction,
      weapon,
      this.fx,
      state.night,
      h.distance,
      h.distal ?? /Forearm|Hand|Shin|Foot/.test(h.node?.parent?.name),
    )
    if (this.p.flying) a.aggro = 0
    if (a.dead && !wasDead) {
      this.onKill?.(a)
      this.population.stationKill(a, this.time)
      a.travel = null
      a.path = null
      this.live.splice(this.live.indexOf(a), 1)
      recycle(this.corpses, 40, this.p, aim(this.p))
      a.root = a.rig.root
      this.corpses.push(a)
    }
  }
  hurt(d) {
    const p = this.p
    if (p.flying || p.dodging || safeAt(p) || p.health <= 0) return
    if (p.blocking && p.stamina >= 7 && d > 5) {
      p.stamina -= 7
      d *= 0.32
    }
    const amount = d * (1 + 0.83 * state.night),
      absorbed = Math.min(amount, p.armor || 0)
    p.armor = (p.armor || 0) - absorbed
    p.health = Math.max(0, p.health - amount + absorbed)
    this.shake = Math.max(this.shake, 0.105 + Math.min(0.115, (amount - absorbed) * 0.005))
    emit('sound', 'hurt')
  }
  sense(a, d, delta, safe) {
    const p = this.p,
      n = state.night
    const dist = Math.hypot(d, a.y - p.y)
    const runner = a.type === 'runner' || a.type === 'reaper',
      spitter = a.type === 'spitter'
    a.sight =
      !safe &&
      dist < 48 &&
      visible(this.space, eyes(a, a.crawler ? 0.37 : a.type === 'blood' ? 2.03 : 1.34), eyes(p))
    const beam = p.light && a.sight && aim(p).dot(eyes(a, 1.25).sub(eyes(p)).normalize()) > 0.89
    if (
      !safe &&
      ((a.sight &&
        dist <
          (a.sleeping ? 5 : a.type === 'blood' ? 30 : runner ? 24 : spitter ? 26 : 15) * (1 + 0.6 * n)) ||
        (beam && dist < 22 + 22 * n) ||
        (a.guard && dist < 12 && Math.abs(a.y - p.y) < 2.1) ||
        (p.sprint && dist < 11 + 12 * n))
    ) {
      if (!a.aggro) {
        a.alert = runner ? 0.61 : 0.76
        if (dist < 20 && a.type !== 'blood') emit('sound', a.type)
      }
      a.aggro = Math.max(5, a.aggro)
      if (a.type === 'blood' && !a.stun && a.sight && !a.roarCooldown && !a.roar && !a.action && !a.crawler) {
        a.roar = 2.59
        a.rallied = false
        a.path = null
        a.alert = 0
      }
      a.sleeping = false
    }
    if (safe) {
      a.aggro = 0
      a.action = null
    }
    if (a.aggro > 0) {
      a.dir.copy(delta)
      if (spitter && !a.missing.sac && !a.crawler && a.sight && d < 22 + 4 * n && d > 2.8) {
        if (d < 9) a.dir.negate()
        else a.dir.set(0, 0, 0)
      }
      if (a.stuck > 0.2) {
        const x = a.dir.x
        a.dir.x = a.side * a.dir.z
        a.dir.z = -a.side * x
        if (a.stuck > 1.3) {
          a.stuck = 0
          a.side *= -1
        }
      }
    } else {
      const dir = Math.sin(a.time * 0.36) * 2 + a.seed
      a.dir.set(Math.sin(dir), 0, Math.cos(dir))
      if (a.guard || a.sleeping || Math.sin(a.time * 0.83) < 0.28) a.dir.set(0, 0, 0)
    }
    for (const other of this.live) {
      if (other === a || Math.abs(other.y - a.y) > 1.4) continue
      const x = a.x - other.x,
        z = a.z - other.z,
        d2 = x * x + z * z
      if (d2 < 0.72 && d2 > 0.001) {
        a.dir.x += (x * 0.57) / d2
        a.dir.z += (z * 0.57) / d2
      }
    }
    a.dir.clampLength(0, 1)
  }
  attack(a, dt, d, delta) {
    const ac = a.action,
      p = this.p
    if (!ac) return
    ac.time += dt
    const t = ac.time - ac.wind
    if (ac.rush && !ac.committed && t >= -0.18) {
      ac.committed = true
      ac.dx = delta.x
      ac.dz = delta.z
    }
    if (t < 0) return
    const leap = ac.name === 'leap'
    if (leap && !ac.launched) {
      ac.launched = true
      a.vy = 4.13
      a.push.copy(delta).multiplyScalar(a.type === 'reaper' ? 12 : 10)
    }
    if (ac.name === 'spit' && !ac.count) {
      ac.count++
      const start = a.rig.mouth.getWorldPosition(new V())
      if (!safeAt(p) && !a.missing.sac && visible(this.space, start, eyes(p))) this.acid.launch(start, p)
    } else if (ac.name !== 'spit') {
      const count = ac.name === 'double' ? 2 : 1
      if (ac.count < count && t >= ac.count * 0.24 && (!leap || d < ac.reach || t > 0.42)) {
        ac.count++
        const from = eyes(a, a.crawler ? 0.37 : 1.22)
        if (leap) ac.missed = true
        if (
          d < ac.reach &&
          (!ac.rush || ac.dx * delta.x + ac.dz * delta.z > 0.23) &&
          Math.abs(p.y - a.y) < 1.34 &&
          !safeAt(p) &&
          visible(this.space, from, eyes(p, 0.83))
        ) {
          if (leap) ac.missed = false
          this.hurt(ac.damage)
          if (ac.name === 'spray' || ac.name === 'smash') {
            if (ac.name === 'spray')
              this.fx.puff(
                a.rig.mouth.getWorldPosition(new V()),
                0x789b24,
                29,
                delta.clone().multiplyScalar(8),
                0.019,
                0.41,
                9,
                'drop',
              )
            p.vx += delta.x * 6
            p.vz += delta.z * 6
          }
        }
      }
    }
    const recovery = attackRecovery(ac)
    if (t > recovery) {
      a.action = null
      a.cool = Math.max(
        0.14,
        (ac.name === 'spit' ? 3.34 : leap ? 1.38 : 1.02) * (1 - 0.3 * state.night) -
          (recovery - (leap ? 0.48 : ac.name === 'double' ? 0.43 : 0.24)),
      )
    }
  }
  onRoof(a) {
    return a.y > getTerrainHeight(a.x, a.z) + 2
  }
  move(a, dt) {
    const near = this.space.nearby(a.x, a.z, 0.73, this.local),
      r = a.type === 'blood' ? 0.405 : 0.265,
      h = a.crawler ? 0.48 : a.dead ? 0.32 : a.type === 'blood' ? 2.29 : 1.77
    const pace = a.path?.length
      ? Math.min(a.speed, Math.hypot(a.path[0].x - a.x, a.path[0].z - a.z) / dt)
      : a.speed
    const runner = a.type === 'runner' && !a.crawler && !a.dead && Math.abs(a.y - this.p.y) < 1.4
    const gap = runner ? runnerGap : a.type === 'blood' ? 1.04 : 0.67
    const drag = a.action?.name === 'leap' ? 2.8 : 5.4
    const decay = Math.exp(-drag * dt)
    // Integrate decaying impulse over the frame. A 30 Hz player should
    // displace the same target as a 144 Hz player at the same contact speed.
    const pushTime = a.rig.motion.melee && a.action?.name !== 'leap' ? (1 - decay) / drag : dt
    let dx = pace * a.dir.x * dt + a.push.x * pushTime,
      dz = pace * a.dir.z * dt + a.push.z * pushTime
    // Brake the closing component of a leap, keeping lateral motion and knockback.
    if (runner) {
      const x = this.p.x - a.x,
        z = this.p.z - a.z
      const distance = Math.hypot(x, z)
      if (distance > 0 && distance < gap + 0.65) {
        const closing = (dx * x + dz * z) / distance
        const excess = closing - Math.max(0, distance - gap) * (1 - Math.exp(-19 * dt))
        if (excess > 0) {
          dx -= (x * excess) / distance
          dz -= (z * excess) / distance
        }
      }
    }
    const beforeX = a.x,
      beforeZ = a.z
    for (const axis of ['x', 'z']) {
      const x = a.x + (axis === 'x' ? dx : 0),
        z = a.z + (axis === 'z' ? dz : 0)
      const y = floorAt(this.space, x, a.y + 0.25, z, r, near)
      if (
        (!a.dead && !a.vy && a.push.lengthSq() < 0.12 && y < a.y - 0.42) ||
        y > a.y + 0.25 ||
        Math.max(Math.abs(x), Math.abs(z)) > 749 ||
        !clearAt(near, x, Math.max(a.y, y), z, h, r)
      )
        continue
      if (
        !a.dead &&
        (safeAt({ x, y, z }) ||
          (Math.abs(a.y - this.p.y) < 1.4 &&
            Math.hypot(x - this.p.x, z - this.p.z) <
              (runner ? Math.min(gap, Math.hypot(a.x - this.p.x, a.z - this.p.z)) : gap)))
      )
        continue
      a[axis] = axis === 'x' ? x : z
      if (a.vy <= 0 && y > a.y - 0.22) a.y = y
    }
    a.vy -= 18 * dt
    const floor = floorAt(this.space, a.x, a.y + 0.02, a.z, r, near)
    if (a.vy > 0 && !clearAt(near, a.x, a.y + a.vy * dt, a.z, h, r)) a.vy = 0
    a.y = Math.max(floor, a.y + a.vy * dt)
    if (a.y === floor) {
      if (a.vy < -3) a.landing = 1
      a.vy = 0
    }
    a.push.multiplyScalar(decay)
    // Braking at striking distance is intentional, not a blocked path.
    if (runner && a.sight && Math.hypot(a.x - this.p.x, a.z - this.p.z) < runnerGap + 0.15) a.stuck = 0
    else if (a.speed > 0.5 && Math.hypot(a.x - beforeX, a.z - beforeZ) < a.speed * dt * 0.32) a.stuck += dt
    else if (a.stuck > 0.2) a.stuck += dt
    else a.stuck = 0
  }
  update(a, dt, safe) {
    const p = this.p,
      n = state.night
    const delta = this.delta.set(p.x - a.x, 0, p.z - a.z),
      d = delta.length()
    delta.normalize()
    const runner = a.type === 'runner' || a.type === 'reaper',
      spitter = a.type === 'spitter' && !a.missing.sac && !(a.missing.leftArm && a.missing.rightArm)
    const max = maxHealth(a, n)
    a.health *= max / a.max
    a.max = max
    for (const k of ['alert', 'aggro', 'stun', 'cool', 'think', 'trail', 'knock', 'carFall'])
      a[k] = Math.max(0, a[k] - dt)
    if (a.carFall) a.stun = a.knock = a.carFall
    a.clutch = Math.max(0, a.clutch - dt * 5)
    a.twist = Math.max(0, a.twist - dt * 5)
    const blood = a.type === 'blood'
    if (blood && !a.aggro) a.roarCooldown = Math.max(0, a.roarCooldown - dt)
    a.time += dt
    a.landing = Math.max(0, a.landing - dt * 4.8)
    if (a.travel) {
      if (a.crawler || a.knock) {
        a.travel = null
        a.path = null
        a.vy = -0.1
      } else {
        traverse(a, dt)
        if (!safe) a.aggro = Math.max(2, a.aggro)
        else {
          a.aggro = 0
          a.path = null
        }
        pose(a, dt, n, this.p, this.space)
        return
      }
    }
    if (safe) {
      a.action = null
      a.aggro = 0
    }
    if (!a.think) {
      this.sense(a, d, delta, safe)
      a.think = d > 30 ? 0.39 : 0.122
    }
    if (blood && (safe || a.crawler)) a.roar = 0
    if (a.roar) {
      a.roar = Math.max(0, a.roar - dt)
      a.speed = 0
      const angle = Math.atan2(delta.x, delta.z) - a.yaw
      a.yaw += Math.atan2(Math.sin(angle), Math.cos(angle)) * (1 - Math.exp(-dt * 8))
      if (!a.rallied && a.roar <= 2.24) {
        a.rallied = true
        a.roarCooldown = 8
        this.rally(a)
      }
      if (a.vy || a.push.lengthSq() > 0.001) this.move(a, dt)
      pose(a, dt, n, p, this.space)
      return
    }
    steer(a, p, this, dt)
    if (a.travel) {
      pose(a, dt, n, this.p, this.space)
      return
    }
    const moving = a.aggro > 0
    const heading = moving && !a.path ? delta : a.dir
    if (
      a.alert <= (runner ? 0.5 : 0.65) &&
      heading.lengthSq() > 0.01 &&
      !a.knock &&
      !a.action?.launched &&
      !a.action?.committed
    ) {
      const angle = Math.atan2(heading.x, heading.z) - a.yaw
      const turn = Math.atan2(Math.sin(angle), Math.cos(angle))
      const limit = dt * (a.action ? 3.4 : runner ? 8 : spitter ? 4 : 5.8)
      a.yaw += Math.max(-limit, Math.min(limit, turn * (1 - Math.exp(-dt * (moving ? 10 : 3)))))
    }
    if (
      moving &&
      (!a.path || d < 1.48) &&
      a.sight &&
      !a.action &&
      !a.cool &&
      !a.alert &&
      !a.stun &&
      Math.abs(p.y - a.y) < (spitter ? 16 : 1.28) &&
      d <
        (a.crawler
          ? 1.29
          : blood
            ? 2.12
            : spitter
              ? 24 + 4 * n
              : a.type === 'reaper'
                ? 5.2
                : runner
                  ? 3.8
                  : 1.46)
    )
      plan(a, d)
    if (!a.stun) this.attack(a, dt, d, delta)
    const pace = a.crawler
      ? 0.83
      : blood
        ? 9.55
        : a.type === 'reaper'
          ? 5.12
          : runner
            ? 4.73
            : spitter
              ? 1.35
              : 1.21
    a.speed =
      a.action || a.alert || a.stun
        ? 0
        : moving
          ? pace * (a.limp ? 0.57 : 1) * (1 + (blood ? 0.095 : 0.32) * n)
          : a.dir.length() * (blood ? 0.88 : 0.33)
    if (a.reaction && !a.crawler) {
      const r = a.reaction
      if (r.zone === 'gut' || r.zone.endsWith('Leg')) a.speed *= 0.27 + 0.73 * Math.min(1, r.age / r.duration)
    }
    const ac = a.action
    if (ac?.rush && !a.stun && ac.time < ac.wind + 0.09) {
      const forward = ac.committed ? ac.dx * delta.x + ac.dz * delta.z : 1
      if (ac.committed) a.dir.set(ac.dx, 0, ac.dz)
      else a.dir.copy(delta)
      a.speed = Math.min(pace * (a.limp ? 0.57 : 1), Math.max(0, (d * forward - 1.19) / dt))
    }
    if (a.speed || a.push.lengthSq() > 0.001 || a.vy) this.move(a, dt)
    if (state.gore && (a.bleed -= dt) <= 0) {
      a.bleed = 0.26
      for (const zone in a.wounds)
        if (!a.missing[zone] && a.limbIntegrity[zone] < a.integrityBase[zone] * 0.3)
          this.fx.puff(a.wounds[zone].getWorldPosition(new V()), 0x66151a, 1, new V(), 0.016, 0.47, 14)
    }
    if (state.gore && a.crawler && a.speed && !a.trail) {
      this.fx.stain(eyes(a, 0), 0.33)
      a.trail = 0.66
    }
    if (spitter && d < 20 && Math.random() < dt * (a.action?.name === 'spit' ? 12 : 0.95))
      this.fx.puff(
        a.rig.mouth.getWorldPosition(new V()),
        0x475813,
        1,
        new V(0, -0.18, 0),
        0.009,
        0.49,
        9,
        'drop',
      )
    pose(a, dt, n, this.p, this.space)
  }
  tick(dt) {
    this.time += dt
    this.shake = Math.max(0, this.shake - dt)
    if ((this.spawnTimer -= dt) <= 0) {
      this.maintain()
      this.spawnTimer = 0.27
    }
    const safe = this.p.flying || safeAt(this.p)
    for (const a of this.live) {
      a.pending = (a.pending || 0) + dt
      if (
        a.pending < (Math.hypot(a.x - this.p.x, a.z - this.p.z) > 32 ? 0.078 : 1 / 60) &&
        !a.action &&
        !a.stun
      )
        continue
      this.update(a, a.pending, safe)
      a.pending = 0
    }
    this.acid.tick(dt, this.p, (d) => this.hurt(d))
    for (let i = this.corpses.length - 1; i >= 0; i--) {
      const a = this.corpses[i]
      a.age += dt
      if (a.age >= (state.quality === 'low' || state.quality === 'ultraLow' ? 40 : 240)) {
        this.corpses.splice(i, 1)
        this.population.spare.push(a)
        continue
      }
      if (a.age < 2 || a.vy) {
        // Simulate impacts at full tick rate. Sample the visual collapse at
        // 60 Hz nearby, 30 Hz in the distance, always including touchdown.
        const falling = a.vy
        this.move(a, dt)
        const interval = (a.x - this.p.x) ** 2 + (a.z - this.p.z) ** 2 < 144 ? 1 / 60 : 1 / 30
        a.poseElapsed = (a.age <= dt ? 0 : a.poseElapsed || 0) + dt
        if (a.poseElapsed >= interval || (falling && !a.vy) || a.age + dt >= 2) {
          pose(a, a.poseElapsed, state.night, this.p, this.space)
          a.poseElapsed = 0
        }
      }
      if (a.pendingPool && !a.vy && a.rig.motion.settled && a.push.lengthSq() < 0.02) {
        a.pendingPool = false
        if (state.gore) {
          const { chest, pelvis } = a.rig.bones
          const center = chest.getWorldPosition(new V()).lerp(pelvis.getWorldPosition(new V()), 0.32)
          const floor = floorAt(this.space, center.x, center.y + 0.05, center.z, 0.01)
          if (Math.abs(floor - a.y) > 0.45) center.set(a.x, a.y, a.z)
          this.fx.stain(center, 1.32, 0x57151f)
        }
      }
    }
    this.encounters?.tick(dt)
    this.fx.tick(dt)
  }
  draw() {
    this.batch.begin(this.camera)
    this.skins.begin()
    for (let i = 0; i < this.live.length + this.corpses.length; i++) {
      const a = i < this.live.length ? this.live[i] : this.corpses[i - this.live.length]
      const d = Math.hypot(a.x - this.p.x, a.z - this.p.z)
      if (
        d > (a.dead ? 40 : state.quality === 'ultraLow' ? 53 : 89) ||
        (d > 12 && !inView(this.p, a.x, a.z, this.camera, a.y))
      )
        continue
      a.rig.glint.visible = a.dead && !a.looted && d < 4.6
      if (a.rig.glint.visible) {
        a.rig.glint.position.y = 0.34 + 0.033 * Math.sin(this.time * 3)
        a.rig.glint.rotation.set(0.67, this.time * 3, 0.79)
        a.rig.glint.scale.setScalar(0.034 + 0.013 * Math.sin(this.time * 5))
      }
      if (a.rig.glint.visible) a.rig.glint.updateMatrixWorld(true)
      const b = this.batch
      b.bounds.center.set(a.x, a.y + 0.8, a.z)
      b.bounds.radius = a.type === 'blood' ? 2.52 : 1.85
      if (b.culling && !b.frustum.intersectsSphere(b.bounds)) continue
      this.skins.show(a, d)
      this.batch.submit(a.rig.root, d > (a.dead ? 8 : 13), true, a.dead ? 1.33 : 1.62)
    }
    for (const s of this.acid.shots) this.batch.submit(s.root)
    for (const s of this.acid.pools) this.batch.submit(s.root)
    this.fx.draw(this.batch)
    this.skins.finish()
    this.batch.finish()
  }
}
function newRayDistance(center, origin, dir) {
  const offset = center.sub(origin)
  return offset.addScaledVector(dir, -Math.max(0, offset.dot(dir))).lengthSq()
}
