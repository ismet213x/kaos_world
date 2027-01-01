import * as T from 'three'
import { HALF, SIZE, lairs, towns, farms, police, clamp, mix, smooth } from '../core/config.js'
import { materials } from '../core/assets.js'
import { fuelStops } from '../core/config.js'
const step = 2.5,
  N = SIZE / step + 1
const grid = new Float32Array(N * N),
  roadDist = new Float32Array(N * N).fill(160),
  grade = new Float32Array(N * N),
  trail = new Float32Array(N * N).fill(100)
const nodes = [
  [0, 10, 90],
  [0, 10, 0],
  [0, 10, -80],
  [0, 19, -178],
  [0, 25, -225],
  [-80, 37, -255],
  [-172, 50, -206],
  [-290, 65, -214],
  [-350, 78, -287],
  [-350, 81, -338],
  [-350, 84, -380],
  [-350, 88, -423],
  [-350, 91, -460],
  [-265, 97, -545],
  [-170, 83, -580],
  [-80, 69, -540],
  [0, 62, -540],
  [90, 54, -540],
  [215, 49, -485],
  [352, 38, -450],
  [390, 30, -385],
  [390, 30, -300],
  [390, 30, -220],
  [338, 22, -100],
  [390, 16, 55],
  [390, 16, 120],
  [390, 16, 183],
  [333, 26, 285],
  [217, 25, 355],
  [70, 21, 313],
  [0, 14, 205],
]
export const roads = [curve(nodes, true)]
function curve(arr, loop = false) {
  let c = new T.CatmullRomCurve3(
    arr.map((p) => new T.Vector3(...p)),
    loop,
  )
  return c.getSpacedPoints(Math.ceil(c.getLength() / 1.6))
}
export const trails = [...farms, ...lairs].map((f) => {
  const end = new T.Vector3(f.x, f.h, f.z)
  const start = roads[0].reduce((a, b) => (a.distanceTo(end) < b.distanceTo(end) ? a : b))
  return curve([start.toArray(), [(start.x + f.x) / 2 + 17, f.h, (start.z + f.z) / 2 + 25], end.toArray()])
})
function index(i, j) {
  return i + N * j
}
function raster(path, dist, r) {
  for (const p of path) {
    const i = Math.round((p.x + HALF) / step),
      j = Math.round((p.z + HALF) / step)
    for (let a = i - r; a <= i + r; a++)
      for (let b = j - r; b <= j + r; b++) {
        const k = index(a, b),
          d = Math.hypot(a * step - HALF - p.x, b * step - HALF - p.z)
        if (d < dist[k]) {
          dist[k] = d
          if (dist === roadDist) grade[k] = p.y
        }
      }
  }
}

export function groundType(x, z) {
  const k = index(Math.round((x + HALF) / step), Math.round((z + HALF) / step))
  return roadDist[k] < 5 ? 'road' : grid[k] > 65 ? 'rock' : 'grass'
}
export function nearRoad(x, z) {
  return roadDist[index(Math.round((x + HALF) / step), Math.round((z + HALF) / step))]
}
export function generate() {
  raster(roads[0], roadDist, 43)
  for (const t of trails) raster(t, trail, 4)
  const pads = [...towns, ...police, ...farms]
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = index(i, j),
        x = i * step - HALF,
        z = j * step - HALF
      const r = Math.max(Math.abs(x), Math.abs(z))
      const n =
        Math.sin(x * 0.023 + Math.sin(z * 0.042)) * Math.cos(z * 0.025) +
        0.43 * Math.sin(z * 0.057 + x * 0.033) +
        0.23 * Math.cos(x * 0.092 - z * 0.071) +
        0.12 * Math.sin(x * 0.21) * Math.sin(z * 0.17)
      const ridges = Math.abs(Math.sin(x * 0.009 - z * 0.006) * Math.cos(z * 0.013 + x * 0.002))
      const f =
        0.55 * Math.sin(x * 0.027 + z * 0.015) +
        0.25 * Math.cos(x * 0.053 + z * 0.033) +
        0.14 * Math.sin(x * 0.116 - z * 0.094) +
        0.06 * Math.cos(z * 0.232 + x * 0.211)
      let y =
        9 +
        3 * n +
        smooth((r - 70) / 310) * (12 + 11 * n + 44 * ridges) +
        smooth((r - 480) / 230) * (67 + 40 * f + 51 * ridges) +
        smooth((r - 680) / 70) * 58
      y = mix(y, grade[k], smooth((97 - roadDist[k]) / 89))
      for (const p of pads) {
        const town = p.zoneType === 'town',
          size = town ? 45 : p.zoneType === 'police' ? 19 : 10
        const d = Math.max(Math.abs(x - p.x), Math.abs(z - p.z)) - size
        if (d > 60) continue
        const weight = smooth(1 - d / 60)
        let level = p.h
        if (p === towns[1]) {
          const f = clamp((z - p.z) / 16, -2, 1)
          level -= 2 * f
        }
        y = mix(
          y,
          level,
          weight * (town || d <= 0 ? 1 : Math.max(smooth(1 - d / 20), smooth((roadDist[k] - 6) / 11))),
        )
      }
      for (const site of lairs) {
        const d = Math.hypot(x-site.x,z-site.z)
        if (d < 78) y = mix(y, site.h, smooth((78-d)/46))
      }
      for (const p of fuelStops) {
        const d = Math.max(Math.abs(x-p.x)-18, Math.abs(z-p.z)-17)
        if (d < 21) y = mix(y, p.h, smooth(1-d/21))
      }
      grid[k] = y
    }
}
// Interpolate the very triangles emitted below, including diagonal seams.
export function getTerrainHeight(x, z) {
  const a = clamp((x + HALF) / step, 0, N - 1.00001),
    b = clamp((z + HALF) / step, 0, N - 1.00001)
  const i = Math.floor(a),
    j = Math.floor(b),
    u = a - i,
    v = b - j,
    k = index(i, j)
  return u + v <= 1
    ? grid[k] * (1 - u - v) + grid[k + 1] * u + grid[k + N] * v
    : grid[k + N + 1] * (u + v - 1) + grid[k + 1] * (1 - v) + grid[k + N] * (1 - u)
}
// Distant sectors share sparse indices. Preserve every edge vertex along sector seams.
function reducedGrid(stride) {
  const idx = []
  const at = (x, z) => x + 51 * z
  for (let x = 0; x < 50; x += stride)
    for (let z = 0; z < 50; z += stride) {
      const X = x + stride,
        Z = z + stride
      if (x && z && X < 50 && Z < 50) {
        idx.push(at(x, z), at(x, Z), at(X, z), at(X, z), at(x, Z), at(X, Z))
        continue
      }
      const mid = at(x + Math.floor(stride / 2), z + Math.floor(stride / 2))
      for (const [start, end, step] of [
        [at(x, z), at(x, Z), x === 0 ? 51 : 51 * stride],
        [at(x, Z), at(X, Z), Z === 50 ? 1 : stride],
        [at(X, Z), at(X, z), X === 50 ? -51 : -51 * stride],
        [at(X, z), at(x, z), z === 0 ? -1 : -stride],
      ]) {
        for (let k = start; k !== end; k += step) idx.push(mid, k, k + step)
      }
    }
  return new T.Uint16BufferAttribute(idx, 1)
}
export function terrain(scene) {
  const medium = reducedGrid(2),
    far = reducedGrid(5),
    sectors = []
  const m = new T.MeshStandardMaterial({ roughness: 0.98 })
  const fallback = new T.DataTexture(new Uint8Array([100, 90, 70, 255]), 1, 1)
  fallback.needsUpdate = true
  m.onBeforeCompile = (s) => {
    for (const id of ['grass', 'rock', 'road'])
      for (const [key, tag] of [
        ['map', 'D'],
        ['normalMap', 'N'],
        ['roughnessMap', 'R'],
      ])
        s.uniforms[id + tag] = { value: materials[id][key] || fallback }
    s.vertexShader =
      'attribute vec2 dist;varying vec2 path;varying vec3 wp;varying float slope;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nwp=position;path=dist;slope=1.-normal.y;',
      )
    s.fragmentShader =
      `varying vec2 path;varying vec3 wp;varying float slope;
 uniform sampler2D grassD,rockD,roadD,grassN,rockN,roadN,grassR,rockR,roadR;
 ` +
      s.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
 vec2 u=wp.xz*.29+wp.y*.095;
 float n=sin(dot(wp.xz,vec2(.42,.31)))*sin(.29*wp.x)+.5*sin(wp.z*.81);
 float stone=smoothstep(.065,.39,slope+max(0.,wp.y-50.)*.003+.045*n);
 float paved=1.-smoothstep(4.35,4.65,path.x+.045*n);
 float dirt=max(1.-smoothstep(4.8,7.2,path.x+n*.36),1.-smoothstep(.85,2.6,path.y+.24*n));
 vec3 g=mix(texture2D(grassD,u).rgb,texture2D(grassD,u*.41).rgb,.32)*vec3(.79,.82,.64);
 vec3 r=mix(texture2D(rockD,u*.67).rgb,texture2D(rockD,u*.24).rgb,.36);
 r*=vec3(.53,.55,.58);vec3 base=mix(mix(g,r,stone),r*vec3(.74,.55,.39),dirt);
 diffuseColor.rgb=mix(base,texture2D(roadD,u).rgb*.58,paved)*(.94+.07*n);
 `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `float roughnessFactor=.68+.32*mix(mix(texture2D(grassR,u).g,texture2D(rockR,u*.67).g,stone),texture2D(roadR,u).g,paved);`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
 vec3 bump=mix(mix(texture2D(grassN,u).xyz,texture2D(rockN,u*.67).xyz,stone),texture2D(roadN,u).xyz,paved)*2.-1.;
 normal=normalize(normal+mat3(viewMatrix)*vec3(bump.x,0.,bump.y)*.37);`,
        )
  }
  for (let a = 0; a < N - 1; a += 50)
    for (let b = 0; b < N - 1; b += 50) {
      const pos = [],
        d = [],
        idx = []
      for (let j = 0; j <= 50; j++)
        for (let i = 0; i <= 50; i++) {
          const k = index(a + i, b + j),
            l = i + 51 * j
          pos.push((a + i) * step - HALF, grid[k], (b + j) * step - HALF)
          d.push(roadDist[k], trail[k])
          if (i < 50 && j < 50) idx.push(l, l + 51, l + 1, l + 1, l + 51, l + 52)
        }
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
      g.setAttribute('dist', new T.Float32BufferAttribute(d, 2))
      g.setIndex(idx)
      g.computeVertexNormals()
      const mesh = new T.Mesh(g, m)
      mesh.receiveShadow = true
      scene.add(mesh)
      sectors.push({ x: (a + 25) * step - HALF, z: (b + 25) * step - HALF, g, full: g.index })
    }
  let lastX = Infinity,
    lastZ = Infinity
  return (x, z) => {
    if ((x - lastX) ** 2 + (z - lastZ) ** 2 < 36) return
    lastX = x
    lastZ = z
    for (const s of sectors) {
      const d = (s.x - x) ** 2 + (s.z - z) ** 2
      s.g.setIndex(d < 142 ** 2 ? s.full : d < 275 ** 2 ? medium : far)
    }
  }
}
