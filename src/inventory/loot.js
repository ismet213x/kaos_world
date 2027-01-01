import * as T from 'three'
import { containerAnchors, police, safeZones, pois, armoryRooms, random } from '../core/config.js'
import { weapons } from '../core/assets.js'
import { emit, state } from '../core/state.js'
import { floorAt, trace, V, aim, eyes, safeAt, clearAt } from '../combat/queries.js'
import { db, item } from './index.js'
import { Opening, kindOf } from './opening.js'
import { spawn, inView } from '../ai/population.js'

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
function contents(a, r) {
  const { zoneType: zone, roomType: room, containerType: type } = a
  const pick = (...arr) => item(arr[Math.floor(r() * arr.length)])
  const result = []
  if (a.starter) return [item('water'), item('cloth', 2), item('note')]
  if (a.route) return [item('mace'), item('ammo', 36), item('bandage', 2), item('metal', 5)]
  if (type === 'safe') return [pick('mace', 'pistol', 'metal', 'strong'), item('ammo', 14)]
  if (zone === 'police') {
    if (room === 'armoryRoom') {
      if (type === 'weaponRack') return a.item === 'ammo' ? [item('ammo', 60)] : [item('pistol')]
      if (type === 'ammoCrate') return [item('ammo', 25)]
      return [type === 'reinforcedLocker' ? item('vest') : item('bandage', 2), item('ammo', 10)]
    }
    if (room === 'office' && type === 'drawer') {
      if (police.some((p) => distance(a, p) < 20 && a.x < p.x)) result.push(item('key'))
      if (r() < 0.16) result.push(item('pistol'))
    }
    return [...result, pick('bandage', 'cloth', 'metal'), item('ammo', 3 + Math.floor(r() * 8))]
  }
  if (zone === 'safeZones') return [pick('water', 'food', 'cloth')]
  if (type === 'reward' && zone === 'rural') return [pick('pick', 'metal', 'water')]
  if (room === 'workshop' || room === 'garage' || (room === 'street' && type === 'crate' && a.x > 300)) {
    if (type === 'crate' && r() < 0.15) return [item('metal', 3), item('mace')]
    return [item('metal', 3), pick('pick', 'pick', 'alcohol', 'metal')]
  }
  if (room === 'kitchen') {
    if (type === 'cabinet' && r() < 0.21) result.push(item('machete'))
    return [...result, pick('food', 'water', 'alcohol')]
  }
  if (type === 'crate') {
    const roll = r()
    if (roll < 0.27) return [item('machete')]
    if (roll < 0.37) return [item('mace')]
  }
  if (room === 'bedroom') return [r() < 0.08 ? item('ammo', 4) : pick('cloth', 'cloth', 'bandage')]
  return [r() < 0.06 ? item('bandage') : pick('cloth', 'metal', 'water', 'ammo')]
}
const cube = new T.BoxGeometry(),
  gem = new T.OctahedronGeometry(0.036)
const colors = [0xbca679, 0x668898, 0xe9ac48, 0x615347, 0x493b32].map(
  (color) => new T.MeshStandardMaterial({ color, roughness: 0.8 }),
)
const shine = new T.MeshBasicMaterial({ color: 0xffde86, toneMapped: false })
function box(parent, mat, x, y, z, w, h, d) {
  const mesh = new T.Mesh(cube, mat)
  mesh.scale.set(w, h, d)
  mesh.position.set(x, y, z)
  parent.add(mesh)
  return mesh
}
function model(id) {
  const root = new T.Group()
  if (weapons[id]) {
    const mesh = weapons[id].clone()
    if (id === 'bow') for (const part of mesh.children) part.morphTargetInfluences?.fill(0)
    mesh.position.set(0, 0, 0)
    mesh.scale.setScalar(1)
    mesh.rotation.set(0, 0, Math.PI / 2)
    if (id === 'shotgun' || id === 'pistol') mesh.rotation.y = Math.PI / 2
    const bounds = new T.Box3().setFromObject(mesh)
    bounds.getCenter(mesh.position).negate()
    mesh.position.y = -bounds.min.y + 0.008
    root.add(mesh)
  } else {
    box(root, colors[id === 'water' ? 1 : 3], 0, 0.078, 0, 0.26, 0.156, 0.19)
    box(root, colors[0], 0, 0.154, 0, 0.28, 0.03, 0.21)
    for (const x of [-0.08, 0.08]) box(root, colors[4], x, 0.09, 0, 0.028, 0.18, 0.22)
  }
  return root
}
function doorState(d, locked) {
  d.locked = locked
  if (d.lockedSign) {
    d.lockedSign.userData.disabled = !locked
    d.lockedSign.visible = locked
  }
  if (d.openSign) {
    d.openSign.userData.disabled = locked
    d.openSign.visible = !locked
  }
  const meta = armoryRooms.find((a) => distance(a, d) < 5)
  if (meta) meta.lockedArmory = locked
}
export class Loot {
  constructor(world, combat) {
    this.world = world
    this.c = combat
    this.space = world.space
    this.visuals = new T.Group()
    world.scene?.add(this.visuals)
    this.cells = new Map()
    this.containers = []
    this.routes = []
    this.doors = this.space.doors.filter((o) => o.kind === 'lockedArmory')
    if (!world.buildings?.length) return
    const rng = random(836)
    for (const a of containerAnchors) {
      const b = this.space
        .nearby(a.x, a.z, 0.25)
        .find(
          (b) =>
            Math.abs(b.top - a.y) < 0.035 &&
            !b.door &&
            a.x > b.x0 - 0.02 &&
            a.x < b.x1 + 0.02 &&
            a.z > b.z0 - 0.02 &&
            a.z < b.z1 + 0.02,
        )
      const o = { ...a, b, items: contents(a, rng) }
      this.containers.push(o)
      const key = this.key(o)
      if (!this.cells.has(key)) this.cells.set(key, [])
      this.cells.get(key).push(o)
    }
    this.routes = this.containers.filter((a) => a.route)
  }
  key(o) {
    return Math.floor(o.x / 10) * 1000 + Math.floor(o.z / 10)
  }
  reset() {
    this.stop()
    for (const a of this.containers) {
      a.presentation?.dispose()
      a.presentation = null
    }
    this.visuals.clear()
    this.drops = []
    this.near = []
    this.cell = null
    this.visited = new Set()
    this.opened = new Set()
    this.wasSafe = true
    this.stop()
    this.stopFocus()
    this.stats = {
      day: 1,
      night: 0,
      walker: 0,
      runner: 0,
      spitter: 0,
      reaper: 0,
      blood: 0,
      police: 0,
      head: 0,
      limbs: 0,
      searched: 0,
    }
    this.lastNight = false

    for (const d of this.space.doors) {
      d.open = d.initialOpen
      if (d.kind === 'lockedArmory') doorState(d, true)
      d.body.passPlayer = false
      this.world.pose?.(d, +d.open)
    }
    for (const a of this.containers) {
      if (a.roomType === 'kitchen' || (a.containerType === 'crate' && a.zoneType !== 'police'))
        a.items = contents(a, Math.random)
      a.searched = false
      a.guard = null
      a.marker = null
      const weapon = a.items.find((i) => db[i.id].weapon != null)
      if (weapon && a.containerType === 'weaponRack') {
        const g = (a.marker = model(weapon.id))
        g.position.set(a.x, a.y + 0.009, a.z)
        this.visuals.add(g)
      }
    }
    // Loose supplies are separate from searchable containers.
    for (const a of this.world.looseSpots ?? []) this.place([item(a.id)], a, false)
    // Preserve at least one unmarked roll of each early weapon even on unlucky resets.
    for (const [id, type, room] of [
      ['machete', 'cabinet', 'kitchen'],
      ['pick', 'crate', 'workshop'],
    ]) {
      if (this.containers.some((a) => a.items.some((i) => i.id === id))) continue
      const eligible = this.containers.filter((a) => a.roomType === room && a.containerType === type)
      if (eligible.length) eligible[Math.floor(Math.random() * eligible.length)].items.push(item(id))
    }
  }
  place(items, p, pouch) {
    const root = pouch ? model(null) : model(items[0].id)
    root.position.set(p.x, p.y + 0.009, p.z)
    const glint = new T.Mesh(gem, shine)
    glint.position.y = 0.21
    root.add(glint)
    this.visuals.add(root)
    const o = { x: p.x, y: p.y, z: p.z, items, root, glint, loose: true, pouch }
    this.drops.push(o)
    return o
  }
  drop(items, body) {
    const p = this.c.p,
      origin = eyes(p),
      dir = aim(p)
    dir.y = 0
    dir.normalize()
    const reach = Math.max(0, trace(this.space, origin, dir, 1.59).distance - 0.34)
    for (const d of body ? [0.36, 0.68, 1, 0] : [reach, reach * 0.65, 0.4, 0]) {
      const x = body ? body.x + Math.sin(body.yaw) * d : p.x + dir.x * d
      const z = body ? body.z + Math.cos(body.yaw) * d : p.z + dir.z * d
      const y = floorAt(this.space, x, (body || p).y + 0.47, z)
      if (
        d &&
        (!clearAt(this.space.nearby(x, z), x, y, z, 0.27, 0.18) ||
          Math.abs(y - (body || p).y) > 0.5 ||
          trace(this.space, eyes(body || p, 0.25), dir, d).material)
      )
        continue
      return this.place(items, { x, y, z }, !!body || items.length > 1)
    }
  }
  receive(items, source) {
    const left = [],
      bag = this.c.inventory
    for (const v of items) {
      const n = bag.add(v)
      if (n) left.push({ ...v, quantity: n })
      if (n < v.quantity) {
        this.c.say(
          db[v.id].weapon != null ? db[v.id].name + ' alındı' : '+' + (v.quantity - n) + ' ' + db[v.id].name,
        )
      }
    }
    if (left.length) {
      this.c.say('Çanta Dolu!')
      if (!source.loose && !source.presentation) this.drop(left, source.dead ? source : null)
    }
    this.c.syncWeapon()
    emit('loot', { items, source })
    return left
  }
  target(p) {
    if (!this.near.length && !this.drops.length && !this.doors.some((d) => distance(d, p) < 4)) return
    const pos = this.c.origin?.() ?? eyes(p),
      dir = this.c.direction?.() ?? aim(p),
      hit = trace(this.space, pos, dir, 2.8)
    const door = this.doors.find((o) => o.locked && o.body === hit.solid)
    if (door && hit.distance <= 2.55) return door
    let focus,
      score = Infinity
    const test = (a, y, r, priority) => {
      const v = new V(a.x, y, a.z).sub(pos)
      const depth = v.dot(dir)
      if (depth < 0 || depth > 2.8 || depth > hit.distance + 0.12) return
      const error = v.addScaledVector(dir, -depth).length()
      if (error > r || error + priority >= score) return
      const line = new V(a.x - pos.x, y - pos.y, a.z - pos.z)
      if (
        trace(this.space, pos, line.normalize(), Math.hypot(a.x - pos.x, y - pos.y, a.z - pos.z) - 0.03)
          .material
      )
        return
      focus = a
      score = error + priority
    }
    for (const a of this.drops)
      if ((a.x - p.x) ** 2 + (a.z - p.z) ** 2 + (a.y - pos.y) ** 2 < 12.25) test(a, a.y + 0.11, 0.245, 0)
    for (const a of this.near) {
      if ((a.x - p.x) ** 2 + (a.z - p.z) ** 2 + (a.y - pos.y) ** 2 > 12.25) continue
      if (a.b && a.b === hit.solid) {
        const err = 0.35 + Math.hypot(hit.point.x - a.x, hit.point.z - a.z) * 0.03
        if (err < score) {
          score = err
          focus = a
        }
      } else test(a, a.y + 0.055, a.containerType === 'weaponRack' ? 0.38 : 0.27, 0.17)
    }
    return focus
  }
  check(e) {
    const p = this.c.p,
      key = this.key(p)
    if (this.cell !== key) {
      this.cell = key
      this.near = []
      for (let x = -1; x <= 1; x++)
        for (let z = -1; z <= 1; z++) this.near.push(...(this.cells.get(key + x * 1000 + z) || []))
    }
    this.focus = this.rewards?.target(p) ?? this.target(p)
    this.pressed = e
    return !!this.focus
  }
  unlock(o) {
    doorState(o, false)
    o.open = true
    const station = police.find((p) => distance(p, o) < 22)
    this.opened.add(station ?? o)
    this.c.say('Silah odası açıldı')
  }
  collect(a) {
    a.items = this.receive(a.items, a)
    a.searched = !a.items.length
    a.presentation.refresh()
    this.c.prompt = ''
  }
  interact(dt) {
    const c = this.c,
      a = this.focus,
      pressed = this.pressed
    this.pressed = false
    const take = c.input.take?.('KeyF')
    const o = this.opening
    if (o) {
      const obj = o.a
      if (c.p.health <= 0 || distance(c.p, obj) > 2.65) {
        this.stop()
        return
      }
      o.tick(dt)
      if (o.t < 1) {
        c.prompt = o.kind === 'bin' ? 'Karıştırılıyor…' : 'Açılıyor…'
        return
      }
      obj.presentation = o
      this.opening = null
      if (o.kind === 'bin') this.collect(obj)
      return
    }
    if (a?.presentation && !a.searched) {
      c.prompt = '[F] Al — ' + a.presentation.label
      if (take) this.collect(a)
      return
    }
    if (!a || c.p.ladder || c.p.mantle || c.input.down('KeyF')) {
      this.stop()
      return
    }
    if (this.active !== a || !c.input.down('KeyE')) this.stop()
    if (pressed) c.p.reachTime = 0.32
    if (a.reward) return this.rewards.interact(a, pressed)
    if (a.loose) {
      c.prompt = '[E] Al — ' + (a.pouch ? 'Ganimet Çantası' : db[a.items[0].id].name)
      if (pressed) {
        a.items = this.receive(a.items, a)
        if (!a.items.length) {
          this.visuals.remove(a.root)
          this.drops.splice(this.drops.indexOf(a), 1)
          this.focus = null
        }
      }
      return
    }
    if (a.searched) {
      c.prompt = '(Arandı) · Boş'
      return
    }
    const kind = kindOf(a)
    if (kind) {
      const b = a.b
      const reach = Math.hypot(
        Math.max(0, Math.abs(c.p.x - b.x) - b.w / 2),
        Math.max(0, Math.abs(c.p.z - b.z) - b.d / 2),
      )
      if (reach > 1.25) {
        c.prompt = 'Biraz yaklaş'
        return
      }
      c.prompt = kind === 'bin' ? '[E] Karıştır' : kind === 'chest' ? '[E] Sandığı Aç'
        : kind === 'drawer' ? '[E] Çekmeceyi Aç' : '[E] Dolabı Aç'
      if (pressed) {
        c.p.reachTime = 0
        this.opening = new Opening(a, c.p, this.visuals, model)
      }
      return
    }
    if (a.locked && c.inventory.count('key')) {
      c.prompt = '[E] Kilidi Aç'
      if (pressed && c.inventory.take('key')) this.unlock(a)
      return
    }
    const safe = a.containerType === 'safe',
      pry = a.locked || safe
    c.prompt = a.locked
      ? '[E - Basılı Tut] Kapıyı Zorla (Gürültülü!)'
      : safe
        ? '[E - Basılı Tut] Kasayı Zorla (Gürültülü!)'
        : '[E - Basılı Tut] Ara'
    if (!c.input.down('KeyE')) return
    this.active = a
    if (this.elapsed >= this.next) {
      this.next += pry ? 0.44 : 0.39
      emit('sound', pry ? 'pry' : 'search')
      if (pry) c.ai.noise()
    }
    this.elapsed += dt
    this.progress = Math.min(1, this.elapsed / (pry ? 3.5 : 0.8))
    if (this.progress < 1) return
    if (a.locked) this.unlock(a)
    else {
      a.searched = true
      if (a.marker) this.visuals.remove(a.marker)
      a.marker = null
      this.receive(a.items, a)
    }
    this.stop()
  }
  stopFocus() {
    this.stop()
    this.focus = null
    this.pressed = false
  }
  stop() {
    const o = this.opening
    if (o && o.t >= 0.8 && o.kind !== 'bin') {
      o.pose(1)
      o.a.presentation = o
    } else o?.dispose()
    this.opening = null
    this.active = null
    this.progress = this.next = this.elapsed = 0
  }
  update() {
    const { p, ai } = this.c
    for (const a of this.containers) {
      if (a.presentation) a.presentation.root.visible = (a.x-p.x)**2 + (a.z-p.z)**2 < 26**2
    }
    const night = state.night > 0.5
    if (this.lastNight !== night) {
      this.stats[night ? 'night' : 'day']++
      this.lastNight = night
    }
    for (const o of [...pois, ...safeZones])
      if (
        distance(o, p) < (o.zoneType === 'town' ? 45 : o.zoneType === 'police' ? 22 : 8) &&
        (o.zoneType !== 'safeZones' || Math.abs(o.y - p.y) < 1.2)
      )
        this.visited.add(o)
    const safe = safeAt(p)
    if (safe && !this.wasSafe) emit('sound', 'confirm')
    this.wasSafe = safe
    for (const a of this.routes) {
      if (
        a.searched ||
        distance(a, p) > 62 ||
        distance(a, p) < 13 ||
        a.guard?.dead ||
        ai.live.includes(a.guard)
      )
        continue
      const x = a.x - 1.32,
        z = a.z - 0.42,
        y = a.y - 0.82
      const occluded = [0.12, 1, 2].every((h) => {
        const diff = new V(x - p.x, y + h - p.y - p.eye, z - p.z)
        const range = diff.length()
        return trace(this.space, eyes(p), diff.normalize(), range - 0.5).material
      })
      if (!inView(p, x, z, ai.camera, y) || occluded) {
        a.guard = spawn('runner', x, y, z, 757, false, state.night)
        a.guard.guard = true
        ai.live.push(a.guard)
      }
    }
    for (const o of this.drops) {
      const d = Math.hypot(o.x - p.x, o.y - p.y, o.z - p.z)
      o.root.visible = d < 29
      o.glint.visible = d < 8
      if (d < 8) o.glint.scale.setScalar(0.66 + 0.33 * Math.sin(this.c.time * 5))
    }
    for (const o of this.containers) if (o.marker) o.marker.visible = distance(o, p) < 30
  }
}
