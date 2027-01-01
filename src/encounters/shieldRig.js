import * as T from 'three'
import { clamp, smooth } from '../core/config.js'
import { sprite } from './cast.js'
import { decal } from '../world/rooms.js'

const ramp = (x, a, b) => smooth((x - a) / (b - a))
const height = 3.08
// Trace connected surfaces below the armpits. UV seams have duplicated
// vertices, so join coincident points before classifying each island.
function armIslands(geo) {
  const p = geo.attributes.position,
    index = geo.index.array,
    seam = new Map()
  const parent = new Int32Array(p.count).fill(-1),
    extent = new Float32Array(p.count)
  function find(i) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]]
      i = parent[i]
    }
    return i
  }
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) > 0.65 * height || Math.abs(p.getX(i)) < 0.1 * height) continue
    const key = p.getX(i) + ',' + p.getY(i) + ',' + p.getZ(i)
    parent[i] = seam.get(key) ?? i
    seam.set(key, i)
  }
  for (let i = 0; i < index.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = index[i + j],
        b = index[i + ((j + 1) % 3)]
      if (parent[a] >= 0 && parent[b] >= 0) parent[find(a)] = find(b)
    }
  }
  for (let i = 0; i < p.count; i++)
    if (parent[i] >= 0) {
      const k = find(i)
      extent[k] = Math.max(extent[k], Math.abs(p.getX(i)) / height)
    }
  const arm = new Uint8Array(p.count)
  for (let i = 0; i < p.count; i++) if (parent[i] >= 0 && extent[find(i)] > 0.351) arm[i] = 1
  return arm
}
// Kemik_kalkan is one unrigged +Z-facing Tripo scan. Its pelvis sits left of
// the bounding-box centre because the integrated shield occupies the right third.
export function shieldRig(source) {
  const root = new T.Group()
  const scan = source.getObjectByProperty('isMesh', true)
  source.updateMatrixWorld(true)
  const geo = scan.geometry.clone().applyMatrix4(scan.matrixWorld)
  geo.computeBoundingBox()
  const bounds = geo.boundingBox,
    size = bounds.getSize(new T.Vector3()),
    center = bounds.getCenter(new T.Vector3())
  geo
    .translate(-center.x + size.x * 0.084, -bounds.min.y, -center.z)
    .scale(height / size.y, height / size.y, height / size.y)
  const mat = scan.material.clone()
  mat.metalness = 0.12
  mat.roughness = 0.78
  const model = new T.SkinnedMesh(geo, mat)
  model.castShadow = model.receiveShadow = true
  const joints = []
  function bone(name, x, y, z, parent) {
    const o = new T.Bone()
    o.name = name
    o.position.set(x * height, y * height, z * height)
    if (parent) {
      o.position.sub(parent.getWorldPosition(new T.Vector3()))
      parent.add(o)
    } else model.add(o)
    joints.push(o)
    return o
  }
  const hips = bone('Hips', 0, 0.48, 0)
  const chest = bone('Chest', 0, 0.535, 0, hips)
  const neck = bone('Head', 0, 0.838, 0.013, chest)
  const arm = bone('Throw', -0.167, 0.799, -0.025, chest)
  const shield = bone('ShieldArm', 0.157, 0.794, 0.014, chest)
  const legs = [-1, 1].map((s) => {
    const thigh = bone('Hip' + s, s * 0.11, 0.47, -s * 0.047, hips)
    const shin = bone('Knee' + s, s * 0.196, 0.23, -s * 0.104, thigh)
    return { s, thigh, shin }
  })
  const pos = geo.attributes.position,
    indices = new Uint16Array(pos.count * 4),
    weights = new Float32Array(pos.count * 4)
  const islands = armIslands(geo)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) / height,
      y = pos.getY(i) / height,
      z = pos.getZ(i) / height
    const k = i * 4
    // The disc is oblique: in projection its lower rim overlaps the boot.
    // Weight the entire rim on its own plane, including the bottom spikes.
    const guard =
      y <= 0.65 ? (x > 0 ? islands[i] : 0) : Math.max(ramp(x + 0.47 * z, 0.232, 0.306), ramp(x, 0.149, 0.237))
    const fist = y <= 0.65 ? (x < 0 ? islands[i] : 0) : ramp(-x, 0.142, 0.228)
    const upper = ramp(y, 0.462, 0.654)
    const head = ramp(y, 0.82, 0.904) * (1 - ramp(Math.abs(x), 0.06, 0.145))
    const leg = (1 - ramp(y, 0.29, 0.5)) * ramp(Math.abs(x), 0.022, 0.109)
    if (guard || fist) {
      const w = Math.max(guard, fist)
      indices[k] = guard ? 4 : 3
      weights[k] = w
      indices[k + 1] = 1
      weights[k + 1] = (1 - w) * upper
      weights[k + 2] = (1 - w) * (1 - upper)
    } else if (leg) {
      const n = x < 0 ? 5 : 7,
        knee = 1 - ramp(y, 0.185, 0.284)
      indices[k] = n
      indices[k + 1] = n + 1
      weights[k] = leg * (1 - knee)
      weights[k + 1] = leg * knee
      weights[k + 2] = 1 - leg
    } else {
      indices[k] = 2
      indices[k + 1] = 1
      weights[k] = head
      weights[k + 1] = (1 - head) * upper
      weights[k + 2] = (1 - head) * (1 - upper)
    }
  }
  geo.setAttribute('skinIndex', new T.Uint16BufferAttribute(indices, 4))
  geo.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4))
  model.bind(new T.Skeleton(joints))
  model.boundingSphere = new T.Sphere(new T.Vector3(0, 1.45, 0), 3.4)
  const weak = new T.Mesh(
    new T.IcosahedronGeometry(0.228, 2),
    new T.MeshBasicMaterial({ color: 0xff4914, toneMapped: false }),
  )
  weak.position.set(0, 0.55, -0.484)
  weak.scale.z = 0.57
  const glow = sprite(0xff3905, 1.15, 1.15, 0.97)
  glow.position.z = -0.21
  weak.add(glow)
  chest.add(weak)
  const shade = new T.Mesh(new T.PlaneGeometry(3.4, 2.22), decal('contact'))
  shade.rotation.x = -Math.PI / 2
  shade.position.y = 0.013
  root.add(model, shade)
  const hand = new T.Group()
  hand.position.set(-0.57, -0.991, 0.14)
  arm.add(hand)
  // Maintain sole contact after posing, using a small set of actual boot vertices.
  const soles = []
  for (let i = 0; i < pos.count; i++) if (pos.getY(i) < 0.065) soles.push(i)
  const v = new T.Vector3()
  function pose(b) {
    const t = b.time,
      f = b.t
    const wind = b.phase === 'raise' ? ramp(f, 0, 0.78) : b.phase === 'slam' ? 1 - ramp(f, 0, 0.164) : 0
    const down = b.phase === 'slam' ? ramp(f, 0, 0.164) : b.phase === 'recover' ? 1 - ramp(f, 1.55, 2.5) : 0
    const lift = b.phase === 'aim' ? ramp(f, 0, 0.82) : b.phase === 'throw' ? 1 - ramp(f, 0, 0.2) : 0
    const follow = b.phase === 'throw' ? ramp(f, 0, 0.2) * (1 - ramp(f, 0.2, 0.83)) : 0
    const fall = b.dead ? ramp(f, 0.13, 1.32) : 0
    const stagger = b.stagger / 0.54
    const stride = Math.sin(b.step) * b.walk
    const breath = Math.sin(t * 2.5)
    hips.position.y = 0.48 * height - 0.15 * down - 0.07 * stagger - 0.93 * fall
    hips.rotation.set(0.04 * down + fall * 0.53, 0, 0.037 * stride + 0.63 * fall)
    chest.rotation.set(
      0.025 * breath - 0.27 * wind + 0.39 * down - 0.16 * lift + 0.3 * follow - 0.21 * stagger + 0.68 * fall,
      -0.092 * stride + 0.26 * wind - 0.13 * down - 0.36 * lift + 0.28 * follow,
      0.084 * stagger - 0.13 * wind + 0.15 * down,
    )
    neck.rotation.set(0.035 * breath + 0.14 * wind - 0.23 * down + 0.19 * fall, 0.1 * stride, 0.11 * stagger)
    shield.rotation.set(
      -0.074 * stride - 0.58 * wind + 0.04 * down,
      -0.23 + 0.15 * wind,
      0.029 * breath + 0.28 * wind - 0.19 * down,
    )
    arm.rotation.set(
      0.18 * stride - 2.3 * lift - 1.11 * follow - 0.38 * wind,
      -0.18 * lift,
      -0.07 - 0.14 * lift - 0.27 * down,
    )
    for (const { s, thigh, shin } of legs) {
      const swing = Math.max(0, Math.cos(b.step) * s) * b.walk
      thigh.rotation.x = -s * 0.32 * stride - 0.22 * swing - 0.36 * down - 0.59 * fall
      shin.rotation.x = 0.42 * swing + 0.62 * down + 1.1 * fall
    }
    model.position.y = 0
    model.rotation.x = 0.92 * fall
    model.updateMatrixWorld(true)
    if (!b.dead) {
      let bottom = Infinity
      for (const i of soles) bottom = Math.min(bottom, model.getVertexPosition(i, v).y)
      model.position.y = -bottom
    } else model.position.y = -0.39 * fall
    mat.emissive.setRGB(b.flash * 1.6, b.flash * 0.63, b.flash * 0.29)
    weak.material.color.set(b.flash > 0.05 ? 0xffed96 : 0xff3806)
    glow.scale.setScalar(1.27 + 0.14 * Math.sin(t * 5))
    root.updateMatrixWorld(true)
  }
  return { root, model, weak, hand, pose }
}
