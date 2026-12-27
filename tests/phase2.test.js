import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { item } from '../src/inventory/index.js'
import { Combat } from '../src/combat/index.js'
import { Space } from '../src/player/space.js'
import { aim, eyes, trace, V } from '../src/combat/queries.js'
import { arsenal } from '../src/combat/weapons.js'
import { spawn, archetype, district } from '../src/ai/population.js'
import { pose } from '../src/ai/rig.js'
import { hitRig } from '../src/ai/shapes.js'
import { safeZones } from '../src/core/config.js'
import { state } from '../src/core/state.js'
import { generate } from '../src/world/terrain.js'
generate()
const dt = 1 / 120
function setup() {
  const p = {
    x: 0,
    y: 10,
    z: 0,
    yaw: 0,
    pitch: -0.14,
    eye: 1.62,
    height: 1.78,
    vx: 0,
    vz: 0,
    stamina: 100,
    health: 100,
  }
  const pressed = new Set(),
    held = new Set()
  const input = { take: (k) => pressed.delete(k), down: (k) => held.has(k) }
  const space = new Space()
  const c = new Combat({ world: { space, buildings: [] }, player: p, scene: new T.Scene(), input })
  for (const w of arsenal) c.inventory.add(item(w.id))
  c.inventory.add(item('ammo', 300))
  c.inventory.hotbar[3].ammo = 15
  c.syncWeapon()
  c.ai.spawnTimer = 1e6
  const run = (time, ...keys) => {
    keys.forEach((k) => pressed.add(k))
    for (let i = 0; i < Math.round(time / dt); i++) c.tick(dt)
  }
  const add = (type = 'walker', z = -1.6, police = false) => {
    const a = spawn(type, 0, 10, z, 45238, police)
    a.yaw = 0
    pose(a, 0, 0)
    c.ai.live.push(a)
    return a
  }
  return { p, c, space, run, held, add }
}
test('pistol aim stays during fire, lowers for reload and switches back to melee guard', () => {
  const { p, c, held, run } = setup()
  held.add('Block')
  run(0.7, 'Digit4')
  assert.equal(c.zoom, 1)
  assert.equal(p.blocking, false)
  run(0.1, 'Attack')
  assert.equal(c.ammo, 14)
  assert.equal(c.zoom, 1)
  run(0.3, 'KeyR')
  assert.equal(c.zoom, 0)
  run(1.5)
  assert.equal(c.zoom, 1)
  held.clear()
  run(0.2)
  assert.equal(c.zoom, 0)
  held.add('Block')
  run(0.6, 'Digit1')
  assert.equal(c.zoom, 0)
  assert.ok(p.blocking)
})
test('left wrist follows the sleeve throughout a sprint and weapon changes', () => {
  const { p, c } = setup()
  const model = c.model,
    left = model.arms[1]
  Object.assign(p, { sprint: true, ground: true, vy: 0, vz: -8 })
  for (const slot of [0, 1, 2, 3, 0]) {
    c.slot = slot
    for (let j = 0; j < 80; j++) {
      p.walk = j * 0.16
      p.yaw += Math.sin(j) * 0.15
      model.update(1 / 60, p, c, 0, {})
      const wrist = left.wrist.getWorldPosition(new V())
      const cuff = left.fore.localToWorld(new V(0, 0.087, 0))
      assert.ok(wrist.distanceTo(cuff) < 0.004)
      if (slot === 0) assert.ok(wrist.y < -0.16 && wrist.z < -0.23)
    }
  }
})
test('day/night populations, district density and preserved injury fraction', () => {
  const counts = (n) =>
    Array.from({ length: 100 }, (_, i) => archetype((i + 0.5) / 100, n)).reduce((v, k) => {
      v[k] = (v[k] || 0) + 1
      return v
    }, {})
  assert.deepEqual(counts(0), { walker: 70, runner: 22, spitter: 8 })
  assert.deepEqual(counts(1), { walker: 55, runner: 32, spitter: 13 })
  assert.equal(district({ x: 21, z: -178 }).density, 0.85)
  assert.equal(district({ x: 0, z: 0 }).density, 1)
  const { add, run } = setup(),
    a = add()
  a.health = 50
  state.night = 1
  run(0.04)
  state.night = 0
  assert.equal(a.health, 95)
  run(0.04)
  assert.equal(a.health, 50)
})
test('hit tests resolve animated parts and occlusion by solids', () => {
  const { p, c, space, add } = setup()
  const a = add('walker', -4, true)
  const skull = a.rig.bones.head.localToWorld(new V(0, 0.11, 0))
  const dir = skull.clone().sub(eyes(p)).normalize()
  assert.equal(hitRig(a, eyes(p), dir, 6).zone, 'head')
  space.box(0, 10, -2, 5, 3, 0.18)
  assert.ok(trace(space, eyes(p), dir, 6).distance < 2)
  c.slot = 3
  c.fire()
  assert.equal(a.health, 100)
  assert.equal(trace(space, eyes(p), new V(0, -1, 0), 4).material, 'rock')
})
test('a seam in the visible skin retains the centre hit, not a hit behind a wall', () => {
  const { c, add, p } = setup()
  const a = add()
  const target = a.rig.bones.chest.localToWorld(new V(0, 0.08, 0))
  const dir = target.sub(eyes(p)).normalize()
  c.ai.skins.show = () => ({ parts: [] })
  const cast = (limit) => c.ai.closest(eyes(p), dir, limit, false, 0, null, true)
  assert.equal(cast(2)?.actor, a)
  assert.equal(cast(0.25), null)
})

test('a remaining upper arm takes damage after an elbow cut without dropping another arm', () => {
  const { c, add } = setup()
  const a = add('reaper')
  a.limbIntegrity.leftArm = 1
  const strike = () =>
    c.ai.strike(
      { actor: a, zone: 'leftArm', point: eyes(a, 1.2), distance: 1.2, distal: true },
      new V(0, 0, -1),
      arsenal[0],
    )
  strike()
  assert.ok(a.missing.leftArm && a.rig.bones.leftUpperArm.visible)
  const health = a.health
  strike()
  assert.ok(a.health < health)
  assert.equal(c.fx.pieces.length, 1)
})

test('a single pool grows under the final body after knockback for all variants', () => {
  for (const type of ['walker', 'runner', 'spitter', 'reaper']) {
    const { c, add, run } = setup()
    const a = add(type)
    a.health = 1
    c.ai.strike({ actor: a, zone: 'torso', point: eyes(a, 1.2), distance: 1.2 }, new V(0, 0, -1), arsenal[2])
    assert.ok(!c.fx.marks.some((m) => m.pool))
    run(2.2)
    const pools = c.fx.marks.filter((m) => m.pool)
    assert.equal(pools.length, 1, type)
    const center = a.rig.bones.chest.getWorldPosition(new V())
    const pool = pools[0].root.position
    assert.ok(Math.hypot(pool.x - center.x, pool.z - center.z) < 0.19, type)
    assert.ok(Math.abs(pool.z + 1.6) > 0.5)
  }
})

test('each melee sequence sweeps targets once and spends stamina', () => {
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 4; j++) {
      const { c, p, add, run } = setup()
      const a = add()
      c.slot = i
      c.combo = j
      a.stun = 5
      run(1.34, 'Attack')
      assert.equal(p.stamina, 100 - arsenal[i].cost)
      assert.ok(a.dead || a.health < 100, [i, j, a.health].join('/'))
      assert.equal(c.combo, (j + 1) % 4)
      assert.equal(c.dirt[i], 0.24)
    }
})
test('queue attack while equipping, reload and dry fire', () => {
  const { c, run } = setup()
  run(0.2, 'Digit4')
  run(0.34, 'Attack')
  assert.equal(c.ammo, 14)
  run(1.5, 'KeyR')
  assert.equal(c.ammo, 15)
  assert.equal(c.reserve, 299)
  c.ammo = 0
  run(0.1, 'Attack')
  assert.equal(c.prompt, '[R] Doldur')
  run(0.45, 'Next')
  assert.equal(c.slot, 0)
})
test('leg impairment, disarmed crawler, persistent severed pieces and timed removal', () => {
  const { c, add, run } = setup()
  const a = add()
  a.limbIntegrity.leftLeg = 30
  const h = { actor: a, zone: 'leftLeg', point: eyes(a, 0.4), distance: 1.6 }
  c.ai.strike(h, new V(1, 0, 0), arsenal[0])
  assert.ok(a.crawler && !a.dead)
  assert.equal(c.fx.pieces.length, 1)
  assert.equal(a.rig.bones.leftThigh.visible, false)
  c.ai.strike({ ...h, zone: 'head' }, new V(0, 0.2, -1), arsenal[0])
  assert.ok(!a.dead && !a.missing.head)
  c.ai.strike({ ...h, zone: 'head' }, new V(0, 0, -1), arsenal[0])
  assert.ok(a.missing.head)
  assert.equal(c.ai.live.length, 0)
  run(3)
  assert.ok(c.fx.pieces.every((f) => f.rest && f.root.position.y >= 10))
  assert.equal(c.ai.corpses.length, 1)
  a.age = 239.99
  run(0.1)
  assert.equal(c.ai.corpses.length, 0)
})
test('arm interruption, destroyed sacs, cap knockoff and spring direction', () => {
  const { c, add } = setup()
  const a = add('spitter')
  a.action = { name: 'spit' }
  c.ai.strike({ actor: a, zone: 'sac', point: eyes(a, 1.4), distance: 1.4 }, new V(0, 0, -1), arsenal[0])
  assert.ok(a.missing.sac && !a.action && !a.rig.sac.visible)
  const b = add('walker', -2, true)
  b.action = { name: 'swipe', arm: 'leftArm' }
  c.ai.strike({ actor: b, zone: 'leftArm', point: eyes(b, 1.3), distance: 2 }, new V(1, 0, 0), arsenal[0])
  assert.ok(!b.action && !b.missing.leftArm && b.springs.leftUpperArm.v.z > 0)
  assert.ok(b.rig.cap)
  c.ai.strike({ actor: b, zone: 'head', point: eyes(b, 1.65), distance: 2 }, new V(0, 0, -1), arsenal[3])
  assert.ok(!b.rig.cap.visible)
})
test('cancel on release and loss of aim, search once per corpse', () => {
  const { p, c, held, add, run } = setup()
  const a = add()
  c.ai.strike({ actor: a, zone: 'torso', point: eyes(a, 1.35), distance: 1.6 }, new V(0, 0, -1), arsenal[2])
  run(2.5)
  const target = a.rig.bones.pelvis.getWorldPosition(new V())
  p.z = target.z + 1.2
  p.x = target.x
  p.pitch = -Math.atan2(eyes(p).y - target.y, 1.2)
  held.add('KeyF')
  run(0.58)
  assert.ok(c.search > 0.5, c.prompt)
  held.clear()
  run(0.05)
  assert.equal(c.search, 0)
  held.add('KeyF')
  run(0.31)
  p.yaw = Math.PI
  run(0.1)
  assert.equal(c.search, 0)
  p.yaw = 0
  run(1.25)
  assert.ok(a.looted && c.lootWorld.stats.searched === 1)
  const n = c.inventory.version
  run(1.5)
  assert.equal(c.inventory.version, n)
  assert.match(c.prompt, /Arandı/)
})
test('walkers and runners can reach and hurt player, but solid walls block attacks', () => {
  for (const type of ['walker', 'runner']) {
    const { p, space, run, add } = setup()
    add(type, -3)
    run(3.4)
    assert.ok(p.health < 100, type)
    const b = setup()
    b.space.box(0, 10, -0.9, 5, 3, 0.22)
    b.add(type)
    b.run(3)
    assert.equal(b.p.health, 100)
  }
})
test('spit projectile, puddle lifetime and camp immunity', () => {
  const { p, c, add, run } = setup()
  add('spitter', -11)
  run(2.7)
  assert.ok(c.ai.acid.pools.length)
  assert.ok(p.health < 100)
  safeZones.push({ x: 0, y: 10, z: 0, radius: 8 })
  try {
    const before = p.health
    run(6)
    assert.equal(p.health, before)
    assert.equal(c.ai.acid.pools.length, 0)
    c.ai.noise()
    assert.equal(c.ai.live[0].aggro, 0)
  } finally {
    safeZones.pop()
  }
})
test('day and night gunshot distance, settled actor counts and recycled effects', () => {
  const { c, add } = setup()
  const near = add('walker', -39),
    far = add('runner', -64)
  c.ai.noise()
  assert.ok(near.aggro > 0 && !far.aggro)
  state.night = 1
  c.ai.noise()
  state.night = 0
  assert.ok(far.aggro > 0)
  for (let i = 0; i < 60; i++) c.fx.fly(new T.Group(), new V())
  assert.equal(c.fx.pieces.length, 50)
})
