export { Box3 } from 'three'

// Compare actual skinned edges against the source mesh. Absolute extension
// catches spikes even on small triangles split at UV seams.
export function inspectSkins(pool) {
  const report = []
  for (const [r, v] of pool.used) {
    const o = r.root.position
    let low = Infinity,
      hi = -Infinity,
      longest = 0
    const edges = []
    for (const mesh of v.parts) {
      if (!mesh.visible) continue
      const { position: p } = mesh.geometry.attributes,
        idx = mesh.geometry.index
      const pts = Array.from({ length: p.count }, (_, i) => mesh.getVertexPosition(i, o.clone()).sub(o))
      const source = Array.from({ length: p.count }, (_, i) => o.clone().fromBufferAttribute(p, i))
      const fmt = (v) =>
        v
          .toArray()
          .map((n) => Math.round(n * 1000))
          .join('/')
      let max = -Infinity,
        span
      for (let i = 0; i < idx.count; i++) {
        const a = idx.getX(i),
          b = idx.getX(i % 3 === 2 ? i - 2 : i + 1)
        low = Math.min(low, pts[a].y)
        hi = Math.max(hi, pts[a].y)
        const length = pts[a].distanceTo(pts[b])
        longest = Math.max(longest, length)
        const delta = length - source[a].distanceTo(source[b])
        if (delta > max) {
          max = delta
          span = [a, b]
        }
      }
      edges.push([mesh.material.name, Math.round(max * 1000), ...span.map((i) => fmt(source[i]))])
    }
    report.push({ model: r.model, low, hi, longest, edges, mixer: !!r.playback })
  }
  return report
}
