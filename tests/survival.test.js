import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { db, item, Inventory } from '../src/inventory/index.js'
import { Combat } from '../src/combat/index.js'
import { arsenal } from '../src/combat/weapons.js'
import { punches } from '../src/combat/fists.js'
import { Controller, streetStart } from '../src/player/controller.js'
import { Builder } from '../src/world/builder.js'
import { generate } from '../src/world/terrain.js'
import { buildTowns, stations } from '../src/world/buildings.js'
import { materials } from '../src/core/assets.js'
import { safeZones, containerAnchors, police } from '../src/core/config.js'
import { safeAt, floorAt, eyes, V } from '../src/combat/queries.js'
import { state } from '../src/core/state.js'
import { spawn } from '../src/ai/population.js'
generate()
for (const id of ['wood', 'metal', 'plain']) materials[id] = new T.MeshBasicMaterial()
const world = new Builder(new T.Scene())
world.sign = () => {}
world.buildings = buildTowns(world)
stations(world)
const p = new Controller(world.space, { x: 0, y: 10, z: 18 })
const held = new Set(),
  tap = new Set()
const input = { down: (k) => held.has(k), take: (k) => tap.delete(k) }
const c = new Combat({ world, scene: world.scene, player: p, input })
const bag = c.inventory,
  loot = c.lootWorld
function reset() {
  p.reset()
  c.reset()
  held.clear()
  tap.clear()
  c.ai.spawnTimer = 999
  state.gore = true
}
function run(t, ...keys) {
  held.clear()
  for (const k of keys) {
    held.add(k)
    tap.add(k)
  }
  for (let j = 0; j < Math.round(t * 120); j++) {
    if (!c.hitstop || c.hitstop < 0) p.tick(1 / 120, input)
    c.tick(1 / 120)
    world.updateDoors(1 / 120, p)
  }
}
function look(a, base, offset = 1.75) {
  Object.assign(p, { x: a.x, y: base, z: a.z + offset, pitch: Math.atan2(a.y - base - 1.62, offset), yaw: 0 })
}
test('random street starts are grounded, clear and distinct on restart', () => {
  const locations = new Set()
  let previous
  for (let i = 0; i < 80; i++) {
    const start = streetStart(world.space, previous, () => i / 80)
    if (previous) assert.ok(Math.hypot(start.x - previous.x, start.z - previous.z) >= 10)
    const actor = new Controller(world.space, start)
    actor.tick(1 / 120, input)
    assert.ok(!safeAt(actor) && actor.ground && actor.clear(actor.x, actor.y, actor.z))
    locations.add(start.z)
    previous = start
  }
  assert.ok(locations.size >= 6)
})
test('unarmed start and hidden weapon discovery through search', () => {
  reset()
  assert.ok(!safeAt(p) && bag.count('bandage') === 1 && c.slot === 4 && bag.hotbar.every((v) => !v))
  assert.equal(loot.containers.length, containerAnchors.length)
  assert.equal(loot.routes.length, 3)
  assert.ok(loot.containers.every((o) => o.items.length && o.items.every((v) => db[v.id])))
  assert.ok(loot.containers.filter((a) => a.containerType === 'cabinet').every((a) => !a.marker))
  const crate = loot.containers.find((a) => a.containerType === 'crate' && a.roomType === 'street' && a.x < 0)
  crate.items = [item('machete')]
  look(crate, floorAt(world.space, crate.x, crate.y - 0.1, crate.z + 1.75))
  run(0.45, 'KeyE')
  assert.ok(loot.progress > 0.48)
  run(0.12)
  assert.equal(loot.progress, 0)
  run(0.92, 'KeyE')
  run(0.9, 'KeyE')
  assert.equal(bag.count('machete'), 1, c.prompt + ' ' + loot.focus?.containerType)
  assert.equal(c.slot, 0)
})
test('flight keeps E searches usable and cancels pursuit and damage', () => {
  reset()
  const crate = loot.containers.find((a) => a.containerType === 'crate' && a.roomType === 'street' && a.x < 0)
  crate.items = [item('machete')]
  look(crate, floorAt(world.space, crate.x, crate.y - 0.1, crate.z + 1.75) + 0.12)
  const a = spawn('runner', p.x, p.y, p.z + 1)
  a.aggro = 5
  a.action = { name: 'double' }
  c.ai.live.push(a)
  p.toggleFlight()
  c.ai.forgetPlayer()
  c.ai.noise()
  run(1.15, 'KeyE')
  assert.equal(bag.count('machete'), 1)
  assert.ok(!a.action && !a.aggro && !a.sight && p.health === 100)
  p.toggleFlight()
  c.ai.hurt(15)
  assert.ok(p.health < 100 && c.ai.shake > 0)
  run(0.35)
  assert.ok(a.aggro)
})
test('all station office drawers, silent unlock and rack retrieval', () => {
  for (const station of police) {
    reset()
    const y = station.h + 0.21
    const desk = loot.containers.find(
      (a) =>
        a.roomType === 'office' &&
        a.containerType === 'drawer' &&
        Math.abs(a.x - station.x) < 12 &&
        Math.abs(a.z - station.z) < 6 &&
        a.x < station.x,
    )
    look(desk, y)
    run(0.9, 'KeyE')
    assert.equal(bag.count('key'), 1)
    const door = loot.doors.find((a) => Math.abs(a.z - station.z) < 14)
    look({ ...door, y: y + 1.3 }, y)
    run(0.5, 'KeyE')
    assert.ok(loot.opened.has(station) && !door.locked && door.t === 1)
    assert.equal(bag.count('key'), 0)
    const rack = loot.containers.find((a) => a.item === 'service_pistol_1k' && Math.abs(a.z - station.z) < 16)
    look(rack, y, 1.12)
    run(0.9, 'KeyE')
    assert.equal(bag.count('pistol'), 1, c.prompt + ' ' + loot.focus?.containerType)
  }
})
test('breach alerts enemies, cancels early, unlocks after 3.5 s and resets', () => {
  reset()
  const door = loot.doors[0]
  look({ ...door, y: door.y + 1 }, door.y)
  const a = spawn('walker', p.x - 18, p.y, p.z)
  c.ai.live.push(a)
  run(0.56, 'KeyE')
  assert.ok(a.aggro > 0 && door.locked)
  run(0.1)
  assert.equal(loot.progress, 0)
  run(3.35, 'KeyE')
  assert.ok(door.locked)
  run(0.17, 'KeyE')
  assert.ok(!door.locked && loot.opened.size === 1)
  reset()
  assert.ok(door.locked && !door.open && !door.t)
})
test('stack caps, atomic full bag recipes, hotbar swaps, repair, recycling', () => {
  const b = new Inventory()
  b.add(item('ammo', 125))
  assert.deepEqual(
    b.slots.slice(1, 3).map((o) => o.quantity),
    [99, 26],
  )
  b.add(item('cloth', 2))
  b.add(item('alcohol'))
  b.add(item('sample'))
  b.craft('bandage')
  b.craft('strong')
  assert.equal(b.count('strong'), 1)
  b.add(item('pick'))
  b.add(item('machete'))
  const v = b.hotbar[0]
  b.assign(v, 1)
  assert.equal(b.hotbar[0].id, 'machete')
  b.add(item('metal', 2))
  v.durability = 0
  b.repair(v)
  assert.equal(v.durability, 40)
  b.dismantle(v)
  assert.equal(b.count('metal'), 3)
  assert.equal(b.hotbar[1], null)
  b.reset()
  b.add(item('cloth', 4))
  b.add(item('alcohol', 2))
  b.add(item('bandage', 4))
  b.add(item('pick', 27))
  assert.equal(b.craft('bandage'), 'Çanta Dolu!')
  assert.equal(b.count('cloth'), 4)
})
test('drop and pick up the same worn pistol from roof, no lost rounds', () => {
  reset()
  Object.assign(p, safeZones[0])
  p.pitch = -0.89
  bag.add({ ...item('pistol'), durability: 25, ammo: 7 })
  c.syncWeapon()
  assert.equal(c.slot, 3)
  const drop = loot.drop([bag.remove(c.active)])
  c.syncWeapon()
  assert.equal(c.slot, 4)
  assert.equal(drop.y, p.y)
  run(0.08, 'KeyE')
  assert.equal(c.ammo, 7, c.prompt)
  assert.equal(c.active.durability, 25)
})
test('full inventory pushes leftovers into a single recoverable bag', () => {
  reset()
  bag.add(item('pick', 29))
  const body = { x: p.x + 2, y: p.y, z: p.z - 1, yaw: 0, dead: true }
  loot.receive([item('water', 2), item('metal', 6)], body)
  const o = loot.drops.at(-1)
  assert.ok(o.pouch && o.items.length === 2)
  assert.equal(o.y, p.y)
  assert.ok(c.messages.some((m) => m.text === 'Çanta Dolu!'))
  bag.remove(bag.slots[28])
  bag.remove(bag.slots[29])
  look({ ...o, y: o.y + 0.11 }, p.y, 1.1)
  run(0.06, 'KeyE')
  assert.equal(bag.count('metal'), 6)
  assert.equal(bag.count('water'), 2)
})
test('quick heal, drink, food, stack limits and cancellation', () => {
  reset()
  p.health = 30
  p.stamina = 10
  run(0.02, 'KeyH')
  assert.equal(p.health, 65)
  assert.ok(p.wrap)
  bag.add(item('water'))
  c.use(bag.slots.find((v) => v?.id === 'water'))
  assert.equal(p.stamina, 140)
  assert.ok(p.boost)
  bag.add(item('food'))
  c.use(bag.slots.find((v) => v?.id === 'food'))
  assert.equal(p.health, 85)
  run(1)
  run(0.08, 'Attack')
  assert.ok(c.attack?.punch)
  run(0.01, 'KeyE')
  assert.ok(!c.attack && !c.queue)
  run(0.4, 'Digit3')
  assert.equal(c.selected, 2)
  assert.equal(c.slot, 4)
  run(0.4, 'Next')
  assert.equal(c.selected, 3)
  run(0.4, 'Next')
  assert.equal(c.selected, 0)
})
test('punch windows, combo, held heavy, knockback and thin wall', () => {
  reset()
  Object.assign(p, { x: 0, y: 10, z: 18, pitch: -0.19 })
  const a = spawn('walker', 0, 10, 16.9)
  a.stun = 4
  c.ai.live.push(a)
  run(0.01, 'Attack')
  run(0.07)
  assert.equal(a.health, 100)
  run(0.12)
  assert.ok(a.health < 100)
  assert.equal(c.combo, 1)
  assert.deepEqual(a.limbIntegrity, a.integrityBase)
  run(0.38)
  run(0.01, 'Attack')
  run(0.51)
  assert.equal(c.combo, 2)
  run(0.01, 'Attack')
  run(0.74)
  assert.equal(c.combo, 0)
  reset()
  Object.assign(p, { x: 0, y: 10, z: 18, pitch: -0.22 })
  const b = spawn('walker', 0, 10, 16.7)
  b.stun = 2
  c.ai.live.push(b)
  run(0.27, 'Attack')
  assert.equal(b.health, 100)
  run(0.2, 'Attack')
  assert.ok(b.knock > 0 && b.health < 100)
  assert.ok(!Object.keys(b.missing).length)
  reset()
  Object.assign(p, { x: -16, y: safeZones[0].y, z: 20.21 })
  p.pitch = -0.72
  run(0.01, 'Attack')
  run(0.18)
  assert.ok(c.attack?.wall)
  assert.equal(p.health, 100)
})
test('fists never sever, focused weapon hits build independently, corpse stays unique', () => {
  for (const w of [punches[3], ...arsenal]) {
    reset()
    const a = spawn('walker', 0, 10, 17)
    c.ai.live.push(a)
    const hit = () =>
      c.ai.strike({ actor: a, zone: 'leftArm', point: eyes(a, 1.3), distance: 1 }, new V(1, 0, 0), w)
    hit()
    assert.ok(!a.missing.leftArm, w.id)
    assert.equal(a.limbIntegrity.rightArm, a.integrityBase.rightArm)
    if (w.id === 'fists') {
      hit()
      assert.equal(a.limbIntegrity.leftArm, 100)
      continue
    }
    hit()
    if (w.id === 'pistol') hit()
    assert.ok(a.missing.leftArm, w.id)
    const piece = c.fx.pieces.at(-1)
    assert.ok(piece.v.y >= 4 && piece.v.y <= 6.2 && piece.spin.length() >= 7)
    for (let i = 0; i < 320; i++) c.fx.tick(1 / 120)
    assert.ok(piece.bounced && piece.rest && piece.root.position.y >= 10)
    assert.ok(c.fx.marks.some((m) => m.pool))
  }
})
test('light mode, tested durability loss and no duplicate corpse respawn', () => {
  reset()
  state.gore = false
  const a = spawn('runner', 0, 10, 17)
  c.ai.live.push(a)
  const hit = () =>
    c.ai.strike({ actor: a, zone: 'head', point: eyes(a, 1.54), distance: 1 }, new V(1, 0, 0), arsenal[2])
  hit()
  hit()
  assert.ok(!a.missing.head && !c.fx.pieces.length && c.ai.corpses.length === 1)
  state.gore = true
  hit()
  hit()
  assert.ok(a.missing.head && c.ai.corpses.length === 1)
  bag.add(item('pick'))
  c.syncWeapon()
  c.wear(110)
  assert.equal(c.weapon().damage, arsenal[1].damage * 0.6)
  assert.ok(bag.count('pick') === 1)
})
test('debris settles on upper floors without falling through a slab', () => {
  reset()
  for (const story of [safeZones[0].y, safeZones[0].y - 3.4]) {
    const root = new T.Group()
    root.position.set(-13, story + 1.3, 16)
    c.fx.fly(root, new V(0.5, 4.2, 0.5), 0.1, 45, 'cap')
    for (let i = 0; i < 300; i++) c.fx.tick(1 / 120)
    const { x, y, z } = c.fx.pieces.at(-1).root.position
    assert.ok(Math.abs(floorAt(world.space, x, y, z) - story) < 0.01 && Math.abs(y - story - 0.1) < 0.01)
  }
})

test('marked roof caches are protected and rare drops stay in their intended locations', () => {
  reset()
  for (const a of loot.containers)
    for (const v of a.items) {
      if (v.id === 'mace') assert.ok(a.route || a.containerType === 'safe')
      if (v.id === 'pistol')
        assert.ok(
          a.containerType === 'safe' ||
            a.roomType === 'armoryRoom' ||
            (a.zoneType === 'police' && a.roomType === 'office'),
        )
    }
  for (const r of loot.routes) {
    assert.ok(r.items.some((v) => v.id === 'mace'))
    Object.assign(p, { x: r.x - 3, z: r.z + 19, y: r.y - 0.82, yaw: 0, pitch: 0 })
    loot.update()
    assert.ok(r.guard && c.ai.live.includes(r.guard))
  }
})
test('every melee weapon and pistol retains loaded state independently across hotbar swaps', () => {
  reset()
  bag.add({ ...item('pistol'), ammo: 11, durability: 7 })
  bag.add({ ...item('pistol'), ammo: 2 })
  c.syncWeapon()
  const first = c.active
  bag.assign(first, 1)
  c.syncWeapon()
  assert.equal(c.ammo, 2)
  bag.assign(c.active, 3)
  c.syncWeapon()
  assert.equal(c.slot, 4)
  run(0.45, 'Digit2')
  assert.equal(c.ammo, 11)
  assert.equal(c.active.durability, 7)
  bag.dismantle(c.active)
  c.syncWeapon()
  assert.equal(c.reserve, 11)
  assert.equal(c.slot, 4)
})
test('restarts clear doors, rewards, boost and persistent visuals with a stable scene size', () => {
  reset()
  const nodes = world.scene.children.length,
    initial = loot.visuals.children.length
  for (let i = 0; i < 8; i++) {
    loot.drop([item('pick')])
    loot.unlock(loot.doors[i % 3])
    c.fx.fly(new T.Group(), new V(3, 5, 0))
    run(0.08)
    reset()
    assert.equal(c.fx.pieces.length, 0)
    assert.equal(c.ai.live.length, 0)
    assert.equal(world.scene.children.length, nodes)
    assert.equal(loot.visuals.children.length, initial)
    assert.ok(!loot.visited.size && !loot.opened.size && !c.messages.length)
  }
})
test('a wall catches fast debris and marks are bounded', () => {
  reset()
  const root = new T.Group()
  root.position.set(-13, 19.14, 12)
  c.fx.fly(root, new V(0, 1, -5))
  for (let i = 0; i < 260; i++) {
    c.fx.tick(1 / 120)
    assert.ok(c.fx.pieces[0].root.position.z >= 10)
  }
  assert.ok(c.fx.marks.some((v) => v.wall))
  for (let i = 0; i < 125; i++) c.fx.stain(root.position)
  assert.equal(c.fx.marks.length, 108)
})
test('worn blade, fresh blade and night resistance have distinct thresholds', () => {
  reset()
  function graze(w, n = 0, police = false) {
    state.night = n
    const a = spawn('walker', 0, 10, 17, 7, police, n)
    const h = { actor: a, zone: 'leftArm', point: eyes(a, 1), distance: 1 }
    c.ai.strike(h, new V(1, 0, 0), w)
    state.night = 0
    return a
  }
  const normal = graze(arsenal[0])
  assert.ok(normal.wounds.leftArm && !normal.missing.leftArm)
  assert.ok(
    graze({ ...arsenal[0], wear: arsenal[0].wear * 0.6 }).limbIntegrity.leftArm >
      normal.limbIntegrity.leftArm,
  )
  assert.ok(graze(arsenal[0], 1).limbIntegrity.leftArm > normal.limbIntegrity.leftArm)
  assert.ok(graze(arsenal[0], 0, true).limbIntegrity.leftArm > normal.limbIntegrity.leftArm)
  assert.ok(graze({ ...arsenal[2], heavy: true }).missing.leftArm)
})
test('bow releases once, conserves ammo on cancel and has a gravity arc', () => {
  reset()
  assert.equal(bag.slots.length, 30)
  bag.add(item('bow'))
  bag.add(item('arrow', 150))
  c.syncWeapon()
  run(0.75, 'Block')
  assert.ok(Math.abs(c.drawAmount - 0.5) < 0.01)
  run(0.77, 'Block')
  assert.equal(c.drawAmount, 1)
  c.cancel()
  run(0.1)
  assert.equal(bag.count('arrow'), 150)
  run(1.52, 'Block')
  p.pitch = 0
  run(1 / 120)
  const s = c.arrows.list[0]
  assert.equal(s.w.damage, 32)
  assert.equal(bag.count('arrow'), 149)
  assert.ok(!p.blocking)
  const initial = s.pos.clone()
  for (let j = 0; j < 30; j++) c.arrows.tick(c, 1 / 120)
  assert.ok(s.pos.y < initial.y - 0.29 && s.pos.y > initial.y - 0.33)
  assert.ok(s.pos.z < initial.z - 16)
  assert.equal(c.arrows.list.length, 1)
})
test('shotgun reload, scrap and inventory do not mix ammunition', () => {
  reset()
  bag.add(item('shotgun'))
  bag.add(item('ammo', 140))
  bag.add(item('shells', 40))
  c.syncWeapon()
  run(0.61, 'KeyR')
  assert.equal(c.ammo, 1)
  run(2.25)
  assert.equal(c.ammo, 5)
  assert.equal(c.reserve, 35)
  run(0.1, 'Attack')
  assert.equal(c.ammo, 4)
  bag.dismantle(c.active)
  assert.equal(bag.count('shells'), 39)
  assert.equal(bag.count('ammo'), 140)
  assert.equal(db.shells.max, 99)
  assert.equal(db.arrow.max, 99)
})
test('last row of pack is usable and a full bag retains uncollected rewards', () => {
  reset()
  bag.add(item('pick', 28))
  bag.add(item('arrow', 90))
  const leftover = loot.receive([item('arrow', 150)], { loose: true })
  assert.equal(leftover[0].quantity, 141)
  assert.equal(bag.slots[29].quantity, 99)
  assert.ok(bag.take('arrow', 99))
  assert.equal(bag.slots[29], null)
})
test('point blank blast resolves two aligned walkers independently', () => {
  reset()
  bag.add({ ...item('shotgun'), ammo: 5 })
  c.syncWeapon()
  Object.assign(p, { y: 240, pitch: -0.155, yaw: 0 })
  const a = spawn('walker', p.x, 240, p.z - 1.35, 321),
    b = spawn('walker', p.x, 240, p.z - 2.26, 322)
  c.ai.live.push(a, b)
  c.fire()
  assert.ok(a.dead && b.dead, [a.health, b.health].join(','))
})
test('shotgun cannot hit through cover or bypass shot delay by swapping', () => {
  reset()
  bag.add({ ...item('shotgun'), ammo: 5 })
  c.syncWeapon()
  Object.assign(p, { y: 240, pitch: -0.04, yaw: 0 })
  const a = spawn('walker', p.x, 240, p.z - 6, 321),
    b = spawn('walker', p.x, 240, p.z - 10, 321)
  c.ai.live.push(a, b)
  world.space.box(p.x, 240, p.z - 8, 4, 4, 0.25)
  c.fire()
  assert.ok(a.dead)
  assert.equal(b.health, b.max)
  assert.equal(c.ammo, 4)
  c.switchTo(1)
  for (let i = 0; i < 27; i++) c.tick(1 / 120)
  c.switchTo(0)
  for (let i = 0; i < 51; i++) c.tick(1 / 120)
  tap.add('Attack')
  c.tick(1 / 120)
  assert.equal(c.ammo, 4)
  for (let i = 0; i < 74; i++) c.tick(1 / 120)
  tap.add('Attack')
  c.tick(1 / 120)
  assert.equal(c.ammo, 3)
})

test('door mesh must intersect sight, moving leaf cannot jam or shove the player', () => {
  reset()
  const d = world.space.doors.find((o) => o.kind === 'wood' && o.x === -13 && o.swing === 1)
  d.open = false
  world.pose(d, 0)
  Object.assign(p, { x: d.x, y: d.y, z: d.z - 0.36, pitch: 0, yaw: 0 })
  p.interact(true, false)
  assert.equal(d.open, false)
  assert.ok(!p.prompt.includes('Kapı'))
  p.yaw = Math.PI
  p.interact(true, false)
  assert.equal(d.open, true)
  for (let i = 0; i < 60; i++) {
    world.updateDoors(1 / 120, p)
    if (d.t < 1) assert.ok(!world.space.nearby(p.x, p.z, 3, [], true).includes(d.body))
  }
  assert.equal(d.t, 1)
  assert.equal(p.x, d.x)
  assert.equal(p.z, d.z - 0.36)
  assert.ok(world.space.nearby(p.x, p.z, 3, [], true).includes(d.body))
  p.prompt = ''
  p.interact(true, false)
  assert.equal(d.open, true)
  assert.ok(!p.prompt.includes('Kapı'))
})
test('short bow taps are weak, half draws scale and a previous guard never fires an arrow', () => {
  for (const seconds of [0, 0.75, 1.51]) {
    reset()
    run(0.1, 'Block')
    bag.add(item('bow'))
    bag.add(item('arrow', 3))
    c.syncWeapon()
    run(0.12)
    assert.equal(bag.count('arrow'), 3)
    run(seconds, 'Block')
    run(1 / 120)
    if (!seconds) run(1 / 120)
    const arrow = c.arrows.list[0]
    const ratio = Math.min(1, Math.max(seconds, 1 / 120) / 1.5)
    assert.ok(Math.abs(arrow.w.damage - (0.105 + 0.895 * ratio) * 32) < 0.01)
    assert.ok(Math.abs(arrow.v.length() - (11 + 54 * ratio)) < 0.05)
  }
})
test('shell loading waits for pump and can be interrupted after the first shell', () => {
  reset()
  bag.add({ ...item('shotgun'), ammo: 1 })
  bag.add(item('shells', 4))
  c.syncWeapon()
  run(0.06, 'Attack')
  run(0.15, 'KeyR')
  assert.equal(c.reload, 0)
  assert.ok(c.ejection)
  run(0.96)
  assert.equal(c.ammo, 1)
  assert.equal(c.reserve, 3)
  run(0.05, 'Attack')
  assert.equal(c.reload, 0)
  assert.equal(c.ammo, 0)
  assert.equal(c.reserve, 3)
})
