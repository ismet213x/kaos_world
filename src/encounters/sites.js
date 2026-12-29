import * as T from 'three'
import { arenaRadius, lairs, random } from '../core/config.js'
import { materials } from '../core/assets.js'

// Keep the inner 18 metres unobstructed for evasion, AI and the rescue shot.
export function buildLairs(b) {
  const previous = b.range
  b.range = 170
  for (const site of lairs) {
    const { x, z, h: y, color } = site,
      lord = site.id === 'overlord'
    const rand = random(lord ? 321 : 419)
    const base = lord ? 0x706365 : 0x758877,
      light = new T.Color(color)
    const floor = new T.CircleGeometry(18, 96)
    const pos = floor.attributes.position
    for (let i = 0; i < pos.count; i++) floor.attributes.uv.setXY(i, pos.getX(i) / 3, pos.getY(i) / 3)
    const surface = materials.cement.clone()
    surface.color.multiply(new T.Color(base))
    const group = new T.Group()
    group.position.set(x, y, z)
    const slab = new T.Mesh(floor, surface)
    slab.rotation.x = -Math.PI / 2
    slab.position.y = 0.014
    slab.receiveShadow = true
    group.add(slab)
    const inlay = new T.MeshBasicMaterial({
      color: light,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    })
    for (const r of [3.7, 4.05, 15.82, 16.04, arenaRadius]) {
      const ring = new T.Mesh(new T.RingGeometry(r - 0.056, r, 96), inlay)
      ring.rotation.x = -Math.PI / 2
      ring.position.y = 0.028
      group.add(ring)
    }
    b.scene.add(group)
    b.levels.push([group, x, z, 165])
    for (let i = 0; i < 48; i++) {
      const a = (Math.PI * i) / 24,
        s = Math.sin(a),
        c = Math.cos(a)
      const mark = (r, w, d, turn = 0) =>
        b.instance('cube', 'glow', x + s * r, y + 0.026, z + c * r, w, 0.012, d, color, a + turn)
      mark(16.84, 0.058, i % 4 ? 0.4 : 1.36)
      if (i % 4 === 0) {
        mark(3.12, 0.073, 1.13, 0.62)
        mark(3.12, 0.073, 1.13, -0.62)
      }
      if (i % 12 === 0) continue
      const X = x + s * 21,
        Z = z + c * 21
      if (lord) {
        const height = i % 3 === 0 ? 7.3 + rand() * 4 : 1 + rand() * 2
        b.instance('cube', 'rock', X, y + height / 2, Z, 2.35, height, 2.1, base, a)
        b.space.box(X, y, Z, 2.15, height, 2.1, 'rock')
        if (i % 3) continue
        for (const dy of [0.5, height * 0.68, height - 0.18])
          b.instance('cube', 'metal', X, y + dy, Z, 2.59, 0.29, 2.38, 0x907063, a)
        b.instance(
          'cube',
          'glow',
          X - s * 1.07,
          y + height * 0.47,
          Z - c * 1.07,
          0.16,
          height * 0.66,
          0.05,
          color,
          a,
        )
        for (const side of [-1, 1])
          b.instance(
            'stone',
            'rock',
            X + c * side * 0.71,
            y + height,
            Z - s * side * 0.71,
            0.53,
            1.95,
            0.48,
            0x493d40,
            a,
            0,
            side * 0.24,
          )
      } else if (i % 4 === 2) {
        const height = 4 + rand() * 4
        b.instance('tube', 'metal', X, y + height / 2, Z, 3.7, height, 3.7, 0x827e58)
        b.space.box(X, y, Z, 3.46, height, 3.46, 'metal')
        for (const f of [0.07, 0.28, 0.86, 0.98])
          b.instance('tube', 'metal', X, y + height * f, Z, 3.93, 0.19, 3.93, 0x493f37)
        b.instance('tube', 'glow', X, y + height * 0.83, Z, 3.74, 0.13, 3.74, color)
        for (const side of [-1, 1])
          b.instance(
            'tube',
            'metal',
            X + c * side * 0.88 - s * 1.64,
            y + height * 0.45,
            Z - s * side * 0.88 - c * 1.64,
            0.23,
            height * 0.92,
            0.23,
            0xad8566,
          )
        b.sign('☣', X - s * 1.92, y + 2.16, Z - c * 1.92, 1.43, 1.43, a + Math.PI, '#232717', '#d3df5e')
      } else if (i % 4 === 0) {
        b.box('brick', X, y, Z, 2.25, 1.15, 2.25, base)
        b.instance('tube', 'metal', X, y + 1.92, Z, 1.06, 1.74, 1.06, 0x564337)
        b.instance('tube', 'glow', X, y + 2.79, Z, 0.89, 0.06, 0.89, color)
      }
    }
    for (const sign of [-1, 1]) {
      const Z = z + sign * 23
      for (const dir of [-1, 1]) {
        const X = x + dir * 3.15
        b.box(lord ? 'rock' : 'metal', X, y, Z, 1, 5.5, 1, base)
        b.box('glow', X, y + 3.63, Z, 1.06, 0.13, 1.06, color, false)
      }
      b.box('metal', x, y + 4.9, Z, 7.78, 0.63, 1.18, 0x4e4744)
      b.sign(
        site.name.toLocaleUpperCase('tr'),
        x,
        y + 4.92,
        Z + sign * 0.65,
        6.64,
        1.18,
        sign === 1 ? 0 : Math.PI,
        '#191918',
        color,
      )
    }
  }
  b.range = previous
}
