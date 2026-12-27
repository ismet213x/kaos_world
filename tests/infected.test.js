import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from '../src/ai/population.js'
import { pose, impulse } from '../src/ai/rig.js'
import { bottom, hitRig } from '../src/ai/shapes.js'
import { sculpt, distantSkull } from '../src/ai/sculpt.js'
import { hit } from '../src/ai/damage.js'
import { punches } from '../src/combat/fists.js'
import { arsenal } from '../src/combat/weapons.js'
import { traverse } from '../src/ai/navigation.js'
import { Acid } from '../src/ai/acid.js'
import { Space, surface } from '../src/player/space.js'
import { V } from '../src/combat/queries.js'
import { Effects } from '../src/combat/effects.js'
const types = ['walker', 'runner', 'spitter']
const dt = 1 / 60
const target = { x: 0, y: 20, z: 3, vx: 0, vz: 0, eye: 1.59, height: 1.78, yaw: 0 }
function actor(type, seed = 45238, police = false) {
  const a = spawn(type, 0, 20, 0, seed, police)
  a.yaw = 0
  pose(a, 0, 0)
  return a
}
test('all shared anatomical positions, normals and UVs are finite and indexed correctly', () => {
  for (const geo of [...Object.values(sculpt), distantSkull]) {
    for (const attr of Object.values(geo.attributes)) assert.ok(attr.array.every(Number.isFinite))
    assert.ok(geo.index.array.every((i) => i < geo.attributes.position.count))
  }
})
test('articulated four-finger hands, thumb and all damage zones follow visible geometry', () => {
  for (const type of types) {
    const a = actor(type)
    const zones = new Set()
    for (const l of a.rig.sides) {
      assert.equal(l.fingers.length, 4)
      assert.equal(l.thumb.parent, l.hand)
    }
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI) / 4,
        dir = new V(-Math.sin(angle), 0, -Math.cos(angle))
      for (let h = 0.1; h < 1.8; h += 0.028) {
        const o = dir.clone().multiplyScalar(-2)
        o.y = a.y + h
        const hit = hitRig(a, o, dir, 4)
        if (hit) zones.add(hit.zone)
      }
    }
    for (const zone of ['torso', 'gut', 'head', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg'])
      assert.ok(zones.has(zone), type + ' ' + zone)
    if (type === 'spitter') assert.ok(zones.has('sac'))
  }
})
test('strides use horizontal displacement, including reverse, lateral and blocked movement', () => {
  for (const type of types) {
    const a = actor(type),
      phase = a.phase
    a.speed = 4.6
    for (let i = 0; i < 12; i++) pose(a, dt, 0)
    assert.equal(a.phase, phase)
    for (let i = 0; i < 30; i++) {
      a.z -= 0.017
      pose(a, dt, 0)
    }
    assert.ok(a.rig.motion.fore < -0.9)
    const halfway = a.phase
    for (let i = 0; i < 30; i++) {
      a.x += 0.017
      pose(a, dt, 0)
    }
    assert.ok(a.rig.motion.side > 0.9)
    assert.ok(Math.abs(halfway - phase - (a.phase - halfway)) < 1e-6)
    assert.notEqual(a.rig.motion.cadence, actor(type, 6).rig.motion.cadence)
  }
})
test('seven attacks blend through the impact timer, keep springs and return to locomotion', () => {
  for (const [type, name, wind] of [
    ['walker', 'smash', 0.55],
    ['walker', 'swipe', 0.45],
    ['walker', 'bite', 0.32],
    ['runner', 'leap', 0.3],
    ['runner', 'double', 0.22],
    ['spitter', 'spit', 0.85],
    ['spitter', 'spray', 0.45],
  ]) {
    const a = actor(type)
    const ac = (a.action = { name, wind, time: 0, arm: 'rightArm', count: 0 })
    a.aggro = 4
    let peak = 0,
      jaw = 0
    for (let k = 0; k < 145; k++) {
      a.time += dt
      ac.time += dt
      if (ac.time >= wind) ac.count = 1
      if (ac.time > wind + 0.46) a.action = null
      if (k === 6) impulse(a, 'torso', new V(0.7, 0.1, 0.27), 2.8)
      pose(a, dt, 1, target)
      const r = a.rig
      peak = Math.max(peak, r.sac?.scale.x || 0)
      jaw = Math.max(jaw, r.bones.jaw.rotation.x)
      assert.ok(r.bones.head.matrixWorld.elements.every(Number.isFinite))
    }
    assert.equal(a.rig.motion.action, null)
    if (name === 'bite') assert.ok(jaw > 0.52)
    if (name === 'spit') assert.ok(peak > 1.65 && peak < 1.81)
    assert.ok(a.springs.chest.x.length() < 0.002)
  }
})
test('fallen hands, shoes, heads and bodies settle on the ramp or roof underneath them', () => {
  for (const slope of [0, 1.2, -0.8]) {
    const space = new Space()
    const floor = space.box(0, 19, 0, 6, 1, 6, 'cement', { axis: 'z', slope })
    for (const type of types)
      for (const seed of [7, 41, 45238]) {
        const a = actor(type, seed, seed === 45238)
        a.yaw = seed % 6
        if (a.rig.sac) a.rig.sac.visible = false
        a.dead = true
        for (let k = 0; k < 120; k++) {
          a.age += dt
          pose(a, dt, 0, target, space)
        }
        const low = {}
        a.rig.root.traverseVisible((o) => {
          if (!o.zone) return
          const m = o.matrixWorld.elements
          const y = bottom(o, 0, -slope / 6) - surface(floor, m[12], m[14])
          low[o.zone] = Math.min(y, low[o.zone] ?? Infinity)
        })
        for (const zone in low)
          assert.ok(Math.abs(low[zone]) < 0.008, [type, seed, zone, slope, low[zone]].join(' '))
      }
  }
})
test('acid follows its velocity, splashes on sloped slabs and recycles droplet meshes', () => {
  const space = new Space()
  space.box(0, 19, 0, 7, 1, 7, 'cement', { axis: 'x', slope: 0.94 })
  const fx = new Effects(space, target),
    acid = new Acid(space, fx)
  acid.launch(new V(0, 21.2, -2), target)
  acid.tick(dt, target, () => {})
  const s = acid.shots[0]
  const forward = new V(0, 1, 0).applyQuaternion(s.root.quaternion)
  assert.ok(forward.dot(s.v.clone().normalize()) > 0.999)
  assert.ok(s.root.children[0].scale.x <= 0.22)
  assert.ok(fx.particles.some((e) => e.mesh.shape === 'drop'))
  acid.splash(new V(0, 20, 0))
  assert.ok(acid.pools[0].root.quaternion.z > 0.04)
  for (let k = 0; k < 400; k++) {
    acid.tick(dt, target, () => {})
    fx.tick(dt)
  }
  assert.equal(acid.pools.length, 0)
  assert.equal(acid.shots.length, 0)
  assert.equal(fx.particles.length, 0)
  fx.puff(new V(), 0x444444, 1)
  assert.equal(fx.particles[0].mesh.shape, 'ball')
})
test('planted feet stay above the street while running and while bracing for a strike', () => {
  for (const type of types) {
    const a = actor(type, 351)
    const speed = type === 'walker' ? 1.21 : type === 'runner' ? 4.73 : 1.35
    let airborne = 0
    a.aggro = 5
    for (let i = 0; i < 200; i++) {
      a.z += speed * dt
      a.time += dt
      pose(a, dt, 0)
      const gap = Math.min(...a.rig.sides.map((l) => bottom(l.sole))) - a.y
      assert.ok(gap > -0.001, type + ' ' + gap)
      if (gap > 0.02) airborne++
    }
    if (type === 'runner') assert.ok(airborne > 1)
  }
})
test('mirrored swipe, second slash and slam reach the target line on the damage tick', () => {
  for (const [name, arm, wind] of [
    ['swipe', 'leftArm', 0.45],
    ['swipe', 'rightArm', 0.45],
    ['smash', 'rightArm', 0.55],
    ['double', 'leftArm', 0.22],
  ]) {
    const a = actor(name === 'double' ? 'runner' : 'walker', 351)
    a.aggro = 5
    const ac = (a.action = { time: 0, wind, arm, count: 0, name })
    for (let i = 1; i <= 80; i++) {
      ac.time = i * 0.01
      a.time += 0.01
      pose(a, 0.01, 0, target)
      const t = ac.time - wind
      const second = name === 'double' && Math.abs(t - 0.24) < 0.001
      if (Math.abs(t) > 0.001 && !second) continue
      const hand = a.rig.bones[arm === 'leftArm' && !second ? 'leftHand' : 'rightHand'].getWorldPosition(
        new V(),
      )
      assert.ok(hand.z > 0.54, [name, arm, hand.z])
      if (name !== 'smash') assert.ok(Math.abs(hand.x) < 0.25, [name, hand.x])
    }
  }
})
test('spit ignores target velocity and keeps its launch line after a dodge', () => {
  const space = new Space()
  space.box(0, 19, 0, 40, 1, 40)
  for (const speed of [-5, 0, 5]) {
    const player = { ...target, vx: speed }
    const acid = new Acid(space, new Effects(space, player))
    acid.launch(new V(0, 21.5, -13), player)
    const shot = acid.shots[0]
    assert.equal(shot.v.x, 0)
    let damage = 0
    for (let frame = 0; frame < 120; frame++) {
      if (frame > 4) player.x += speed * dt
      acid.tick(dt, player, (d) => (damage += d))
      assert.ok(Math.abs(shot.root.position.x) < 1e-6)
    }
    if (speed) assert.equal(damage, 0)
    else assert.ok(damage >= 15)
  }
})
test('nonlethal heavy impacts never trigger a collapse, even on repeated hits', () => {
  const space = new Space()
  space.box(0, 19, 0, 16, 1, 16)
  const fx = new Effects(space, target)
  for (const type of types)
    for (const police of [true, false])
      for (const weapon of [punches[3], arsenal[2]]) {
        const a = actor(type, 456, police)
        a.health = a.max = type === 'runner' ? 152 : type === 'walker' ? 190 : 171
        const startPhase = a.phase
        const strike = (w) => hit(a, 'torso', new V(0, 21.3, 0), new V(0.3, 0, -0.95), w, fx, 1, 1)
        strike(weapon)
        assert.ok(a.knock > 0 && !a.dead)
        assert.equal(a.vy, 0)
        for (let frame = 0; frame < 90; frame++) {
          if (frame === 9) strike(punches[0])
          a.time += dt
          a.stun = Math.max(0, a.stun - dt)
          a.knock = Math.max(0, a.knock - dt)
          if (a.stun) a.z -= 0.018
          pose(a, dt, 1, target, space)
          const { pelvis, head } = a.rig.bones
          assert.ok(pelvis.position.y > 0.64 && Math.abs(pelvis.rotation.x) < 0.35)
          assert.ok(head.matrixWorld.elements[13] - a.y > 1.04, type)
          assert.equal(a.phase, startPhase)
        }
        assert.ok(a.health > 0 && !a.dead)
        assert.equal(a.rig.motion.flinch, 0)
        a.health = 1
        strike(punches[0])
        assert.ok(a.dead)
        for (let i = 0; i < 115; i++) {
          a.age += dt
          pose(a, dt, 1, target, space)
        }
        assert.ok(a.rig.bones.pelvis.position.y < 0.27)
      }
})
test('ladder cycle follows elevation and jump prep does not walk in place', () => {
  for (const type of types) {
    const a = actor(type),
      start = a.phase
    a.travel = {
      kind: 'jump',
      from: { x: 0, y: 20, z: 0 },
      to: { x: 0, y: 20, z: 2 },
      elapsed: 0,
      duration: 0.92,
      prep: 0.16,
    }
    traverse(a, 0.1)
    assert.equal(a.phase, start)
    for (const sign of [1, -1]) {
      a.travel = {
        kind: 'ladder',
        from: { x: 0, y: a.y, z: 0 },
        to: { x: 0, y: a.y + sign * 4, z: 1 },
        elapsed: sign === 1 ? 0 : 0.5,
        duration: 2,
        prep: 0,
      }
      traverse(a, dt)
      const before = a.phase
      traverse(a, dt)
      assert.ok(sign * (a.phase - before) > 0)
    }
  }
})
test('render scale ignores isolated spikes and recovers with headroom or on pause', async () => {
  const { frameBudget } = await import('../src/core/renderer.js')
  const changes = [],
    adapt = frameBudget((s) => changes.push(s))
  adapt(0.05, true)
  for (let j = 0; j < 95; j++) adapt(0.013, true)
  assert.deepEqual(changes, [])
  for (let j = 0; j < 90; j++) adapt(0.023, true)
  assert.deepEqual(changes, [0.85])
  for (let j = 0; j < 550; j++) adapt(0.012, true)
  assert.deepEqual(changes, [0.85, 1])
  for (let j = 0; j < 150; j++) adapt(0.028, true)
  adapt(0.02, false)
  assert.deepEqual(changes, [0.85, 1, 0.85, 1])
})
