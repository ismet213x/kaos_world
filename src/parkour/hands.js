import { timberTop } from './hang.js'
import { Vector3, Quaternion, Matrix4 } from 'three'
import { clamp, mix, smooth } from '../core/config.js'
const axis = new Vector3(),
  normal = new Vector3(),
  down = new Vector3(0, -1, 0)
const inverse = new Quaternion(),
  matrix = new Matrix4(),
  point = new Vector3()
function pin(h, s, t, out) {
  const b = h.bar
  // During the supporting half-step each palm stays planted on the timber.
  const phase = (h.step + (s < 0 ? Math.PI : 0)) % (Math.PI * 2)
  const theta = phase < 0 ? phase + 2 * Math.PI : phase
  const stride = theta < Math.PI ? smooth(theta / Math.PI) * 2 * Math.PI : 2 * Math.PI
  const drift = (stride - theta - Math.PI * 0.5) / 8.5
  const offset = clamp(
    h.offset + h.side * s * 0.289 + drift * h.shimmy,
    -b.width * 0.5 + 0.085,
    b.width * 0.5 - 0.085,
  )
  const lift = Math.max(0, Math.sin(h.step) * s) * h.shimmy
  const tremor = h.age > 16 ? Math.min(1, (h.age - 16) * 0.4) : 0
  // The ledge morph's finger pads are 33 mm above the local palm origin.
  const lip = b.board ? (b.lip ?? 0.04) + 0.008 : 0.055
  const y = b.board ? timberTop(b, offset) - 0.033 : b.y + 0.068 + (b.deflection || 0)
  out.set(
    b.x + b.ax * offset + b.nx * h.side * lip,
    y + lift * 0.083 + 0.002 * Math.sin(t * 43 + s) * tremor,
    b.z + b.az * offset + b.nz * h.side * lip,
  )
  return lift
}
// Project fixed world grips into the weapon camera. No mouse smoothing or per-frame allocations.
export function hangPose(a, p, c, camera, view) {
  const s = a.s,
    h = p.hang || p.mantle?.bar
  const hand = a.hand
  let open = 1
  if (!h) {
    const f = smooth((p.leap.time - (s < 0 ? 0.027 : 0)) / 0.26)
    hand.position.set(
      s * (0.21 + f * 0.123),
      -0.25 + 0.19 * f - 0.105 * Math.sin(Math.PI * smooth(p.leap.time / 0.15)),
      -0.43 - 0.132 * f,
    )
    hand.rotation.set(-0.62 + f * 0.81, s * -0.45, s * 1.16)
  } else {
    const b = h.bar,
      coil = clamp((h.action?.time || 0) / 0.098)
    open = pin(h, s, c.time, hand.position)
    if (h.previous) {
      const f = smooth((h.time - (s > 0 ? 0.042 : 0.107)) / 0.254)
      pin(h.previous, s, c.time, point)
      hand.position.lerp(point, 1 - f)
      open = Math.sin(f * Math.PI)
      hand.position.addScaledVector(normal.set(b.nx, 0, b.nz), 0.12 * open)
    }
    if (p.mantle && !p.mantle.dest.timber) {
      const f = p.mantle.t / p.mantle.time
      const dest = p.mantle.dest
      const u = smooth((f - (s > 0 ? 0.018 : 0.093)) / 0.29)
      point.set(
        dest.x + b.nx * 0.43 + b.ax * s * 0.27,
        dest.y + 0.011,
        dest.z + b.nz * 0.43 + b.az * s * 0.27,
      )
      hand.position.lerp(point, u)
      open = u
    }
    inverse.copy(camera.quaternion).invert()
    hand.position.sub(camera.position).applyQuaternion(inverse)
    const scale = Math.tan((view.fov * Math.PI) / 360) / Math.tan((camera.fov * Math.PI) / 360)
    hand.position.x *= scale
    hand.position.y *= scale
    const f = h.previous ? 1 : smooth(h.time / 0.19)
    hand.position.y -= 0.48 * (1 - f)
    hand.position.z = mix(-0.27, hand.position.z, f)
    if (hand.position.z > -0.105 || hand.position.y < -0.85 || Math.abs(hand.position.x) > 1.1)
      a.hand.visible = a.fore.visible = false
    normal.set(b.nx, 0, b.nz).multiplyScalar(h.side * s)
    axis.set(b.ax, 0, b.az).multiplyScalar(-s * h.side)
    hand.quaternion.setFromRotationMatrix(matrix.makeBasis(normal, axis, down)).premultiply(inverse)
    if (b.rise) hand.rotateX(Math.atan(b.rise) * s)
    hand.rotateY(s * (open * 0.38 + coil * 0.14))
    open = Math.max(open, 1 - f)
  }
  a.ledgeGrip = h?.bar.board ? 1 - open : 0
  for (const d of a.digits) {
    d.rotation.y = s * (0.45 - 0.9 * open)
    d.children[0].rotation.y = s * (0.68 - 0.65 * open)
  }
  a.thumb.rotation.z = -s * 0.47
}
