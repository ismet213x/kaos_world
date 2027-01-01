import test from 'node:test'
import assert from 'node:assert/strict'
import { Controller } from '../src/player/controller.js'
import { Space } from '../src/player/space.js'

function setup(side) {
  const space = new Space(),
    p = new Controller(space, { x: 0, y: 0, z: 0, pitch: 0 })
  const keys = new Set(['KeyQ'])
  const tick = (n = 1) => {
    for (let i = 0; i < n; i++) p.tick(1 / 120, { down: (k) => k === side, take: (k) => keys.delete(k) })
  }
  return { p, space, tick, keys }
}
for (const side of ['KeyA', 'KeyD']) {
  const s = side === 'KeyA' ? -1 : 1
  test(side + ' burst and cooldown', () => {
    const { p, tick, keys } = setup(side)
    tick(15)
    assert.ok(p.dodging && p.x * s > 1.5 && p.stamina < 120 && p.dodgeBank * s > 0)
    tick(20)
    keys.add('KeyQ')
    tick()
    assert.ok(!p.dodging && p.dodgeTime === 0 && p.x * s < 4.5)
    tick(90)
    keys.add('KeyQ')
    tick()
    assert.ok(p.dodging)
  })
  test(side + ' cannot cross a thin wall', () => {
    const { p, tick, space } = setup(side)
    space.box(s * 1.4, 0, 0, 0.05, 3, 6)
    tick(44)
    assert.ok(p.x * s < 1.08 && p.x * s > 0.93)
  })
}
for (const mode of [{ stamina: 9 }, { inCar: true }, { flying: true }]) {
  test('deny ' + JSON.stringify(mode), () => {
    const { p, tick } = setup('KeyA')
    Object.assign(p, mode)
    tick()
    assert.equal(p.dodgeTime, 0)
  })
}
