import { clamp, mix, smooth } from '../core/config.js'
import { emit } from '../core/state.js'
import { V, trace } from './queries.js'
export const punches = [
  ['Sol Direkt', 0.06, 0.07, 0.21, 12, 3, 1.45, 1.18, 0.025],
  ['Sağ Çapraz', 0.09, 0.08, 0.25, 17, 5, 1.57, 2.4, 0.03],
  ['Sol Kroşe', 0.16, 0.1, 0.32, 23, 7, 1.48, 5.6, 0.04],
  ['Ağır Sağ Kroşe', 0.31, 0.115, 0.44, 32, 12, 1.76, 8, 0.057],
].map(([label, coil, extend, recover, damage, cost, reach, force, stop], index) => ({
  id: 'fists',
  label,
  index,
  coil,
  extend,
  recover,
  damage,
  cost,
  reach,
  force,
  stop,
  wear: 0,
  heavy: index === 3,
}))
export function beginPunch(c) {
  const combo = c.time - c.lastPunch < 0.65 ? c.combo % 3 : 0
  c.attack = {
    punch: true,
    combo,
    weapon: punches[combo],
    t: 0,
    coil: 0,
    drive: 0,
    arc: 0,
    retract: 0,
    slow: c.p.stamina < 10 ? 0.76 : 1,
  }
}
export function punchTick(c, dt) {
  const a = c.attack
  a.t += dt * a.slow
  if (!a.started) {
    a.started = true
    emit('sound', 'leather')
  }
  if (!a.committed) {
    const held = !a.released && c.input.down('Attack')
    if (!held || a.t >= 0.31) {
      if (held) {
        a.combo = 3
        a.weapon = punches[3]
      }
      a.committed = true
      c.combo = (a.combo + 1) % 3
      if (a.combo === 3) c.combo = 0
      c.p.stamina = Math.max(0, c.p.stamina - a.weapon.cost)
    }
  }
  const w = a.weapon
  const wind = a.committed ? w.coil : 0.31
  if (!a.committed) a.coil = 0.36 * smooth(a.t / 0.092) + 0.64 * smooth(a.t / wind)
  else if (!a.release) {
    a.release = Math.max(wind, a.t + 0.008)
    a.initial = a.coil
    a.start = a.t
  }
  if (!a.committed) return
  const t = a.t - a.release
  if (t < 0) {
    a.coil = mix(a.initial, 1, smooth((a.t - a.start) / (a.release - a.start)))
    return
  }
  if (!a.sent) {
    a.sent = true
    if (w.heavy) {
      c.p.vx -= Math.sin(c.p.yaw) * 3.1
      c.p.vz -= Math.cos(c.p.yaw) * 3.1
    }
    emit('sound', 'swing' + a.combo)
  }
  const arc = (a.arc = clamp(t / w.extend))
  const ret = (a.retract = clamp((t - w.extend) / (a.wall ? 0.115 : w.recover)))
  a.coil = 1 - smooth(arc)
  a.drive = (1 - (1 - arc) ** 3) * (1 - smooth(ret)) * (1 + 0.045 * Math.sin(ret * 9))
  const hook = a.combo >= 2,
    side = a.combo % 2 ? 1 : -1
  if (!a.hit && arc >= 1 && t - w.extend <= 0.05) {
    const origin = c.origin(),
      dir = c.direction()
    const right = new V(Math.cos(c.p.yaw), 0, -Math.sin(c.p.yaw))
    const wall = trace(c.space, origin, dir, w.reach)
    const h = c.ai.closest(origin, dir, wall.distance, false, 0, null, true)
    if (h) {
      a.hit = true
      c.confirmHit(h, w, dir.addScaledVector(right, -side * (hook ? 0.92 : 0.15)).normalize())
    } else if (wall.material && arc > 0.83) {
      a.hit = a.wall = true
      c.fx.puff(wall.point, 0x948878, 6, dir.negate(), 0.023, 0.22)
      emit('sound', 'hard')
      c.shake = 0.068
    }
  }
  if (ret >= 1) {
    c.attack = null
    c.lastPunch = c.time
  }
}
export function guardPose(arm, vm, p, c, step) {
  const s = arm.s,
    t = c.time,
    i = s > 0 ? 1 : 0
  const a = c.attack?.punch ? c.attack : null
  const tired = clamp(1 - p.stamina / 24),
    breath = Math.sin(t * (2.35 + tired * 2) + i * 1.62)
  const idle = !a && vm.run < 0.1 ? clamp(Math.sin(t * 0.9 + i) * 14 - 13) : 0
  const crouch = clamp((1.78 - p.height) * 1.5)
  const run = vm.run,
    pump = Math.sin(p.walk + i * Math.PI) * run
  const air = vm.airPose,
    reach = vm.reach,
    ladder = p.ladder ? Math.sin(p.y * 2.8 + i * Math.PI) : 0
  const drop = vm.raise,
    wrap = Math.sin((Math.PI * (p.wrap || 0)) / 0.85)
  const block = vm.block
  let x = s * (0.196 + 0.012 * i - 0.018 * crouch - 0.067 * block) + vm.sway.x * 0.55 + step * 0.012
  let y =
    -0.128 - 0.018 * i + 0.005 * breath - 0.04 * crouch + vm.sway.y * 0.49 + 0.008 * Math.sin(p.walk * 2)
  let z = -0.44 + 0.039 * i + 0.006 * breath + 0.03 * crouch
  let pitch = 0.16,
    yaw = s * 0.095,
    roll = s * (0.42 + 0.05 * idle)
  x += s * (run * 0.03 + pump * 0.072) + tired * 0.003 * Math.sin(t * 41)
  y -= vm.drop * 0.19 * (1 - reach)
  y +=
    block * 0.093 -
    run * 0.1 +
    pump * 0.081 +
    tired * (-0.062 + 0.004 * Math.sin(t * 46)) -
    0.38 * drop +
    0.018 * Math.sin(drop * 6)
  y += air * 0.057 - (p.flying ? 0 : 0.014 * clamp(vm.airVelocity, -3, 6)) - vm.land
  z -= pump * 0.086 + air * 0.035
  x += s * 0.065 * air
  y = mix(y, 0.028 + ladder * 0.103, reach)
  z = mix(z, -0.49 + ladder * 0.061, reach)
  x = mix(x, s * 0.169, reach)
  pitch -= reach * 1.25 + air * 0.35
  roll += pump * 0.35 + reach * s * 0.39
  // Keep the wrists in front of the cheeks with a clear view down the middle.
  const guard = block * (1 - reach)
  x = mix(x, s * 0.118, guard)
  y = mix(y, 0.02 + 0.004 * breath - 0.008 * i, guard)
  z = mix(z, -0.288 + 0.009 * i, guard)
  pitch = mix(pitch, 0.51, guard)
  yaw = mix(yaw, s * 0.09, guard)
  roll = mix(roll, s * 0.45, guard)
  if (a) {
    const hit = a.combo % 2 === i,
      hook = a.combo >= 2
    const force = a.drive,
      wind = a.coil
    if (hit) {
      x += s * (hook ? 0.096 : 0.024) * wind
      y += wind * (a.combo === 3 ? -0.119 : hook ? -0.066 : -0.021)
      z += wind * (a.combo === 3 ? 0.093 : 0.047)
      x = mix(
        x,
        hook
          ? s * (0.23 * (1 - smooth(a.arc)) - (a.contact ? 0.03 : 0.115) * smooth(a.retract * 4))
          : 0.009 * s,
        force,
      )
      y = mix(y, -0.038, force)
      z = mix(
        z,
        (hook ? -0.601 : -0.666) + (a.contact ? 0.054 : -0.028) * Math.sin(Math.PI * clamp(a.retract * 3)),
        force,
      )
      // Rotate the back of the glove upwards and lead with the first two knuckles.
      pitch = mix(pitch, -0.1, force)
      yaw = mix(yaw, s * (hook ? 0.92 : 0.34), force)
      roll = mix(roll, s * (hook ? 1.11 : 1.52), force)
    } else {
      y += 0.086 * (wind + force)
      roll -= s * 0.29 * force
      x -= s * 0.049 * (wind + force)
      z += force * 0.04
    }
  }
  if (wrap) {
    x = mix(x, s * 0.028, wrap)
    y = mix(y, s < 0 ? -0.115 : -0.078, wrap)
    z = mix(z, s < 0 ? -0.385 : -0.444, wrap)
    roll += s * 1.19 * wrap
  }
  arm.hand.position.set(x, y, z)
  arm.hand.rotation.set(pitch, yaw, roll, 'YXZ')
  const open = clamp(run * 0.45 + air * 0.47 + reach + drop * 0.46)
  for (let j = 0; j < 4; j++) {
    arm.digits[j].rotation.y = s * (open * (1.15 + 0.08 * j) - 0.08 - idle * 0.05)
    arm.digits[j].children[0].rotation.y = s * (0.84 + j * 0.043) * (1 - open)
    arm.digits[j].rotation.x = open * (1.5 - j) * 0.093
  }
  arm.thumb.rotation.z = s * 0.34 * (1 - open)
  arm.thumb.rotation.y = -s * 0.47 * (1 - open)
}
