import { streetBind, tornBind, streetWeights, freeSleeve, armIslands } from './streetSkin.js'
import { bloodBind, bloodGeometry } from './blood.js'
import { prepareCells, closeSockets, remaining, missingMask, freezeSection } from './sections.js'
import * as T from 'three'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { clamp, smooth } from '../core/config.js'

// All imports are bound once to the same joint space as combat and locomotion.
// Skin vertices remain in the exported pose; each inverse bind undoes that pose.
const V = T.Vector3,
  Q = T.Quaternion,
  M = T.Matrix4
// Combat palette order is shared with sections.js.
const keys = ['pelvis', 'lowerSpine', 'chest', 'neck', 'head']
const parents = ['', 'pelvis', 'lowerSpine', 'chest', 'neck']
const mixamo = ['Hips', 'Spine', 'Spine2', 'Neck', 'Head']
const monster = ['Pelvis', 'Spine1', 'Spine2', 'Neck', 'Head']
for (const side of ['left', 'right']) {
  const m = side === 'left' ? 'Left' : 'Right',
    s = side === 'left' ? '_L' : '_R'
  keys.push(...['UpperArm', 'Forearm', 'Hand', 'Thigh', 'Shin', 'Foot'].map((n) => side + n))
  parents.push('chest', side + 'UpperArm', side + 'Forearm', 'pelvis', side + 'Thigh', side + 'Shin')
  mixamo.push(...['Arm', 'ForeArm', 'Hand', 'UpLeg', 'Leg', 'Foot'].map((n) => m + n))
  monster.push(...['UpperArm', 'ForeArm', 'Hand', 'Thigh', 'Calf', 'Ankle'].map((n) => n + s))
}
const skins = {},
  down = new V(0, -1, 0),
  unit = new V(1, 1, 1)
function short(name) {
  return name.replace(/^(mixamorig|Bone_SM_|_guideBn_)/, '').replace(/_\d+$/, '')
}
function extract(scene, id, scale) {
  const names = id === 'spitter' ? monster : mixamo,
    source = {}
  scene.traverse((o) => {
    if (o.isBone && names.includes(short(o.name))) source[short(o.name)] ??= o
  })
  const joints = names.map((n) => source[n])
  const points = joints.map((o) => o.getWorldPosition(new V()).multiplyScalar(scale))
  const indices = new Map(joints.map((o, i) => [o, i]))
  function index(o) {
    // Twist helpers and finger chains inherit their articulated parent.
    while (o && !indices.has(o)) o = o.parent
    return indices.get(o) ?? 0
  }
  return { points, joints, index }
}
// Diffuse weights along connected triangles, welding UV seam duplicates.
// Spatial nearest-neighbour blending would bind touching hands to clothing.
function relax(g, ix, w, passes) {
  const points = g.attributes.position,
    lookup = new Map(),
    nodes = [],
    refs = []
  for (let i = 0; i < points.count; i++) {
    const key = [points.getX(i), points.getY(i), points.getZ(i)].map((v) => Math.round(v * 10000)).join('/')
    let n = lookup.get(key)
    if (!n) {
      n = { links: new Set(), weights: new Float32Array(keys.length), next: new Float32Array(keys.length) }
      nodes.push(n)
      lookup.set(key, n)
    }
    refs.push(n)
    for (let j = i * 4; j < i * 4 + 4; j++) n.weights[ix[j]] += w[j]
  }
  for (let i = 0; i < g.index.count; i++) {
    const a = refs[g.index.getX(i)],
      b = refs[g.index.getX(i % 3 === 2 ? i - 2 : i + 1)]
    if (a !== b) {
      a.links.add(b)
      b.links.add(a)
    }
  }
  for (const n of nodes) {
    const sum = n.weights.reduce((a, b) => a + b, 0)
    for (let j = 0; j < keys.length; j++) n.weights[j] /= sum || 1
  }
  for (let p = 0; p < passes; p++) {
    for (const n of nodes) {
      if (!n.links.size) {
        n.next.set(n.weights)
        continue
      }
      const mix = 0.44 / n.links.size
      for (let j = 0; j < keys.length; j++) n.next[j] = 0.56 * n.weights[j]
      for (const adj of n.links) for (let j = 0; j < keys.length; j++) n.next[j] += mix * adj.weights[j]
    }
    for (const n of nodes) {
      const old = n.weights
      n.weights = n.next
      n.next = old
    }
  }
  const order = keys.map((_, i) => i)
  for (let i = 0; i < refs.length; i++) {
    const a = refs[i].weights
    order.sort((u, v) => a[v] - a[u])
    for (let k = 0; k < 4; k++) {
      ix[4 * i + k] = order[k]
      w[4 * i + k] = a[order[k]]
    }
  }
}
function axes(points) {
  return points.map((p, i) => {
    const j = (i - 5) % 6
    if (i === 1 || i === 2)
      return new Q().setFromUnitVectors(new V(0, 1, 0), points[i + 1].clone().sub(p).normalize())
    if (i < 5 || i === 17 || j === 5) return new Q()
    const dir = j === 2 ? p.clone().sub(points[i - 1]) : points[i + 1].clone().sub(p)
    return new Q().setFromUnitVectors(down, dir.normalize())
  })
}
// Re-sample only rotations. Root translation would move the mesh independently
// of collision. Preserve source twist via the joint's bind-space quaternion.
function retarget(scene, clip, joints, basis) {
  const mix = new T.AnimationMixer(scene),
    action = mix.clipAction(clip).play()
  const rest = joints.map((o, i) => o.getWorldQuaternion(new Q()).invert().multiply(basis[i]))
  const times = [],
    values = joints.map(() => []),
    steps = Math.ceil(clip.duration * 24)
  for (let j = 0; j <= steps; j++) {
    const time = (clip.duration * j) / steps
    mix.setTime(time)
    scene.updateMatrixWorld(true)
    times.push(time)
    const world = joints.map((o, i) => o.getWorldQuaternion(new Q()).multiply(rest[i]))
    world.forEach((q, i) => {
      const p = keys.indexOf(parents[i]),
        local = p < 0 ? q : world[p].clone().invert().multiply(q)
      values[i].push(...local.toArray())
    })
  }
  action.stop()
  mix.uncacheRoot(scene)
  const tracks = values.map((a, i) => new T.QuaternionKeyframeTrack(keys[i] + '.quaternion', times, a))
  const walk = new T.AnimationClip(clip.name, clip.duration, tracks)
  const idle = new T.AnimationClip(
    'Bekle',
    1,
    tracks.map((t) => new T.QuaternionKeyframeTrack(t.name, [0], t.values.slice(0, 4))),
  )
  return { idle, walk }
}
// A small set of support points per bone keeps large claws, helmets and
// shoulders above ground even when a corpse rolls onto an unusual side.
function supportHull(template, inverses, names) {
  const directions = []
  for (let x = -1; x <= 1; x++)
    for (let y = -1; y <= 1; y++)
      for (let z = -1; z <= 1; z++) if (x || y || z) directions.push(new V(x, y, z))
  const point = new V()
  const hulls = names.map(() => directions.map(() => new V()))
  const distances = names.map(() => directions.map(() => -Infinity))
  for (const mesh of template.children) {
    if (!mesh.isSkinnedMesh) continue
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes
    for (let i = 0; i < position.count; i++) {
      const j = skinIndex.getX(i)
      if (skinWeight.getX(i) < (j === 3 ? 0.31 : 0.45)) continue
      point.fromBufferAttribute(position, i).applyMatrix4(inverses[j])
      for (let k = 0; k < directions.length; k++) {
        const d = point.dot(directions[k])
        if (d <= distances[j][k]) continue
        distances[j][k] = d
        hulls[j][k].copy(point)
      }
    }
  }
  return Object.fromEntries(names.map((key, i) => [key, hulls[i]]))
}

export function supportOffset(rig, joint, nx, nz, height) {
  const points = skins[rig.model]?.hull[joint.name]
  if (!points) return -Infinity
  const e = joint.matrixWorld.elements
  const x = e[1] + nx * e[0] + nz * e[2]
  const y = e[5] + nx * e[4] + nz * e[6]
  const z = e[9] + nx * e[8] + nz * e[10]
  let min = Infinity
  for (const p of points) min = Math.min(min, x * p.x + y * p.y + z * p.z)
  return height - e[13] - min
}

export function prepareSkin(id, { scene, animations }) {
  scene.updateMatrixWorld(true)
  const bounds = new T.Box3().setFromObject(scene, true)
  const blood = id === 'blood'
  const torn = id === 'severed',
    street = torn || id === 'human'
  const palette = blood ? [...keys, 'jaw'] : keys
  const scale = blood
    ? 1.61
    : (torn ? 1.74 : street ? 1.65 : id === 'spitter' ? 1.84 : 1.75) / (bounds.max.y - bounds.min.y)
  const data = blood
    ? { points: bloodBind.map((v) => new V(...v).multiplyScalar(scale)) }
    : street
      ? { points: (torn ? tornBind : streetBind).map((v) => new V(...v).multiplyScalar(scale)) }
      : extract(scene, id, scale)
  const basis = axes(data.points)
  if (blood) {
    scene = bloodGeometry(scene, bounds)
    basis[16].setFromAxisAngle(new V(1, 0, 0), 0.62)
    basis[7].setFromAxisAngle(new V(1, 0, 0), -0.21)
    basis[13].setFromAxisAngle(new V(1, 0, 0), -0.18)
    basis[17].identity()
  } else if (street) {
    const right = new V(1, 0, 0)
    if (torn) {
      basis[10].setFromAxisAngle(new V(0, 1, 0), 1.03)
      basis[16].setFromAxisAngle(new V(0, 1, 0), -0.22)
    } else {
      basis[4].setFromAxisAngle(new V(0, 0, 1), -0.38)
      basis[10].setFromAxisAngle(new V(0, 1, 0), -0.065)
      basis[16].setFromAxisAngle(right, 0.46)
    }
  } else for (const j of [10, 16]) data.points[j].y = bounds.min.y * scale + 0.076
  const inverses = data.points.map((p, i) => new M().compose(p, basis[i], unit).invert())
  const template = new T.Group(),
    bones = palette.map((k) => {
      const b = new T.Bone()
      b.name = k
      template.add(b)
      return b
    })
  const skeleton = new T.Skeleton(bones, inverses)
  const variants = new Map()
  scene.traverse((o) => {
    if (!o.isMesh) return
    const g = blood ? o.geometry : o.geometry.clone().applyMatrix4(o.matrixWorld)
    if (id === 'human') freeSleeve(g)
    const p = g.attributes.position
    const arms = id === 'human' ? armIslands(g) : null
    const ix = blood ? g.attributes.skinIndex.array : new Uint16Array(4 * p.count),
      w = blood ? g.attributes.skinWeight.array : new Float32Array(4 * p.count)
    const remap = o.skeleton?.bones.map(data.index)
    // Slasher has a 0.01 mesh transform but a compensating inverse bind.
    // Read the evaluated rest shape instead of applying the mesh scale twice.
    if (id === 'reaper') {
      const vertex = new V()
      for (let i = 0; i < p.count; i++) {
        o.getVertexPosition(i, vertex).applyMatrix4(o.matrixWorld)
        p.setXYZ(i, vertex.x, vertex.y, vertex.z)
      }
    }
    if (!blood)
      for (let i = 0; i < p.count; i++) {
        if (remap)
          for (let j = 0; j < 4; j++) {
            ix[i * 4 + j] = remap[g.attributes.skinIndex.getComponent(i, j)]
            w[i * 4 + j] = g.attributes.skinWeight.getComponent(i, j)
          }
        else {
          const [a, b, f] = streetWeights(torn, p.getX(i), p.getY(i), p.getZ(i), arms?.[i])
          ix[i * 4] = a
          ix[i * 4 + 1] = b
          w[i * 4] = 1 - f
          w[i * 4 + 1] = f
        }
      }
    if (remap || street) relax(g, ix, w, remap ? 4 : 5)
    if (street) {
      // The new scans use a single atlas. Apply the patrol uniform tint
      // only on cloth, keeping the face, hands and exposed arms natural.
      const tint = new T.Color(0x5872a1)
      const colors = new T.BufferAttribute(new Uint8Array(3 * p.count), 3, true)
      for (let j = 0; j < p.count; j++) {
        const bone = ix[j * 4]
        if ([3, 4, 6, 7, 12, 13].includes(bone)) colors.setXYZ(j, 1, 1, 1)
        else colors.setXYZ(j, tint.r, tint.g, tint.b)
      }
      g.setAttribute('color', colors)
    }
    g.scale(scale, scale, scale)
    g.setAttribute('skinIndex', new T.Uint16BufferAttribute(ix, 4))
    g.setAttribute('skinWeight', new T.Float32BufferAttribute(w, 4))
    const mesh = new T.SkinnedMesh(g, o.material)
    mesh.bind(skeleton, new M())
    mesh.normalizeSkinWeights()
    if (blood || id === 'human') prepareCells(g, skeleton)
    mesh.frustumCulled = false
    mesh.receiveShadow = true
    template.add(mesh)
    if (!variants.has(o.material))
      variants.set(
        o.material,
        [0xfff4e7, 0xc4b9ac, 0xa6b5ab, 0xd3aca0, 0xffffff].map((t, i) => {
          const mat = o.material.clone()
          mat.vertexColors = street && i === 4
          if (street) mat.side = T.DoubleSide
          mat.color.multiply(new T.Color(t))
          // The blend export disables depth writing even on the body.
          if (id === 'spitter') {
            mat.transparent = false
            mat.depthWrite = true
            mat.alphaTest = 0
            mat.side = T.DoubleSide
            mat.color.multiplyScalar(0.93)
          }
          if (blood) mat.color.multiplyScalar(1.17)
          if (id === 'reaper') mat.color.multiplyScalar(0.92)
          mat.metalness = 0
          mat.roughness = 0.76 + 0.044 * i
          return mat
        }),
      )
  })
  const clips = animations.length ? retarget(scene, animations[0], data.joints, basis) : null
  skins[id] = {
    template,
    clips,
    variants,
    hull: torn ? {} : supportHull(template, inverses, palette),
    pool: [],
  }
}

function createPlayer(source) {
  const group = new T.Group(),
    nodes = keys.map((k) => {
      const b = new T.Bone()
      b.name = k
      group.add(b)
      return b
    })
  const mixer = new T.AnimationMixer(group)
  return {
    mixer,
    nodes,
    idle: mixer.clipAction(source.idle),
    walk: mixer.clipAction(source.walk),
    running: false,
  }
}
export function applyClip(a, dt) {
  const r = a.rig,
    m = r.motion
  const src = skins[r.model]?.clips
  if (!src) return
  const c = (r.playback ??= createPlayer(src))
  if (!c.active) {
    c.idle.play()
    c.active = c.idle
  }
  const run = m.gait > 0.22 && !a.dead && !a.crawler && !a.travel
  if (run !== c.running) {
    c.running = run
    const next = run ? c.walk : c.idle
    next.reset().play()
    c.active.crossFadeTo(next, 0.18, false)
    c.active = next
  }
  // Two strides per authored cycle. Synchronize to distance moved, not elapsed time.
  c.walk.time = ((a.phase / (4 * Math.PI)) % 1) * src.walk.duration
  c.walk.paused = true
  c.mixer.update(dt)
  const target = a.dead || a.travel || a.crawler || a.knock || m.action || a.stun ? 0 : 1
  m.clipMix = (m.clipMix ?? target) + (target - (m.clipMix ?? target)) * (1 - Math.exp(-dt * 18))
  const strength = m.clipMix * (0.1 + 0.46 * m.gait) * clamp(m.fore)
  for (let i = 0; i < keys.length; i++) {
    const j = (i - 5) % 6
    // The authored arm swing contains a straight bind-pose reach. Keep only
    // the small shoulder twist and hand flutter, never overwrite elbow flex
    // or move planted feet away from the solved ankle targets.
    const amount = i < 5 ? 0.3 : j === 0 ? 0.27 : j === 2 ? 0.46 : 0
    if (amount && strength > 0.001)
      r.bones[keys[i]].quaternion.slerp(c.nodes[i].quaternion, amount * strength)
  }
}

// Instances borrow geometry, texture maps, inverse binds and a material palette.
// Only the bone palette is private. Recycle it as the crowd leaves view.
function acquire(s) {
  const root = clone(s.template),
    parts = root.children.filter((o) => o.isSkinnedMesh),
    skeleton = parts[0].skeleton
  for (const o of parts) o.skeleton = skeleton
  root.matrixAutoUpdate = false
  root.matrixWorldAutoUpdate = false
  const bones = skeleton.bones
  for (const b of bones) b.matrixWorldAutoUpdate = false
  return { root, parts, bones, source: s }
}
function variantIndex(a) {
  return a.police ? 4 : Math.abs(a.seed % 4)
}
export function detachSkin(a, zone, node, parent, distal) {
  const r = a.rig,
    donor = r.model === 'human' && zone !== 'head' && skins.severed,
    s = donor || skins[r.model] || skins.human
  if (!s) return
  const mirror = donor && zone === 'rightArm'
  const first = parent.children.length
  const local = node.matrixWorld.clone().invert()
  if (mirror) {
    local.premultiply(new M().makeScale(-1, 1, 1))
    zone = 'leftArm'
  }
  let diameter = 0
  const variant = variantIndex(a)
  for (const mesh of s.template.children) {
    if (!mesh.isSkinnedMesh) continue
    for (const b of mesh.skeleton.bones) {
      const name = mirror ? b.name.replace(/^left/, 'right') : b.name
      b.matrixWorld.copy(r.bones[name].matrixWorld)
      if (mirror) b.matrixWorld.scale(new V(-1, 1, 1))
    }
    const width = freezeSection(mesh, s.variants.get(mesh.material)[variant], zone, local, parent, distal)
    diameter = Math.max(diameter, width || 0)
  }
  // FX submits meshes that are direct children of the detached joint.
  // Mirror only the frozen sleeve and its lining, never the stump controls.
  if (mirror) for (let j = first; j < parent.children.length; j++) parent.children[j].scale.x = -1
  return diameter
}

export class SkinPool {
  constructor(scene) {
    this.scene = scene
    this.used = new Map()
    this.frame = 0
  }
  async warmup(renderer, camera) {
    // Compile the actual material variants against the world's lights and fog.
    // No scene attachment or AI spawn is needed to upload the shared maps.
    const group = new T.Group(),
      textures = new Set()
    for (const s of Object.values(skins)) {
      if (s === skins.severed) {
        for (const material of s.variants.keys()) if (material.map) textures.add(material.map)
        continue
      }
      const v = acquire(s)
      for (const o of v.parts) {
        o.material = s.variants.get(o.material)[0]
        for (const value of Object.values(o.material)) if (value?.isTexture) textures.add(value)
      }
      s.pool.push(v)
      group.add(v.root)
    }
    for (const t of textures) renderer.initTexture(t)
    await renderer.compileAsync(group, camera, this.scene)
    group.clear()
  }
  begin() {
    this.frame++
  }
  show(a, d) {
    const r = a.rig,
      s = skins[r.model] ?? skins.human
    if (!s) return
    let v = this.used.get(r)
    if (!v) {
      v = s.pool.pop() ?? acquire(s)
      this.used.set(r, v)
      this.scene.add(v.root)
      v.mask = -1
      const variant = variantIndex(a)
      let j = 0
      for (const o of s.template.children)
        if (o.isSkinnedMesh) v.parts[j++].material = s.variants.get(o.material)[variant]
    }
    v.frame = this.frame
    for (const o of v.parts) o.castShadow = d < 10 && !a.dead && r.model !== 'blood'
    const mask = missingMask(a.missing, r.distal)
    if (mask !== v.mask) {
      v.mask = mask
      closeSockets(v, mask)
      let i = 0
      for (const src of s.template.children) {
        if (!src.isSkinnedMesh) continue
        const mesh = v.parts[i++]
        mesh.geometry = remaining(src.geometry, mask)
        mesh.visible = mesh.geometry.index.count > 0
      }
    }
    for (const bone of v.bones) bone.matrixWorld.copy(r.bones[bone.name].matrixWorld)
    return v
  }
  finish() {
    for (const [r, v] of this.used)
      if (v.frame !== this.frame) {
        v.root.removeFromParent()
        this.used.delete(r)
        if (v.source.pool.length < 16) v.source.pool.push(v)
        else v.parts[0].skeleton.dispose()
      }
  }
}
