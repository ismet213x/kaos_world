import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3, Group } from 'three'
import { spawn } from '../src/ai/population.js'
import { pose, attackRecovery } from '../src/ai/motion.js'
import { impulse } from '../src/ai/rig.js'
import { bossMotion } from '../src/animation/secondary.js'

const attacks = [
  ['blood', 'swipe', 0.63, 0.68],
  ['blood', 'smash', 0.79, 0.62],
  ['walker', 'swipe', 0.48, 0.56],
  ['walker', 'smash', 0.6, 0.62],
  ['walker', 'bite', 0.48, 0.64],
  ['runner', 'double', 0.22, 0.65],
  ['runner', 'leap', 0.3, 0.48],
  ['reaper', 'swipe', 0.68, 0.68],
  ['spitter', 'swipe', 0.68, 0.68],
  ['spitter', 'spit', 0.85, 0.57],
  ['spitter', 'spray', 0.45, 0.57],
]

test('arm constraints survive alert, gait, attack and superimposed impacts', () => {
  const v = new Vector3()
  for (const [type, name, wind, recovery] of attacks) {
    for (const dt of [1 / 30, 1 / 120]) {
      const a = spawn(type, 0, 0, 0, 998)
      a.aggro = 5
      a.yaw = 0
      const action = { name, arm: 'rightArm', wind, count: 0, time: 0 }
      assert.equal(attackRecovery(action), recovery)
      for (let t = -1.5; t < wind + recovery; t += dt) {
        a.time += dt
        a.alert = Math.max(0, -t - 0.75)
        if (!a.alert && t < 0) a.z += dt * (type === 'runner' ? 4.73 : 1.21)
        if (t >= 0) {
          a.action = action
          action.time = t
          if (t >= wind && !action.count) {
            action.count++
            impulse(a, 'rightArm', new Vector3(0.82, 0, -0.57), 11)
          }
        }
        pose(a, dt, 0.5)
        for (const arm of a.rig.sides) {
          const flex = -arm.fore.rotation.x
          assert.ok(flex >= (a.action ? 0.78 : 0.45) && flex <= 1.61)
          assert.ok(Math.abs(v.set(0, -1, 0).applyQuaternion(arm.upper.quaternion).x) < 0.791)
        }
      }
    }
  }
})

test('street walkers use the dressed mesh and fast heavy strides still animate', () => {
  for (let i = 1; i <= 60; i++) assert.equal(spawn('walker', 0, 0, 0, i).rig.model, 'human')
  const a = spawn('blood', 0, 0, 0)
  a.aggro = 5
  a.yaw = 0
  const phase = a.phase
  let min = Infinity,
    max = -Infinity
  for (let i = 0; i < 120; i++) {
    a.z += 10.4 / 120
    pose(a, 1 / 120, 1)
    const bend = a.rig.bones.leftShin.rotation.x
    min = Math.min(min, bend)
    max = Math.max(max, bend)
  }
  assert.ok(a.phase - phase > 10 && max - min > 0.35)
})
test('boss additive torso motion does not accumulate while the mixer skips constant tracks', () => {
  const root = new Group()
  for (const name of ['Chest', 'Spine', 'Neck']) {
    const joint = new Group()
    joint.name = name
    root.add(joint)
  }
  const b = { actor: { root }, x: 0, z: 0, lord: true, phase: 'slash', t: 0.37, wind: 0.54, clock: 1 }
  for (let i = 0; i < 300; i++) bossMotion(b, 1 / 60)
  assert.ok(root.children[0].rotation.y > 0.18 && root.children[0].rotation.y < 0.25)
  b.phase = 'hunt'
  b.clock = 0
  for (let i = 0; i < 120; i++) bossMotion(b, 1 / 60)
  for (const joint of root.children) assert.ok(Math.abs(joint.quaternion.w - 1) < 1e-6)
})
