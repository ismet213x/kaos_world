// Static broad phase plus a short list of hinged leaves.
export class Space {
  cells = new Map()
  doors = []
  ladders = []
  hangBars = []
  barCells = new Map()
  registerBar(bar) {
    bar.ax = bar.nz
    bar.az = -bar.nx
    this.hangBars.push(bar)
    const key = Math.floor(bar.x / 8) * 1000 + Math.floor(bar.z / 8)
    if (!this.barCells.has(key)) this.barCells.set(key, [])
    this.barCells.get(key).push(bar)
    return bar
  }
  barsNear(x, z, r, fn) {
    this.visit(x - r, z - r, x + r, z + r, (key) => {
      const bars = this.barCells.get(key)
      if (bars) for (const b of bars) if ((b.x - x) ** 2 + (b.z - z) ** 2 <= r * r) fn(b)
    })
  }
  box(x, y, z, w, h, d, material = 'cement', extra = {}) {
    const b = {
      x,
      y,
      z,
      w,
      h,
      d,
      x0: x - w / 2,
      x1: x + w / 2,
      z0: z - d / 2,
      z1: z + d / 2,
      top: y + h,
      material,
      ...extra,
    }
    this.visit(b.x0, b.z0, b.x1, b.z1, (k) => {
      if (!this.cells.has(k)) this.cells.set(k, [])
      this.cells.get(k).push(b)
    })
    return b
  }
  visit(x, z, X, Z, fn) {
    for (let i = Math.floor(x / 8); i <= Math.floor(X / 8); i++)
      for (let j = Math.floor(z / 8); j <= Math.floor(Z / 8); j++) fn(i * 1000 + j)
  }
  query = 0
  nearby(x, z, r = 2.6, out = [], player = false) {
    out.length = 0
    const tag = ++this.query
    for (let i = Math.floor((x - r) / 8); i <= Math.floor((x + r) / 8); i++)
      for (let j = Math.floor((z - r) / 8); j <= Math.floor((z + r) / 8); j++) {
        const cell = this.cells.get(i * 1000 + j)
        if (!cell) continue
        for (const b of cell) {
          if (b.query === tag || b.x1 <= x - r || b.x0 >= x + r || b.z1 <= z - r || b.z0 >= z + r) continue
          b.query = tag
          out.push(b)
        }
      }
    for (const d of this.doors)
      if (!(player && d.body.passPlayer) && Math.abs(x - d.x) < r + 2 && Math.abs(z - d.z) < r + 2)
        out.push(d.body)
    return out
  }
}
export function surface(b, x, z) {
  if (!b.slope) return b.top
  const f = b.axis === 'x' ? (x - b.x0) / b.w : (z - b.z0) / b.d
  return b.top + b.slope * (Math.min(1, Math.max(0, f)) - 0.5)
}
export function intersects(b, x, z, r = 0.31) {
  const dx = Math.max(b.x0 - x, 0, x - b.x1),
    dz = Math.max(b.z0 - z, 0, z - b.z1)
  return dx * dx + dz * dz < r * r - 1e-8
}
