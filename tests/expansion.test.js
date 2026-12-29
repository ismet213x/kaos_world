import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { generate } from '../src/world/terrain.js'
import { Builder } from '../src/world/builder.js'
import { buildTowns, stations } from '../src/world/buildings.js'
import { materials } from '../src/core/assets.js'
import { Loot } from '../src/inventory/loot.js'
import { searchCorpse } from '../src/inventory/index.js'
import { Population, spawn } from '../src/ai/population.js'
import { AI, label } from '../src/ai/index.js'
import { state } from '../src/core/state.js'
import { clearAt, floorAt, V } from '../src/combat/queries.js'
import { towns, containerAnchors } from '../src/core/config.js'
generate()
for (const id of ['plain', 'wood', 'metal']) materials[id] = new T.MeshBasicMaterial()
const b = new Builder(new T.Scene())
b.sign = () => {}
b.buildings = buildTowns(b)
stations(b)
const p = { x: 0, y: 10, z: 18, yaw: 0, pitch: 0, eye: 1.62, health: 100 }
const loot = new Loot(b, { p })
loot.reset()
test('no decor searches, no missing containers, real loose pickups on tabletops', () => {
  const valid = new Set(
    'crate cabinet drawer nightstand dresser wardrobe locker reinforcedLocker filingCabinet bin box container evidence ammoCrate closet safe weaponRack reward supplies'.split(
      ' ',
    ),
  )
  assert.ok(containerAnchors.length > 700)
  for (const a of loot.containers) {
    assert.ok(valid.has(a.containerType), a.containerType)
    if (a.containerType !== 'weaponRack') assert.ok(a.b, JSON.stringify(a))
  }
  const ids = new Set(loot.containers.flatMap((c) => c.items.map((v) => v.id)))
  for (const id of ['machete', 'pick', 'mace', 'key', 'pistol', 'ammo']) assert.ok(ids.has(id), id)
  assert.ok(loot.drops.length)
  for (const v of loot.drops) assert.ok(v.loose && v.root.children.length > 1)
})
test('every search target can be aimed at from a clear supported position', () => {
  for (const d of b.space.doors) b.pose(d, 1)
  const blocked = []
  for (const a of [...loot.containers, ...loot.drops]) {
    const near = b.space.nearby(a.x, a.z, 3.65)
    let aimed = false
    for (let k = 0; k < 32 && !aimed; k++) {
      const angle = (k % 4) * Math.PI * 0.5 + Math.floor(k / 8) * Math.PI * 0.125
      const x = a.x + Math.sin(angle) * (k % 8 < 4 ? 1.55 : 2.18),
        z = a.z + Math.cos(angle) * (k % 8 < 4 ? 1.55 : 2.18)
      const y = floorAt(b.space, x, (a.b?.y ?? a.y - 0.5) + 0.12, z, 0.09, near)
      if (!clearAt(near, x, y, z) || Math.abs(y - a.y) > 2.6) continue
      const aimY = a.b ? a.y - Math.min(0.22, a.b.h * 0.4) : a.y + 0.09
      Object.assign(p, {
        x,
        y,
        z,
        pitch: Math.atan2(aimY - y - p.eye, Math.hypot(x - a.x, z - a.z)),
        yaw: angle,
      })
      loot.check()
      aimed = loot.focus === a
    }
    if (!aimed) blocked.push([a.containerType ?? 'pickup', a.roomType, +a.x.toFixed(2), +a.z.toFixed(2)])
  }
  assert.equal(blocked.length, 0, JSON.stringify(blocked.slice(0, 8)))
})
test('no furniture intersections with placed models or closed storage', () => {
  const found = []
  for (const a of loot.containers) {
    const box = a.b
    if (!box || a.roomType === 'roof' || a.roomType === 'street') continue
    for (const other of b.space.nearby(box.x, box.z, 2)) {
      if (other === box || other.door || other.slope) continue
      const depth = Math.min(
        Math.min(box.x1, other.x1) - Math.max(box.x0, other.x0),
        Math.min(box.z1, other.z1) - Math.max(box.z0, other.z0),
        Math.min(box.top, other.top) - Math.max(box.y, other.y),
      )
      if (depth > 0.01)
        found.push([
          a.containerType,
          a.roomType,
          +a.x.toFixed(2),
          +a.z.toFixed(2),
          other.material,
          other.w,
          other.d,
          +depth.toFixed(3),
        ])
    }
  }
  assert.equal(found.length, 0, JSON.stringify(found.slice(0, 8)))
})
test('only one blood monster can roam at once and it appears in daylight and at night', () => {
  const pop = new Population(b)
  const t = towns[0]
  for (const night of [0, 1]) {
    let total = 0
    for (let wave = 0; wave < 10; wave++) {
      const live = []
      for (let j = 0; j < 40; j++) {
        const actor = pop.place({ ...p, x: t.x, y: t.h, z: t.z }, night, live.length, live)
        if (actor) live.push(actor)
      }
      const heavy = live.filter((a) => a.type === 'blood')
      assert.ok(heavy.length <= 1)
      total += heavy.length
    }
    assert.ok(total > 0)
  }
})
test('rare elite respects minimum distance and cap, pursues, leaps, uses both claw variants and drops valuables once', () => {
  const pop = new Population(b),
    t = towns[2]
  const q = { ...p, x: t.x, y: t.h, z: t.z, yaw: 0, pitch: 0 }
  let count = 0
  for (const night of [0, 1]) {
    for (let wave = 0; wave < 7; wave++) {
      const live = []
      for (let j = 0; j < 47; j++) {
        const a = pop.place(q, night, live.length, live)
        if (!a) continue
        live.push(a)
        if (a.type === 'reaper') {
          count++
          assert.ok(Math.hypot(q.x - a.x, q.z - a.z) >= 15)
          assert.ok(!a.police && a.max > spawn('walker', 0, 0, 0, 22, false, night).max)
        }
      }
      assert.ok(live.filter((a) => a.type === 'reaper').length <= 1 + night)
    }
  }
  assert.ok(count > 0 && count < 20)
  const ai = new AI({ world: b, scene: b.scene, player: q, fx: {} })
  state.night = 0
  Object.assign(q, { x: 0, y: 10, z: 18, health: 100 })
  for (const [distance, index, name] of [
    [3.8, 0, 'leap'],
    [1.35, 1, 'double'],
    [1.35, 2, 'swipe'],
  ]) {
    const a = spawn('reaper', 0, 10, 18 - distance)
    Object.assign(a, { aggro: 3, sight: true, yaw: 0, attackIndex: index })
    ai.live = [a]
    ai.update(a, 1 / 60, false)
    assert.equal(a.action?.name, name)
    assert.ok(a.action.damage > 16)
    ai.attack(a, a.action.wind, distance, new V(0, 0, 1))
    if (name === 'leap') assert.ok(a.vy > 0 && a.push.z > 9)
    assert.equal(label(a), 'Biçici')
    a.dead = true
    const drops = searchCorpse(a, () => 0).map((i) => i.id)
    for (const id of ['bandage', 'metal', 'ammo', 'pistol']) assert.ok(drops.includes(id))
    assert.deepEqual(searchCorpse(a), [])
  }
})
