import { mountLid } from './containerMesh.js'
import * as T from 'three'
import { materials, meshes } from '../core/assets.js'
import { clamp, smooth } from '../core/config.js'
import { emit } from '../core/state.js'
import { db } from './index.js'

const cube = new T.BoxGeometry()
const disc = new T.CylinderGeometry(0.5, 0.5, 1, 24)
const finish = (color, metalness = 0) => new T.MeshStandardMaterial({ color, metalness, roughness: 0.64 })
const iron = finish(0x565451, 0.42),
  brass = finish(0xc0904b, 0.55),
  dark = finish(0x342923)
const tin = finish(0x797b72, 0.36),
  paper = finish(0xb8aa88),
  glass = finish(0x5499a4)
const cloth = finish(0xd6cdb2),
  red = finish(0x9e392b),
  green = finish(0x53624a)
const zero = new T.Matrix4().makeScale(0, 0, 0)
const finishes = new Map()
function originalFinish(part) {
  const { mesh, i } = part
  if (!mesh.instanceColor) return mesh.material
  const color = new T.Color()
  mesh.getColorAt(i, color)
  const key = mesh.material.uuid + ':' + color.getHex()
  if (!finishes.has(key)) {
    const mat = mesh.material.clone()
    mat.color.multiply(color)
    finishes.set(key, mat)
  }
  return finishes.get(key)
}
const v = new T.Vector3(),
  size = new T.Vector3(),
  inv = new T.Quaternion()
const armAxis = new T.Vector3(),
  forward = new T.Vector3(0, 0, 1)
function piece(parent, mat, x, y, z, w, h, d, geometry = cube) {
  const mesh = new T.Mesh(geometry, mat)
  mesh.position.set(x, y, z)
  mesh.scale.set(w, h, d)
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}
function pivot(parent, x, y, z) {
  const g = new T.Group()
  parent.add(g)
  g.position.set(x, y, z)
  return g
}
// The detail renderer compacts visible instances every frame. Ordinary
// furniture instead has fixed matrix slots, restored on close or interruption.
function hideParts(parts, hide) {
  for (const { mesh, i, matrix } of parts) {
    if (mesh.userData.detailMatrices) {
      const hidden = (mesh.userData.hiddenStorage ??= new Set())
      if (hide) hidden.add(i * 16)
      else hidden.delete(i * 16)
    } else {
      mesh.setMatrixAt(i, hide ? zero : matrix)
      mesh.instanceMatrix.needsUpdate = true
    }
  }
}
function sample(id, model) {
  if (db[id].weapon != null) return model(id)
  const g = new T.Group()
  if (id === 'water' || id === 'alcohol' || id === 'food') {
    const food = id === 'food'
    piece(g, food ? tin : id === 'water' ? glass : green, 0, 0.08, 0, 0.11, 0.16, 0.11, disc)
    piece(g, paper, 0, 0.073, 0, 0.112, 0.076, 0.112, disc)
    piece(g, food ? iron : brass, 0, 0.17, 0, food ? 0.116 : 0.06, 0.025, food ? 0.116 : 0.06, disc)
  } else if (id === 'bandage' || id === 'strong' || id === 'cloth') {
    for (let i = 0; i < 3; i++)
      piece(g, cloth, 0, 0.019 + 0.037 * i, 0, 0.18, 0.036, 0.126).rotation.y = 0.06 * i
    if (id !== 'cloth') {
      piece(g, red, 0, 0.112, 0, 0.08, 0.004, 0.026)
      piece(g, red, 0, 0.113, 0, 0.026, 0.004, 0.08)
    }
  } else if (id === 'metal') {
    for (let i = 0; i < 4; i++)
      piece(g, i % 2 ? tin : iron, 0, 0.015 + 0.03 * i, 0, 0.24, 0.028, 0.075).rotation.y = 0.24 * i
  } else if (id === 'ammo' || id === 'shells') {
    piece(g, green, 0, 0.045, 0, 0.18, 0.09, 0.105)
    for (let i = -2; i <= 2; i++) piece(g, brass, i * 0.032, 0.104, 0, 0.024, 0.052, 0.024, disc)
  } else piece(g, paper, 0, 0.01, 0, 0.18, 0.02, 0.13)
  return g
}
export function kindOf(a) {
  if (!a.b || !(a.parts || a.b.parts)?.length) return
  if (a.containerType === 'bin') return 'bin'
  if (['drawer', 'dresser', 'nightstand'].includes(a.containerType)) return 'drawer'
  if (
    ['cabinet', 'closet', 'wardrobe', 'locker', 'filingCabinet', 'reinforcedLocker'].includes(a.containerType)
  )
    return 'cabinet'
  return 'chest'
}
export class Opening {
  constructor(a, p, scene, model) {
    this.a = a
    this.model = model
    this.kind = kindOf(a)
    const b = a.b,
      dx = p.x - b.x,
      dz = p.z - b.z
    const furniture = this.kind === 'cabinet' || this.kind === 'drawer'
    const sideways = Math.abs(dx) - b.w / 2 > Math.abs(dz) - b.d / 2
    const yaw =
      furniture && a.front != null ? a.front : sideways ? (Math.sign(dx) * Math.PI) / 2 : dz < 0 ? Math.PI : 0
    const side = Math.abs(Math.sin(yaw)) > 0.5
    const root = (this.root = new T.Group())
    root.rotation.y = yaw
    root.position.set(b.x, b.y + (b.lift || 0), b.z)
    this.w = side ? b.d : b.w
    this.d = side ? b.w : b.d
    this.h = b.top - root.position.y
    this.time = 0
    this.startPitch = p.pitch
    this.duration = this.kind === 'bin' ? 1.42 : this.kind === 'chest' ? 1.32 : 1.06
    this.handles = []

    const parts = a.parts || b.parts
    // Contact shadow and raised plinth may be in the same storage batch.
    this.source = this.kind === 'chest' ? parts.filter((p) => p.mesh.userData.detailMatrices) : parts
    if (this.kind === 'chest' && this.source.length) {
      // Use the transform that placed this exact prop, independent of the player's approach.
      this.source[0].matrix.decompose(root.position, root.quaternion, size)
      this.w = size.x
      this.h = size.y
      this.d = size.z
    }
    this.build()
    this.refresh()
    scene.add(root)
    if (this.kind !== 'bin') hideParts(this.fittings ? [parts[0]] : this.source, true)
    this.pose(0)
  }
  wardrobe() {
    const { root, w, h, d } = this
    for (const part of meshes.cabinet) {
      if (!part.hinge) {
        piece(root, part.material, 0, 0, 0, w, h, d, part.geometry)
        continue
      }
      const x = part.hinge.x * w,
        z = part.hinge.z * d
      this.wardrobeHinge = pivot(root, x, 0, z)
      piece(this.wardrobeHinge, part.material, -x, 0, -z, w, h, d, part.geometry)
      this.handles[1] = pivot(this.wardrobeHinge, -0.34 * w, h * 0.531, 0.03)
    }
    this.tray.position.set(w * 0.222, h * 0.713, d * 0.173)
    this.w = w * 0.34
  }
  // Keep the original panels, hardware and counter trim on their existing axes.
  cabinetFaces(parts, drawer) {
    const { root, w, h, d } = this
    const kitchen = this.a.containerType === 'cabinet' || this.a.containerType === 'closet'
    const count = kitchen ? Math.max(1, Math.round(w / 0.57)) : 1
    const selected = Math.floor(count / 2)
    const s = kitchen && selected % 2 === 0 ? -1 : 1
    const segment = w / count
    const center = (selected + 0.5 - count / 2) * segment
    const x = drawer ? 0 : center + (s * segment) / 2
    const moving = pivot(root, x, 0, d / 2)
    root.updateMatrixWorld(true)
    const local = root.matrixWorld.clone().invert()
    this.fittings = []
    for (let i = 1; i < parts.length; i++) {
      const part = parts[i]
      const move = drawer ? i === 5 || i === 6 : !kitchen || Math.floor((i - 1) / 2) === selected
      if (!move) continue
      const m = pivot(moving, 0, 0, 0)
      const matrix = local.clone().multiply(part.matrix)
      matrix.premultiply(new T.Matrix4().makeTranslation(-x, 0, -d / 2))
      matrix.decompose(m.position, m.quaternion, m.scale)
      this.fittings.push({ part, m })
      if (i === (drawer ? 6 : kitchen ? selected * 2 + 2 : parts.length - 1)) this.handles[1] = m
    }
    if (drawer) {
      this.door = moving
      piece(moving, dark, 0, h * 0.65, -d * 0.42, w - 0.085, 0.016, d * 0.84)
      this.tray.position.y = h * 0.65 + 0.009
    } else {
      this.doors = [{ hinge: moving, s, j: 0 }]
      this.tray.position.x = center
      this.w = segment
    }
  }
  build() {
    const { root: r, w, h, d, kind } = this,
      front = d / 2
    const wood = materials.wood || dark
    this.tray = pivot(r, 0, 0, 0)
    if (this.a.containerType === 'wardrobe' && meshes.cabinet?.some((part) => part.hinge))
      return this.wardrobe()
    const parts = this.a.parts?.sort((a, b) => a.order - b.order)
    const original =
      parts?.length > 1 && parts[0].mesh.instanceColor && (kind === 'cabinet' || kind === 'drawer')
    const panel = original ? originalFinish(parts[0]) : wood
    if (kind === 'bin') {
      const span = Math.min(d, w)
      this.tray.position.y = h - 0.1
      this.handles = [pivot(r, -span * 0.33, h, span * 0.33), pivot(r, 0, h, 0)]
      return
    }
    if (kind === 'chest') {
      if (this.source.length) mountLid(this, this.source, this.a.b.prop === 'box')
      else {
        this.handles = [-1, 1].map((s) => pivot(r, s * w * 0.22, h, d * 0.42))
        this.tray.position.y = h
      }
      return
    }
    const drawer = kind === 'drawer'
    const top = h
    piece(r, panel, 0, top / 2, -front + 0.019, w, top, 0.038)
    for (const s of [-1, 1]) piece(r, panel, s * (w / 2 - 0.022), top / 2, 0, 0.044, top, d)
    piece(r, panel, 0, 0.027, 0, w, 0.054, d)
    {
      const level = drawer ? h * 0.65 : Math.min(h * 0.43, 1.1)
      piece(r, panel, 0, h - 0.02, 0, w + 0.012, 0.04, d + 0.012)
      piece(r, panel, 0, level - 0.018, 0, w - 0.06, 0.036, d - 0.04)
      this.tray.position.set(0, level, d * 0.24)
      if (original) return this.cabinetFaces(parts, drawer)
      if (drawer) {
        piece(r, panel, 0, level * 0.5, front, w - 0.06, level, 0.035)
        this.door = pivot(r, 0, level, front)
        piece(this.door, panel, 0, h * 0.15, 0, w - 0.06, h * 0.29, 0.04)
        piece(this.door, dark, 0, 0.008, -d * 0.42, w - 0.085, 0.016, d * 0.84)
        this.handles[1] = pivot(this.door, 0, h * 0.16, 0.055)
        piece(this.handles[1], brass, 0, 0, 0, 0.16, 0.024, 0.039)
      } else {
        if (h > 1.5) piece(r, panel, 0, h * 0.76, 0, w - 0.06, 0.038, d - 0.04)
        const count = Math.max(1, Math.ceil(w / 0.66)),
          segment = w / count
        const pull = Math.min(1.23, h * 0.64)
        this.doors = []
        for (let j = 0; j < count; j++) {
          const s = j < count / 2 ? -1 : 1
          const hinge = pivot(r, -w / 2 + segment * (j + (s > 0 ? 1 : 0)), 0, front)
          piece(hinge, panel, (-s * segment) / 2, h / 2, 0, segment - 0.012, h - 0.06, 0.033)
          const handle = pivot(hinge, -s * (segment - 0.074), pull, 0.058)
          piece(handle, brass, 0, 0, 0, 0.026, 0.155, 0.03)
          for (const u of [-1, 1]) piece(handle, iron, 0, u * 0.062, -0.022, 0.024, 0.024, 0.05)
          if (j === Math.floor(count / 2)) this.handles[1] = handle
          this.doors.push({ hinge, s, j })
        }
        this.tray.position.x = (Math.floor(count / 2) + 0.5 - count / 2) * segment
        this.w = segment
      }
    }
  }
  refresh() {
    this.tray.clear()
    const items = this.a.items,
      width = this.w * 0.81
    const cols = Math.min(items.length, 2)
    items.forEach(({ id }, i) => {
      const m = sample(id, this.model)
      const bounds = new T.Box3().setFromObject(m)
      if (bounds.isEmpty()) return
      bounds.getSize(size)
      const k = Math.min(
        1,
        (width / cols - 0.015) / size.x,
        (this.d * 0.35) / size.z,
        (this.kind === 'chest' ? this.h * 0.55 : this.kind === 'drawer' ? this.h * 0.24 : 0.22) / size.y,
      )
      m.scale.setScalar(k)
      m.position.set(
        (((i % cols) + 0.5) / cols - 0.5) * width,
        -bounds.min.y * k,
        items.length > 2 ? (Math.floor(i / 2) - 0.5) * this.d * 0.36 : this.lid ? -this.d * 0.17 : 0,
      )
      this.tray.add(m)
    })
    this.label = items.map((i) => db[i.id].name + (i.quantity > 1 ? ' ×' + i.quantity : '')).join(' · ')
  }
  pose(t) {
    const lift = smooth((t - 0.37) / 0.43)
    if (this.wardrobeHinge) this.wardrobeHinge.rotation.y = 1.57 * lift
    this.t = t
    this.reach = smooth(t / 0.24) * (1 - smooth((t - (this.lid ? 0.55 : 0.69)) / 0.26))
    this.tray.visible = t > (this.kind === 'bin' ? 0.7 : 0.36)
    if (this.lid) {
      this.lid.rotation.x = -1.66 * lift
    }
    if (this.door) {
      this.door.position.z = this.d * (0.5 + 0.49 * lift)
      this.tray.position.z = this.d * (0.18 + 0.49 * lift)
    }
    if (this.doors)
      for (const { hinge, s, j } of this.doors)
        if (j === Math.floor(this.doors.length / 2)) hinge.rotation.y = s * 1.56 * lift
    if (this.fittings) {
      this.root.updateMatrixWorld(true)
      for (const { part, m } of this.fittings) {
        part.mesh.setMatrixAt(part.i, m.matrixWorld)
        part.mesh.instanceMatrix.needsUpdate = true
      }
    }
    if (this.kind === 'bin') {
      const dig = smooth((t - 0.2) / 0.15) * (1 - smooth((t - 0.63) / 0.14))
      this.handles[1].position.set(
        0.105 * Math.sin(t * 26) * dig,
        this.h + 0.065 - dig * (0.17 + 0.034 * Math.cos(t * 39)),
        0.08 * Math.cos(t * 21),
      )
    }
  }
  tick(dt) {
    if (this.t === 1) return true
    const before = this.t
    this.time += dt
    this.pose(clamp(this.time / this.duration))
    for (const at of this.kind === 'chest'
      ? [0.26, 0.31, 0.42]
      : this.kind === 'bin'
        ? [0.28, 0.48, 0.66]
        : [0.31, 0.43])
      if (before < at && this.t >= at) emit('sound', at === 0.42 || at === 0.43 ? 'creak' : 'search')
    return true
  }
  frame(camera) {
    const f = smooth(this.t / 0.23) * (1 - smooth((this.t - 0.68) / 0.32))
    if (!f) return
    const shelf = this.kind === 'cabinet' || this.kind === 'drawer'
    const y = shelf ? this.tray.position.y + 0.075 : this.h - 0.07
    const dip = clamp((camera.position.y - this.root.position.y - y - 0.23) * 0.66, 0, 0.56)
    camera.position.y -= f * dip
    v.set(0, y, shelf ? this.d * 0.38 : 0)
      .applyQuaternion(this.root.quaternion)
      .add(this.root.position)
    v.sub(camera.position)
    camera.rotation.x += f * clamp(Math.atan2(v.y, Math.hypot(v.x, v.z)) - this.startPitch, -0.39, 0.39)
  }
  hand(a, camera) {
    const s = a.s,
      handle = this.handles[s > 0 ? 1 : 0],
      h = a.hand
    const f = handle ? this.reach : 0
    a.ledgeGrip = 0
    h.position.set(s * 0.22, -0.45, -0.32)
    h.rotation.set(-0.3, -s * 0.18, s * 0.4, 'YXZ')
    if (!handle) return
    inv.copy(camera.quaternion).invert()
    handle.getWorldPosition(v).sub(camera.position).applyQuaternion(inv)
    const dip = this.kind === 'bin' && s > 0
    v.z += 0.019
    h.position.lerp(v, f)
    // Aim the wrist back along the forearm, including when a hinge rises
    // above the eyes. Roll about that axis to keep the knuckles uppermost.
    armAxis
      .set(s * 0.34, -0.411, -0.038)
      .sub(h.position)
      .normalize()
    inv.setFromUnitVectors(forward, armAxis)
    h.quaternion.slerp(inv, f)
    h.rotateZ(s * f * (this.kind === 'cabinet' ? 0.38 : 1.22))
    h.rotateY(-s * 0.27 * f)
    if (dip) h.rotateX(-0.35 * f)
    if (h.position.z > -0.07) a.hand.visible = a.fore.visible = false
    const close = smooth((this.t - 0.18) / 0.095) * (1 - smooth((this.t - 0.72) / 0.1))
    for (const digit of a.digits) digit.rotation.y = s * (0.92 - 0.89 * close)
  }
  dispose() {
    this.root.removeFromParent()
    if (this.kind !== 'bin') hideParts(this.source, false)
  }
}
