import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { generate, getTerrainHeight as H } from '../src/world/terrain.js'
import { Builder } from '../src/world/builder.js'
import { buildTowns, stations } from '../src/world/buildings.js'
import { towns, police } from '../src/core/config.js'
import { Controller } from '../src/player/controller.js'
import { materials } from '../src/core/assets.js'
import { state, setHour, advanceClock, resetClock } from '../src/core/state.js'
import { MouseLook } from '../src/core/input.js'
for (const id of ['plain', 'wood', 'metal']) materials[id] = new T.MeshBasicMaterial()
generate()
const b = new Builder(new T.Scene())
b.sign = () => {}
const homes = buildTowns(b)
stations(b)
const dt = 1 / 120
function run(p, n, held = '', pressed = '') {
  const keys = new Set(held.split(' ')),
    taps = new Set(pressed.split(' '))
  for (let i = 0; i < n; i++) p.tick(dt, { down: (k) => keys.has(k), take: (k) => taps.delete(k) })
}
function grab(bar) {
  const x = bar.x + bar.nx * 0.63,
    z = bar.z
  const p = new Controller(b.space, { x, y: H(x, z), z })
  p.yaw = (bar.nx * Math.PI) / 2
  run(p, 32, 'Space', 'Space')
  assert.ok(!p.hang && p.jumped)
  run(p, 40, '', 'Space')
  assert.equal(p.hang?.bar, bar, JSON.stringify([x, z, p.y, bar.y, p.prompt]))
  return p
}
test('one second of high polling at 60, 90, 120, 144, 165 and 240Hz', () => {
  for (const hz of [60, 90, 120, 144, 165, 240]) {
    const look = new MouseLook(),
      p = { yaw: 0, pitch: 0 }
    look.reset(0)
    let count = 0
    for (let i = 1; i <= hz; i++) {
      const before = p.yaw
      for (; count < Math.floor((8000 * i) / hz); count++) look.enqueue(0.4, -0.02, 100 + count / 8)
      look.enqueue(186, 0, 105 + count / 8)
      assert.equal(p.yaw, before)
      look.flush(p)
      assert.ok(p.yaw < before)
    }
    assert.ok(Math.abs(p.yaw + 6.72) < 1e-9 && Math.abs(p.pitch - 0.336) < 1e-9)
  }
})
test('wall boards take a second press, carry weight and release on walking away', () => {
  for (const axis of ['nx', 'nz']) {
    const board = b.hangBars.find((v) => v.board && v[axis] && v.y - H(v.x, v.z) < 2.15)
    const x = board.x + board.nx * 0.64,
      z = board.z + board.nz * 0.64
    const p = new Controller(b.space, { x, y: H(x, z), z, yaw: Math.atan2(board.nx, board.nz) })
    run(p, 26, 'Space', 'Space')
    assert.ok(!p.hang && p.jumped)
    run(p, 42, '', 'Space')
    assert.ok(p.hang?.bar.board)
    const top = p.hang.bar.y
    run(p, 115, '', 'Space')
    assert.ok(p.ground && Math.abs(p.y - top) < 0.01)
    run(p, 125, 'KeyS')
    assert.ok(p.y < top - 0.5)
  }
})
test('a wall timber can be mounted instead of continuing the chain', () => {
  const bar = b.hangBars.find((v) => v.building && v.y - v.building.y < 3)
  const p = grab(bar)
  run(p, 115, 'KeyW', 'Space')
  assert.ok(p.ground && Math.abs(p.y - bar.y - 0.084) < 0.01)
})
test('flight can search while hovering and returns safely to normal gravity', () => {
  const p = new Controller(b.space, { x: 0, z: 20, y: H(0, 20) })
  let presses = 0
  p.lootFocus = (e) => {
    if (e) presses++
  }
  p.toggleFlight()
  run(p, 120, 'Space KeyE', 'Space KeyE')
  assert.ok(p.y > p.spawn.y + 20 && !p.hang && !p.mantle)
  assert.equal(presses, 1)
  p.toggleFlight()
  run(p, 220)
  assert.ok(p.ground && p.health === 100 && !p.safeLanding)
})
test('continuous day, manual twilight and frozen menus', () => {
  resetClock()
  for (const mode of ['pause', 'inventory', 'map', 'death', 'menu']) {
    state.mode = mode
    advanceClock(180)
    assert.equal(state.gameTimeHours, 11.5)
  }
  state.mode = 'play'
  let count = 0
  for (let i = 0; i < 144000; i++) if (advanceClock(dt)) count++
  assert.equal(count, 1)
  assert.equal(state.day, 2)
  assert.ok(Math.abs(state.gameTimeHours - 11.5) < 1e-6)
  for (const h of [18.75, 22.5, 6.25, 11.5, 20, 6]) {
    setHour(h)
    advanceClock(0.7)
    state.mode = 'pause'
    const still = state.gameTimeHours
    advanceClock(30)
    assert.equal(state.gameTimeHours, still)
    state.mode = 'play'
    advanceClock(0.65)
    assert.equal(state.gameTimeHours, h)
    if (h === 20 || h === 6) assert.ok(Math.abs(state.night - 0.5) < 0.01)
  }
  assert.equal(state.day, 2)
  resetClock()
})
for (const town of towns) {
  test(town.name + ' held leap catches a solid parapet from the high street beam', () => {
    const z = town.z - 16
    const bar = b.hangBars.find((a) => a.open && a.x === town.x && a.z === z)
    const p = grab(bar)
    p.pitch = 0.85
    let guard = 0
    while (p.hang?.bar.chainHint && guard++ < 6) run(p, 83, '', 'Space')
    assert.ok(p.hang && !p.hang.bar.chainHint)
    const dest = homes
      .filter((a) => a.z === z && Math.abs(a.x - town.x) === 13)
      .sort((a, b) => a.top - b.top)[0]
    p.yaw = dest.x > p.x ? -Math.PI / 2 : Math.PI / 2
    p.pitch = 0.05
    run(p, 203, 'Space', 'Space')
    assert.ok(p.ground && p.y >= dest.top - 0.03, JSON.stringify([p.x, p.y, p.z, p.prompt, dest]))
  })
  const bars = b.hangBars.filter((a) => a.building?.x === town.x - 13 && a.z === town.z - 16)
  test(town.name + ' pull up to parapet, shimmy, release', () => {
    const p = grab(bars[0])
    run(p, 160, 'KeyD')
    assert.ok(Math.abs(p.hang.offset) <= 0.78 && Math.abs(p.hang.offset) > 0.6)
    for (let i = 0; i < bars.length; i++) run(p, 110, '', 'Space')
    assert.ok(!p.hang && p.ground && p.y >= bars[0].building.top, JSON.stringify([p.x, p.y, p.z, p.prompt]))
    const q = grab(bars[0])
    run(q, 2100)
    assert.ok(q.stamina < 140 && q.stamina > 130)
    run(q, 80, '', 'KeyC')
    assert.ok(!q.hang && q.ground && !q.jumped)
  })
  test(town.name + ' launch via gantry and re-grab opposite facade', () => {
    const p = grab(bars[0])
    p.yaw = -Math.PI / 2 + 0.045
    run(p, 118, 'Space', 'Space')
    assert.ok(p.hang?.bar.open, JSON.stringify([p.x, p.y, p.z, p.prompt]))
    run(p, 118, 'Space', 'Space')
    assert.equal(p.hang?.bar.building?.x, town.x + 13, JSON.stringify([p.x, p.y, p.z, p.prompt]))
  })
}
test('all ground-level facade routes rise to the roof without hitting a wall', () => {
  let count = 0
  for (const b0 of b.hangBars.filter((v) => v.building && v.y - v.building.y < 3)) {
    const p = grab(b0)
    for (let i = 0; i < 7 && p.hang; i++) run(p, 110, '', 'Space')
    assert.ok(p.ground && p.y >= b0.building.top, JSON.stringify([b0.building, p.x, p.y, p.z, p.prompt]))
    count++
  }
  assert.equal(count, homes.length + police.length)
})

// Flood a standing capsule through rooms with all hinged leaves swung open.
// Reject unsupported cells above stair voids instead of treating air as walkable.
function survey(x, y, z, width, depth, from, targets, margin = 0.31) {
  const scale = margin > 0.5 ? 0.1 : 0.2,
    rows = Math.round(depth / scale) + 1,
    cols = Math.round(width / scale) + 1
  const boxes = b.space.nearby(x, z, Math.max(width, depth) / 2 + 0.2)
  const above = boxes.filter((a) => a.top > y + 0.27 && a.y < y + 2.19)
  const floor = boxes.filter((a) => a.top > y - 0.22 && a.top <= y + 0.27)
  const cells = new Uint8Array(rows * cols)
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const X = x - width / 2 + i * scale,
        Z = z - depth / 2 + j * scale
      if (!floor.some((a) => X >= a.x0 && X <= a.x1 && Z >= a.z0 && Z <= a.z1)) continue
      if (above.some((a) => X > a.x0 - margin && X < a.x1 + margin && Z > a.z0 - margin && Z < a.z1 + margin))
        continue
      cells[j * cols + i] = 1
    }
  const index = ([X, Z]) => Math.round((Z + depth / 2) / scale) * cols + Math.round((X + width / 2) / scale)
  const queue = [index(from)]
  assert.equal(cells[queue[0]], 1, 'Giriş ' + JSON.stringify({ x, y, z, from }))
  cells[queue[0]] = 2
  for (let i = 0; i < queue.length; i++) {
    const k = queue[i]
    for (const v of [k + 1, k - 1, k + cols, k - cols])
      if (cells[v] === 1) {
        cells[v] = 2
        queue.push(v)
      }
  }
  for (const pt of targets)
    assert.equal(cells[index(pt)], 2, 'Geçiş ' + JSON.stringify({ x, y, z, from, pt }))
}
test('floor connectivity and headroom across every house, landing and station', () => {
  for (const d of b.space.doors) b.pose(d, 1)
  for (const a of homes) {
    const { x, y, z, floors, industrial } = a
    for (let i = 0; i < (industrial ? 1 : floors); i++) {
      const targets = industrial
        ? [
            [4.4, 2.8],
            [0, -5.4],
            [-3.8, 1.2],
            [2, -3.6],
          ]
        : [
            [0, 5.4],
            [-2.4, 1.4],
          ]
      if (!industrial) {
        if (i === 0) targets.push([0, -5.4])
        if (i > 0) targets.push([4.6, -3.4], [1, -3.8], [1.2, 2.2])
        if (i < floors - 1) targets.push([4.6, 3.8])
        if (i === floors - 1) targets.push([-4.8, -4.8])
      }
      survey(x, y + 3.4 * i, z, 12, 12, [0, 4.4], targets)
    }
    if (industrial)
      survey(
        x,
        y + 3.4,
        z,
        12,
        12,
        [4.4, -4.4],
        [
          [-4.8, -4.8],
          [-4.8, 2.2],
        ],
      )
  }
  for (const a of police)
    survey(
      a.x,
      a.h + 0.21,
      a.z - 3,
      28,
      22,
      [-0.6, 10],
      [
        [4, 6],
        [-4, 6],
        [10, 6],
        [-10, 6],
        [-11.8, -1.4],
        [-8.2, -1.4],
        [-9, -7.4],
        [1.8, -8],
        [9, -7.6],
        [12, -4],
      ],
    )
})

test('1.10 m routes to stairs, bedrooms, market aisles, exits and roof hatches', () => {
  for (const door of b.space.doors) b.pose(door, 1)
  for (const a of homes) {
    const { x, y, z, floors, industrial } = a
    for (let i = 0; i < (industrial ? 1 : floors); i++) {
      const points = [[0, 5]]
      if (!i) points.push([0, -5])
      if (i) points.push([4.6, -3.6], [-2.05, 2.01], [-1.96, -1.98], [1.8, 1.72])
      if (i < floors - 1) points.push(industrial ? [4.45, 2.92] : [4.6, 4.1])
      if (i === floors - 1) points.push([-4.8, -4.68])
      if (!i && !industrial) points.push(floors >= 3 ? [-3.5, 2.12] : [-1.92, 2.72])
      survey(x, y + i * 3.4, z, 12, 12, [0, 4.4], points, 0.55)
    }
    if (industrial)
      survey(
        x,
        y + 3.4,
        z,
        12,
        12,
        [4.4, -4.4],
        [
          [-4.8, -4.8],
          [-4.8, 2.2],
        ],
        0.55,
      )
  }
  for (const a of police)
    survey(
      a.x,
      a.h + 0.21,
      a.z - 3,
      28,
      22,
      [-0.68, 9.8],
      [
        [10, 6],
        [-10, 6],
        [-11.6, -1],
        [-8, -1],
        [-9, -7.2],
        [1.8, -8],
        [9, -7.6],
        [12, -4],
      ],
      0.55,
    )
})
test('door leaves have clearance through a full quarter turn', () => {
  const blocked = []
  for (const door of b.space.doors) {
    const near = b.space
      .nearby(door.x, door.z, 2.2)
      .filter((v) => !v.door && v.y < door.y + 2.28 && v.top > door.y + 0.01)
    let obstruction
    for (let i = 0; i <= 20 && !obstruction; i++)
      for (let j = 1; j < 24; j++) {
        const r = (door.w * j) / 24,
          t = (i * Math.PI) / 40
        const x = door.x - door.w / 2 + Math.cos(t) * r,
          z = door.z - door.swing * Math.sin(t) * r
        obstruction = near.find(
          (v) => x > v.x0 + 0.005 && x < v.x1 - 0.005 && z > v.z0 + 0.005 && z < v.z1 - 0.005,
        )
        if (obstruction) break
      }
    if (obstruction)
      blocked.push([door.x, door.z, door.kind, obstruction.x, obstruction.z, obstruction.material])
  }
  assert.equal(blocked.length, 0, JSON.stringify(blocked.slice(0, 4)))
})
test('awning grip leads to an upper balcony without a ceiling collision', () => {
  const p = new Controller(b.space, { x: -13, y: 10, z: 24.68 })
  run(p, 28, 'Space', 'Space')
  run(p, 36, '', 'Space')
  assert.ok(p.hang?.bar.canMountTop)
  run(p, 117, '', 'Space')
  assert.ok(p.ground && p.y > 13.59 && p.z < 23.8)
})
