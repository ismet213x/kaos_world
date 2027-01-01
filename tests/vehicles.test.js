import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene, Vector3 } from 'three'
import { Builder } from '../src/world/builder.js'
import { generate, getTerrainHeight } from '../src/world/terrain.js'
import { details } from '../src/world/details.js'
import { floorAt, clearAt } from '../src/combat/queries.js'
import { meshes } from '../src/core/assets.js'

test('street wrecks follow the road at both axles and retain solid hoods and walkable roofs', () => {
  generate()
  const b = new Builder(new Scene())
  b.sign = () => {}
  b.buildings = []
  // Instance transforms and terrain can be checked without a WebGL context.
  meshes.wreck = []
  try {
    details(b)
  } finally {
    delete meshes.wreck
  }
  const cars = [...b.batches.values()].filter((v) => v.id === 'wreck').flatMap((v) => v.items)
  assert.equal(cars.length, 9)
  for (const [matrix] of cars) {
    for (const side of [-1, 1]) {
      for (const axle of [-1, 1]) {
        const v = new Vector3(0.395 * side, 0, 0.307 * axle).applyMatrix4(matrix)
        assert.ok(Math.abs(getTerrainHeight(v.x, v.z) - v.y) < 0.012)
      }
    }
    for (const [y, z] of [
      [1, 0],
      [0.93 / 1.58, 0.39],
      [0.93 / 1.58, -0.39],
    ]) {
      const v = new Vector3(0, y, z).applyMatrix4(matrix)
      const floor = floorAt(b.space, v.x, v.y + 0.25, v.z)
      assert.ok(Math.abs(floor - v.y) < 0.01)
      const near = b.space.nearby(v.x, v.z)
      assert.ok(!clearAt(near, v.x, v.y - 0.35, v.z))
      assert.ok(clearAt(near, v.x, floor + 0.01, v.z))
    }
  }
})
