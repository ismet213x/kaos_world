import * as T from 'three'
import { clamp, smooth } from '../core/config.js'

// The open edge of Kor's hand is the first ring of the forearm. Build the
// remaining cross sections in hand space so turning the wrist never opens a seam.
const origin = new T.Vector3(0.034, -0.01, 0.087)
const rows = 20
const back = new T.Vector3(0, 0, 1)
const axis = new T.Vector3(),
  point = new T.Vector3(),
  direction = new T.Vector3()
const turn = new T.Quaternion(),
  inverse = new T.Quaternion()
const basis = new T.Matrix4()

export function makeWrist(arm, mat) {
  const attrs = arm.kor.geometry.attributes
  const edge = []
  for (let j = 0; j < attrs.position.count; j++) {
    point.fromBufferAttribute(attrs.position, j)
    if (point.z < 0.079) continue
    const a = Math.atan2((point.y - origin.y) / 0.03, (point.x - origin.x) / 0.025)
    edge.push({ j, a, cos: Math.cos(a), sin: Math.sin(a) })
  }
  edge.sort((a, b) => a.a - b.a)
  const count = edge.length,
    total = (rows + 1) * count
  const g = new T.BufferGeometry()
  const pos = new T.BufferAttribute(new Float32Array(total * 3), 3).setUsage(T.DynamicDrawUsage)
  const normal = new T.BufferAttribute(new Float32Array(total * 3), 3).setUsage(T.DynamicDrawUsage)
  const uv = [],
    colors = [],
    tri = [],
    bulge = []
  for (let i = 0; i <= rows; i++) {
    const t = i / rows
    for (let k = 0; k < count; k++) {
      const { j, a, cos, sin } = edge[k],
        n = i * count + k
      const side = ((k + 1) % count) + i * count
      if (i < rows) tri.push(n, side, n + count, side, side + count, n + count)
      const ridge = Math.pow(
        Math.max(0, Math.cos(a * 6 + 0.88 * Math.sin(5 * t + a) + 0.3 * Math.sin(12 * t))),
        14,
      )
      const fork = Math.pow(Math.max(0, Math.cos(a * 9 - 5 * t + Math.sin(t * 10))), 16)
      const vein = (ridge + 0.55 * fork) * Math.sin(Math.PI * t)
      bulge.push(vein)
      colors.push(1 - vein * 0.28, 1 - vein * 0.38, 1 - vein * 0.24)
      uv.push(attrs.uv.getX(j) + 0.05 * t * sin, attrs.uv.getY(j) + t * 0.71 + 0.04 * cos * t)
      if (!i) {
        pos.copyAt(n, attrs.position, j)
        normal.copyAt(n, attrs.normal, j)
      }
    }
  }
  g.setIndex(tri)
  g.setAttribute('position', pos)
  g.setAttribute('normal', normal)
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  const bridge = new T.Mesh(g, mat)
  bridge.frustumCulled = false
  arm.kor.add(bridge)
  arm.bridge = { edge, count, bulge, pos, normal }
}

// Preserve pronation. Correct only the bend between the forearm and the
// metacarpals. The movement is pivoted about the grip, never the camera.
// Work in grip space, not world Euler angles. The anchor is the channel
// between the curled fingertips and palm. Its centre cannot move under roll.
const anchorPoint = new T.Vector3(),
  elbow = new T.Vector3(),
  channel = new T.Vector3(),
  guide = new T.Vector3()

// Keep a weapon shaft out of the forearm. When the shaft lines up with the
// shoulder ray, the elbow must drop and flare instead of rolling the palm
// through 180 degrees around the handle.
function brace(arm, base, h) {
  const pivot = anchorPoint.copy(h.position).applyQuaternion(h.parent.quaternion).add(h.parent.position)
  const shaft = axis.set(0, 1, 0).applyQuaternion(h.parent.quaternion)
  direction.subVectors(base, pivot)
  const length = clamp(direction.length(), 0.454, 0.735)
  const parallel = direction.dot(shaft)
  // Cross the shaft with a vertical guide. The pole stays below the hand
  // even as the stroke passes through the shoulder's projected position.
  guide.set(-shaft.z, 0, shaft.x).normalize()
  const side = clamp(direction.dot(guide) / length, -0.58, 0.58)
  direction.crossVectors(shaft, guide)
  // As the haft rises, bring the elbows back beside the shoulders.
  // Rotate around the shaft without crossing the hand or rolling the wrist.
  const high = smooth((pivot.y + 0.2) / 0.44) * smooth((shaft.y - 0.34) / 0.5)
  const flare = Math.atan(arm.s * 0.57 + side * 0.5) + arm.s * high * 1.03
  direction.multiplyScalar(Math.cos(flare)).addScaledVector(guide, Math.sin(flare))
  direction.normalize().addScaledVector(shaft, clamp(parallel / length, -0.264, 0.264))
  base.copy(pivot).addScaledVector(direction.normalize(), length)
}

export function seatGrip(arm, base, air, melee, braced = false) {
  const h = arm.hand
  if (braced) brace(arm, base, h)
  elbow.copy(base)
  h.parent.worldToLocal(elbow)
  if (braced) channel.set(0.009 * arm.s, 0, -0.0245)
  else channel.set(0.012 * arm.s, 0, -0.018)
  channel.multiplyScalar(h.scale.x)
  anchorPoint.copy(h.position)
  if (!melee) anchorPoint.add(point.copy(channel).applyQuaternion(h.quaternion))
  // Keep the handle through the grip. First swivel about it, then solve wrist flex.
  if (melee) {
    direction.copy(anchorPoint).sub(elbow)
    const yaw = Math.atan2(-direction.x, -direction.z)
    h.rotation.set(0, yaw, 0, 'YXZ')
  }
  for (let i = 0; i < 3; i++) {
    h.position.copy(anchorPoint).sub(point.copy(channel).applyQuaternion(h.quaternion))
    alignFist(arm, elbow, air)
  }
  h.position.copy(anchorPoint).sub(point.copy(channel).applyQuaternion(h.quaternion))
}
export function alignFist(arm, base, air) {
  const h = arm.hand
  const allowance = 0.285 - 0.13 * air
  for (let i = 0; i < 3; i++) {
    direction.copy(arm.wrist.position).multiplyScalar(h.scale.x).applyQuaternion(h.quaternion)
    direction.add(h.position).sub(base).normalize()
    axis.set(0, 0, -1).applyQuaternion(h.quaternion)
    const bend = Math.acos(clamp(axis.dot(direction), -1, 1))
    if (bend <= allowance) break
    turn.setFromUnitVectors(axis, direction)
    turn.slerp(identity, allowance / bend)
    h.quaternion.premultiply(turn)
  }
}
const identity = new T.Quaternion()
export function connectWrist(arm, forward, length, weight) {
  if (!arm.bridge || !arm.hand.visible) return
  const { edge, bulge, pos, normal, count } = arm.bridge
  arm.hand.getWorldQuaternion(inverse).invert()
  direction.copy(forward).negate().applyQuaternion(inverse)
  direction.x *= arm.s
  const len = Math.max(0.115, (0.48 * length) / arm.hand.scale.x)
  const joint = arm.kor.geometry.attributes.position
  // Follow the tangent of the centreline from palm to cuff. This also keeps
  // a fixed grip smooth when the supporting elbow swings under a long gun.
  for (let i = 1; i <= rows; i++) {
    const t = i / rows
    const bend = 1 - (1 - t) ** 2 * (1 - 4 * t)
    axis.copy(back).lerp(direction, bend).normalize()
    turn.setFromUnitVectors(back, axis)
    const m = basis.makeRotationFromQuaternion(turn).elements
    const curve = len * t * (1 - t) ** 3
    const cx = origin.x + (len * t - curve) * direction.x
    const cy = origin.y + (len * t - curve) * direction.y
    const cz = origin.z + (len * t - curve) * direction.z + curve
    const blend = smooth(t / 0.19)
    const flare = smooth(t * 0.94),
      ridge = Math.sin(Math.PI * t)
    for (let k = 0; k < count; k++) {
      const n = i * count + k,
        { j, cos, sin } = edge[k]
      const rise = bulge[n] * (0.00065 + 0.00265 * weight)
      const width = 0.024 + 0.031 * flare + rise
      const depth = 0.03 + 0.02 * flare + rise
      const x = (joint.getX(j) - origin.x) * (1 - blend) + cos * width * blend
      const y = (joint.getY(j) - origin.y) * (1 - blend) + sin * depth * blend
      const z = (joint.getZ(j) - origin.z) * (1 - blend)
      pos.setXYZ(
        n,
        cx + m[0] * x + m[4] * y + m[8] * z,
        cy + m[1] * x + m[5] * y + m[9] * z,
        cz + m[2] * x + m[6] * y + m[10] * z,
      )
      point
        .set(cos * depth, sin * width, (-0.045 * ridge * 0.03) / len)
        .normalize()
        .applyQuaternion(turn)
      // Side lighting on the two flanks gives the raised veins readable depth.
      const before = i * count + ((k + count - 1) % count),
        after = i * count + ((k + 1) % count)
      const slope = (bulge[after] - bulge[before]) * (0.037 + 0.29 * weight)
      axis.set(sin, -cos, 0).applyQuaternion(turn)
      point.addScaledVector(axis, slope).normalize()
      if (i < 4)
        point
          .lerp(axis.fromBufferAttribute(arm.kor.geometry.attributes.normal, j), 1 - smooth(i / 4))
          .normalize()
      normal.setXYZ(n, point.x, point.y, point.z)
    }
  }
  pos.needsUpdate = normal.needsUpdate = true
}
