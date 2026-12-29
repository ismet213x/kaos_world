import { clamp, smooth, mix } from '../core/config.js'
const { sin, cos } = Math
const windowAt = (t, a, b, c, d) => smooth((t - a) / (b - a)) * (1 - smooth((t - c) / (d - c)))

// The scan is already hunched. Drive the spine through the pelvis instead
// of folding the head down twice. The longer claw trails on the right.
export function bloodMotion(a, b, m, t, breath, cycle, sway) {
  const charge = m.sprint
  const turn = m.bank * charge
  const time = a.roar ? 2.59 - a.roar : 0
  const brace = windowAt(time, 0, 0.28, 0.32, 0.63)
  const bellow = windowAt(time, 0.25, 0.5, 1.91, 2.4)
  const catchBreath = windowAt(time, 1.9, 2.26, 2.3, 2.59)
  const shake = bellow * (sin(t * 34) * 0.017 + sin(t * 51) * 0.009)
  const weight = m.gait * cos(2 * a.phase - 0.37)
  const drive = 0.12 * charge - 0.24 * bellow + 0.16 * brace + 0.17 * catchBreath
  b.pelvis.position.x += cycle * 0.024
  b.pelvis.position.y -= 0.023 + 0.033 * charge + 0.068 * brace + 0.041 * catchBreath - 0.036 * bellow
  b.pelvis.position.z -= 0.069 * bellow + 0.043 * brace
  b.pelvis.rotation.z += cycle * 0.046
  b.lowerSpine.rotation.x = 0.133 + 0.7 * drive + 0.034 * weight
  b.lowerSpine.rotation.z -= turn * 0.74
  b.chest.rotation.x = 0.086 + 0.65 * drive + 0.036 * breath + shake
  b.chest.rotation.y += sway * 0.066
  b.chest.rotation.z -= 0.079 * cycle + 0.03
  b.neck.rotation.x = -0.12 - 0.83 * drive - 0.28 * bellow + 0.05 * m.lag
  b.head.rotation.x = 0.031 + 0.56 * m.look - 0.19 * bellow + 0.12 * brace + shake
  b.head.rotation.y += 0.13 * bellow * sin(time * 7)
  b.jaw.rotation.x = -0.25 + 0.046 * breath + 0.124 * charge + 0.49 * bellow - 0.1 * brace + shake * 2
  for (const l of a.rig.sides) {
    const s = l.s
    const pump = s * (0.78 * m.lag + 0.22 * sway)
    l.shoulder.position.y += 0.013 * breath + 0.028 * brace - 0.022 * bellow
    l.shoulder.rotation.y = s * (0.09 + 0.048 * pump)
    l.upper.rotation.set(
      -0.18 - 0.036 * s - 0.49 * charge + pump * (0.33 + 0.44 * charge) - 0.38 * brace + 0.34 * bellow,
      s * (0.09 - 0.18 * charge),
      s * (0.32 + 0.06 * charge + 0.34 * bellow + 0.06 * cycle),
      'YXZ',
    )
    l.fore.rotation.set(-0.64 - 0.13 * s - 0.36 * charge + 0.184 * pump - 0.41 * brace, -s * 0.125, -s * 0.14)
    l.hand.rotation.set(0.23 + 0.164 * sin(t * 2 + s) + 0.17 * pump, 0.09 * s, -s * (0.09 + 0.18 * bellow))
  }
}

// Strike clock is relative to the gameplay contact frame. Lead with the
// pelvis, whip the shoulders through centre, let the claws follow on recovery.
export function bloodStrike(a, b, action, t) {
  const slam = action.name === 'smash',
    side = action.arm === 'leftArm' ? 1 : -1
  const power = smooth(1 + t / action.wind) * (1 - smooth((t - 0.14) / 0.49))
  const coil = smooth(clamp(1 + t / action.wind) * 1.55) * (1 - smooth((t + 0.18) / 0.19))
  const strike = smooth((t + 0.17) / 0.207) * (1 - smooth((t - 0.105) / 0.535))
  const drag = smooth((t + 0.108) / 0.209) * (1 - smooth((t - 0.13) / 0.51))
  const twist = side * (0.78 * coil - 0.62 * drag)
  b.pelvis.position.y -= 0.095 * coil + 0.073 * strike
  b.pelvis.position.z += 0.155 * strike - 0.052 * coil
  b.pelvis.rotation.y += slam ? 0 : twist * 0.39
  b.lowerSpine.rotation.x += slam ? -0.51 * coil + 0.69 * strike : 0.12 * coil + 0.174 * strike
  b.chest.rotation.y += slam ? 0 : twist
  b.chest.rotation.z += slam ? 0.069 * power : side * (0.18 * coil - 0.12 * strike)
  b.neck.rotation.y -= slam ? 0 : twist * 0.61
  b.head.rotation.x += 0.22 * strike - 0.18 * coil
  b.jaw.rotation.x += 0.39 * power
  for (const l of a.rig.sides) {
    const s = l.s
    if (slam) {
      l.upper.rotation.x = mix(
        l.upper.rotation.x,
        -2.62 + 2.03 * smooth((t + 0.14) / 0.234),
        power + coil * (1 - power),
      )
      l.upper.rotation.z = s * (0.27 + 0.15 * coil - 0.26 * strike)
      l.upper.rotation.y -= s * 0.23 * strike
      l.fore.rotation.x = mix(l.fore.rotation.x, -1.15 + 0.42 * strike, power + coil * (1 - power))
    } else if (s === side) {
      l.upper.rotation.x += 0.52 * coil - 1.59 * strike
      l.upper.rotation.y += s * (0.66 * coil - 0.71 * drag)
      l.upper.rotation.z += s * (0.43 * coil + 0.089 * strike)
      l.fore.rotation.x -= 0.64 * coil + 0.13 * strike
    } else {
      l.upper.rotation.x += -0.76 * coil + 0.38 * strike
      l.fore.rotation.x -= 0.42 * coil
    }
    l.hand.rotation.x += 0.38 * coil - 0.38 * drag
  }
}
