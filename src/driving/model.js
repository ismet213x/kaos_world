import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { clamp } from '../core/config.js'
const V = T.Vector3
const axle = [-1.44, 1.26],
  sides = [-1, 1]
function group(parent, x = 0, y = 0, z = 0) {
  const o = new T.Group()
  parent.add(o)
  o.position.set(x, y, z)
  return o
}
// This GLB is a single welded mesh. Preserve UVs/normals, and share one set of
// vertex buffers across the two vehicles. Local forward is -Z.
export function bodyParts(source) {
  const parts = []
  if (!source) return parts
  const bounds = new T.Box3().setFromObject(source, true)
  const center = bounds.getCenter(new V())
  const k = 4.8 / (bounds.max.z - bounds.min.z)
  source.traverse((o) => {
    if (!o.isMesh) return
    const g = o.geometry
      .clone()
      .applyMatrix4(o.matrixWorld)
      .translate(-center.x, -bounds.min.y, -center.z)
      .rotateY(Math.PI)
      .scale(k, k, k)
    const pos = g.attributes.position,
      index = g.index?.array,
      lists = Array.from({ length: 6 }, () => [])
    const at = (i) => (index ? index[i] : i)
    const v = new V(),
      p = new V()
    for (let i = 0; i < (index?.length ?? pos.count); i += 3) {
      v.setScalar(0)
      for (let j = i; j < i + 3; j++) v.add(p.fromBufferAttribute(pos, at(j)))
      const { x, y, z } = v.multiplyScalar(1 / 3)
      // Strip the scan's fused steering wheel, seats, dash and windshield
      // grille. Keep the original paint, hood, mirrors, pillars and roof.
      if (y > 0.48 && y < 1.59 && z > -0.985 && z < 1.25 && Math.abs(x) < 0.717) continue
      if (y > 1.145 && y < 1.59 && z > -1.12 && z < -0.29 && Math.abs(x) < 0.702) continue
      if (x < -0.63 && z > -0.82 && z < 0.26 && y > 1.2 && y < 1.61) continue
      if (x < -0.864 && z > -0.82 && z < -0.44 && y > 1.068) continue
      const rear = z > 0 ? 1 : 0
      let part = 0
      if (Math.abs(x) > 0.56 && Math.hypot(y - 0.385, z - axle[rear]) < 0.398)
        part = 2 + rear * 2 + Number(x > 0)
      else if (x < -0.64 && z > -0.86 + Math.max(0, y - 1.17) * 1.14 && z < 0.26 && y > 0.46 && y < 1.59)
        part = 1
      lists[part].push(at(i), at(i + 1), at(i + 2))
    }
    lists.forEach((indices, part) => {
      if (!indices.length) return
      const geo = new T.BufferGeometry()
      for (const key of Object.keys(g.attributes)) geo.setAttribute(key, g.attributes[key])
      geo.setIndex(indices)
      parts.push({ geo, mat: o.material, part })
    })
  })
  return parts
}
const trim = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.76 })
// One small grain map shared by the dash, trim, wheel and upholstery.
function grain() {
  const data = new Uint8Array(128 * 128 * 4)
  for (let i = 0; i < data.length; i += 4) {
    const n = 184 + Math.random() * 71
    data[i] = data[i + 1] = data[i + 2] = n
    data[i + 3] = 255
  }
  const map = new T.DataTexture(data, 128, 128)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipMapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}
trim.map = grain()
trim.roughnessMap = trim.map
const black = 0x18191b,
  padded = 0x303136,
  metal = 0x79776f,
  leather = 0x583b31
function batch(parent, build) {
  const gs = []
  function add(g, x, y, z, color, rx = 0, ry = 0, rz = 0) {
    g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z)
    const c = new T.Color(color),
      n = g.attributes.position.count,
      buf = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) c.toArray(buf, 3 * i)
    g.setAttribute('color', new T.BufferAttribute(buf, 3))
    gs.push(g.index ? g.toNonIndexed() : g)
  }
  build(
    (x, y, z, w, h, d, c, rx, ry, rz) =>
      add(new RoundedBoxGeometry(w, h, d, 1, 0.012), x, y, z, c, rx, ry, rz),
    add,
  )
  const geometry = mergeGeometries(gs)
  const { position, uv } = geometry.attributes
  for (let i = 0; i < position.count; i++) {
    const z = position.getZ(i)
    uv.setXY(i, (position.getX(i) + z * 0.56) * 1.7, (position.getY(i) + z * 0.82) * 1.7)
  }
  const mesh = new T.Mesh(geometry, trim)
  parent.add(mesh)
  return mesh
}
function instruments(parent) {
  const canvas = document.createElement('canvas')
  canvas.width = 768
  canvas.height = 320
  const c = canvas.getContext('2d')
  c.fillStyle = '#101216'
  c.fillRect(0, 0, 768, 320)
  for (const x of [180, 588]) {
    c.save()
    c.translate(x, 164)
    const dial = c.createRadialGradient(0, 0, 5, 0, 0, 154)
    for (const [t, color] of [
      [0, '#303435'],
      [0.72, '#12161a'],
      [0.92, '#07090b'],
      [0.95, '#8b8573'],
      [1, '#1e1f22'],
    ])
      dial.addColorStop(t, color)
    c.fillStyle = dial
    c.beginPath()
    c.arc(0, 0, 154, 0, Math.PI * 2)
    c.fill()
    for (let i = 0; i <= 30; i++) {
      const a = (i * Math.PI) / 20 + 2.35
      c.fillStyle = i > 24 ? '#ed663b' : '#ebe4c6'
      c.save()
      c.rotate(a)
      c.fillRect(119, 0, i % 5 ? 9 : 20, i % 5 ? 3 : 6)
      c.restore()
      c.textAlign = 'center'
      c.font = 'bold 24px Arial'
      if (i % 5 === 0) c.fillText(x === 180 ? i * 4 : i / 5, 97 * Math.cos(a), 97 * Math.sin(a) + 8)
    }
    c.fillText(x === 180 ? 'km/sa' : '×1000', 0, 74)
    c.restore()
  }
  c.fillStyle = '#eabd73'
  c.font = 'bold 32px monospace'
  c.fillText('KAOS', 345, 133)
  c.fillRect(347, 171, 74, 6)
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  const panel = new T.Mesh(new T.PlaneGeometry(0.38, 0.158), new T.MeshBasicMaterial({ map: tex }))
  panel.position.set(-0.38, 0.992, -0.636)
  parent.add(panel)
  return [-0.481, -0.279].map((x) => {
    const axis = group(parent, x, 0.99, -0.633)
    const needle = new T.Mesh(
      new T.BoxGeometry(0.064, 0.004, 0.003),
      new T.MeshBasicMaterial({ color: 0xff542f }),
    )
    needle.position.x = 0.029
    axis.add(needle)
    return axis
  })
}
function tripComputer(parent) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 192
  const ctx = canvas.getContext('2d')
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.generateMipmaps = false
  map.minFilter = T.LinearFilter
  const screen = new T.Mesh(
    new T.PlaneGeometry(0.334, 0.125),
    new T.MeshBasicMaterial({ map, toneMapped: false }),
  )
  screen.position.set(0.016, 0.822, -0.536)
  parent.add(screen)
  let last = -1
  return (car, hunt) => {
    const speed = Math.round(Math.abs(car.speed) * 3.6)
    const active = hunt.remaining > 0
    const seconds = Math.ceil(hunt.remaining || hunt.cooldown)
    const reverse = car.speed < -0.05
    const key = (((seconds * 5 + hunt.score) * 2 + Number(active)) * 2 + Number(reverse)) * 128 + speed
    if (last === key) return
    last = key
    ctx.fillStyle = '#091514'
    ctx.fillRect(0, 0, 512, 192)
    ctx.fillStyle = '#324443'
    ctx.fillRect(205, 22, 3, 148)
    ctx.textAlign = 'center'
    ctx.fillStyle = '#bbe8cd'
    ctx.font = 'bold 94px monospace'
    ctx.fillText(speed, 102, 111)
    ctx.font = 'bold 34px Arial'
    ctx.fillText(reverse ? 'GERİ' : 'km/sa', 102, 159)
    ctx.fillStyle = active ? '#ffb75f' : '#bed1b6'
    ctx.font = 'bold 42px Arial'
    ctx.fillText('SÜRÜ AVI', 360, 66)
    ctx.font = 'bold 46px Arial'
    ctx.fillText(
      active ? hunt.score + '/3   ' + seconds + ' sn' : seconds ? seconds + ' sn' : 'H  KORNA',
      360,
      130,
    )
    ctx.fillStyle = '#304643'
    ctx.fillRect(235, 151, 250, 9)
    ctx.fillStyle = '#ffc36a'
    ctx.fillRect(235, 151, 250 * (active ? hunt.remaining / 25 : 1 - seconds / 60), 9)
    map.needsUpdate = true
  }
}
export function buildCar(scene, parts) {
  const root = group(scene),
    suspension = group(root, 0, 0.5),
    chassis = group(suspension, 0, -0.5),
    body = group(chassis),
    door = group(chassis, -0.82, 0.49, -0.86)
  const wheels = axle.flatMap((z) => sides.map((s) => group(root, 0.745 * s, 0.385, z)))
  const nodes = [body, door, ...wheels]
  for (const { part, geo, mat } of parts) {
    const mesh = new T.Mesh(geo, mat),
      node = nodes[part]
    mesh.position.copy(node.position).negate()
    mesh.castShadow = mesh.receiveShadow = true
    node.add(mesh)
  }
  if (!parts.length) {
    batch(body, (box) => {
      box(0, 0.71, 0, 1.68, 0.62, 4.36, 0x8d2420)
      box(0, 1.6, 0.32, 1.65, 0.1, 2.2, black)
    })
    for (const node of wheels)
      batch(node, (_, add) =>
        add(new T.CylinderGeometry(0.38, 0.38, 0.27, 20), 0, 0, 0, black, 0, 0, Math.PI / 2),
      )
  }
  const handle = group(door, -0.076, 0.544, 0.99)
  batch(handle, (box) => {
    box(0, 0, 0, 0.038, 0.035, 0.187, metal)
    for (const s of sides) box(0.022, 0, 0.081 * s, 0.057, 0.046, 0.028, black)
  })
  batch(door, (box) => {
    box(0.086, 0.31, 0.56, 0.117, 0.64, 1.1, padded)
    box(0.146, 0.41, 0.582, 0.013, 0.235, 0.89, 0x43352e)
    box(0.149, 0.545, 0.56, 0.018, 0.013, 1.06, metal)
    box(0.157, 0.48, 0.38, 0.025, 0.086, 0.258, black)
    box(0.17, 0.32, 0.64, 0.12, 0.084, 0.58, black)
    box(0.16, 0.49, 0.36, 0.056, 0.038, 0.18, metal)
    box(0.035, 0.857, 1.065, 0.053, 0.51, 0.052, black)
    box(-0.093, 0.67, 0.234, 0.204, 0.049, 0.062, black)
    box(-0.153, 0.73, 0.234, 0.17, 0.113, 0.071, black)
    box(-0.153, 0.731, 0.272, 0.148, 0.093, 0.009, metal)
    box(0.034, 1.08, 0.745, 0.07, 0.056, 0.68, black)
    box(0.038, 0.873, 0.235, 0.076, 0.608, 0.072, black, 0.827)
  })
  const cabin = group(chassis)
  batch(cabin, (box, add) => {
    box(0, 0.43, 0.23, 1.56, 0.08, 2.42, black)
    box(0, 1.603, 0.46, 1.5, 0.056, 1.81, padded)
    for (const s of sides) {
      box(s * 0.38, 0.586, 0.29, 0.57, 0.17, 0.59, leather)
      box(s * 0.38, 0.903, 0.53, 0.58, 0.67, 0.12, leather, 0.16)
      box(s * 0.38, 1.295, 0.6, 0.31, 0.22, 0.11, padded)
      box(s * 0.726, 1.36, -0.644, 0.076, 0.68, 0.086, black, 0.84)
      box(s * 0.746, 1.27, 0.29, 0.061, 0.67, 0.086, black)
      box(s * 0.757, 0.845, 0.83, 0.056, 0.55, 0.99, padded)
    }
    box(0.752, 0.83, -0.26, 0.061, 0.59, 1.12, padded)
    box(0, 0.878, -0.862, 1.57, 0.39, 0.42, padded)
    box(0, 1.06, -0.865, 1.59, 0.062, 0.475, 0x29282a)
    box(0, 1.036, -0.623, 1.53, 0.014, 0.012, 0x6b5240)
    for (const side of [-1, 1]) {
      box(side * 0.389, 1.093, -0.908, 0.516, 0.008, 0.069, black)
      for (let i = -8; i <= 8; i++)
        box(side * 0.389 + i * 0.027, 1.098, -0.908, 0.004, 0.004, 0.063, 0x514e49)
    }
    box(-0.38, 1.097, -0.737, 0.471, 0.036, 0.292, black, -0.095)
    for (const x of [-0.605, -0.155]) box(x, 0.992, -0.637, 0.019, 0.176, 0.067, black)
    box(0, 1.073, -1.095, 1.49, 0.086, 0.3, 0x571c1a, -0.055)
    for (const s of sides) {
      box(s * 0.37, 1.13, -1.13, 0.57, 0.017, 0.027, black, 0, 0.075)
      box(s * 0.39, 1.12, -1.112, 0.25, 0.017, 0.018, padded, 0, -0.15)
    }
    box(0, 0.92, -0.637, 1.53, 0.018, 0.023, metal)
    box(-0.38, 0.985, -0.665, 0.43, 0.196, 0.048, black)
    box(-0.38, 0.84, -0.517, 0.12, 0.12, 0.32, black, 0.22)
    box(0.394, 0.81, -0.641, 0.39, 0.195, 0.029, black)
    box(0.394, 0.81, -0.62, 0.374, 0.18, 0.026, 0x403d3a)
    box(0.394, 0.863, -0.605, 0.158, 0.038, 0.014, black)
    box(0.394, 0.869, -0.595, 0.116, 0.012, 0.014, metal)
    box(0.394, 0.987, -0.631, 0.404, 0.09, 0.037, 0x574439)
    box(0.394, 0.985, -0.61, 0.389, 0.007, 0.007, metal)
    for (const x of [-0.68, -0.06, 0.115, 0.645]) {
      box(x, 1, -0.636, 0.145, 0.096, 0.024, black)
      for (let i = 0; i < 4; i++) box(x, 0.975 + 0.016 * i, -0.619, 0.125, 0.006, 0.012, metal)
    }
    box(0.016, 0.776, -0.602, 0.357, 0.258, 0.112, 0x242323)
    box(0.016, 0.822, -0.545, 0.345, 0.136, 0.014, black)
    box(0.016, 0.69, -0.541, 0.32, 0.082, 0.012, black)
    for (const x of [-0.105, 0.137]) {
      add(new T.CylinderGeometry(0.036, 0.036, 0.021, 24), x, 0.697, -0.523, metal, Math.PI / 2)
      add(new T.CylinderGeometry(0.03, 0.03, 0.023, 24), x, 0.697, -0.516, black, Math.PI / 2)
      box(x, 0.717, -0.501, 0.004, 0.013, 0.004, 0xdac6a7)
    }
    for (let i = -1; i <= 1; i++)
      box(0.016 + i * 0.043, 0.699, -0.525, 0.036, 0.03, 0.026, i ? 0x58534b : 0xae3523)
    box(0, 0.54, -0.1, 0.22, 0.19, 0.64, black)
    box(0, 0.723, -0.27, 0.03, 0.23, 0.03, metal)
    add(new T.CylinderGeometry(0.025, 0.073, 0.098, 12), 0, 0.673, -0.27, 0x2a2928)
    add(new T.SphereGeometry(0.043, 20, 12), 0, 0.855, -0.27, black)
    add(new T.CylinderGeometry(0.034, 0.034, 0.009, 20), 0, 0.871, -0.27, metal)
  })
  const gauges = instruments(cabin)
  const column = group(cabin, -0.38, 0.865, -0.36)
  column.rotation.x = -0.34
  const wheel = group(column)
  batch(wheel, (box, add) => {
    add(new T.TorusGeometry(0.18, 0.017, 12, 52), 0, 0, 0, black)
    for (const a of [-0.17, Math.PI + 0.17, -Math.PI / 2]) {
      box(0.105 * Math.cos(a), 0.105 * Math.sin(a), 0, 0.141, 0.036, 0.024, padded, 0, 0, a)
      box(0.115 * Math.cos(a), 0.115 * Math.sin(a), 0.012, 0.095, 0.012, 0.006, metal, 0, 0, a)
    }
    add(new T.TorusGeometry(0.174, 0.002, 6, 60), 0, 0, 0.015, 0x926344)
    add(new T.CylinderGeometry(0.068, 0.075, 0.046, 28), 0, 0, 0.014, black, Math.PI / 2)
    add(new T.TorusGeometry(0.031, 0.003, 8, 32), 0, 0, 0.038, metal)
    for (const s of sides) box(0.009 * s, 0, 0.039, 0.007, 0.039, 0.004, 0xd2ad6a, 0, 0, -s * 0.49)
    box(0, 0.18, 0, 0.018, 0.037, 0.039, 0xca5224)
  })
  const shadow = new T.Mesh(
    new T.PlaneGeometry(1.67, 3.99),
    new T.MeshBasicMaterial({ color: 0x120e0c, transparent: true, opacity: 0.55, depthWrite: false }),
  )
  root.add(shadow)
  shadow.position.y = 0.018
  shadow.rotation.x = -Math.PI / 2
  const display = tripComputer(cabin)
  return {
    root,
    suspension,
    body,
    door,
    handle,
    wheels,
    wheel,
    gauges,
    cabin,
    display,
    legs: driverLegs(cabin),
  }
}

// The shoe rotates about its heel. Point the shin at the ankle and solve
// the knee from the two leg lengths so the trousers stay joined in motion.
function driverLegs(cabin) {
  const driver = group(cabin)
  const denim = 0x323c44,
    seam = 0x212a30,
    stitch = 0x907354
  batch(driver, (box, add) => {
    add(new T.SphereGeometry(1, 24, 16).scale(0.208, 0.12, 0.148), -0.38, 0.758, 0.305, denim)
    for (const s of sides) {
      add(new T.SphereGeometry(1, 16, 12).scale(0.102, 0.099, 0.139), -0.38 + s * 0.107, 0.746, 0.271, denim)
    }
    add(new T.CylinderGeometry(0.18, 0.2, 0.085, 24).scale(1, 1, 0.64), -0.38, 0.837, 0.344, 0x2c211c)
    box(-0.38, 0.844, 0.224, 0.078, 0.043, 0.012, 0x716552)
    add(new T.CylinderGeometry(0.191, 0.203, 0.16, 24).scale(1, 1, 0.67), -0.38, 0.939, 0.351, 0x26292b)
  })
  const pedal = (x, width) => {
    const pivot = group(cabin, x, 0.68, -0.65)
    batch(pivot, (box) => {
      box(0, -0.054, 0.019, 0.022, 0.116, 0.021, metal, -0.33)
      box(0, -0.101, 0.043, width, 0.087, 0.018, black, -0.28)
      for (let i = -2; i <= 2; i++)
        box(0, -0.101 + i * 0.014, 0.054 - i * 0.004, width - 0.01, 0.005, 0.005, metal)
    })
    return pivot
  }
  const brake = pedal(-0.348, 0.104),
    gas = pedal(-0.208, 0.065)
  const legs = sides.map((s) => {
    const hip = new V(-0.38 + s * 0.107, 0.746, 0.252)
    const thigh = group(driver),
      calf = group(driver),
      shoe = group(driver)
    batch(thigh, (box, add) => {
      const rings = [
        [0.098, -0.02],
        [0.1, 0.051],
        [0.096, 0.13],
        [0.089, 0.21],
        [0.085, 0.28],
        [0.08, 0.32],
        [0.082, 0.33],
        [0.077, 0.348],
        [0.079, 0.37],
        [0.074, 0.39],
        [0.076, 0.426],
      ]
      add(
        new T.LatheGeometry(
          rings.map(([r, y]) => new T.Vector2(r, y)),
          22,
        ),
        0,
        0,
        0,
        denim,
      )
      add(new T.SphereGeometry(0.08, 20, 14), 0, 0.426, 0, denim)
      box(s * 0.079, 0.188, 0.044, 0.019, 0.159, 0.091, 0x283238, 0, -s * 0.52)
      box(s * 0.084, 0.159, 0.046, 0.023, 0.064, 0.097, 0x394149, 0, -s * 0.52)
      box(s * 0.087, 0.185, 0.05, 0.019, 0.003, 0.094, stitch, 0, -s * 0.52)
      for (let j = 0; j < 3; j++)
        add(
          new T.TorusGeometry(0.078 - j * 0.002, 0.006, 8, 22),
          0,
          0.32 + j * 0.031,
          0,
          j === 1 ? seam : denim,
          1.48 + j * 0.09,
        )
    })
    batch(calf, (box, add) => {
      add(new T.CylinderGeometry(0.056, 0.077, 0.412, 18), 0, 0.204, 0, denim)
      add(new T.CylinderGeometry(0.063, 0.061, 0.046, 18), 0, 0.367, 0, seam)
      box(s * 0.065, 0.177, 0, 0.006, 0.25, 0.012, seam)
    })
    batch(shoe, (box, add) => {
      box(0, 0.008, -0.057, 0.102, 0.022, 0.24, black)
      box(0, 0.046, -0.051, 0.099, 0.069, 0.223, 0x45392d)
      add(new T.CylinderGeometry(0.058, 0.051, 0.101, 14), 0, 0.09, 0.005, 0x322b26)
      for (let j = 0; j < 4; j++)
        box(0, 0.081, -0.058 - j * 0.02, 0.069, 0.008, 0.008, 0x91836c, 0, j % 2 ? 0.16 : -0.16)
    })
    return { s, hip, thigh, calf, shoe }
  })
  const knee = new V(),
    ankle = new V(),
    line = new V(),
    bend = new V()
  function segment(node, from, to, length) {
    line.subVectors(to, from)
    node.position.copy(from)
    node.scale.y = line.length() / length
    node.quaternion.setFromUnitVectors(up, line.normalize())
  }
  return (car, sit) => {
    driver.visible = sit > 0
    driver.position.y = -0.185 * (1 - sit)
    brake.rotation.x = 0.41 * car.brake
    gas.rotation.x = 0.37 * car.throttle
    if (!driver.visible) return
    const overBrake = clamp(car.brake * 1.55)
    for (const { s, hip, thigh, calf, shoe } of legs) {
      const right = s === 1,
        press = right ? Math.max(car.brake, car.throttle) : 0
      const slide = right ? overBrake : 0
      const enter = clamp((sit - (right ? 0 : 0.32)) / 0.68)
      shoe.position.set(
        right ? -0.226 - 0.095 * slide : -0.553,
        0.481 + 0.022 * Math.sin(slide * Math.PI),
        -0.431 - 0.03 * press,
      )
      shoe.rotation.set(0.36 - 0.29 * press, right ? -0.11 + 0.28 * slide : 0.08, 0)
      ankle.set(0, 0.066, 0).applyQuaternion(shoe.quaternion).add(shoe.position)
      line.subVectors(ankle, hip)
      const dist = line.length(),
        along = (dist * dist + 0.426 ** 2 - 0.412 ** 2) / (2 * dist)
      line.normalize()
      bend.set(0.33 * s + car.lateral * 0.12, 1, 0)
      bend.addScaledVector(line, -bend.dot(line)).normalize()
      knee
        .copy(hip)
        .addScaledVector(line, along)
        .addScaledVector(bend, Math.sqrt(Math.max(0, 0.426 ** 2 - along ** 2)))
      segment(thigh, hip, knee, 0.426)
      segment(calf, knee, ankle, 0.412)
      thigh.visible = calf.visible = shoe.visible = enter > 0
      thigh.position.y -= 0.11 * (sit - enter)
      calf.position.y -= 0.11 * (sit - enter)
      shoe.position.y -= 0.11 * (sit - enter)
    }
  }
}

const skin = new T.MeshStandardMaterial({ color: 0xac7660, roughness: 0.8 })
const armGeo = new T.CylinderGeometry(0.036, 0.062, 1, 14),
  up = new V(0, 1, 0)
const a = new V(),
  b = new V(),
  v = new V()
export function driverHands(scene, geometry) {
  return sides.map((s) => {
    const hand = new T.Mesh(geometry, skin),
      arm = new T.Mesh(armGeo, skin)
    scene.add(hand, arm)
    hand.scale.set(s * 1.1, 1.1, 1.1)
    return (car, cam, reach, grip) => {
      const left = s < 0
      hand.visible = arm.visible = left ? reach > 0 || grip > 0 : grip > 0
      if (!hand.visible) return
      const f = left && reach > 0 ? reach : grip
      a.set(0.265 * s, -0.4, -0.04)
        .applyQuaternion(cam.quaternion)
        .add(cam.position)
      if (left && reach > 0) {
        car.handle.getWorldPosition(b)
        car.door.getWorldQuaternion(hand.quaternion)
        b.addScaledVector(v.set(-1, 0, 0).applyQuaternion(hand.quaternion), 0.036)
        hand.rotateY(-Math.PI / 2)
        hand.rotateZ(1.53)
      } else {
        b.set(s * 0.173, 0.047, 0.008).applyMatrix4(car.wheel.matrixWorld)
        car.wheel.getWorldQuaternion(hand.quaternion)
        hand.rotateZ(-s * 0.24)
      }
      hand.position.copy(a).lerp(b, f)
      hand.position.y -= 0.09 * Math.sin(f * Math.PI)
      const curl = clamp(f * 1.45 - 0.43) * 3.77
      hand.morphTargetInfluences.forEach((_, i, arr) => (arr[i] = Math.max(0, 1 - Math.abs(i + 1 - curl))))
      b.set(0.037 * s, -0.011, 0.092)
        .applyQuaternion(hand.quaternion)
        .add(hand.position)
      a.set(0.27 * s, -0.43, 0.065)
        .applyQuaternion(cam.quaternion)
        .add(cam.position)
      if (grip > 0) a.lerp(v.set(-0.38 + 0.257 * s, 0.967, 0.31).applyMatrix4(car.cabin.matrixWorld), grip)
      arm.position.lerpVectors(a, b, 0.5)
      v.subVectors(b, a)
      arm.scale.y = v.length() + 0.023
      arm.quaternion.setFromUnitVectors(up, v.normalize())
    }
  })
}
