import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { V } from '../combat/queries.js'
import { sculpt, distantSkull, distantBody, distantLimb } from './sculpt.js'
import { material } from './surfaces.js'
// Rig joints remain independent. Visible pieces share geometry and dynamic instance buffers.
function tornProfile(points) {
  const g = new T.LatheGeometry(
    points.map(([x, y]) => new T.Vector2(x, y)),
    17,
  )
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getX(i), p.getZ(i))
    const r = 0.955 + Math.sin(5 * a) * 0.033 + Math.cos(3 * a) * 0.012
    p.setXYZ(i, p.getX(i) * r, p.getY(i) + Math.sin(7 * a) * 0.085, p.getZ(i) * r)
  }
  g.computeVertexNormals()
  return g
}
const geometry = {
  cuff: tornProfile([
    [0.43, -0.65],
    [0.5, -0.14],
    [0.48, 0.38],
    [0.415, 0.43],
    [0.39, -0.1],
  ]),
  muscleCut: tornProfile([
    [0, -0.5],
    [0.44, -0.35],
    [0.445, 0.15],
    [0.34, 0.32],
    [0.18, 0.17],
    [0, 0.2],
  ]),
  wet: new T.SphereGeometry(0.5, 9, 6),
  ball: new T.SphereGeometry(0.5, 10, 7),
  box: new T.BoxGeometry(),
  cloth: new RoundedBoxGeometry(1, 1, 1, 1, 0.19),
  tube: new T.CylinderGeometry(0.5, 0.415, 1, 9),
  pin: new T.CylinderGeometry(0.43, 0.5, 1, 8),
  eye: new T.SphereGeometry(0.5, 8, 6),
  ...sculpt,
  farLimb: distantLimb,
  farChest: distantBody,
  farHead: distantSkull,
  core: sculpt.glob,
  iris: new T.SphereGeometry(0.5, 12, 8),
  vapor: new T.PlaneGeometry(),
  acidSpot: new T.PlaneGeometry(),
  flash: new T.BoxGeometry(),
  spot: new T.PlaneGeometry(),
  shade: new T.CircleGeometry(0.5, 18),
}
const lod = {
  skull: 'farHead',
  chest: 'farChest',
  coat: 'farChest',
  waist: 'farChest',
  trouser: 'farLimb',
  shin: 'farLimb',
  forearm: 'farLimb',
  sleeve: 'farLimb',
  muscle: 'farLimb',
}
const proxy = new T.Mesh(geometry.ball, new T.MeshBasicMaterial({ side: T.DoubleSide }))
const size = new V()
const caster = new T.Raycaster(),
  hits = []
export function joint(parent, x = 0, y = 0, z = 0, name = '') {
  const node = new T.Group()
  node.name = name
  node.position.set(x, y, z)
  parent?.add(node)
  return node
}
export function part(parent, shape, color, x, y, z, w, h, d, zone) {
  const node = joint(parent, x, y, z)
  node.scale.set(w, h, d)
  node.shape = shape
  node.tint = new T.Color(color)
  node.zone = zone
  return node
}
// Exact support height of an oriented part, without a conservative world AABB.
export function bottom(o, nx = 0, nz = 0) {
  const m = o.matrixWorld.elements,
    p = geometry[o.shape].attributes.position.array
  let low = Infinity
  const x = m[1] + nx * m[0] + nz * m[2],
    y = m[5] + nx * m[4] + nz * m[6],
    z = m[9] + nx * m[8] + nz * m[10]
  for (let i = 0; i < p.length; i += 3) low = Math.min(low, x * p[i] + y * p[i + 1] + z * p[i + 2])
  return low + m[13]
}
export class CrowdRenderer {
  batches = {}
  list = []
  constructor(scene) {
    this.scene = scene
  }
  frustum = new T.Frustum()
  bounds = new T.Sphere()
  matrix = new T.Matrix4()
  begin(camera) {
    this.culling = !!camera?.isPerspectiveCamera
    if (this.culling) {
      camera.updateMatrixWorld()
      this.frustum.setFromProjectionMatrix(
        this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      )
    }
    for (const m of this.list) m.count = 0
  }
  warmup() {
    const group = joint()
    for (const k of [
      'shade',
      'flash',
      'sac',
      'box',
      'wet',
      'ball',
      'tube',
      'pin',
      'drop',
      'glob',
      'core',
      'vapor',
      'acidSpot',
      'spot',
      'cloth',
      'boot',
      'sleeve',
    ])
      part(group, k, 0xffffff, 0, 0, 0, 1, 1, 1)
    this.submit(group)
    this.begin()
  }
  submit(root, far = false, posed = false, radius = 0) {
    if (radius && this.culling) {
      this.bounds.center.copy(root.position)
      if (posed && radius > 1.34) this.bounds.center.y += 0.84
      this.bounds.radius = radius
      if (!this.frustum.intersectsSphere(this.bounds)) return
    }
    if (!posed) root.updateMatrixWorld(true)
    root.traverseVisible((o) => {
      if (o.contactOnly) return
      const k = (far && lod[o.shape]) || o.shape
      if (
        !k ||
        (far &&
          k !== 'sac' &&
          k !== 'neck' &&
          k !== 'mandible' &&
          k !== 'boot' &&
          Math.max(o.scale.x, o.scale.y, o.scale.z) < 0.155)
      )
        return
      if (!this.batches[k]) {
        const mat = material(k)
        const count = ['box', 'cloth', 'claw', 'tooth', 'pin', 'tube', 'ball', 'wet', 'drop'].includes(k)
          ? 2048
          : 512
        const m = (this.batches[k] = new T.InstancedMesh(geometry[k], mat, count))
        this.list.push(m)
        m.count = 0
        m.instanceMatrix.setUsage(T.DynamicDrawUsage)
        m.frustumCulled = false
        // Distant crowds retain their soft ground contact without redrawing
        // thousands of tiny facets into the local shadow map.
        m.castShadow = ['chest', 'waist', 'trouser', 'shin', 'skull', 'sleeve', 'forearm'].includes(k)
        m.receiveShadow = k !== 'spot' && k !== 'shade' && k !== 'vapor'
        this.scene.add(m)
      }
      const m = this.batches[k]
      if (m.count >= m.instanceMatrix.count) return
      m.setMatrixAt(m.count, o.matrixWorld)
      m.setColorAt(m.count++, o.tint)
    })
  }
  finish() {
    for (const mesh of this.list) {
      mesh.visible = mesh.count > 0
      if (!mesh.visible) continue
      for (const attr of [mesh.instanceMatrix, mesh.instanceColor]) {
        if (!attr) continue
        attr.clearUpdateRanges()
        attr.addUpdateRange(0, mesh.count * attr.itemSize)
        attr.needsUpdate = true
      }
    }
  }
}
// Raycast the actual transformed surfaces, including detached equipment being removed from the hierarchy.
export function hitRig(actor, origin, direction, limit, inflate = 0) {
  const rig = actor.rig
  rig.root.updateMatrixWorld(true)
  caster.set(origin, direction)
  caster.far = limit
  let best
  rig.root.traverseVisible((o) => {
    if (!o.zone) return
    proxy.geometry = geometry[o.shape]
    proxy.matrixWorld.copy(o.matrixWorld)
    if (inflate)
      proxy.matrixWorld.scale(
        size.set(1 + inflate / o.scale.x, 1 + inflate / o.scale.y, 1 + inflate / o.scale.z),
      )
    hits.length = 0
    proxy.raycast(caster, hits)
    for (const h of hits)
      if (h.distance < caster.far) {
        caster.far = h.distance
        best = { actor, zone: o.zone, point: h.point, distance: h.distance, node: o }
      }
  })
  return best
}
