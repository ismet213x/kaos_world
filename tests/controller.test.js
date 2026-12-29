import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { generate, getTerrainHeight as H } from '../src/world/terrain.js'
import { Builder } from '../src/world/builder.js'
import { buildTowns, stations } from '../src/world/buildings.js'
import { safeZones, police, armoryRooms, containerAnchors } from '../src/core/config.js'
import { Controller } from '../src/player/controller.js'
import { Space } from '../src/player/space.js'
import { materials } from '../src/core/assets.js'
for (const m of ['wood', 'metal', 'plain']) materials[m] = new T.MeshBasicMaterial()
generate()
const b = new Builder(new T.Scene())
b.sign = () => {}
const homes = buildTowns(b)
stations(b)
const player = (x, y, z, space = b.space) => new Controller(space, { x, y, z })
function run(p, frames, keys = '', press = '') {
  const queue = new Set(press.split(' ')),
    down = new Set(keys.split(' '))
  for (let i = 0; i < frames; i++) {
    p.tick(1 / 120, { take: (k) => queue.delete(k), down: (k) => down.has(k) })
    b.updateDoors(1 / 120, p)
  }
  return p
}
test('sprint jumps keep momentum uphill and land safely downhill across grades', () => {
  for (const [x, z] of [
    [-10, -580],
    [-205, -85],
    [-120, 315],
    [185, -260],
    [445, 605],
    [550, -520],
    [555, 210],
    [655, 75],
  ]) {
    for (const sign of [-1, 1]) {
      const p = player(x, H(x, z), z, new Space())
      p.yaw = (-sign * Math.PI) / 2
      p.vx = sign * 8.35
      let t = 0,
        peak = 0
      const input = { take: (k) => k === 'Space' && !t, down: (k) => k === 'KeyW' || k === 'ShiftLeft' }
      do {
        p.tick(1 / 120, input)
        t += 1 / 120
        const clearance = p.y - H(p.x, p.z)
        assert.ok(clearance >= -1e-6 && sign * p.vx > 3)
        peak = Math.max(peak, clearance)
      } while (!p.ground && t < 1.1)
      assert.ok(p.ground && t > 0.34 && t < 1.05 && peak > 0.3 && peak < 2.1)
      assert.equal(p.health, 100)
      assert.equal(p.vy, 0)
    }
  }
})
test('diagonal hillside traversal stays above ground even at long timesteps', () => {
  for (const dt of [1 / 120, 1 / 30, 0.05]) {
    const p = player(-120, H(-120, 315), 315, new Space())
    p.yaw = Math.PI / 2
    const keys = new Set(['KeyW', 'KeyD', 'ShiftLeft'])
    const input = { take: (k) => k === 'Space' && !frame, down: (k) => keys.has(k) }
    let frame = 0
    for (; frame < 1.3 / dt; frame++) {
      p.tick(dt, input)
      assert.ok(p.y >= H(p.x, p.z) - 1e-6)
      if (!frame) assert.ok(!p.ground)
    }
    assert.ok(p.ground && p.x < -124 && Math.abs(p.z - 315) > 4)
    assert.equal(p.health, 100)
  }
})
test('three towns, three secured stations and tagged anchors', () => {
  assert.equal(homes.length, 56)
  assert.equal(safeZones.length, 3)
  assert.equal(armoryRooms.length, 3)
  assert.ok(containerAnchors.length > 700)
  for (const a of containerAnchors) assert.ok(a.roomType && a.zoneType && a.tier && a.containerType)
})
test('single jump cannot mantle. Second press climbs', () => {
  const s = new Space()
  s.box(0, 10, -1.5, 3, 2.56, 2)
  const p = player(0, 10, 0, s)
  run(p, 41, 'KeyW Space', 'Space')
  assert.equal(p.prompt, '[SPACE] Tırman')
  assert.equal(p.mantle, null)
  run(p, 100, 'KeyW Space')
  assert.equal(p.y, 10)
  run(p, 41, 'KeyW', 'Space')
  run(p, 90, '', 'Space')
  assert.equal(p.y, 12.56)
})
test('no mid-air jump, no climbing by falling', () => {
  const p = player(0, 10, 0, new Space())
  run(p, 30, '', 'Space')
  const v = p.vy
  run(p, 1, '', 'Space')
  assert.ok(p.vy < v)
  run(p, 105)
  assert.equal(p.y, 10)
})
test('stamina resets to 140 and regenerates 16.8 per second', () => {
  const p = player(0, 10, 0, new Space())
  p.stamina = 100
  run(p, 120)
  assert.ok(Math.abs(p.stamina - 116.8) < 0.001)
  p.reset()
  assert.equal(p.stamina, 140)
})
test('slide, stamina, roll and fall damage', () => {
  const s = new Space(),
    p = player(0, 10, 0, s)
  run(p, 80, 'KeyW ShiftLeft')
  assert.ok(p.stamina < 140 && p.stamina > 134)
  run(p, 5, 'KeyC', 'KeyC')
  assert.ok(p.slide > 0)
  const a = player(0, 20, 0, s),
    c = player(0, 20, 0, s)
  run(a, 150)
  run(c, 90)
  run(c, 60, 'KeyC', 'KeyC')
  assert.ok(a.health < 100 && c.health > a.health)
})
test('low ceiling and crouch keep the capsule out of solids', () => {
  const s = new Space(),
    p = player(0, 10, 0, s)
  s.box(0, 11.27, -2, 4, 0.3, 3)
  run(p, 40, 'KeyW')
  assert.ok(p.z > -0.2)
  run(p, 45, 'KeyW KeyC')
  run(p, 20)
  assert.ok(p.z < -1 && p.height < 1.27)
})
test('sprint vault clears a road barrier', () => {
  const s = new Space(),
    p = player(0, 10, 0, s)
  s.box(0, 10, -0.93, 2, 0.95, 0.5)
  run(p, 80, 'KeyW ShiftLeft', 'Space')
  assert.ok(p.z < -1.5 && p.y === 10)
})
test('spawn route stays on roofs across both bridge ends', () => {
  const p = new Controller(b.space, safeZones[0])
  run(p, 480, 'KeyW')
  assert.ok(p.z < 1 && p.y >= p.spawn.y - 0.01, p.z + ' / ' + p.y)
})
test('each stair flight is walkable to the landing', () => {
  for (const a of homes.filter((h) => h.floors > 1 && h.x < 300 && h.x !== 285)) {
    const p = player(a.x + 4.6, a.y, a.z + 4)
    run(p, 207, 'KeyW')
    assert.ok(p.y >= a.y + 3.39 && p.z < a.z - 3, JSON.stringify([a, p.x, p.y, p.z]))
  }
})
test('roof ladder dismounts at all buildings', () => {
  for (const l of b.space.ladders.filter((l) => l.inside)) {
    const p = player(l.x, l.y, l.z + 0.54)
    run(p, Math.ceil((120 * (l.top - l.y)) / 3.45) + 160, 'KeyW', 'KeyE')
    assert.ok(Math.abs(p.y - l.top) < 0.05 && p.clear(p.x, p.y, p.z), JSON.stringify([l, p.x, p.y, p.z]))
  }
})
test('exterior ladders dismount onto a solid roof', () => {
  for (const l of b.space.ladders.filter((l) => !l.inside)) {
    const p = player(l.x, l.y, l.z + 0.53)
    run(p, Math.ceil((120 * (l.top - l.y)) / 3.45) + 67, 'KeyW', 'KeyE')
    assert.ok(p.y >= l.top - 0.05 && p.clear(p.x, p.y, p.z), JSON.stringify([l, p.x, p.y, p.z, p.prompt]))
  }
})
test('workshop stairs lead to the metal catwalk', () => {
  for (const a of homes.filter((h) => h.name === 'Demirhane' || h.x === 285)) {
    const p = player(a.x + 4.45, a.y, a.z + 2.85)
    run(p, 190, 'KeyW')
    assert.ok(p.y > a.y + 3.35, JSON.stringify([a, p.x, p.y, p.z]))
  }
})
test('all street doors swing and allow passage', () => {
  for (const a of homes.filter((a) => a.name !== 'Demirhane' && a.x !== 285)) {
    const p = player(a.x, a.y, a.z + 7.09)
    const d = b.space.doors.find(
      (d) => Math.abs(d.x - a.x) < 0.1 && Math.abs(d.z - a.z - 5.88) < 0.1 && d.y === a.y,
    )
    run(p, 60, '', d.open ? '' : 'KeyE')
    run(p, 64, 'KeyW')
    assert.ok(p.z < a.z + 5.6, JSON.stringify([a, p.x, p.y, p.z, d.open]))
  }
})
test('police entry and locked armory', () => {
  for (const a of police) {
    const p = player(a.x - 0.69, a.h + 0.07, a.z + 10.2)
    run(p, 96, 'KeyW')
    assert.ok(p.z < a.z + 7)
    const q = player(a.x + 9, a.h + 0.21, a.z - 6.76)
    run(q, 75, 'KeyW', 'KeyE')
    assert.equal(q.prompt, 'KİLİTLİ — SİLAH ODASI', JSON.stringify([a, q.x, q.y, q.z, q.ladder, q.near]))
    assert.ok(q.z > a.z - 7.95)
  }
})
test('no terrain protrudes through ground floors', () => {
  for (const a of homes)
    for (let i = -6; i <= 6; i++)
      for (let j = -6; j <= 6; j++)
        assert.ok(H(a.x + i, a.z + j) < a.y, JSON.stringify([a, i, j, H(a.x + i, a.z + j)]))
})
