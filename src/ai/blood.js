import * as T from 'three'
import { smooth } from '../core/config.js'

// Landmarks in fractions of the scan height. The raised rear heel, hanging
// right claw and high left shoulder are already posed in the source mesh.
export const bloodBind = [
  [0, 0.49, 0.035],
  [0, 0.56, 0.05],
  [0, 0.682, 0.102],
  [-0.012, 0.81, 0.185],
  [-0.023, 0.846, 0.246],
  [0.163, 0.815, 0.136],
  [0.263, 0.682, 0.119],
  [0.26, 0.545, 0.243],
  [0.081, 0.468, 0.077],
  [0.059, 0.315, 0.261],
  [0.105, 0.046, 0.187],
  [-0.166, 0.778, 0.132],
  [-0.264, 0.614, 0.099],
  [-0.269, 0.412, 0.177],
  [-0.075, 0.48, -0.007],
  [-0.102, 0.218, -0.042],
  [-0.068, 0.05, -0.29],
  [-0.022, 0.817, 0.269],
]

// Weights in the original crouched pose. The front knee passes across the
// other leg in front view, so separate the thighs on a diagonal in depth.
function bind(x, y, z, armRegion) {
  const side = Math.abs(x)
  if (y > 0.743 && x > -0.112 && x < 0.064 && z > 0.215) {
    const jaw = smooth((0.84 - y) / 0.039) * smooth((z - 0.266) / 0.033)
    if (jaw > 0) return [4, 17, jaw]
    return [3, 4, smooth((z - 0.215) / 0.055)]
  }
  const left = x > 0
  const arm = left ? 5 : 11
  const elbow = left ? 0.685 : 0.615
  const wrist = left ? 0.55 : 0.413
  const edge = left ? 0.155 : 0.159
  // The fingers curl back towards the knees; at the same height their
  // tips sit well forward of the belt and the trailing leg.
  const freeArm = y < 0.612 ? armRegion : side > 0.177
  if ((freeArm && y > 0.103) || (y > 0.612 && side > edge - 0.067)) {
    if (y < elbow - 0.044 && freeArm) return [arm + 1, arm + 2, smooth((wrist + 0.04 - y) / 0.075)]
    if (y < elbow + 0.054 && freeArm) return [arm, arm + 1, smooth((elbow + 0.054 - y) / 0.1)]
    const shoulderMix =
      smooth((side - edge + 0.067) / 0.099) * smooth((y - 0.634) / 0.091 + smooth((side - 0.124) / 0.065))
    if (shoulderMix > 0) return [2, arm, shoulderMix]
  }
  if (y < 0.537) {
    const front = x + 0.46 * (z - 0.075) > 0
    const leg = front ? 8 : 14
    const knee = front ? 0.304 : 0.237
    if (y > knee + 0.084) return [leg, 0, smooth((y - 0.381) / 0.151)]
    if (front ? y < 0.16 : z < -0.15)
      return [leg + 1, leg + 2, front ? smooth((0.112 - y) / 0.072) : smooth((-0.206 - z) / 0.089)]
    return [leg + 1, leg, smooth((y - knee + 0.063) / 0.147)]
  }
  if (y < 0.61) return [0, 1, smooth((y - 0.532) / 0.078)]
  if (y < 0.72) return [1, 2, smooth((y - 0.61) / 0.11)]
  return [
    2,
    3,
    smooth((y - 0.742) / 0.09) * smooth((z - 0.108) / 0.105) * (1 - smooth((side - 0.037) / 0.062)),
  ]
}

// Classify the fingers by connectivity below the armpits. In projection
// both claws overlap the trousers; a box cut would pull fabric into a swipe.
function armRegions(vertices, links, ids) {
  const roots = Uint32Array.from(ids),
    count = ids.length
  function root(i) {
    while (i !== roots[i]) {
      roots[i] = roots[roots[i]]
      i = roots[i]
    }
    return i
  }
  for (let i = 0; i < links.length; i++) {
    const a = links[i],
      b = links[i % 3 === 2 ? i - 2 : i + 1]
    if (vertices[3 * a + 1] < 0.612 && vertices[3 * b + 1] < 0.612) roots[root(a)] = root(b)
  }
  const votes = new Int32Array(count)
  for (let i = 0; i < count; i++) {
    const x = vertices[3 * i],
      y = vertices[3 * i + 1],
      z = vertices[3 * i + 2]
    votes[root(i)] += Math.abs(x) > 0.191 || (x < -0.144 && z > 0.1 && y < 0.45) ? 1 : -1
  }
  return roots.map((_, i) => +(votes[root(i)] > 0))
}

// The five export batches share a single material. Cluster vertices in
// bind space once and weld the positions on both sides of UV seams.
export function bloodGeometry(scene, bounds) {
  const size = bounds.max.y - bounds.min.y,
    p = new T.Vector3()
  const vertices = [],
    uv = [],
    faces = [],
    cells = new Map(),
    ids = []
  let material
  scene.traverse((o) => {
    if (!o.isMesh) return
    material = o.material
    const g = o.geometry,
      a = g.attributes,
      remap = new Uint32Array(a.position.count)
    for (let i = 0; i < remap.length; i++) {
      p.fromBufferAttribute(a.position, i).applyMatrix4(o.matrixWorld)
      p.y -= bounds.min.y
      p.divideScalar(size)
      const fine = p.y > 0.75 && p.z > 0.21
      const res = fine ? 360 : 162
      const k =
        Math.round(p.x * res) * 1048576 +
        Math.round(p.y * res) * 1024 +
        Math.round(p.z * res) +
        (fine ? 1e9 : 0)
      let c = cells.get(k)
      const u = a.uv.getX(i),
        v = a.uv.getY(i)
      if (c === undefined) {
        c = vertices.length / 3
        cells.set(k, c)
        vertices.push(p.x, p.y, p.z)
        uv.push(u, v)
        ids.push(c)
      } else if (Math.abs(u - uv[c * 2]) + Math.abs(v - uv[c * 2 + 1]) > 0.027) {
        const twin = vertices.length / 3
        vertices.push(vertices[3 * c], vertices[3 * c + 1], vertices[3 * c + 2])
        uv.push(u, v)
        ids.push(c)

        c = twin
      }
      remap[i] = c
    }
    const ix = g.index.array
    for (let i = 0; i < ix.length; i += 3) {
      const a = remap[ix[i]],
        b = remap[ix[i + 1]],
        c = remap[ix[i + 2]]
      if (ids[a] !== ids[b] && ids[b] !== ids[c] && ids[c] !== ids[a]) faces.push(a, b, c)
    }
  })
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(faces)
  g.computeVertexNormals()
  // Blend only over connected triangles. This keeps claws separate from
  // knees even when they pass close to one another in the scanned pose.
  const count = ids.length,
    n = bloodBind.length,
    degree = new Uint16Array(count)
  const links = Uint32Array.from(faces, (j) => ids[j])
  const arms = armRegions(vertices, links, ids)
  let weights = new Float32Array(count * n),
    next = weights.slice()
  for (let i = 0; i < count; i++) {
    const [a, b, f] = bind(vertices[3 * i], vertices[3 * i + 1], vertices[3 * i + 2], arms[i])
    weights[i * n + a] = 1 - f
    weights[i * n + b] = f
  }

  for (const i of links) degree[i]++
  for (let pass = 0; pass < 8; pass++) {
    next.fill(0)
    for (let i = 0; i < links.length; i += 3) {
      for (let j = 0; j < 3; j++) {
        const dst = links[i + j] * n,
          b = links[i + ((j + 1) % 3)] * n,
          c = links[i + ((j + 2) % 3)] * n
        for (let k = 0; k < n; k++) next[dst + k] += weights[b + k] + weights[c + k]
      }
    }
    for (let i = 0; i < count; i++) {
      const factor = 0.31 / (degree[i] || 1)
      for (let k = i * n; k < (i + 1) * n; k++) next[k] = weights[k] * 0.38 + next[k] * factor
    }
    const tmp = weights
    weights = next
    next = tmp
  }
  const indices = new Uint16Array(4 * count),
    values = new Float32Array(4 * count)
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < n; k++) {
      const w = weights[ids[i] * n + k]
      if (!w) continue
      let j = i * 4 + 3
      if (w <= values[j]) continue
      while (j > i * 4 && w > values[j - 1]) {
        indices[j] = indices[j - 1]
        values[j] = values[j - 1]
        j--
      }
      indices[j] = k
      values[j] = w
    }
  }
  g.setAttribute('skinIndex', new T.BufferAttribute(indices, 4))
  g.setAttribute('skinWeight', new T.BufferAttribute(values, 4))
  const map = material.map
  if (map) {
    map.minFilter = T.LinearMipmapLinearFilter
    map.generateMipmaps = true
  }
  return new T.Mesh(
    g,
    new T.MeshStandardMaterial({ name: 'Kan Yırtıcısı', map, roughness: 0.82, side: T.DoubleSide }),
  )
}
