import test from 'node:test'
import assert from 'node:assert/strict'
import { generate, getTerrainHeight as H, roads } from '../src/world/terrain.js'
generate()
test('asphalt centreline is continuous around the full loop', () => {
  let max = 0,
    point
  for (const p of roads[0]) {
    const { x, z } = p
    const slope = Math.max(Math.abs(H(x + 1, z) - H(x, z)), Math.abs(H(x, z + 1) - H(x, z)))
    if (slope > max) {
      max = slope
      point = p
    }
  }
  assert.ok(max < 0.48, JSON.stringify([max, point]))
})
