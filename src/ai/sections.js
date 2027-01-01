import * as T from 'three'

// Face IDs 2..5 denote proximal limbs; 7..10 denote their distal halves.
// Missing masks use one bit per cut. A proximal cut includes both halves.
// Same palette order as the GLB retargeter. Group the weights of a whole
// limb before deciding ownership, so elbows and knees stay connected.
const zones = ['torso', 'head', 'leftArm', 'leftLeg', 'rightArm', 'rightLeg', 'gut']
const group = [6, 6, 0, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 1]
const cache = new WeakMap()
function inSection(face, id) {
  return face === id || (id >= 2 && id <= 5 && face === id + 5)
}
export function missingMask(m, distal = 0) {
  return (
    distal |
    (((m.head ? 2 : 0) |
      (m.leftArm ? 4 : 0) |
      (m.leftLeg ? 8 : 0) |
      (m.rightArm ? 16 : 0) |
      (m.rightLeg ? 32 : 0)) &
      ~(distal >> 5))
  )
}
function partition(g) {
  if (cache.has(g)) return cache.get(g)
  const { skinIndex, skinWeight } = g.attributes
  const ix = g.index.array,
    faces = new Uint8Array(ix.length / 3)
  const weights = new Float32Array(zones.length)
  for (let t = 0; t < ix.length; t += 3) {
    weights.fill(0)
    let distal = 0
    for (let k = t; k < t + 3; k++) {
      const start = ix[k] * 4
      for (let j = start; j < start + 4; j++) {
        const bone = skinIndex.array[j]
        weights[group[bone]] += skinWeight.array[j]
        if (bone >= 5 && (bone - 5) % 3 !== 0) distal += skinWeight.array[j]
      }
    }
    let best = 0
    for (let j = 1; j < weights.length; j++) if (weights[j] > weights[best]) best = j
    faces[t / 3] = best >= 2 && best <= 5 && distal > 1.5 ? best + 5 : best
  }
  const info = { faces, masks: new Map() }
  cache.set(g, info)
  return info
}

// Share vertex buffers even after cuts. Only the triangle list changes.
export function remaining(g, mask) {
  if (!mask) return g
  const { faces, masks } = partition(g)
  if (masks.has(mask)) return masks.get(mask)
  const list = [],
    src = g.index.array
  const hidden = mask | ((mask & 60) << 5)
  for (let i = 0; i < faces.length; i++) {
    if (hidden & (1 << faces[i])) continue
    list.push(src[i * 3], src[i * 3 + 1], src[i * 3 + 2])
  }
  if (list.length === src.length) {
    masks.set(mask, g)
    return g
  }
  const part = new T.BufferGeometry()
  part.attributes = { ...g.attributes }
  part.setIndex(list)
  masks.set(mask, part)
  return part
}

// Broad phase for the heavy scan. A skinned vertex is a weighted average
// of its bone transforms, so the union of each cell's transformed boxes
// contains the posed triangles even when the elbow or jaw bends.
const cells = new WeakMap()
const point = new T.Vector3(),
  corner = new T.Box3(),
  bounds = new T.Box3()
const a0 = new T.Vector3(),
  a1 = new T.Vector3(),
  a2 = new T.Vector3()
export function prepareCells(g, skeleton) {
  if (cells.has(g)) return cells.get(g)
  const map = new Map(),
    ix = g.index.array
  const { position, skinIndex, skinWeight } = g.attributes
  for (let j = 0; j < ix.length; j += 3) {
    point.fromBufferAttribute(position, ix[j])
    const key = Math.floor(point.x * 7) * 4096 + Math.floor(point.y * 7) * 64 + Math.floor(point.z * 7)
    let cell = map.get(key)
    if (!cell) {
      cell = { faces: [], bones: new Map() }
      map.set(key, cell)
    }
    cell.faces.push(j)
    for (let k = j; k < j + 3; k++) {
      const id = ix[k]
      for (let q = 0; q < 4; q++) {
        if (!skinWeight.getComponent(id, q)) continue
        const bone = skinIndex.getComponent(id, q)
        let box = cell.bones.get(bone)
        if (!box) cell.bones.set(bone, (box = new T.Box3()))
        box.expandByPoint(point.fromBufferAttribute(position, id).applyMatrix4(skeleton.boneInverses[bone]))
      }
    }
  }
  const list = Array.from(map.values())
  cells.set(g, list)
  partition(g)
  return list
}
function castCells(mesh) {
  const g = mesh.geometry,
    ix = g.index.array
  let limit = ray.far,
    best
  for (const cell of prepareCells(g, mesh.skeleton)) {
    bounds.makeEmpty()
    for (const [i, box] of cell.bones)
      bounds.union(corner.copy(box).applyMatrix4(mesh.skeleton.bones[i].matrixWorld))
    if (!ray.ray.intersectsBox(bounds)) continue
    for (const j of cell.faces) {
      mesh.getVertexPosition(ix[j], a0)
      mesh.getVertexPosition(ix[j + 1], a1)
      mesh.getVertexPosition(ix[j + 2], a2)
      if (!ray.ray.intersectTriangle(a0, a1, a2, false, point)) continue
      const d = point.distanceTo(ray.ray.origin)
      if (d >= limit) continue
      limit = d
      best = { distance: d, point: point.clone(), faceIndex: j / 3 }
    }
  }
  if (best) hits.push(best)
}
const ray = new T.Raycaster(),
  hits = []
export function skinHit(a, instance, origin, direction, limit) {
  ray.set(origin, direction)
  ray.far = limit
  let best = null
  for (const mesh of instance.parts) {
    if (!mesh.visible) continue
    // Animated vertices are in world space. Never reuse a stale rest-pose bound.
    mesh.boundingSphere ??= new T.Sphere()
    mesh.boundingSphere.center.set(a.x, a.y + 0.8, a.z)
    mesh.boundingSphere.radius = 2.8
    hits.length = 0
    if (a.type === 'blood' || a.rig.model === 'human') castCells(mesh)
    else mesh.raycast(ray, hits)
    for (const h of hits) {
      if (h.distance >= ray.far) continue
      ray.far = h.distance
      const id = partition(mesh.geometry).faces[h.faceIndex]
      const zone = zones[id > 6 ? id - 5 : id]
      const indices = mesh.geometry.index,
        i = h.faceIndex * 3
      mesh.getVertexPosition(indices.getX(i), a0)
      mesh.getVertexPosition(indices.getX(i + 1), a1)
      mesh.getVertexPosition(indices.getX(i + 2), a2)
      const normal = T.Triangle.getNormal(a0, a1, a2, new T.Vector3())
      if (normal.dot(direction) > 0) normal.negate()
      best = { actor: a, point: h.point, normal, distance: h.distance, zone, distal: id > 6 }
    }
  }
  return best
}

// Close the actual open edges, including UV splits. Cache the animated
// half in bind space. Only the dropped half needs a frozen copy.
const seams = new WeakMap()
const lining = new T.MeshStandardMaterial({
  color: 0x491219,
  side: T.DoubleSide,
  roughness: 0.72,
})
const cuffs = new WeakMap()
function layers(material) {
  if (!cuffs.has(material)) {
    const rim = new T.MeshStandardMaterial({
      map: material.map,
      color: material.color.clone().multiplyScalar(0.75),
      roughness: 0.89,
      side: T.DoubleSide,
    })
    cuffs.set(material, [lining, rim])
  }
  return cuffs.get(material)
}
const roots = [0, 3, 5, 8, 11, 14, 0, 6, 9, 12, 15]
function seam(mesh, id) {
  const g = mesh.geometry
  if (!seams.has(g)) seams.set(g, new Map())
  const store = seams.get(g)
  if (store.has(id)) return store.get(id)
  const { position, skinIndex, skinWeight } = g.attributes
  const index = g.index.array,
    faces = partition(g).faces
  const edges = new Map(),
    welded = new Map(),
    ids = new Map()
  const v = new T.Vector3()
  function weld(i) {
    if (ids.has(i)) return ids.get(i)
    v.fromBufferAttribute(position, i)
    const key = [v.x, v.y, v.z].map((x) => Math.round(x * 10000)).join('/')
    if (!welded.has(key)) welded.set(key, welded.size)
    ids.set(i, welded.get(key))
    return welded.get(key)
  }
  for (let i = 0; i < faces.length; i++) {
    if (!inSection(faces[i], id)) continue
    for (let j = 0; j < 3; j++) {
      const a = index[3 * i + j],
        b = index[3 * i + ((j + 1) % 3)]
      const x = weld(a),
        y = weld(b)
      const k = Math.max(x, y) * position.count + Math.min(x, y)
      if (!edges.delete(k)) edges.set(k, [a, b])
    }
  }
  const bone = roots[id]
  const center = new T.Vector3().setFromMatrixPosition(mesh.skeleton.boneInverses[bone].clone().invert())
  const pos = center.toArray(),
    joints = [bone, 0, 0, 0],
    weights = [1, 0, 0, 0],
    triangles = []
  const kept = [],
    border = [],
    uv = [0, 0],
    sourceUV = g.attributes.uv
  for (const [a, b] of edges.values()) {
    // Ignore unrelated authored openings, e.g. shoe soles or eye sockets.
    const radius = id === 1 ? 0.185 : 0.215
    if (
      v.fromBufferAttribute(position, a).distanceTo(center) > radius ||
      v.fromBufferAttribute(position, b).distanceTo(center) > radius
    )
      continue
    const first = pos.length / 3
    for (const k of [a, b]) {
      kept.push(k)
      // Bridge the exact outer skin edge to the recessed lining.
      // Preserve UVs on both loops for the original sleeve/skin colour.
      v.fromBufferAttribute(position, k).toArray(pos, pos.length)
      v.lerp(center, 0.16).toArray(pos, pos.length)
      const u = sourceUV?.getX(k) ?? 0,
        t = sourceUV?.getY(k) ?? 0
      uv.push(u, t, u, t)
      for (let j = 0; j < 4; j++) {
        joints.push(skinIndex.getComponent(k, j))
        weights.push(skinWeight.getComponent(k, j))
      }
      for (let j = 0; j < 4; j++) {
        joints.push(skinIndex.getComponent(k, j))
        weights.push(skinWeight.getComponent(k, j))
      }
    }
    triangles.push(0, first + 1, first + 3)
    border.push(first, first + 2, first + 1, first + 1, first + 2, first + 3)
  }
  const cap = new T.BufferGeometry()
  cap.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  cap.setAttribute('skinIndex', new T.Uint16BufferAttribute(joints, 4))
  cap.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4))
  cap.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  cap.setIndex(triangles.concat(border))
  cap.addGroup(0, triangles.length, 0)
  cap.addGroup(triangles.length, border.length, 1)
  cap.computeVertexNormals()
  const value = { cap, kept }
  store.set(id, value)
  return value
}
export function closeSockets(v, mask) {
  for (const cap of v.caps ?? []) cap.removeFromParent()
  v.caps = []
  if (!mask) return
  let part = 0
  for (const src of v.source.template.children) {
    if (!src.isSkinnedMesh) continue
    const material = v.parts[part++].material
    for (let id = 1; id <= 10; id++) {
      if (!(mask & (1 << id))) continue
      const { cap, kept } = seam(src, id)
      if (!kept.length) continue
      const cover = new T.SkinnedMesh(cap, layers(material))
      cover.bind(v.parts[0].skeleton, new T.Matrix4())
      cover.frustumCulled = false
      v.root.add(cover)
      v.caps.push(cover)
    }
  }
}

// Freeze only selected vertices in the severed joint's frame. The dropped
// mesh owns no bones or textures and survives recycling the original actor.
export function freezeSection(mesh, material, zone, local, parent, distal) {
  const g = mesh.geometry,
    { faces } = partition(g),
    id = zones.indexOf(zone) + (distal ? 5 : 0)
  const index = g.index.array,
    uv = g.attributes.uv
  const vertices = [],
    colors = [],
    coords = [],
    triangles = [],
    remap = new Map()
  const point = new T.Vector3()
  for (let i = 0; i < faces.length; i++) {
    if (!inSection(faces[i], id)) continue
    for (let j = i * 3; j < i * 3 + 3; j++) {
      const key = index[j]
      if (!remap.has(key)) {
        remap.set(key, vertices.length / 3)
        mesh.getVertexPosition(key, point).applyMatrix4(local)
        vertices.push(point.x, point.y, point.z)
        const color = g.attributes.color
        if (material.vertexColors && color) colors.push(color.getX(key), color.getY(key), color.getZ(key))
        if (uv) coords.push(uv.getX(key), uv.getY(key))
      }
      triangles.push(remap.get(key))
    }
  }
  if (!triangles.length) return
  const section = new T.BufferGeometry()
  section.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  if (colors.length) section.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  if (uv) section.setAttribute('uv', new T.Float32BufferAttribute(coords, 2))
  section.setIndex(triangles)
  section.computeVertexNormals()
  const piece = new T.Mesh(section, material)
  piece.receiveShadow = true
  parent.add(piece)
  const { cap, kept } = seam(mesh, id)
  if (kept.length) {
    const points = [0, 0, 0]
    const radii = []
    for (const key of kept) {
      const start = remap.get(key) * 3
      const x = vertices[start],
        y = vertices[start + 1],
        z = vertices[start + 2]
      points.push(x, y, z, x * 0.84, y * 0.84, z * 0.84)
      radii.push(Math.hypot(x, z))
    }
    const cover = new T.BufferGeometry()
    cover.setAttribute('position', new T.Float32BufferAttribute(points, 3))
    cover.setAttribute('uv', cap.attributes.uv.clone())
    cover.setIndex(cap.index.clone())
    for (const group of cap.groups) cover.addGroup(group.start, group.count, group.materialIndex)
    cover.computeVertexNormals()
    parent.add(new T.Mesh(cover, layers(material)))
    radii.sort((a, b) => a - b)
    return radii[Math.floor(radii.length * 0.45)] * 2
  }
}
