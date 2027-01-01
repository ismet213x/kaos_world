import { decal } from '../world/rooms.js'
import * as T from 'three'
import { meshes, weapons, materials } from '../core/assets.js'
import { smooth } from '../core/config.js'
import { emit } from '../core/state.js'
import { item } from '../inventory/index.js'
import { aim, eyes, trace } from '../combat/queries.js'
import { sprite } from './cast.js'

const seam = 0.41
// Split triangles crossing the hinge plane, keeping the original UVs and normals.
function half(g, upper) {
  const attributes = ['position', 'normal', 'uv']
  const data = attributes.map(() => [])
  const vertex = (i) => {
    const j = g.index ? g.index.getX(i) : i
    return attributes.map((k) =>
      Array.from(
        g.attributes[k].array.subarray(j * g.attributes[k].itemSize, (j + 1) * g.attributes[k].itemSize),
      ),
    )
  }
  const count = g.index?.count ?? g.attributes.position.count
  for (let i = 0; i < count; i += 3) {
    const tri = [vertex(i), vertex(i + 1), vertex(i + 2)],
      out = []
    for (let k = 0; k < 3; k++) {
      const a = tri[k],
        b = tri[(k + 1) % 3],
        y = a[0][1],
        z = b[0][1]
      if (y >= seam === upper) out.push(a)
      if (y >= seam !== z >= seam) {
        const t = (seam - y) / (z - y)
        out.push(a.map((arr, n) => arr.map((v, l) => v + (b[n][l] - v) * t)))
      }
    }
    for (let n = 2; n < out.length; n++)
      for (const v of [out[0], out[n - 1], out[n]]) v.forEach((a, j) => data[j].push(...a))
  }
  const result = new T.BufferGeometry()
  attributes.forEach((k, i) =>
    result.setAttribute(k, new T.Float32BufferAttribute(data[i], g.attributes[k].itemSize)),
  )
  return result
}
let chestParts
function chest() {
  const body = new T.Group(),
    lid = new T.Group()
  body.scale.set(1.44, 0.78, 0.87)
  body.add(lid)
  lid.position.set(0, seam, -0.5)
  chestParts ??=
    meshes.crate?.map(({ geometry, material }) => ({
      base: half(geometry, false),
      cap: half(geometry, true),
      material,
    })) ?? []
  for (const { base, cap, material } of chestParts) {
    const lower = new T.Mesh(base, material),
      upper = new T.Mesh(cap, material)
    upper.position.copy(lid.position).negate()
    body.add(lower)
    lid.add(upper)
  }
  const lining = materials.wood.clone()
  lining.color.setHex(0x795844)
  const inside = new T.Mesh(new T.BoxGeometry(0.95, 0.036, 0.921), lining)
  inside.position.y = seam - 0.019
  body.add(inside)
  const ceiling = inside.clone()
  ceiling.position.set(0, 0.018, 0.5)
  lid.add(ceiling)
  const brass = new T.MeshStandardMaterial({ color: 0xa37639, metalness: 0.62, roughness: 0.4 })
  for (const side of [-1, 1]) {
    const band = new T.Mesh(new T.BoxGeometry(0.025, 0.018, 0.91), brass)
    band.position.set(side * 0.31, -0.008, 0.5)
    lid.add(band)
    const rim = new T.Mesh(new T.BoxGeometry(0.027, 0.055, 0.92), brass)
    rim.position.set(side * 0.435, seam, 0.0)
    body.add(rim)
    const edge = new T.Mesh(new T.BoxGeometry(0.88, 0.055, 0.025), brass)
    edge.position.set(0, seam, side * 0.46)
    body.add(edge)
  }
  if (!chestParts.length) {
    const box = new T.Mesh(new T.BoxGeometry(1, seam, 1), lining)
    box.position.y = seam / 2
    body.add(box)
    const top = box.clone()
    top.position.set(0, seam / 2, 0.5)
    lid.add(top)
  }
  body.traverse((o) => {
    if (o.isMesh) o.castShadow = o.receiveShadow = true
  })
  return { body, lid }
}
export class Rewards {
  boxes = new Map()
  constructor(c, scene) {
    this.c = c
    this.scene = scene
    c.lootWorld.rewards = this
  }
  make(site) {
    const bow = site.id === 'plague'
    const { body, lid } = chest(),
      root = new T.Group(),
      prize = new T.Group()
    const weapon = site.id === 'shield' ? null : weapons[bow ? 'bow' : 'shotgun']?.clone()
    if (weapon) {
      weapon.rotation.set(bow ? 1.19 : 0, bow ? 0 : Math.PI / 2, bow ? -Math.PI / 2 : 0)
      const center = new T.Box3().setFromObject(weapon).getCenter(new T.Vector3())
      weapon.position.copy(center).negate()
      prize.add(weapon)
    }
    if (bow && weapons.arrow) {
      const arrow = weapons.arrow.clone()
      arrow.rotation.y = -Math.PI / 2
      arrow.position.set(0.42, 0.18, 0.05)
      prize.add(arrow)
    }
    const glow = sprite(0xffc157, 2.6, 2.1, 0.76),
      beacon = sprite(0xffbf4b, 0.47, 4.9, 0.9)
    const shade = new T.Mesh(new T.PlaneGeometry(2.06, 1.38), decal('contact'))
    shade.rotation.x = -Math.PI / 2
    shade.position.y = 0.012
    root.add(body, prize, glow, beacon, shade)
    glow.position.y = 0.62
    beacon.position.y = 1.68
    root.visible = false
    this.scene.add(root)
    const a = { root, prize, body, lid, glow, beacon, items: [], reward: true, loose: true, site }
    this.boxes.set(site.id, a)
    return a
  }
  remove(a) {
    if (!a.solid) return
    const { solid: b } = a,
      space = this.c.space
    space.visit(b.x0, b.z0, b.x1, b.z1, (k) => {
      const list = space.cells.get(k),
        i = list.indexOf(b)
      if (i >= 0) list.splice(i, 1)
    })
    a.solid = null
    a.root.visible = false
    if (this.c.lootWorld.focus === a) this.c.lootWorld.stopFocus()
  }
  clear() {
    for (const a of this.boxes.values()) {
      this.remove(a)
      a.items = []
    }
  }
  spawn(site) {
    const a = this.boxes.get(site.id) ?? this.make(site),
      p = this.c.p
    const bow = site.id === 'plague'
    if (site.id === 'shield') a.items.push(item('key'), item('vest'), item('ammo', 36), item('strong', 2))
    else a.items.push(item(bow ? 'bow' : 'shotgun'), item(bow ? 'arrow' : 'shells', bow ? 150 : 40))
    this.remove(a)
    const z = site.z + (Math.hypot(p.x - site.x, p.z - site.z) < 1.8 ? (p.z > site.z ? -2.6 : 2.6) : 0)
    const y = site.h + 0.035
    a.root.position.set(site.x, y, z)
    a.root.rotation.y = p.z >= z ? 0 : Math.PI
    a.solid = this.c.space.box(site.x, y, z, 1.44, 0.78, 0.87, 'wood')
    a.opened = false
    a.opening = false
    a.time = 0
    this.c.say(site.id === 'shield'
      ? 'Kemik Kalkan yenildi · Can ve öfke doldu · Avluda ödül sandığı belirdi'
      : site.name + ' · Mühürde ödül sandığı belirdi', 5)
  }
  target(p) {
    for (const a of this.boxes.values())
      if (a.solid && a.items.length) {
        const pos = eyes(p),
          dir = aim(p)
        if (pos.distanceToSquared(a.root.position) > 15) continue
        if (trace(this.c.space, pos, dir, 3.1).solid === a.solid) return a
        const offset = a.root.position.clone().sub(pos)
        offset.y += a.opened ? 0.88 : 0.53
        const along = offset.dot(dir)
        if (along > 0 && along < 3.2 && offset.addScaledVector(dir, -along).lengthSq() < 0.46) return a
      }
  }
  interact(a, pressed) {
    if (!a.solid || !a.items.length) return
    this.c.prompt = a.opening ? 'Sandık açılıyor…' : a.opened ? '[E] Kalan ödülü al' : '[E] Ödül sandığını aç'
    if (!pressed || a.opening) return
    this.c.p.reachTime = 0.32
    if (a.opened) this.collect(a)
    else {
      a.opening = true
      a.time = 0
      emit('sound', 'creak')
    }
  }
  collect(a) {
    a.items = this.c.lootWorld.receive(a.items, a)
    if (!a.items.length) this.c.lootWorld.stopFocus()
    a.time = 0
  }
  tick(dt) {
    for (const a of this.boxes.values()) {
      if (!a.solid) continue
      a.time += dt
      const t = a.time
      const d = a.root.position.distanceToSquared(this.c.p)
      a.root.visible = d < 95 ** 2
      a.body.position.y = a.opened || a.opening ? 0 : -0.79 * (1 - smooth(t / 0.53))
      a.lid.rotation.x = a.opened
        ? -1.92
        : a.opening
          ? -1.92 * smooth(t / 0.65) - 0.09 * Math.sin(Math.PI * smooth((t - 0.51) / 0.32))
          : 0
      a.beacon.visible = !a.opening && !a.opened
      const rise = a.opening ? smooth((t - 0.4) / 0.76) : a.opened ? 1 : 0
      a.prize.visible = rise > 0 && a.items.some((v) => v.durability != null)
      a.prize.scale.setScalar(0.12 + 0.82 * rise)
      a.prize.position.y = 0.34 + rise * (0.83 + 0.05 * Math.sin(3 * t))
      a.prize.rotation.y = 0.28 * Math.sin(t * 2) - 0.41 * (1 - rise)
      a.prize.rotation.z = 0.11 * Math.sin(Math.PI * rise)
      a.glow.visible = !!a.items.length
      a.glow.material.opacity = 0.49 + rise * 0.35 + 0.13 * Math.sin(4 * t)
      if (a.opening && t > 1.85) {
        a.opening = false
        a.opened = true
        a.solid.h = 0.32
        a.solid.top = a.solid.y + 0.32
        emit('sound', 'reward')
        if (d < 16) this.collect(a)
      }
      if (!a.items.length && a.time > 4) this.remove(a)
    }
  }
}
