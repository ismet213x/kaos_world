import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { materials } from '../src/core/assets.js'
import { generate, getTerrainHeight } from '../src/world/terrain.js'
import { buildTowns, stations } from '../src/world/buildings.js'
import { Builder } from '../src/world/builder.js'
import { Controller } from '../src/player/controller.js'
import { AI } from '../src/ai/index.js'
import { spawn, Population } from '../src/ai/population.js'
import { Effects } from '../src/combat/effects.js'
import { clearAt, safeAt } from '../src/combat/queries.js'
import { safeZones } from '../src/core/config.js'

generate()
for (const id of ['wood', 'plain', 'metal']) materials[id] = new T.MeshBasicMaterial()
const world = new Builder(new T.Scene())
world.sign = () => {}
world.buildings = buildTowns(world)
stations(world)
const p = new Controller(world.space)
const ai = new AI({ world, player: p, scene: world.scene, fx: new Effects(world.space, p) })
const home = (x, z) => world.buildings.find((h) => h.x === x && h.z === z)
const roof = (h) => ({ x: h.x, y: h.top, z: h.z })
test('street spawn on first start and reset, including a jump and landing', () => {
  for (let i = 0; i < 2; i++) {
    p.reset()
    assert.equal(p.y, getTerrainHeight(p.x, p.z))
    assert.ok(!safeAt(p) && clearAt(world.space.nearby(p.x, p.z), p.x, p.y, p.z))
    const keys = new Set(['Space'])
    let peak = 0,
      land = false
    for (let j = 0; j < 115; j++) {
      p.tick(1 / 120, { down: () => false, take: (k) => keys.delete(k) })
      peak = Math.max(peak, p.airTime)
      land ||= p.landing > 0
    }
    assert.ok(peak > 0.55 && land && p.ground)
    Object.assign(p, roof(home(-13, 0)))
  }
})
test('spawns in and out of view across towns, stations, rooftops, day, night and aspect ratios', () => {
  let count = 0, visible = 0
  for (const aspect of [4 / 3, 16 / 9, 21 / 9, 32 / 9]) {
    const camera = new T.PerspectiveCamera(82, aspect, 0.045, 2400)
    const pop = new Population(world, camera)
    for (const [x, z, y] of [
      [0, 18, 10],
      [-13, 16, 20.42],
      [-350, -380, 84],
      [390, -300, 30],
      [21, -178, 19.21],
    ]) {
      for (let i = 0; i < 24; i++) {
        const yaw = (i * Math.PI) / 12,
          pitch = Math.sin(i) * 1.47
        camera.position.set(x, y + 1.62, z)
        const rolling = i % 3 === 0 ? 0.245 : 0
        camera.rotation.set(pitch - (rolling ? 0.44 : 0), yaw, rolling ? 0.31 : 0, 'YXZ')
        camera.updateMatrixWorld()
        const view = new T.Frustum().setFromProjectionMatrix(
          new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
        )
        const a = pop.place({ x, y, z, yaw, pitch, rolling, eye: 1.62 }, i % 2, i % 3, [], i * 2)
        if (!a) continue
        count++
        const sphere = new T.Sphere(new T.Vector3(a.x, a.y + 0.95, a.z), 1.32)
        if (view.intersectsSphere(sphere)) visible++
        assert.ok(Math.hypot(x - a.x, z - a.z) >= 10)
      }
    }
  }
  assert.ok(count >= 450 && visible > 45 && visible < count - 45)
})
function chase(start, target, expected, seconds = 14, type = 'runner') {
  ai.reset()
  ai.spawnTimer = 999
  p.reset()
  Object.assign(p, target)
  const a = spawn(type, start.x, start.y, start.z)
  a.aggro = 10
  ai.live.push(a)
  const log = [],
    seen = new Set()
  let lowest = Infinity,
    highest = 0
  for (let i = 0; i < seconds * 120 && p.health === 100; i++) {
    ai.tick(1 / 120)
    if (a.travel) seen.add(a.travel.kind)
    if (!(i % 120))
      log.push(
        [a.x, a.y, a.z, a.aggro, a.path?.length, a.travel?.kind].map((n) =>
          typeof n === 'number' ? +n.toFixed(2) : n,
        ),
      )
    lowest = Math.min(lowest, a.y)
    highest = Math.max(highest, a.y)
    assert.ok(!safeAt(a))
    assert.ok(
      clearAt(world.space.nearby(a.x, a.z, 0.4), a.x, a.y, a.z, 1.77, 0.265),
      JSON.stringify([log, a.x, a.y, a.z, a.travel]),
    )
  }
  assert.ok(p.health < 100, JSON.stringify(log))
  if (expected) assert.ok(seen.has(expected), JSON.stringify(log))
  return { lowest, highest }
}
test('runner follows a street-to-roof route via exterior ladder', () => {
  chase({ x: -5, y: 10, z: 8 }, roof(home(-13, 0)), 'ladder')
})
test('runner spots the moving player at street level and keeps up after the climb', () => {
  ai.reset()
  ai.spawnTimer = 999
  p.reset()
  const l = world.space.ladders.find((l) => !l.inside && Math.abs(l.x + 10.2) < 1 && Math.abs(l.z - 6) < 1)
  assert.ok(l)
  Object.assign(p, { x: l.x, y: l.y, z: l.z + 0.53 })
  const a = spawn('runner', -4, 10, 10)
  ai.live.push(a)
  let climbed = false
  const inputs = new Set(['KeyE'])
  for (let i = 0; i < 120 * 13 && p.health === 100; i++) {
    p.tick(1 / 120, { down: (k) => k === 'KeyW' && p.z > l.z - 5, take: (k) => inputs.delete(k) })
    ai.tick(1 / 120)
    climbed ||= a.travel?.kind === 'ladder'
  }
  assert.ok(
    climbed && p.health < 100 && a.y >= l.top - 0.01,
    JSON.stringify([p.x, p.y, p.z, a.x, a.y, a.z, a.aggro, climbed]),
  )
})
test('walker follows a plank bridge rather than stepping off a roof', () => {
  const a = home(-13, 0),
    b = home(-13, -16)
  const r = chase(roof(a), roof(b), null, 22, 'walker')
  assert.ok(r.lowest >= a.top - 0.03)
})
test('zombie jumps a side alley and lands on the neighboring roof', () => {
  const a = world.buildings.find(
    (h) => home(h.x + 16, h.z)?.top === h.top && !safeAt(roof(h)) && !safeAt(roof(home(h.x + 16, h.z))),
  )
  const b = home(a.x + 16, a.z)
  const r = chase(roof(a), roof(b), 'jump')
  assert.ok(r.lowest >= a.top - 0.03 && r.highest > a.top + 1)
})
test('all 53 unprotected house roofs are reachable from the exterior access side', () => {
  let checked = 0
  for (const h of world.buildings) {
    if (safeAt(roof(h))) continue
    const x = h.x + 2.8,
      z = h.z + 7.4
    chase({ x, y: getTerrainHeight(x, z), z }, roof(h), 'ladder', 12)
    checked++
  }
  assert.equal(checked, 53)
})
test('reverse route from roof to pavement', () => {
  chase(roof(home(-13, 0)), { x: -5, y: 10, z: 8 }, 'ladder')
})
test('interior hatch from the top floor', () => {
  const h = home(-13, 0)
  chase({ x: h.x - 4.5, y: h.top - 3.4, z: h.z - 3.5 }, roof(h), 'ladder')
})
test('safe roofs stay off the route graph', () => {
  for (const s of safeZones) assert.equal(ai.nav.find(spawn('walker', s.x, s.y, s.z - 16), s), null)
})
