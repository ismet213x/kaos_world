import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { mark } from './rooms.js'
import { state } from '../core/state.js'
import * as T from 'three'
import { materials, meshes } from '../core/assets.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { Space } from '../player/space.js'
import { containerAnchors, clamp, VIEW_DISTANCE, ULTRA_LOW_DISTANCE } from '../core/config.js'
const cube = new T.BoxGeometry(),
  stone = new T.DodecahedronGeometry(1, 0),
  tube = new T.CylinderGeometry(0.5, 0.5, 1, 10)
// All hinged leaves share a single pair of handles, including their raycast surface.
const latch = new T.MeshStandardMaterial({ color: 0x524d43, roughness: 0.58, metalness: 0.68 })
const handles = mergeGeometries(
  [-1, 1].flatMap((side) => [
    new T.CylinderGeometry(0.046, 0.046, 0.054, 12).rotateX(Math.PI / 2).translate(-0.096, 0, side * 0.073),
    new T.CylinderGeometry(0.013, 0.018, 0.145, 10).rotateZ(Math.PI / 2).translate(-0.158, 0, side * 0.099),
  ]),
)
const objects = {
  cushion: new RoundedBoxGeometry(1, 1, 1, 2, 0.12),
  cube,
  stone,
  tube,
  plane: new T.PlaneGeometry(),
}
const obj = new T.Object3D(),
  color = new T.Color()
export class Builder {
  space = new Space()
  hangBars = this.space.hangBars
  batches = new Map()
  levels = []
  fires = []
  looseSpots = []
  lamps = []
  windows = []
  activeBars = new Set()
  signs = new Map()
  range = 160
  constructor(scene) {
    this.scene = scene
  }
  instance(id, m, x, y, z, w, h, d, tint = 0xffffff, rot = 0, rx = 0, rz = 0) {
    if (
      m === 'model' &&
      [
        'ladder',
        'box',
        'bin',
        'log',
        'crate',
        'tyre',
        'chair',
        'cabinet',
        'lounge',
        'sofa',
        'sink',
        'tv',
      ].includes(id)
    )
      return this.modelInstance(id, x, y, z, w, h, d, rot)
    const size = this.range <= 26 ? 16 : this.range <= 45 ? 28 : this.range <= 100 ? 52 : 96
    const key = [id, m, Math.floor(x / size), Math.floor(z / size), this.range].join('/')
    if (!this.batches.has(key)) this.batches.set(key, { id, m, items: [], range: this.range })
    obj.position.set(x, y, z)
    obj.scale.set(w, h, d)
    obj.rotation.set(rx, rot, rz, 'YXZ')
    obj.updateMatrix()
    const entry = [obj.matrix.clone(), tint]
    if (this.storageParts) {
      entry.storage = this.storageParts
      entry.order = this.storageParts.next ?? 0
      this.storageParts.next = entry.order + 1
    }
    this.batches.get(key).items.push(entry)
    return entry
  }
  modelInstance(id, x, y, z, w, h, d, rot) {
    const range = this.range
    this.range = Math.min(
      range,
      id === 'ladder' ? 24 : id === 'log' ? 30 : ['chair', 'sofa', 'lounge', 'sink'].includes(id) ? 17 : 26,
    )
    this.instance(id, 'detail', x, y, z, w, h, d, 0xffffff, rot)
    this.range = range
  }
  box(m, x, y, z, w, h, d, tint = 0xffffff, solid = true, rot = 0) {
    this.instance('cube', m, x, y + h / 2, z, w, h, d, tint, rot)
    if (solid) return this.space.box(x, y, z, w, h, d, m, typeof solid === 'object' ? solid : {})
  }
  prop(id, x, y, z, w, h, d, solid = true, turn = false, pitch = 0) {
    const yaw = typeof turn === 'number' ? turn : turn ? Math.PI / 2 : 0
    const swap = Math.abs(Math.sin(yaw)) > 0.5
    // Tall route crates keep the existing parkour collider on a timber plinth.
    if (id === 'crate') mark(this, 'contact', x, y + 0.013, z, w * 1.55, d * 1.61)
    const lift = id === 'crate' && h > 0.91 ? h - 0.84 : 0
    if (lift) this.box('wood', x, y, z, w, lift, d, 0x76614b, false)
    const previous = this.storageParts
    if (!previous && solid && ['crate', 'bin', 'box', 'cabinet'].includes(id)) this.storageParts = []
    if (meshes[id])
      this.instance(id, 'model', x, y + lift, z, swap ? d : w, h - lift, swap ? w : d, 0xffffff, yaw, pitch)
    else this.box(id === 'crate' ? 'wood' : 'metal', x, y + lift, z, w, h - lift, d, 0xffffff, false)
    if (solid) this.space.box(x, y, z, w, h, d, id === 'crate' ? 'wood' : 'metal', { prop: id, parts: this.storageParts, lift })
    this.storageParts = previous
  }
  ramp(x, y, z, w, d, rise, axis = 'z', m = 'wood') {
    const len = axis === 'z' ? d : w,
      L = Math.hypot(len, rise),
      angle = Math.atan2(rise, len)
    this.instance(
      'cube',
      m,
      x,
      y + rise / 2 - 0.07,
      z,
      axis === 'x' ? L : w,
      0.14,
      axis === 'z' ? L : d,
      0xffffff,
      0,
      axis === 'z' ? -angle : 0,
      axis === 'x' ? angle : 0,
    )
    this.space.box(x, y + rise / 2 - 0.14, z, w, 0.14, d, m, { slope: rise, axis })
  }
  beam(a, b, r, m = 'metal', tint = 0xffffff) {
    const v = b.clone().sub(a),
      p = a.clone().lerp(b, 0.5),
      ang = new T.Euler().setFromQuaternion(
        new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), v.clone().normalize()),
        'YXZ',
      )
    this.instance('cube', m, p.x, p.y, p.z, r, v.length(), r, tint, ang.y, ang.x, ang.z)
  }
  sign(text, x, y, z, w, h, angle = 0, bg = '#143348', fg = '#ffedc2') {
    const key = text + bg + fg
    if (!this.signs.has(key)) {
      const c = document.createElement('canvas')
      c.width = 768
      c.height = Math.ceil((768 * h) / w)
      const g = c.getContext('2d')
      g.fillStyle = bg
      g.fillRect(0, 0, 768, c.height)
      g.fillStyle = g.strokeStyle = fg
      g.lineWidth = 5
      g.strokeRect(7, 7, 754, c.height - 14)
      g.font = 'bold ' + Math.floor(c.height * 0.82) + 'px "Barlow Condensed",Arial'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(text, 384, c.height * 0.5, 710)
      g.globalAlpha = 0.21
      g.fillStyle = '#2e1d10'
      for (let i = 0; i < 1500; i++)
        g.fillRect(Math.random() * 768, Math.random() * c.height, Math.random() * 7, Math.random() * 4)
      const map = new T.CanvasTexture(c)
      map.colorSpace = T.SRGBColorSpace
      this.signs.set(
        key,
        new T.MeshStandardMaterial({ map, roughness: 0.97, emissiveMap: map, emissive: 0x454545 }),
      )
    }
    const mesh = new T.Mesh(new T.BoxGeometry(w, h, 0.065), this.signs.get(key))
    mesh.position.set(x, y, z)
    mesh.rotation.y = angle
    this.scene.add(mesh)
    this.levels.push([mesh, x, z, 120])
    return mesh
  }
  door(x, y, z, w = 1.35, kind = 'wood', open = false, swing = 1) {
    const gate = kind === 'cell',
      locked = kind === 'lockedArmory'
    const pivot = new T.Group()
    pivot.position.set(x - w / 2, y, z)
    const add = (m, x, y, w, h, d, c) => {
      const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), materials[m].clone())
      if (m !== 'plain') {
        const { uv, position, normal } = mesh.geometry.attributes
        for (let j = 0; j < uv.count; j++) {
          const X = position.getX(j),
            Y = position.getY(j),
            Z = position.getZ(j)
          uv.setXY(j, (normal.getX(j) ? Z : X) / 2.7, (normal.getY(j) ? Z : Y) / 2.7)
        }
      }
      mesh.position.set(x, y, 0)
      mesh.material.color.set(c)
      mesh.castShadow = mesh.receiveShadow = true
      pivot.add(mesh)
    }
    if (gate) {
      for (let i = 0; i <= 8; i++) add('metal', (i * w) / 8, 1.15, 0.046, 2.3, 0.075, 0x706965)
      for (const h of [0.14, 1, 2.17]) add('metal', w / 2, h, w, 0.08, 0.09, 0x827564)
    } else add(locked ? 'metal' : 'wood', w / 2, 1.15, w, 2.3, 0.11, locked ? 0x655950 : 0xa38b74)
    const handle = new T.Mesh(handles, latch)
    handle.position.set(w, 1, 0)
    pivot.add(handle)
    this.scene.add(pivot)
    this.levels.push([pivot, x, z, 57])
    const door = {
      pivot,
      x,
      y,
      z,
      w,
      kind,
      locked,
      open,
      initialOpen: open,
      swing,
      t: open ? 1 : 0,
      body: { y, h: 2.3, top: y + 2.3, material: 'wood', door: true },
    }
    this.space.doors.push(door)
    this.pose(door, door.t)
  }
  pose(o, f) {
    o.t = f
    o.pivot.rotation.y = (o.swing * (f * f * (3 - 2 * f) * Math.PI)) / 2
    const x0 = o.x - o.w / 2,
      x1 = x0 + Math.cos(o.pivot.rotation.y) * o.w,
      z0 = o.z - Math.sin(o.pivot.rotation.y) * o.w
    Object.assign(o.body, {
      x0: x0 - 0.06,
      x1: x1 + 0.06,
      z0: Math.min(z0, o.z) - 0.06,
      z1: Math.max(z0, o.z) + 0.06,
    })
  }
  updateDoors(dt, p) {
    for (const o of this.space.doors) {
      const target = +o.open
      if (o.t === target && !o.body.passPlayer) continue
      this.pose(o, clamp(o.t + Math.sign(target - o.t) * dt * 2.8))
      const b = o.body
      b.passPlayer =
        o.t !== target ||
        (p.y < b.top &&
          p.y + 1.8 > b.y &&
          p.x > b.x0 - 0.33 &&
          p.x < b.x1 + 0.33 &&
          p.z > b.z0 - 0.33 &&
          p.z < b.z1 + 0.33)
    }
  }
  ladder(x, y, z, top, dir = -1, inside = false) {
    const old = this.range
    this.range = 48
    this.prop('ladder', x, y, z, 0.82, top - y + 0.46, 0.19, false)
    this.range = old
    for (const side of [-1, 1])
      this.box('plain', x + side * 0.36, top - 0.39, z, 0.088, 0.88, 0.22, 0xffa11e, false)
    this.space.ladders.push({ x, y, z, top, dir, inside })
  }
  anchor(x, y, z, zoneType, roomType, containerType, tier = 1, extra = {}) {
    containerAnchors.push({ x, y, z, zoneType, roomType, containerType, tier, ...extra })
  }
  finish() {
    for (const { id, m, items, range } of this.batches.values()) {
      const parts = meshes[id] || [{ geometry: objects[id], material: materials[m] }]
      for (const { geometry, material } of parts) {
        const mesh = new T.InstancedMesh(geometry, material, items.length)
        items.forEach(([matrix, t, bar], i) => {
          items[i].storage?.push({ mesh, i, matrix, order: items[i].order })
          if (bar)
            bar.segments.push({ attribute: mesh.instanceMatrix, index: i * 16 + 13, y: matrix.elements[13] })
          mesh.setMatrixAt(i, matrix)
          if (!meshes[id]) mesh.setColorAt(i, color.set(t))
        })
        mesh.computeBoundingSphere()
        const { center, radius } = mesh.boundingSphere
        mesh.matrixAutoUpdate = false
        mesh.matrixWorldAutoUpdate = false
        mesh.castShadow =
          m !== 'glow' && m !== 'bulb' && range < 500 && range > 34 && m !== 'plain' && m !== 'grass'
        mesh.receiveShadow = true
        this.scene.add(mesh)
        // A visible cell can contain detailed props outside their own draw range.
        if (meshes[id]) {
          mesh.userData.detailMatrices = mesh.instanceMatrix.array.slice()
          mesh.userData.detailRange = Math.min(
            range,
            id === 'barrier' ? 69 : id === 'fire' ? 50 : VIEW_DISTANCE,
          )
        }
        mesh.userData.outerRange =
          range >= VIEW_DISTANCE && !meshes[id] ? Math.min(range, 200) - VIEW_DISTANCE : 0
        this.levels.push([
          mesh,
          center.x,
          center.z,
          (mesh.userData.detailRange ?? Math.min(VIEW_DISTANCE, range)) + radius,
        ])
      }
    }
    this.batches.clear()
  }
  flex(bar) {
    if (!bar.segments?.length) return
    bar.flex = 0
    this.activeBars.add(bar)
  }
  rebound(dt) {
    for (const bar of this.activeBars) {
      const t = (bar.flex += dt)
      const dy = t >= 0.34 ? 0 : -0.029 * Math.exp(-12 * t) * Math.sin(t * 48)
      bar.deflection = dy
      for (const { attribute, index, y } of bar.segments) {
        attribute.array[index] = y + dy
        attribute.needsUpdate = true
      }
      if (t >= 0.34) this.activeBars.delete(bar)
    }
  }
  details = []
  frustum = new T.Frustum()
  projection = new T.Matrix4()
  bounds = new T.Sphere()
  cull(x, z, camera) {
    this.cullCells(x, z)
    // Cull individual nearby models, even while turning in place. Keep
    // off-screen shadow casters available to the light's separate frustum.
    if (camera) {
      camera.updateMatrixWorld()
      this.frustum.setFromProjectionMatrix(
        this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      )
    }
    for (const o of this.details) {
      const src = o.userData.detailMatrices
      const frustum = camera && !o.castShadow ? this.frustum : null
      if (frustum && !frustum.intersectsSphere(o.boundingSphere)) {
        o.visible = false
        continue
      }
      this.filterInstances(o, src, x, z, frustum)
    }
  }
  cullCells(x, z) {
    if (this.quality === state.quality && (x - this.lastX) ** 2 + (z - this.lastZ) ** 2 < 0.36) return
    this.quality = state.quality
    this.lastX = x
    this.lastZ = z
    this.lod?.(x, z)
    this.details.length = 0
    for (const [o, a, b, r, min = 0] of this.levels) {
      const d = (a - x) ** 2 + (b - z) ** 2
      const range =
        state.quality === 'ultraLow' && min === 0
          ? Math.min(r, ULTRA_LOW_DISTANCE + (o.boundingSphere?.radius || 24))
          : r + (state.quality === 'high' ? o.userData.outerRange || 0 : 0)
      o.visible = !o.userData.disabled && d < range * range && d >= min * min
      if (o.visible && o.userData.detailMatrices) this.details.push(o)
    }
  }
  filterInstances(o, src, x, z, frustum) {
    const radius = o.userData.detailRange,
      attr = o.instanceMatrix,
      dst = attr.array
    let count = 0,
      dirty = false
    for (let i = 0; i < src.length; i += 16) {
      if (o.userData.hiddenStorage?.has(i)) continue
      if ((src[i + 12] - x) ** 2 + (src[i + 14] - z) ** 2 > radius * radius) continue
      if (frustum) {
        // Loaded props are normalized to a unit box with the origin at the sole.
        const halfHeight = src[i + 5] * 0.5
        this.bounds.center.set(src[i + 12], src[i + 13] + halfHeight, src[i + 14])
        this.bounds.radius =
          0.5 *
          Math.sqrt(src[i] ** 2 + src[i + 2] ** 2 + src[i + 5] ** 2 + src[i + 8] ** 2 + src[i + 10] ** 2)
        if (!frustum.intersectsSphere(this.bounds)) continue
      }
      const k = count++ * 16
      for (let j = 0; j < 16; j++) {
        if (dst[k + j] === src[i + j]) continue
        dst[k + j] = src[i + j]
        dirty = true
      }
    }
    o.count = count
    o.visible = count > 0
    if (dirty) attr.needsUpdate = true
  }
}
