import * as T from 'three'
import { random } from '../core/config.js'
let cache
export function furnitureMaterials() {
  if (cache) return cache
  cache = {}
  const n = 256,
    rng = random(2469)
  // Grey albedo is multiplied by the per-instance finish. The linear map
  // packs height in red and microsurface roughness in green.
  for (const kind of ['veneer', 'textile', 'enamel', 'hardware', 'glass', 'tile']) {
    const surfaces = [0, 1].map(() => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = n
      const ctx = canvas.getContext('2d')
      return { ctx, data: ctx.createImageData(n, n) }
    })
    const cloth = kind === 'textile',
      wood = kind === 'veneer',
      metal = kind === 'hardware',
      glass = kind === 'glass'
    const dust = new Float32Array(256)
    for (let i = 0; i < dust.length; i++) dust[i] = rng()
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const t = (x * Math.PI) / 128,
          u = (y * Math.PI) / 128
        const cloud =
          Math.sin(2 * t + Math.sin(u * 3)) + Math.cos(4 * u + Math.sin(t)) + Math.sin(t * 5 + 3 * u)
        const stripe = wood
          ? Math.sin(65 * u + cloud * 3 + Math.sin(4 * t + u) * 4) * 0.32 +
            Math.sin(17 * u + cloud) * 0.32 +
            dust[y] * 0.6
          : cloth
            ? 0.38 * Math.sin(t * 91) + 0.4 * Math.cos(u * 96)
            : metal
              ? cloud * 0.21
              : 0
        const dirt = (rng() - 0.5) * (glass ? 0.07 : 0.3) + cloud * 0.034 + stripe * 0.18
        const grout = kind === 'tile' && (x % 64 < 2 || y % 64 < 2)
        const v = grout ? 115 : 218 + dirt * 92
        const j = (x + y * n) * 4
        surfaces[0].data.data.set([v, v - 2, v - 4, 255], j)
        surfaces[1].data.data.set(
          [grout ? 12 : 123 + dirt * 177, glass ? 105 + dirt * 75 : 232 - dirt * 66, 0, 255],
          j,
        )
      }
    const [map, relief] = surfaces.map(({ ctx, data }) => {
      ctx.putImageData(data, 0, 0)
      const tex = new T.CanvasTexture(ctx.canvas)
      tex.wrapS = tex.wrapT = T.RepeatWrapping
      tex.anisotropy = 2
      return tex
    })
    map.colorSpace = T.SRGBColorSpace
    cache[kind] = new T.MeshStandardMaterial({
      map,
      roughnessMap: relief,
      bumpMap: relief,
      bumpScale: glass ? 0.00012 : 0.0024,
      roughness: glass ? 0.65 : 0.96,
      metalness: metal ? 0.38 : 0,
    })
  }
  return cache
}
