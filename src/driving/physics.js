import * as T from 'three'
import { clamp, mix } from '../core/config.js'
import { floorAt } from '../combat/queries.js'
import { groundType } from '../world/terrain.js'
import { onForecourt } from '../world/fuelStops.js'

const abs = Math.abs,
  sin = Math.sin,
  cos = Math.cos
export function resetCar(car, stop) {
  Object.assign(car, {
    x: stop.x,
    z: stop.z - 4 * stop.side,
    y: stop.h + 0.055,
    yaw: stop.side === 1 ? 0 : Math.PI,
    pitch: 0,
    roll: 0,
    speed: 0,
    steer: 0,
    spin: 0,
    bump: 0,
    load: 0,
    throttle: 0,
    brake: 0,
    boost: 0,
    lateral: 0,
    lean: 0,
    leanRate: 0,
    dive: 0,
    diveRate: 0,
    heave: 0,
    heaveRate: 0,
    travel: 0,
    blockedDirection: 0,
    curvature: 0,
    roadKills: 0,
    near: [],
    contacts: new Set(),
  })
}
// Rotated footprint against the static world grid. Check a candidate pose
// before committing either translation or rotation, including at full lock.
function blocked(near, x, y, z, c, s) {
  if (Math.max(abs(x), abs(z)) > 746) return true
  const ac = abs(c),
    as = abs(s)
  for (const b of near) {
    if (b.top <= y + 0.23 || b.y >= y + 2.04) continue
    const dx = b.x - x,
      dz = b.z - z,
      w = b.w * 0.5,
      d = b.d * 0.5
    if (abs(dx) > 0.87 * ac + 2.29 * as + w || abs(dz) > 2.29 * ac + 0.87 * as + d) continue
    if (abs(dx * c - dz * s) < 0.87 + ac * w + as * d && abs(dx * s + dz * c) < 2.29 + as * w + ac * d)
      return true
  }
  return false
}
export function grass(x, z) {
  return groundType(x, z) === 'grass' && !onForecourt(x, z, 15.6)
}
function wheelHeight(space, car, x, z, c, s, dx, dz) {
  return floorAt(space, x + c * dx + s * dz, car.y + 0.25, z + c * dz - s * dx, 0.1, car.near)
}
// The tyres follow the ground. The sprung body lags changes of load and grade.
export function suspension(car, dt, rough = false) {
  const texture = Math.min(1, abs(car.speed) / 9) * (rough ? 0.013 : 0.003)
  const ripple = texture * (sin(car.travel * 2.9) + 0.43 * sin(car.travel * 5.7))
  const roll = -0.075 * car.lateral + ripple * 0.48
  const pitch = 0.064 * car.load + ripple * 0.62
  car.leanRate += ((roll - car.lean) * 119 - car.leanRate * 13.4) * dt
  car.diveRate += ((pitch - car.dive) * 154 - car.diveRate * 15) * dt
  car.heaveRate += ((ripple - car.heave) * 285 - car.heaveRate * 19) * dt
  car.lean = clamp(car.lean + car.leanRate * dt, -0.096, 0.096)
  car.dive = clamp(car.dive + car.diveRate * dt, -0.084, 0.084)
  car.heave = clamp(car.heave + car.heaveRate * dt, -0.058, 0.058)
}
export function move(car, input, space, dt) {
  const rough = grass(car.x, car.z)
  const throttle = Number(input.down('KeyW')) - Number(input.down('KeyS'))
  const brake = input.down('Space') || (input.down('KeyW') && input.down('KeyS'))
  const left = Number(input.down('KeyA')) - Number(input.down('KeyD'))
  const speed = abs(car.speed)
  const grip = rough ? 0.73 : 1
  const lock = Math.min(0.63, Math.atan((2.7 * grip * 9.95) / Math.max(1, speed * speed)))
  car.steer = mix(car.steer, left * lock, 1 - Math.exp(-dt * (left ? 8.3 : 10.4)))
  const stopping = brake || throttle * car.speed < 0
  const boost = !stopping && throttle > 0 && (input.down('ShiftLeft') || input.down('ShiftRight'))
  car.boost = mix(car.boost, +boost, 1 - Math.exp(-dt * 10))
  car.throttle = mix(car.throttle, stopping || !throttle ? 0 : boost ? 1 : 0.68, 1 - Math.exp(-dt * 17))
  car.brake = mix(car.brake, +stopping, 1 - Math.exp(-dt * 21))
  const corner = clamp((speed * speed * Math.tan(car.steer)) / 26.9, -1, 1)
  car.lateral = mix(car.lateral, corner, 1 - Math.exp(-dt * 10))
  const drag = 0.46 + (rough ? 0.144 : 0.00072) * speed + 0.005 * speed * speed + corner ** 2 * 0.78
  const drive =
    throttle > 0
      ? Math.max(0, 5.6 - speed * 0.099) * (1 + 0.22 * car.boost)
      : throttle < 0
        ? -Math.max(0, 3.7 - speed * 0.34)
        : 0
  const previous = car.speed
  if (!stopping) {
    const grade = 7.6 * sin(car.pitch)
    // Keep low gear engaged on sustained climbs, without boosting downhill.
    const lowGear = clamp((abs(grade) - 1.2) / 3) * clamp(1 - speed / 14)
    const assist = throttle * grade > 0 ? grade * 0.92 * Math.max(clamp(1 - speed / 5), lowGear) : 0
    car.speed += (drive * grip - grade + assist) * dt
  }
  car.speed =
    Math.sign(car.speed) * Math.max(0, abs(car.speed) - dt * (stopping ? (brake ? 13 : 10) * grip : drag))
  // Rolling onto grass should scrub speed progressively, never clamp it in one tick.
  if (rough && car.speed > 19) car.speed = Math.max(19, car.speed - 3.4 * dt)
  car.speed = clamp(car.speed, -8, 30)
  const acceleration = clamp((car.speed - previous) / dt / 10, -1, 1)
  car.load = mix(car.load, acceleration, 1 - Math.exp(-dt * (stopping ? 17 : 10)))
  car.bump *= Math.exp(-dt * 6)
  suspension(car, dt, rough)
  if (!car.speed) return 0
  // Sample the slope in short steps so a smooth climb never looks like a curb at low FPS.
  const distance = car.speed * dt * cos(car.pitch)
  const steps = Math.ceil(abs(distance) / (car.pitch * distance < 0 ? 0.09 : 0.18))
  const ds = distance / steps
  const curvature = Math.tan(car.steer) / 2.7
  // A front corner may swing back into the obstacle while reversing.
  // Retry on the last clear arc, with the same terrain and collision checks.
  for (let i = 0; i < steps; i++) {
    if (advance(car, space, dt / steps, ds, curvature) ||
        (car.blockedDirection * ds < 0 && advance(car, space, dt / steps, ds, car.curvature))) {
      car.blockedDirection = 0
      continue
    }
    if (!car.blockedDirection) car.blockedDirection = Math.sign(ds)
    car.bump = Math.max(car.bump, clamp(speed * 0.081))
    car.diveRate -= clamp(car.speed * 0.105, -0.95, 0.95)
    car.speed = 0
    return speed
  }
  return 0
}
function advance(car, space, dt, ds, curvature) {
  const turn = ds * curvature
  const yaw = car.yaw + turn,
    c = cos(yaw),
    s = sin(yaw)
  const x = car.x - ds * sin(yaw - turn * 0.5) - 1.26 * (s - sin(car.yaw))
  const z = car.z - ds * cos(yaw - turn * 0.5) - 1.26 * (c - cos(car.yaw))
  space.nearby(x, z, 3.1, car.near)
  const fl = wheelHeight(space, car, x, z, c, s, -0.74, -1.44),
    fr = wheelHeight(space, car, x, z, c, s, 0.74, -1.44)
  const rl = wheelHeight(space, car, x, z, c, s, -0.74, 1.26),
    rr = wheelHeight(space, car, x, z, c, s, 0.74, 1.26)
  const pitch = Math.atan((fl + fr - rl - rr) / 5.4),
    roll = Math.atan((fr + rr - fl - rl) / 2.96)
  const y = (fl + fr + rl + rr) * 0.25 - 0.09 * Math.tan(pitch)
  const slope = Math.hypot(Math.tan(pitch), Math.tan(roll))
  // A downhill grade is not a wall. Test actual travel, including reverse
  // and diagonal descents. Keep the step and obstacle checks independent.
  const downhill = y < car.y && pitch * ds < 0
  const tooSteep = !downhill && (slope > 1.28 || abs(roll) > 0.75)
  if (tooSteep || y - car.y > 0.29 || car.y - y > (downhill ? 0.48 : 0.29) ||
      blocked(car.near, x, y, z, c, s)) {
    return false
  }
  car.curvature = curvature
  car.x = x
  const travel = Math.sign(ds) * Math.hypot(ds, y - car.y)
  car.travel += travel
  car.heave = clamp(car.heave - (y - car.y) * 0.65, -0.05, 0.05)
  car.diveRate -= clamp((pitch - car.pitch) * 4, -0.065, 0.065)
  car.leanRate -= clamp((roll - car.roll) * 3, -0.05, 0.05)
  car.y = y
  car.z = z
  car.yaw = yaw
  car.pitch = mix(car.pitch, pitch, 1 - Math.exp(-dt * 17))
  car.roll = mix(car.roll, roll, 1 - Math.exp(-dt * 16))
  car.spin -= travel / 0.382
  return true
}
const direction = new T.Vector3(),
  point = new T.Vector3()
export function collide(car, ai) {
  const c = cos(car.yaw),
    s = sin(car.yaw),
    sign = Math.sign(car.speed)
  let maxHit = 0
  for (let i = ai.live.length - 1; i >= 0; i--) {
    const a = ai.live[i]
    if (a.dead || a.boss) continue
    const dx = a.x - car.x,
      dz = a.z - car.z,
      side = c * dx - s * dz,
      along = -(s * dx + c * dz)
    if (abs(side) > 1.24 || abs(along) > 2.6 || a.y > car.y + 1.86 || a.y < car.y - 1.46) continue
    if (car.contacts.has(a) || abs(car.speed) < 1.3 || along * sign < 0.4) {
      // Keep walking enemies outside the cabin even when the driver stops.
      // A fallen survivor can pass underneath the moving vehicle.
      if (!a.carFall && abs(side) < 1.11 && abs(along) < 2.45) {
        const across = 1.11 - abs(side) < 2.45 - abs(along)
        const force = across ? Math.sign(side || 1) : Math.sign(along || 1)
        a.push.x = force * (across ? c : -s) * Math.max(3, a.speed + 1)
        a.push.z = force * (across ? -s : -c) * Math.max(3, a.speed + 1)
      }
      continue
    }
    const glance = clamp((abs(side) - 0.56) / 0.7)
    const impact = abs(car.speed) * (1 - 0.51 * glance)
    const lateral = side * (0.43 + 0.84 * glance)
    direction.set(-sign * s + c * lateral, 0, -sign * c - s * lateral).normalize()
    point.set(a.x, a.y + (a.crawler ? 0.3 : 0.89), a.z).addScaledVector(direction, -0.17)
    const force = clamp(impact * 1.33, 2.5, 16) * (a.type === 'blood' ? 0.69 : 1)
    ai.strike({ actor: a, zone: 'torso', point, distance: abs(along) }, direction, {
      id: 'vehicle',
      damage: impact >= 12 ? a.max * 3 : impact * impact * 0.79,
      force,
      wear: 0,
    })
    a.action = null
    a.roar = 0
    a.immediateCollapse = a.dead
    if (a.dead) car.roadKills++
    if (!a.dead) {
      car.contacts.add(a)
      if (impact >= (a.type === 'blood' ? 7 : 4) && !a.crawler) {
        a.carFall = a.stun = a.knock = 1.92
        a.speed = 0
      } else a.stun = Math.max(a.stun, 0.34)
    }
    maxHit = Math.max(maxHit, impact)
    car.diveRate -= sign * clamp(impact * 0.056, 0.12, 0.79)
    car.leanRate += side * Math.min(0.61, impact * 0.049)
    car.bump = Math.max(car.bump, clamp(impact / 15, 0.21, 1))
  }
  for (const a of car.contacts)
    if (a.dead || Math.hypot(a.x - car.x, a.z - car.z) > 3.1 || !ai.live.includes(a)) car.contacts.delete(a)
  if (maxHit) car.speed *= 0.91
  return maxHit
}
