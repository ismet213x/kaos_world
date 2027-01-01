import * as T from 'three'
import { smooth } from '../core/config.js'

// Bind landmarks in the original, already posed scans. The rear heel of
// the walking figure is lifted, and the face is leaning to its left.
export const streetBind = [
  [0, 0.52, 0],
  [0, 0.57, 0.003],
  [0.005, 0.691, 0.019],
  [0.027, 0.828, 0.075],
  [0.043, 0.855, 0.129],
  [0.107, 0.789, 0.011],
  [0.145, 0.634, 0.012],
  [0.181, 0.49, 0.052],
  [0.051, 0.495, 0.039],
  [0.071, 0.319, 0.137],
  [0.102, 0.046, 0.119],
  [-0.09, 0.829, 0.057],
  [-0.158, 0.666, 0.008],
  [-0.179, 0.54, 0.041],
  [-0.05, 0.49, -0.024],
  [-0.071, 0.31, -0.045],
  [-0.077, 0.094, -0.19],
]
// Only use the donor's intact arm and the two torn trouser legs. The
// missing arm uses the opposite sleeve mirrored in joint space.
export const tornBind = [
  [0, 0.532, -0.02],
  [0, 0.59, -0.02],
  [0, 0.718, -0.026],
  [0, 0.88, 0],
  [0, 0.94, 0],
  [0.13, 0.837, -0.046],
  [0.19, 0.688, -0.065],
  [0.244, 0.537, -0.019],
  [0.069, 0.495, -0.019],
  [0.127, 0.291, -0.031],
  [0.164, 0.052, -0.077],
  [-0.13, 0.837, -0.046],
  [-0.19, 0.688, -0.065],
  [-0.244, 0.537, -0.019],
  [-0.069, 0.495, 0.016],
  [-0.136, 0.303, 0.075],
  [-0.213, 0.056, 0.107],
]
function sleeveEdge(y, z) {
  return 0.106 + (0.65 - y) * 0.27 + 0.13 * z
}

// The left sleeve and jacket are welded in the scan. Split the bridging
// triangles only below the armpit. Fold each open border back onto a
// separate inner seam, keeping the original UVs on both sides.
export function freeSleeve(g) {
  const { position: p, uv } = g.attributes,
    idx = g.index.array
  const vertices = Array.from(p.array),
    coords = Array.from(uv.array),
    faces = []
  const seams = new Map()
  function seam(i, arm) {
    if (p.getY(i) >= 0.718) return i
    if (seams.has(i)) return seams.get(i)
    const y = p.getY(i),
      z = 0.009
    const n = vertices.length / 3
    vertices.push(sleeveEdge(y, z) + (arm ? 0.006 : -0.006), y, z)
    coords.push(uv.getX(i), uv.getY(i))
    seams.set(i, n)
    return n
  }
  const arm = (i) => p.getX(i) > sleeveEdge(p.getY(i), p.getZ(i))
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t],
      b = idx[t + 1],
      c = idx[t + 2]
    if (
      Math.min(p.getY(a), p.getY(b), p.getY(c)) >= 0.718 ||
      Math.max(p.getY(a), p.getY(b), p.getY(c)) < 0.506 ||
      (arm(a) === arm(b) && arm(b) === arm(c))
    ) {
      faces.push(a, b, c)
      continue
    }
    for (let k = 0; k < 3; k++) {
      const i = idx[t + k],
        j = idx[t + ((k + 1) % 3)]
      if (arm(i) !== arm(j)) continue
      const m = seam(i, arm(i)),
        n = seam(j, arm(j))
      if (n !== j) faces.push(i, j, n)
      if (m !== i) faces.push(i, n, m)
    }
  }
  g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(coords, 2))
  g.deleteAttribute('normal')
  g.setIndex(faces)
  g.computeVertexNormals()
}

// A projected outline still crosses the loose jacket at the wrist.
// Flood beneath the armpits, welding UV seam duplicates by position.
export function armIslands(g) {
  const p = g.attributes.position,
    ix = g.index.array,
    ids = new Map()
  const parent = Uint32Array.from({ length: p.count }, (_, i) => {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v * 1e5)).join('/')
    if (!ids.has(key)) ids.set(key, i)
    return ids.get(key)
  })
  function root(i) {
    while (i !== parent[i]) i = parent[i] = parent[parent[i]]
    return i
  }
  for (let i = 0; i < ix.length; i++) {
    const a = ix[i],
      b = ix[i % 3 === 2 ? i - 2 : i + 1]
    if (Math.max(p.getY(a), p.getY(b)) < 0.69) parent[root(a)] = root(b)
  }
  const votes = new Int32Array(p.count)
  for (let i = 0; i < p.count; i++) votes[root(i)] += Math.abs(p.getX(i)) > 0.13 ? 1 : -1
  return parent.map((_, i) => +(votes[root(i)] > 0))
}

export function streetWeights(torn, x, y, z, arm) {
  const left = x > 0,
    side = Math.abs(x)
  const k = left ? 5 : 11
  const edge = torn
    ? 0.139 + (0.7 - y) * 0.16
    : left
      ? sleeveEdge(y, z)
      : 0.104 + 0.034 * smooth((0.684 - y) / 0.081)
  const armBottom = torn ? 0.375 : left ? 0.368 : 0.422
  const pit = torn ? 0.725 : 0.718
  if (y > armBottom && y < pit && (!torn && y < 0.69 ? arm : side > edge)) {
    const elbow = torn ? 0.688 : left ? 0.634 : 0.666,
      wrist = torn ? 0.537 : left ? 0.49 : 0.54
    if (y < wrist + 0.044) return [k + 1, k + 2, smooth((wrist + 0.036 - y) / 0.063)]
    return [k, k + 1, smooth((elbow + 0.047 - y) / 0.091)]
  }
  // The chin projects in front of the collar. Follow the sloping neckline
  // so severing the head leaves the jacket on the shoulders.
  const neckPlane = y + 0.44 * (z - 0.085) - 0.4 * Math.max(0, Math.abs(x - 0.037) - 0.047)
  if (!torn && y > 0.806 && (neckPlane > 0.856 || z > 0.137)) {
    return [3, 4, Math.max(smooth((y - 0.855) / 0.041), smooth((z - 0.106) / 0.039))]
  }
  if (y >= pit) {
    const amount =
      smooth((side - (torn ? 0.079 : 0.058)) / (torn ? 0.087 : 0.069)) *
      (1 - smooth((y - (torn ? 0.86 : 0.808)) / 0.058))
    if (amount > 0) return [2, k, amount]
    return [2, 3, smooth((neckPlane - 0.808) / 0.053)]
  }
  if (y < 0.54) {
    const l = left ? 8 : 14
    if (y > 0.39) return [l, 0, smooth((y - 0.411 + 0.022 * (1 - smooth(side / 0.055))) / 0.114)]
    const knee = torn ? 0.296 : left ? 0.319 : 0.31
    const ankle = torn ? 0.071 : left ? 0.084 : 0.128
    if (y < 0.197) return [l + 1, l + 2, smooth((ankle + 0.043 - y) / 0.073)]
    return [l + 1, l, smooth((y - knee + 0.06) / 0.124)]
  }
  if (y < 0.6) return [0, 1, smooth((y - 0.54) / 0.06)]
  return [1, 2, smooth((y - 0.6) / 0.101)]
}
