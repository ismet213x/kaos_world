import * as T from 'three'

// Cross sections run from the bottom up. UV seam at the back, nose at u=.5.
// Profiles specify normalized height, width, depth and forward offset.
function loft(profile, columns = 16, sculpt = null) {
  const xyz = [],
    uv = [],
    faces = []
  for (let j = 0; j < profile.length; j++) {
    const [v, w, d = w, z = 0] = profile[j]
    for (let i = 0; i <= columns; i++) {
      const u = i / columns,
        a = (u - 0.5) * 2 * Math.PI
      const p = { x: 0.5 * w * Math.sin(a), y: v - 0.5, z: z + 0.5 * d * Math.cos(a) }
      if (sculpt) sculpt(p, a, v, u, i, j)
      xyz.push(p.x, p.y, p.z)
      uv.push(u, v)
      const k = j * (columns + 1) + i
      if (j && i) faces.push(k - columns - 2, k - columns - 1, k, k - columns - 2, k, k - 1)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(faces)
  g.computeVertexNormals()
  const n = g.attributes.normal
  for (let j = 0; j < profile.length; j++) {
    const k = j * (columns + 1),
      l = k + columns
    const v = new T.Vector3()
      .fromBufferAttribute(n, k)
      .add(new T.Vector3().fromBufferAttribute(n, l))
      .normalize()
    n.setXYZ(k, v.x, v.y, v.z)
    n.setXYZ(l, v.x, v.y, v.z)
  }
  return g
}
const sq = (x) => x * x
const bell = (x, c, r) => Math.exp(-sq((x - c) / r))
function skull(p, a, v) {
  const x = Math.abs(a),
    front = bell(a, 0, 0.99)
  const eye = bell(x, 0.414, 0.257) * bell(v, 0.496, 0.067)
  const ridge = bell(x, 0.396, 0.345) * bell(v, 0.572 + 0.027 * x, 0.052)
  const cheek = bell(x, 0.66, 0.28) * bell(v, 0.408, 0.078)
  const hollow = bell(x, 0.85, 0.296) * bell(v, 0.289, 0.112)
  const bridge = bell(a, 0, 0.14) * bell(v, 0.465, 0.145)
  const tip = bell(a, 0.012, 0.152) * bell(v, 0.343, 0.051)
  const nostril = bell(x, 0.169, 0.066) * bell(v, 0.326, 0.034)
  const crease = bell(x, 0.28 + (0.32 - v) * 0.95, 0.058) * bell(v, 0.256, 0.081)
  const muzzle = bell(a, 0, 0.38) * bell(v, 0.211, 0.067)
  const mouth = bell(a, 0, 0.54) * bell(v, 0.118, 0.064)
  p.z +=
    front * 0.03 -
    0.115 * eye +
    0.093 * ridge +
    0.048 * cheek -
    0.062 * hollow +
    0.123 * bridge +
    0.151 * tip +
    0.052 * nostril -
    0.024 * crease +
    0.038 * muzzle -
    0.096 * mouth
  p.z +=
    0.022 * bell(x, 0.38, 0.25) * (bell(v, 0.456, 0.019) + bell(v, 0.53, 0.021)) -
    0.02 * bell(x, 0.4, 0.32) * bell(v, 0.435, 0.013)
  p.x *= 1 - 0.183 * hollow + 0.053 * cheek
  p.y += front * (0.005 * Math.sin(9 * a + v * 18) + 0.015 * Math.sin(4 * a) * bell(v, 0.17, 0.15))
}
function uniform(profile, rows) {
  profile = profile.map(([v, w, d = w, z = 0]) => [v, w, d, z])
  const list = []
  for (let i = 0; i <= rows; i++) {
    const v = i / rows
    let b = 1
    while (b < profile.length - 1 && profile[b][0] < v) b++
    const lo = profile[b - 1],
      hi = profile[b]
    list.push(lo.map((n, k) => T.MathUtils.lerp(n, hi[k], (v - lo[0]) / (hi[0] - lo[0]))))
  }
  return list
}
function wrinkle(p, a, v) {
  const folds =
    0.018 * Math.sin(36 * v + 4 * Math.sin(2 * a)) +
    0.012 * Math.sin(52 * v + 5 * a) +
    0.012 * Math.cos(9 * a + v * 4)
  p.x *= 1 + folds
  p.z *= 1 + folds
  p.y += 0.009 * Math.cos(6 * a + v * 7)
}
function ragged(p, a, v) {
  wrinkle(p, a, v)
  if (v < 0.18)
    p.y +=
      (0.029 * Math.cos(11 * a) + 0.016 * Math.sin(23 * a) - 0.068 * Math.max(0, Math.cos(a * 7)) ** 7) *
      (1 - v / 0.18)
}
const head = [
  [0, 0.13, 0.24, 0.035],
  [0.095, 0.62, 0.61, 0.034],
  [0.22, 0.78, 0.75, 0.024],
  [0.4, 0.93, 0.87, 0.016],
  [0.54, 0.955, 0.94, -0.008],
  [0.69, 1, 0.982, -0.044],
  [0.8, 0.926, 0.91, -0.057],
  [0.9, 0.72, 0.69, -0.064],
  [0.966, 0.425, 0.424, -0.068],
  [1, 0, 0, -0.08],
]
const ribs = [
  [0, 0.02],
  [0.025, 0.76, 0.74],
  [0.2, 0.82, 0.87],
  [0.52, 0.98, 1],
  [0.72, 1, 0.95],
  [0.81, 0.95, 0.83],
  [0.89, 0.69, 0.69, -0.035],
  [0.98, 0.35, 0.5, -0.045],
  [1, 0.01],
]
const muscle = [
  [0, 0],
  [0.05, 0.54],
  [0.22, 0.69],
  [0.46, 0.88],
  [0.64, 1],
  [0.85, 0.952],
  [0.95, 0.77],
  [1, 0],
]
const sleeve = [
  [0, 0.01],
  [0.016, 0.882],
  [0.075, 0.901],
  [0.108, 0.82],
  [0.16, 0.927],
  [0.37, 0.95],
  [0.68, 1],
  [0.84, 0.94],
  [0.96, 0.66],
  [1, 0.03],
]
const digit = [
  [0, 0],
  [0.065, 0.65],
  [0.21, 0.78],
  [0.29, 0.84],
  [0.4, 0.78],
  [0.58, 0.94],
  [0.74, 0.92],
  [0.92, 1],
  [1, 0],
]
function lobe(p, a, v) {
  const k =
    1 + 0.085 * Math.cos(5 * a + v * 3) + 0.036 * Math.sin(7 * a - v * 8) + 0.025 * Math.cos(8 * a + 21 * v)
  p.x = p.x * k + 0.035 * Math.sin(8 * v)
  p.z = p.z * k - 0.19 * v * v
}
export const sculpt = {
  skull: loft(uniform(head, 39), 64, skull),
  mandible: loft(
    [
      [0, 0, 0, 0.28],
      [0.09, 0.37, 0.44, 0.18],
      [0.34, 0.68, 0.67, 0.11],
      [0.65, 0.92, 0.89, 0],
      [0.9, 1, 0.87, -0.018],
      [1, 0.02],
    ],
    22,
    (p, a, v) => {
      p.y += 0.067 * Math.sin(4 * a) * v
      p.z += 0.041 * Math.cos(3 * a) * v
    },
  ),
  hair: loft(
    [
      [0, 0.84],
      [0.24, 1],
      [0.55, 0.92],
      [0.83, 0.69],
      [0.96, 0.31],
      [1, 0],
    ],
    52,
    (p, a, v) => {
      p.y += (0.45 * Math.cos(a) + 0.108 * Math.sin(21 * a) + 0.072 * Math.cos(7 * a)) * (1 - v)
    },
  ),
  neck: loft(
    [
      [0, 0, 0, -0.21],
      [0.24, 0.88, 0.69, -0.14],
      [0.38, 0.78, 0.74, -0.09],
      [0.52, 0.69],
      [0.83, 0.72],
      [1, 0.57],
    ],
    16,
    (p, a, v) => {
      p.z += 0.044 * Math.cos(5 * a + v * 1.4)
    },
  ),
  chest: loft(uniform(ribs, 16), 24, wrinkle),
  coat: loft(uniform(ribs, 15), 20, ragged),
  waist: loft(
    [
      [0, 0.01],
      [0.025, 0.92],
      [0.07, 0.952],
      [0.14, 0.865],
      [0.19, 0.887],
      [0.25, 0.84],
      [0.38, 0.916],
      [0.54, 0.904],
      [0.71, 0.988],
      [0.96, 1],
      [1, 0.03],
    ],
    24,
    ragged,
  ),
  trouser: loft(
    [
      [0, 0],
      [0.061, 0.68],
      [0.15, 0.79],
      [0.18, 0.73],
      [0.23, 0.88],
      [0.43, 0.887],
      [0.66, 1],
      [0.88, 0.94],
      [0.95, 0.84],
      [1, 0.02],
    ],
    16,
    wrinkle,
  ),
  shin: loft(
    [
      [0, 0.04],
      [0.04, 0.74],
      [0.09, 0.82],
      [0.13, 0.69],
      [0.18, 0.8],
      [0.26, 0.765],
      [0.53, 0.92, 0.98, -0.063],
      [0.65, 1, 1, -0.059],
      [0.82, 0.908],
      [0.94, 0.86],
      [1, 0.04],
    ],
    16,
    wrinkle,
  ),
  muscle: loft(muscle, 14),
  sleeve: loft(sleeve, 20, ragged),
  forearm: loft(
    [
      [0, 0],
      [0.06, 0.58],
      [0.16, 0.54],
      [0.34, 0.63],
      [0.55, 0.86],
      [0.72, 1],
      [0.84, 0.95],
      [0.94, 0.72],
      [1, 0.04],
    ],
    14,
  ),
  palm: loft(
    [
      [0, 0],
      [0.09, 0.88],
      [0.26, 1],
      [0.65, 0.94],
      [0.91, 0.69],
      [1, 0.08],
    ],
    12,
  ),
  claw: loft(digit, 8, (p, a, v) => {
    p.z += 0.85 * (1 - v) ** 2
  }),
  finger: loft(digit, 12),
  tooth: loft(
    [
      [0, 0.23],
      [0.18, 0.73],
      [0.77, 1],
      [1, 0.78],
    ],
    7,
  ),
  boot: loft(
    [
      [0, 0.012],
      [0.035, 0.955, 0.985],
      [0.35, 1, 1],
      [0.54, 0.976, 0.94, -0.02],
      [0.78, 0.84, 0.63, -0.148],
      [0.96, 0.76, 0.52, -0.19],
      [1, 0.01, 0.01, -0.2],
    ],
    16,
  ),
  sole: loft(
    [
      [0, 0.9, 0.94],
      [0.05, 0.976, 0.99],
      [0.81, 1, 1],
      [1, 0.91, 0.97],
    ],
    16,
    (p, a, v) => {
      p.y += 0.21 * Math.max(0, Math.cos(a)) ** 4
    },
  ),
  sac: loft(
    uniform(
      [
        [0, 0],
        [0.09, 0.38],
        [0.23, 0.61],
        [0.43, 0.88],
        [0.64, 0.74],
        [0.87, 0.53],
        [1, 0.34],
      ],
      16,
    ),
    24,
    lobe,
  ),
  glob: loft(
    [
      [0, 0.02],
      [0.15, 0.25],
      [0.34, 0.55],
      [0.55, 0.84],
      [0.74, 1],
      [0.88, 0.77],
      [0.96, 0.49],
      [1, 0.02],
    ],
    12,
    (p, a, v) => {
      lobe(p, a, v)
      p.z += 0.23 * v * v
      p.x += 0.14 * Math.sin(6 * a + v * 8)
    },
  ),
  drop: loft(
    [
      [0, 0],
      [0.25, 0.34],
      [0.74, 0.92],
      [0.89, 0.72],
      [1, 0],
    ],
    7,
  ),
}
export const distantLimb = loft(
  [
    [0, 0.08],
    [0.08, 0.69],
    [0.57, 1],
    [0.85, 0.91],
    [1, 0.05],
  ],
  8,
)
export const distantBody = loft(ribs, 10)
export const distantSkull = loft(head, 14, skull)
