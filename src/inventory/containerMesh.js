import * as T from 'three'

// The authored lid and case share triangles. Split those triangles only once,
// interpolating the original UVs and normals on both sides of the seam.
const cache = new WeakMap()
function split(mesh, seam) {
  const source = mesh.geometry
  if (cache.has(source)) return cache.get(source)
  const { position, normal, uv } = source.attributes
  const vertices = Array.from({ length: position.count }, (_, i) => [
    position.getX(i),
    position.getY(i),
    position.getZ(i),
    normal.getX(i),
    normal.getY(i),
    normal.getZ(i),
    uv.getX(i),
    uv.getY(i),
  ])
  const indices = source.index?.array
  const halves = [[], []]
  for (let i = 0; i < (indices?.length ?? vertices.length); i += 3) {
    const tri = [0, 1, 2].map((j) => vertices[indices ? indices[i + j] : i + j])
    const above = tri.filter((v) => v[1] >= seam).length
    if (!above || above === 3) {
      halves[above ? 1 : 0].push(...tri)
      continue
    }
    const polygons = [[], []]
    for (let j = 0; j < 3; j++) {
      const a = tri[j],
        b = tri[(j + 1) % 3]
      polygons[+(a[1] >= seam)].push(a)
      if (a[1] >= seam === b[1] >= seam) continue
      const t = (seam - a[1]) / (b[1] - a[1])
      const cut = a.map((v, k) => v + (b[k] - v) * t)
      for (const polygon of polygons) polygon.push(cut)
    }
    polygons.forEach((poly, side) => {
      for (let j = 2; j < poly.length; j++) halves[side].push(poly[0], poly[j - 1], poly[j])
    })
  }
  const material = mesh.material.clone()
  material.side = T.DoubleSide
  const pieces = halves.map((points) => {
    if (!points.length) return null
    const geometry = new T.BufferGeometry()
    const buffer = new T.InterleavedBuffer(new Float32Array(points.flat()), 8)
    geometry.setAttribute('position', new T.InterleavedBufferAttribute(buffer, 3, 0))
    geometry.setAttribute('normal', new T.InterleavedBufferAttribute(buffer, 3, 3))
    geometry.setAttribute('uv', new T.InterleavedBufferAttribute(buffer, 2, 6))
    return geometry
  })
  const result = { pieces, material }
  cache.set(source, result)
  return result
}

export function mountLid(o, parts, plastic) {
  const seam = plastic ? 0.92 : 0.65
  const { root, w, h, d } = o
  const hinge = new T.Group()
  hinge.position.set(0, h * seam, -d * (plastic ? 0.49 : 0.47))
  root.add(hinge)
  o.lid = hinge
  for (const { mesh } of parts) {
    const { pieces, material } = split(mesh, seam)
    pieces.forEach((geometry, side) => {
      if (!geometry) return
      const part = new T.Mesh(geometry, material)
      part.scale.set(w, h, d)
      part.receiveShadow = true
      if (side) part.position.copy(hinge.position).negate()
      ;(side ? hinge : root).add(part)
    })
  }
  o.tray.position.y = h * (plastic ? 0.048 : 0.126)
  for (const s of [-1, 1]) {
    const grip = new T.Group()
    grip.position.set(
      s * w * (plastic ? 0.29 : 0.217),
      h * (plastic ? 0.02 : 0.015),
      d * (plastic ? 0.985 : 0.88),
    )
    hinge.add(grip)
    o.handles.push(grip)
  }
}
