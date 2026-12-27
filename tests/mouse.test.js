import test from 'node:test'
import assert from 'node:assert/strict'
import { MouseLook, lockMouse } from '../src/core/input.js'

test('aim compensates both axes for zoom and restores normal turning on release', () => {
  const look = new MouseLook()
  look.reset(0)
  for (const [fov, aiming] of [
    [62, false],
    [74, false],
    [60, true],
    [47, true],
    [65, false],
    [74, false],
    [82, false],
  ]) {
    const p = { yaw: 0, pitch: 0 }
    look.updateZoom(fov, aiming)
    look.move(p, 10, -5, 100)
    const ratio =
      fov === 62 || fov >= 74 ? 1 : Math.tan((fov * Math.PI) / 360) / Math.tan((37 * Math.PI) / 180)
    assert.ok(Math.abs(p.yaw + 0.021 * ratio) < 1e-9)
    assert.ok(Math.abs(p.pitch - 0.0105 * ratio) < 1e-9)
  }
})

test('mouse ignores cursor warps, stale moves and isolated spikes without adding drift', () => {
  const look = new MouseLook(),
    p = { yaw: 0, pitch: 0 }
  look.reset(100)
  look.move(p, 15, 12, 92)
  look.move(p, 99, -60, 101)
  look.move(p, 3, -4, 102)
  look.move(p, 720, 450, 220)
  look.move(p, -3, 4, 225)
  assert.deepEqual(p, { yaw: 0, pitch: 0 })
})

test('fast turns and reversals apply on the first sample', () => {
  const look = new MouseLook(), p = { yaw: 0, pitch: 0 }
  look.reset(0)
  look.move(p, 240, 0, 120)
  assert.ok(Math.abs(p.yaw + 0.504) < 1e-9)
  look.move(p, -240, 0, 136)
  assert.equal(p.yaw, 0)
})

test('continuous fast turns retain full distance and pitch stays bounded', () => {
  const look = new MouseLook(),
    p = { yaw: 0, pitch: 0 }
  look.reset(0)
  for (let i = 0; i < 5; i++) look.move(p, 250, 200, 101 + 8 * i)
  assert.ok(Math.abs(p.yaw + 1250 * 0.0021) < 1e-8)
  assert.equal(p.pitch, -1.51)
})

test('unsupported raw movement falls back to standard pointer lock', async () => {
  const calls = []
  await lockMouse({
    async requestPointerLock(options) {
      calls.push(options)
      if (options) throw new DOMException('unsupported', 'NotSupportedError')
    },
  })
  assert.deepEqual(calls, [{ unadjustedMovement: true }, undefined])
})
