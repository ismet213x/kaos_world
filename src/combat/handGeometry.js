import * as T from 'three'
import { clamp, smooth as smoothCurl } from '../core/config.js'
const V = T.Vector3
// Bake Kor's weighted hand into grip, fist and spread poses once. The same
// knuckle pivots, skin weights and topology are used for each interpolation.
export function buildHand(scene, sidearm = false) {
  scene.updateMatrixWorld(true)
  const mesh = scene.getObjectByName('Cube001')
  const wrist = scene.getObjectByName('PalmR').getWorldPosition(new V())
  const local = (v) => {
    const { x, y, z } = v.sub(wrist)
    return new V(0.034 - 0.267 * x + 0.964 * y, z - 0.01, 0.086 + 0.964 * x + 0.267 * y)
  }
  const { skinIndex, skinWeight } = mesh.geometry.attributes
  const index = mesh.geometry.index
  const entries = [],
    triangles = [],
    remap = new Map(),
    welded = new Map()
  const p = new V()
  for (let i = 0; i < index.count; i += 3) {
    const tri = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
    if (!tri.every((j) => mesh.localToWorld(mesh.getVertexPosition(j, p)).x < -0.56)) continue
    for (const j of tri) {
      if (!remap.has(j)) {
        const v = local(mesh.localToWorld(mesh.getVertexPosition(j, p)))
        const key = v
          .toArray()
          .map((x) => Math.round(x * 1e5))
          .join(',')
        if (!welded.has(key)) {
          welded.set(key, entries.length)
          entries.push([j, v])
        }
        remap.set(j, welded.get(key))
      }
      triangles.push(remap.get(j))
    }
  }
  // The exported hand's triangles face into the palm. Restore outside-facing
  // winding after baking to avoid rendering the inside of the palm and wrist.
  for (let i = 0; i < triangles.length; i += 3) {
    const b = triangles[i + 1]
    triangles[i + 1] = triangles[i + 2]
    triangles[i + 2] = b
  }
  // Bake a short sequence of actual joint arcs. Interpolating a fully bent
  // finger directly to a straight one would collapse its middle phalanges.
  const adjacent = entries.map(() => new Set())
  for (let i = 0; i < triangles.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const a = triangles[i + k],
        b = triangles[i + ((k + 1) % 3)]
      adjacent[a].add(b)
      adjacent[b].add(a)
    }
  }
  const poses = []
  const colors = []
  for (const [, v] of entries) {
    const ridge = Math.cos(287 * (v.y - 0.005 - v.z * 0.047))
    const knuckle = Math.exp(-(((v.z + 0.037) / 0.021) ** 2)) * clamp((v.x - 0.03) * 85)
    const tendon = (ridge * 0.17 + 0.035) * Math.exp(-((v.z / 0.043) ** 2)) * clamp((v.x - 0.03) * 90)
    const palm = clamp((0.035 - v.x) * 85) * smoothCurl((0.08 - Math.abs(v.z)) / 0.046)
    const fold =
      palm *
      (0.13 +
        0.15 * Math.exp(-(((v.z + 0.005 + 0.015 * Math.sin(v.y * 42)) / 0.0038) ** 2)) +
        0.083 * Math.exp(-(((v.z - 0.028 + 0.28 * v.y) / 0.0023) ** 2)))
    const wristVein =
      Math.exp(-(((v.y + 0.009 + 0.026 * Math.sin(v.z * 32) + 0.002 * Math.sin(v.z * 142)) / 0.0025) ** 2)) *
      smoothCurl((v.z + 0.034) / 0.065) *
      smoothCurl((0.084 - v.z) / 0.022)
    // Nail bed on Kor's thumb and soft joint creases in the palm texture.
    const thumb = v.y > 0.044 && v.z > -0.052
    const nail = thumb ? smoothCurl((v.x - 0.047) / 0.005) * smoothCurl((v.y - 0.062) / 0.007) : 0
    const joint = thumb ? 0 : Math.exp(-(((v.z + 0.069 - 0.005 * ridge) / 0.004) ** 2)) * 0.23
    colors.push(
      1 + tendon - fold - joint + nail * 0.27 - 0.21 * wristVein,
      1 - 0.24 * knuckle + tendon - fold - joint + nail * 0.43 - 0.1 * wristVein,
      1 - 0.24 * knuckle + tendon - fold * 0.84 - joint + nail * 0.35,
    )
  }
  for (let stage = 0; stage <= (sidearm ? 6 : 7); stage++) {
    // Bend at the knuckles and lay the finger pads across a flat wooden lip.
    const ledge = stage === 7
    const curl = ledge ? 0.5 : stage / 6
    const rotations = new Map()
    for (const finger of ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb']) {
      const thumb = finger === 'Thumb'
      // The revolver has a curved backstrap. Extend the index through the
      // guard and lay the thumb along the frame instead of the fist pose.
      const trigger = sidearm && finger === 'Index'
      const grip = ledge ? [1.38, 0.23, 0.14] : trigger ? [0.39, 1.11, 0.69] : [0.96, 1.25, 0.89]
      const closed = trigger ? [0.74, 1.55, 0.96] : [1.54, 1.76, 1.48]
      // Redirect each bone in a common palm space. Rotating a splayed finger
      // around the knuckle alone leaves the next two hinges outside the finger.
      const rest = [1, 2, 3, 4].map((i) =>
        local(scene.getObjectByName('mixamorigRightHand' + finger + i).getWorldPosition(new V())),
      )
      const pivot = rest[0].clone()
      const align = new T.Quaternion()
      let angle = 0
      const fan = smoothCurl(curl * 2)
      const close = smoothCurl(2 * curl - 1)
      const hook = { Index: -0.045, Middle: 0, Ring: 0.06, Pinky: 0.105, Thumb: 0 }[finger]
      for (let i = 0; i < 3; i++) {
        const bone = scene.getObjectByName('mixamorigRightHand' + finger + (i + 1))
        const bind = rest[i + 1].clone().sub(rest[i])
        const length = bind.length()
        bind.normalize()
        angle += 0.075 * (1 - fan) + grip[i] * fan + (closed[i] - grip[i] + hook) * close
        let dir
        if (thumb) {
          const around = [
            [-0.75, 0.3, -0.59],
            [-0.66, -0.37, -0.65],
            [0.04, -0.89, -0.45],
          ]
          const tucked = [
            [-0.6, 0.28, -0.75],
            [-0.73, -0.41, -0.55],
            [0.09, -0.86, -0.5],
          ]
          dir = new V(...around[i]).lerp(new V(...tucked[i]), close).normalize()
          if (sidearm) {
            const thumbPath = [
              [-0.95, 0.11, -0.28],
              [-0.49, 0.05, -0.87],
              [-0.04, -0.19, -0.98],
            ]
            dir.set(...thumbPath[i]).normalize()
          }
          dir.lerp(bind, 1 - fan).normalize()
        } else {
          dir = new V(-Math.sin(angle), bind.y * (1 - fan) + hook * 0.13 * fan, -Math.cos(angle)).normalize()
        }
        // Solve incrementally to retain the nail/palm orientation past 180 degrees.
        const delta = new T.Quaternion().setFromUnitVectors(bind.clone().applyQuaternion(align), dir)
        align.premultiply(delta)
        const shift = rest[i].clone().applyQuaternion(align).negate().add(pivot)
        rotations.set(bone, new T.Matrix4().makeRotationFromQuaternion(align).setPosition(shift))
        pivot.addScaledVector(dir, length * (thumb ? 1 - 0.012 * close : i === 2 ? 1 - 0.235 * close : 1))
        if (i === 2)
          rotations.set(scene.getObjectByName('mixamorigRightHand' + finger + 4), rotations.get(bone))
      }
    }
    const coords = [],
      uv = []
    for (const [j, v] of entries) {
      const sum = new V()
      for (let k = 0; k < 4; k++) {
        const m = rotations.get(mesh.skeleton.bones[skinIndex.getComponent(j, k)])
        if (m) p.copy(v).applyMatrix4(m)
        sum.addScaledVector(m ? p : v, skinWeight.getComponent(j, k))
      }
      const cuff = clamp((v.z - 0.03) / 0.055)
      coords.push(sum.x + (sum.x - 0.034) * cuff * 0.2, sum.y * (1 + 0.09 * cuff), sum.z)
      uv.push(v.y * 7 + v.x * 3, v.z * 7)
    }
    // Stabilize the web between thumb and index. Smooth the displacement,
    // not the bind geometry, to keep the silhouette and knuckle ridges.
    const filtered = coords.slice()
    for (let pass = 0; pass < 6; pass++) {
      for (let j = 0; j < entries.length; j++) {
        const v = entries[j][1]
        if (v.z > 0.055) continue
        const blend = 0.38 + 0.34 * smoothCurl((v.y - 0.012) / 0.017) * smoothCurl((v.z + 0.07) / 0.04)
        let dx = 0,
          dy = 0,
          dz = 0
        for (const n of adjacent[j]) {
          const u = entries[n][1]
          dx += coords[3 * n] - u.x
          dy += coords[3 * n + 1] - u.y
          dz += coords[3 * n + 2] - u.z
        }
        const size = adjacent[j].size
        filtered[3 * j] = coords[3 * j] * (1 - blend) + (v.x + dx / size) * blend
        filtered[3 * j + 1] = coords[3 * j + 1] * (1 - blend) + (v.y + dy / size) * blend
        filtered[3 * j + 2] = coords[3 * j + 2] * (1 - blend) + (v.z + dz / size) * blend
      }
      for (let j = 0; j < coords.length; j++) coords[j] = filtered[j]
    }
    // Settle high-curvature folds at the knuckles without thinning the wrist.
    for (let pass = 0; pass < 3; pass++) {
      for (let j = 0; j < entries.length; j++) {
        const v = entries[j][1]
        const bend = smoothCurl((0.043 - v.z) / 0.066) * curl
        if (!bend) continue
        for (let k = 0; k < 3; k++) {
          let mean = 0
          for (const n of adjacent[j]) mean += coords[3 * n + k]
          const l = 3 * j + k
          filtered[l] = coords[l] + (mean / adjacent[j].size - coords[l]) * bend * 0.52
        }
      }
      for (let j = 0; j < coords.length; j++) coords[j] = filtered[j]
    }
    for (let j = 0; j < entries.length; j++) {
      const [, v] = entries[j]
      if (v.z < -0.04) {
        const close = smoothCurl((-0.04 - v.z) / 0.032) * smoothCurl(curl * 2 - 1)
        coords[3 * j] -= 0.0015 * close
        coords[3 * j + 2] -= 0.003 * close * smoothCurl((-0.068 - v.z) / 0.026)
        // Stop the distal pads at the palm instead of driving them through it.
        const pad = smoothCurl((-0.078 - v.z) / 0.015) * close
        if (coords[3 * j] > 0.013) coords[3 * j] -= pad * 0.81 * (coords[3 * j] - 0.013)
        coords[3 * j + 1] -= (coords[3 * j + 1] + 0.006) * 0.169 * close
        // Restore the soft pad volume lost by linear blending along each curl.
        // Use the exported finger axes while still away from the shared web.
        const finger = mesh.skeleton.bones[skinIndex.getX(entries[j][0])].name
        const middle = finger.includes('Index')
          ? 0.021
          : finger.includes('Middle')
            ? 0.003
            : finger.includes('Ring')
              ? -0.015
              : -0.033
        const padWidth = smoothCurl((-0.051 - v.z) / 0.022) * close
        coords[3 * j + 1] += (coords[3 * j + 1] - middle) * 0.34 * padWidth
        coords[3 * j] += (coords[3 * j] - 0.013) * 0.23 * padWidth
      }
      // The index folds against the pad at the root of the thumb in a closed fist.
      const x = coords[3 * j] - 0.016,
        z = coords[3 * j + 2] + 0.021
      const press =
        smoothCurl((curl - 0.57) / 0.43) *
        smoothCurl((coords[3 * j + 1] - 0.007) / 0.017) *
        smoothCurl((0.036 - Math.hypot(x, z)) / 0.021)
      coords[3 * j] -= 0.7 * x * press
      coords[3 * j + 2] -= 0.6 * z * press
      coords[3 * j + 1] += 0.003 * press
      // The original game mesh has a flat back. Raise the four metacarpal
      // heads and draw shallow tendon valleys when the fist tightens.
      const dorsal = smoothCurl((v.x - 0.034) / 0.014) * smoothCurl((0.075 - v.z) / 0.04) * curl
      const ridge = Math.cos(287 * (v.y - 0.005 - 0.047 * v.z))
      const ridgeHeight = Math.exp(-(((v.z + 0.036) / 0.016) ** 2))
      coords[3 * j] += dorsal * ((0.003 + 0.005 * ridge) * ridgeHeight + 0.0018 * ridge)
      coords[3 * j + 2] -= dorsal * ridgeHeight * (0.002 + 0.0024 * ridge)
      if (v.y > 0.03 && v.z > -0.037 && v.z < 0.05) {
        const tuck =
          smoothCurl((curl - 0.55) / 0.45) *
          smoothCurl((v.y - 0.03) / 0.016) *
          smoothCurl((0.05 - v.z) / 0.044)
        coords[3 * j + 2] -= 0.009 * tuck
        coords[3 * j] += 0.005 * tuck
      }
    }
    const g = new T.BufferGeometry()
    g.setIndex(triangles)
    g.setAttribute('position', new T.Float32BufferAttribute(coords, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    g.computeVertexNormals()
    poses.push(g)
  }
  const [grip, ...targets] = poses
  grip.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  for (const name of ['position', 'normal'])
    grip.morphAttributes[name] = targets.map((g) => g.attributes[name])
  return grip
}
