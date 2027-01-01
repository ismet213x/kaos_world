import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generate, getTerrainHeight as H } from '../src/world/terrain.js'
import { Space } from '../src/player/space.js'
import { move, resetCar } from '../src/driving/physics.js'

generate()
test('A downhill impact on grass leaves enough reverse torque to back uphill', () => {
  const x = -270,
    z = 169,
    car = {},
    space = new Space()
  resetCar(car, { x, z: z + 4, h: H(x, z) - 0.055, side: 1 })
  space.box(x, H(x, z - 5) - 1, z - 5, 2, 3, 2, 'rock')
  let key = 'KeyW'
  const tick = () => move(car, { down: (k) => k === key }, space, 1 / 120)
  let hit = 0
  for (let i = 0; i < 240 && !hit; i++) hit = tick()
  assert.ok(hit > 1 && car.pitch < -0.34, 'hit rock on steep slope')
  const stop = car.z
  assert.ok(stop >= z - 1.72 && stop < z - 1.6)
  key = 'KeyS'
  for (let i = 0; i < 228; i++) tick()
  assert.ok(car.z > stop + 1.4 && car.speed < 0, 'reverse distance ' + (car.z - stop))
})
