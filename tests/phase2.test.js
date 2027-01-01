import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { item } from '../src/inventory/index.js'
import { Combat } from '../src/combat/index.js'
import { Space } from '../src/player/space.js'
import { aim, eyes, trace, V } from '../src/combat/queries.js'
import { arsenal } from '../src/combat/weapons.js'
import { spawn, archetype, district } from '../src/ai/population.js'
import { pose } from '../src/ai/rig.js'
import { hitRig } from '../src/ai/shapes.js'
import { safeZones, police } from '../src/core/config.js'
import { bus, state } from '../src/core/state.js'
import { generate } from '../src/world/terrain.js'
generate()
const dt = 1 / 120
function setup() {
  const p = {
    x: 0,
    y: 10,
    z: 0,
    yaw: 0,
    pitch: -0.14,
    eye: 1.62,
    height: 1.78,
    vx: 0,
    vz: 0,
    maxStamina: 140,
    stamina: 100,
    health: 100,
  }
  const pressed = new Set(),
    held = new Set()
  const input = { take: (k) => pressed.delete(k), down: (k) => held.has(k) }
  const space = new Space()
  const c = new Combat({ world: { space, buildings: [] }, player: p, scene: new T.Scene(), input })
  for (const w of arsenal) c.inventory.add(item(w.id))
  c.inventory.add(item('ammo', 300))
  c.inventory.hotbar[3].ammo = 15
  c.syncWeapon()
  c.ai.spawnTimer = 1e6
  const run = (time, ...keys) => {
    keys.forEach((k) => pressed.add(k))
    for (let i = 0; i < Math.round(time / dt); i++) c.tick(dt)
  }
  const add = (type = 'walker', z = -1.6, police = false) => {
    const a = spawn(type, 0, 10, z, 45238, police)
    a.yaw = 0
    pose(a, 0, 0)
    c.ai.live.push(a)
    return a
  }
  return { p, c, space, run, held, add }
}
test('beast charge counts each victim once, respects the cap, locks slots and ends after 45 seconds', () => {
  const { p, c, add, run } = setup()
  const weapon = c.active
  const kill = (a) =>
    c.ai.strike({ actor: a, zone: 'torso', point: eyes(a, 1), distance: 1.5 }, new V(0, 0, -1), {
      ...arsenal[3],
      damage: 5000,
    })
  const walker = add()
  kill(walker)
  kill(walker)
  assert.equal(c.rage, 1)
  kill(add('blood'))
  assert.equal(c.rage, 6)
  run(dt, 'KeyB')
  assert.ok(!p.beast)
  for (let i = 0; i < 9; i++) kill(add('blood'))
  assert.equal(c.rage, 50)
  c.ai.reset()
  c.ai.spawnTimer = 1e6
  run(dt, 'KeyB')
  assert.equal(c.slot, 4)
  run(1, 'Digit4', 'Attack')
  assert.equal(c.slot, 4)
  assert.equal(p.stamina, 140)
  run(43.96)
  assert.ok(p.beast)
  run(0.1)
  assert.ok(!p.beast && p.dizzy > 1)
  assert.equal(c.rage, 0)
  assert.equal(p.stamina, 0)
  assert.equal(c.active, weapon)
})
test('beast cheat survives reset, forbids equipment and ends on toggle', () => {
  const { p, c, run } = setup()
  c.setBeastCheat(true)
  c.reset()
  c.ai.spawnTimer = 1e6
  c.inventory.add(item('pistol'))
  c.syncWeapon()
  run(46)
  assert.ok(p.beast && c.slot === 4 && c.beastTime === 45)
  c.setBeastCheat(false)
  assert.ok(!p.beast && c.slot === 3)
})
test('beast strikes wind standing targets, disarm and remove only the targeted head', () => {
  for (const zone of ['gut', 'leftArm', 'head', 'grab']) {
    const { p, c, run, add } = setup()
    const a = add()
    c.setBeastCheat(true)
    if (zone === 'grab') {
      const point = a.rig.bones.head.localToWorld(new V(0, 0.07, 0))
      const d = point.clone().sub(eyes(p))
      p.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z))
      p.yaw = Math.atan2(-d.x, -d.z)
      run(0.85, 'Block')
      assert.ok(a.dead && a.missing.head && c.fx.pieces.length)
      run(2)
      assert.ok(c.fx.pieces[0].rest)
    } else {
      c.ai.strike({ actor: a, zone, point: eyes(a, 1), distance: 1.6 }, new V(0, 0, -1), {
        id: 'fists',
        beast: true,
        heavy: true,
        index: 0,
        force: 19,
        damage: zone === 'head' ? 1600 : 65,
      })
      if (zone === 'gut') {
        run(0.2)
        assert.ok(!a.dead && a.reaction.zone === 'gut' && a.z < -1.65 && a.rig.bones.pelvis.position.y > 0.6)
        run(0.8)
        assert.ok(!a.reaction && a.rig.bones.pelvis.position.y > 0.6)
      } else if (zone === 'head') assert.ok(a.dead && a.faceHit && a.missing.head)
      else assert.ok(a.missing.leftArm && !a.dead)
    }
  }
})
test('beast swings alternate fists, hit at the apex and keep the guard back', () => {
  const { p, c, run } = setup()
  c.setBeastCheat(true)
  Object.assign(p, { ground: true, vy: 0, walk: 0 })
  const frame = () => c.model.update(dt, p, c, 0, {})
  for (let i = 0; i < 140; i++) {
    run(dt)
    frame()
  }
  const [right, left] = c.model.arms
  for (let index = 0; index < 6; index++) {
    const hitter = index % 2 ? right : left,
      guard = index % 2 ? left : right
    const rest = hitter.hand.position.z
    run(dt, 'Attack')
    const a = c.attack
    assert.equal(a.combo, index)
    assert.ok(a.wind >= 0.04 && a.impact >= 0.095 && a.wind < a.impact && a.impact < 0.17)
    let minZ = 0
    while (c.attack && a.t < 1.2) {
      frame()
      minZ = Math.min(minZ, guard.hand.position.z)
      if (Math.abs(a.t - a.wind) < dt) assert.ok(hitter.hand.position.z > rest + 0.035)
      if (Math.abs(a.t - a.impact) < dt) {
        assert.ok(Math.abs(hitter.hand.position.x) < 0.03)
        assert.ok(hitter.hand.position.z < -0.65)
      }
      run(dt)
    }
    assert.ok(minZ > -0.5)
    assert.equal(c.attack, null)
  }
})
test('head punch waits for contact, preserves head proportions, and a lost grab cannot kill', () => {
  for (const grab of [false, true]) {
    const { p, c, run, add } = setup()
    const a = add()
    a.stun = 3
    c.setBeastCheat(true)
    const aimHead = () => {
      const d = a.rig.bones.head.localToWorld(new V(0, 0.075, 0)).sub(eyes(p))
      p.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z))
      p.yaw = Math.atan2(-d.x, -d.z)
    }
    const scale = a.rig.bones.head.scale.clone()
    aimHead()
    run(grab ? 0.39 : 0.065, grab ? 'Block' : 'Attack')
    assert.ok(!a.dead && a.health === a.max)
    if (grab) {
      assert.ok(a.clutch > 0.7)
      p.yaw += Math.PI
      run(1)
      assert.ok(!a.dead && !a.missing.head && !a.clutch && !a.twist)
    } else {
      aimHead()
      run(0.22)
      assert.ok(a.dead && a.faceHit && a.missing.head)
      assert.ok(a.rig.bones.head.scale.equals(scale))
      run(1)
      assert.ok(a.rig.bones.head.scale.equals(scale))
    }
  }
})
test('both fists stay aligned through takeoff, descent and landing', () => {
  const { p, c } = setup()
  const v = c.model
  Object.assign(p, { walk: 0, sprint: false })
  c.slot = 4
  for (const beast of [false, true]) {
    p.beast = beast
    for (let i = 0; i < 155; i++) {
      p.ground = i < 40 || i >= 125
      p.vy = p.ground ? 0 : 7 - (i - 40) / 6
      v.update(dt, p, c, 0, {})
      for (const arm of v.arms) {
        const fore = new V(0, 1, 0).applyQuaternion(arm.fore.quaternion)
        const hand = new V(0, 0, -1).applyQuaternion(arm.hand.quaternion)
        assert.ok(fore.angleTo(hand) < 0.31)
        if (i >= 65 && i < 125) assert.ok(fore.angleTo(hand) < 0.18)
      }
    }
  }
})
test('only the apex can acquire a new target', () => {
  for (const weapon of [0, 2, 4]) {
    const { c, run, add } = setup()
    c.slot = weapon
    run(dt, 'Attack')
    const a0 = c.attack
    const apex = weapon === 4 ? a0.weapon.coil + a0.weapon.extend : a0.duration * a0.peak
    run(apex - 2 * dt)
    assert.ok(!a0.sampled)
    run(2 * dt)
    assert.ok(c.attack.sampled)
    const a = add()
    run(0.14)
    assert.equal(a.health, a.max)
  }
})

test('body blows leave every living target on its feet and fold the abdomen before recovery', () => {
  for (const w of [
    arsenal[0],
    arsenal[2],
    { id: 'fists', index: 1, damage: 16, force: 3 },
    { id: 'fists', index: 2, damage: 68, force: 19, heavy: true, beast: true },
  ]) {
    const { c, run, add } = setup()
    const a = add('blood')
    const start = a.rig.bones.lowerSpine.rotation.x
    c.ai.strike({ actor: a, point: eyes(a, 1), zone: 'gut', distance: 1.4 }, new V(-0.69, 0, -0.72), w)
    let fold = 0
    for (let j = 0; j < 108; j++) {
      run(dt)
      fold = Math.max(fold, a.rig.bones.lowerSpine.rotation.x - start)
      assert.ok(a.rig.bones.pelvis.position.y > 0.52 && !a.dead && !a.crawler)
    }
    assert.ok(fold > 0.135, w.id + ' fold ' + fold)
    assert.equal(a.reaction, null)
  }
})

function anchored(slot, full = false, lethal = false) {
  const ctx = setup()
  const { p, c, add } = ctx
  c.slot = slot
  const a = add(lethal ? 'walker' : 'blood')
  a.stun = 3
  if (lethal) a.health = 1
  const w = { ...arsenal[slot], heavy: full }
  const point = a.rig.bones.head.localToWorld(new V(0, 0.07, 0.09))
  const dir = point.clone().sub(eyes(p)).normalize()
  p.yaw = Math.atan2(-dir.x, -dir.z)
  p.pitch = Math.asin(dir.y)
  c.startAttack(w)
  c.attack.t = c.attack.peak * c.attack.duration
  c.attack.sampled = true
  c.confirmHit({ actor: a, point, zone: 'head', distance: 1.5 }, w, dir)
  return { ...ctx, a, point }
}

test('two tiers use real-size removable clones and respect the blade edge and spike depth', () => {
  for (const slot of [0, 2])
    for (const method of ['quick', 'charged', 'kill']) {
      const { c, run, a, point } = anchored(slot, method === 'charged', method === 'kill')
      const s = c.contacts.latch
      if (method === 'kill') {
        assert.ok(!s && a.dead && a.missing.head)
        assert.equal(c.fx.pieces.filter((o) => o.head).length, 1)
        assert.ok(!c.contacts.scene.getObjectByName('meleeContact'))
        run(0.9)
        assert.equal(c.fx.pieces.filter((o) => o.head).length, 1)
        continue
      }
      assert.ok(s)
      const full = method === 'charged'
      assert.equal(s.full, full)
      assert.ok(s.node.position.distanceTo(point) < 0.0001)
      assert.notEqual(s.art, s.model.group)
      assert.equal(s.model.group.visible, false)
      const length = new T.Box3().setFromObject(s.art, true).getSize(new V()).length()
      assert.ok(length < 1.14 && length > 0.59)
      const depth = s.tip + s.art.position.y
      const bounds = slot === 0 ? (full ? [0.18, 0.28] : [0.075, 0.129]) : full ? [0.03, 0.06] : [0.01, 0.03]
      assert.ok(depth >= bounds[0] && depth <= bounds[1])
      run(s.timing.end - 0.035)
      assert.equal(c.contacts.latch, s)
      assert.ok(s.draw > 0)
      run(0.05)
      assert.ok(!s.node.parent && !s.art.parent && !c.contacts.latch && s.model.group.visible)
      assert.ok(!a.dead && !a.missing.head)
    }
})
test('on interruption no world weapon, hidden viewmodel or stale target survives', () => {
  for (const slot of [0, 2])
    for (const event of ['despawn', 'camera', 'switch', 'flight', 'death', 'target', 'timeout', 'reset']) {
      const { a, p, c } = anchored(slot, true)
      const s = c.contacts.latch
      if (event === 'despawn') c.ai.live.length = 0
      if (event === 'camera') p.yaw += 2
      if (event === 'switch') c.switchTo(3)
      if (event === 'flight') p.flying = true
      if (event === 'death') p.health = 0
      if (event === 'target') a.dead = true
      if (event === 'timeout') s.age = s.timing.limit
      if (event === 'reset') c.reset()
      c.tick(dt)
      assert.ok(!s.node.parent && !s.art.parent && s.model.group.visible && !c.contacts.latch, event)
    }
})
test('wounds are frugal on low settings, pinned to the hit and reset on reuse', () => {
  const { a, c } = anchored(0)
  const previous = state.quality
  try {
    state.quality = 'ultraLow'
    c.contacts.end()
    for (let j = 0; j < 25; j++) {
      const point = a.rig.bones.chest.localToWorld(new V(0.024, 0.08, 0.17))
      c.contacts.mark({ actor: a, point, zone: 'torso' }, new V(0, 0, -1), { type: 'bruise', power: 0.87 }, 0)
      assert.ok(c.contacts.marks.at(-1).node.position.distanceTo(point) < 0.005)
    }
    assert.equal(c.contacts.marks.length, 8)
    c.ai.live.length = 0
    c.contacts.tick(c, dt)
    assert.equal(c.contacts.marks.length, 0)
  } finally {
    state.quality = previous
  }
})
test('grab rejects distant and occluded targets and releases the world hands on interruption', () => {
  for (const event of ['range', 'wall', 'flight', 'despawn', 'kill', 'cancel']) {
    const { c, add, p, space, run } = setup()
    const a = add('walker', event === 'range' ? -2.25 : -1.48)
    a.stun = 5
    const d = a.rig.bones.head.localToWorld(new V(0, 0.075, 0)).sub(eyes(p))
    p.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z))
    p.yaw = Math.atan2(-d.x, -d.z)
    c.setBeastCheat(true)
    if (event === 'wall') space.box(0, 10, -0.66, 1, 2, 0.1, 'wall')
    run(0.19, 'Block')
    if (event === 'range' || event === 'wall') assert.ok(c.attack.whiff)
    else {
      assert.ok(c.attack.grab)
      const cam = new T.PerspectiveCamera(72, 1, 0.05, 100),
        world = new T.Scene()
      cam.position.copy(eyes(p))
      cam.rotation.set(p.pitch, p.yaw, 0, 'YXZ')
      cam.updateMatrixWorld()
      Object.assign(p, { walk: 0, ground: true, vy: 0 })
      c.model.update(dt, p, c, 0, world, cam)
      const left = c.model.arms[1]
      assert.equal(left.hand.parent.parent, world)
      assert.ok(
        left.hand.getWorldPosition(new V()).distanceTo(c.attack.shoulder.getWorldPosition(new V())) < 0.09,
      )
      if (event === 'flight') p.flying = true
      if (event === 'despawn') c.ai.live.length = 0
      if (event === 'kill') a.dead = true
      if (event === 'cancel') c.cancel()
    }
    run(0.8)
    assert.ok(!c.attack && !a.missing.head && !c.model.lockRig.parent, event)
  }
})

test('each station pauses replacements after a kill, then admits one outer patrol at a time', () => {
  const { c, p } = setup()
  const ai = c.ai
  for (const site of police) {
    Object.assign(p, { x: site.x, y: site.h, z: site.z })
    ai.maintain()
    assert.equal(ai.live.length, 1)
    const a = ai.live[0]
    Object.assign(a, { x: site.x, z: site.z + 12, y: site.h })
    ai.strike({ actor: a, point: eyes(a, 1), zone: 'torso', distance: 12 }, new V(0, 0, -1), {
      ...arsenal[3],
      damage: 5000,
    })
    assert.equal(ai.live.length, 0)
    ai.time += 119
    ai.maintain()
    assert.equal(ai.live.length, 0)
  }
  ai.time += 1
  ai.maintain()
  assert.equal(ai.live.length, 1)
  assert.ok(Math.hypot(ai.live[0].x - p.x, ai.live[0].z - p.z) > 30)
  ai.time += 19
  ai.maintain()
  assert.equal(ai.live.length, 1)
  ai.time++
  ai.maintain()
  assert.equal(ai.live.length, 2)
})
test('blood monster bellows before pursuit, rouses nearby sleepers and catches a sprinting player', () => {
  const { p, add, run } = setup()
  const a = add('blood', -12)
  const initial = a.phase
  const near = add('walker', -41),
    far = add('walker', -81)
  near.sleeping = far.sleeping = true
  let calls = 0
  const collect = (e) => {
    if (e.detail === 'bloodRoar') calls++
  }
  bus.addEventListener('sound', collect)
  try {
    run(0.23)
    assert.equal(a.max, 450)
    assert.ok(a.roar > 0 && !calls && !near.aggro)
    run(0.31)
    assert.equal(calls, 1)
    assert.ok(near.aggro > 10 && !near.sleeping && !far.aggro)
    assert.equal(a.z, -12)
    assert.ok(a.rig.bones.jaw.rotation.x > 0)
    run(1.55)
    assert.ok(a.roar > 0 && a.z === -12)
    run(0.75)
    assert.ok(a.speed > 8.35 && a.max > 205 && a.z > -12 && a.phase > initial)
    run(2.1)
    assert.ok(p.health <= 70 && p.health > 0)
    assert.equal(calls, 1)
  } finally {
    bus.removeEventListener('sound', collect)
  }
})
test('the running claw attack carries forward while the player sprints away', () => {
  const { p, add, run } = setup()
  const a = add('blood', -4)
  a.roarCooldown = 5
  a.alert = 0
  a.aggro = 8
  p.sprint = true
  for (let i = 0; i < 360 && p.health === 100; i++) {
    p.z += 8.35 * dt
    run(dt)
  }
  assert.ok(a.z > 10 && p.health < 71)
})
test('blood monster needs sight and cannot finish a rally once the player disappears', () => {
  const { p, c, add, run, space } = setup()
  space.box(0, 10, -4, 6, 4, 0.25, 'wall')
  const a = add('blood', -9)
  a.guard = true
  run(0.1)
  assert.ok(!a.roar)
  a.z = -2
  a.think = 0
  run(0.2)
  assert.ok(a.roar)
  p.flying = true
  c.ai.forgetPlayer()
  run(2)
  assert.ok(!a.rallied && !a.roar && !a.aggro && !a.action)
  assert.equal(p.health, 100)
})
test('pistol aim stays during fire, lowers for reload and switches back to melee guard', () => {
  const { p, c, held, run } = setup()
  held.add('Block')
  run(0.7, 'Digit4')
  assert.equal(c.zoom, 1)
  assert.equal(p.blocking, false)
  run(0.1, 'Attack')
  assert.equal(c.ammo, 14)
  assert.equal(c.zoom, 1)
  run(0.3, 'KeyR')
  assert.equal(c.zoom, 0)
  run(1.5)
  assert.equal(c.zoom, 1)
  held.clear()
  run(0.2)
  assert.equal(c.zoom, 0)
  held.add('Block')
  run(0.6, 'Digit1')
  assert.equal(c.zoom, 0)
  assert.ok(p.blocking)
})
test('left wrist follows the sleeve throughout a sprint and weapon changes', () => {
  const { p, c } = setup()
  const model = c.model,
    left = model.arms[1]
  Object.assign(p, { sprint: true, ground: true, vy: 0, vz: -8 })
  for (const slot of [0, 1, 2, 3, 0]) {
    c.slot = slot
    for (let j = 0; j < 80; j++) {
      p.walk = j * 0.16
      p.yaw += Math.sin(j) * 0.15
      model.update(1 / 60, p, c, 0, {})
      const wrist = left.wrist.getWorldPosition(new V())
      const cuff = left.fore.localToWorld(new V(0, 0.087, 0))
      assert.ok(wrist.distanceTo(cuff) < 0.004)
      if (slot === 0) assert.ok(wrist.y < -0.16 && wrist.z < -0.23)
    }
  }
})
test('day/night populations, district density and preserved injury fraction', () => {
  const counts = (n) =>
    Array.from({ length: 100 }, (_, i) => archetype((i + 0.5) / 100, n)).reduce((v, k) => {
      v[k] = (v[k] || 0) + 1
      return v
    }, {})
  assert.deepEqual(counts(0), { walker: 70, runner: 22, spitter: 8 })
  assert.deepEqual(counts(1), { walker: 55, runner: 32, spitter: 13 })
  assert.equal(district({ x: 21, z: -178 }).density, 0.32)
  assert.equal(district({ x: 0, z: 0 }).density, 1)
  const { add, run } = setup(),
    a = add()
  a.health = 50
  state.night = 1
  run(0.04)
  state.night = 0
  assert.equal(a.health, 95)
  run(0.04)
  assert.equal(a.health, 50)
})
test('hit tests resolve animated parts and occlusion by solids', () => {
  const { p, c, space, add } = setup()
  const a = add('walker', -4, true)
  const skull = a.rig.bones.head.localToWorld(new V(0, 0.11, 0))
  const dir = skull.clone().sub(eyes(p)).normalize()
  assert.equal(hitRig(a, eyes(p), dir, 6).zone, 'head')
  space.box(0, 10, -2, 5, 3, 0.18)
  assert.ok(trace(space, eyes(p), dir, 6).distance < 2)
  c.slot = 3
  c.fire()
  assert.equal(a.health, 100)
  assert.equal(trace(space, eyes(p), new V(0, -1, 0), 4).material, 'rock')
})
test('a seam in the visible skin retains the centre hit, not a hit behind a wall', () => {
  const { c, add, p } = setup()
  const a = add()
  const target = a.rig.bones.chest.localToWorld(new V(0, 0.08, 0))
  const dir = target.sub(eyes(p)).normalize()
  c.ai.skins.show = () => ({ parts: [] })
  const cast = (limit) => c.ai.closest(eyes(p), dir, limit, false, 0, null, true)
  assert.equal(cast(2)?.actor, a)
  assert.equal(cast(0.25), null)
})

test('a remaining upper arm takes damage after an elbow cut without dropping another arm', () => {
  const { c, add } = setup()
  const a = add('reaper')
  a.limbIntegrity.leftArm = 1
  const strike = () =>
    c.ai.strike(
      { actor: a, zone: 'leftArm', point: eyes(a, 1.2), distance: 1.2, distal: true },
      new V(0, 0, -1),
      arsenal[0],
    )
  strike()
  assert.ok(a.missing.leftArm && a.rig.bones.leftUpperArm.visible)
  const health = a.health
  strike()
  assert.ok(a.health < health)
  assert.equal(c.fx.pieces.length, 1)
})

test('a single pool grows under the final body after knockback for all variants', () => {
  for (const type of ['walker', 'runner', 'spitter', 'reaper']) {
    const { c, add, run } = setup()
    const a = add(type)
    a.health = 1
    c.ai.strike({ actor: a, zone: 'torso', point: eyes(a, 1.2), distance: 1.2 }, new V(0, 0, -1), arsenal[2])
    assert.ok(!c.fx.marks.some((m) => m.pool))
    run(2.2)
    const pools = c.fx.marks.filter((m) => m.pool)
    assert.equal(pools.length, 1, type)
    const center = a.rig.bones.chest.getWorldPosition(new V())
    const pool = pools[0].root.position
    assert.ok(Math.hypot(pool.x - center.x, pool.z - center.z) < 0.19, type)
    assert.ok(Math.abs(pool.z + 1.6) > 0.5)
  }
})

test('each melee sequence sweeps targets once and spends stamina', () => {
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) {
      const { c, p, add, run } = setup()
      const a = add()
      c.slot = i
      c.lastSlash = c.time
      c.combo = j
      a.stun = 5
      run(1.34, 'Attack')
      assert.equal(p.stamina, 100 - arsenal[i].cost)
      assert.ok(a.dead || a.health < 100, [i, j, a.health].join('/'))
      assert.equal(c.combo, (j + 1) % 3)
      assert.equal(c.dirt[i], 0.24)
    }
})
test('a follow-up click during recovery survives every swing, with or without guard', () => {
  for (const guard of [false, true]) {
    for (let slot = 0; slot < 3; slot++)
      for (let combo = 0; combo < 3; combo++) {
        const { c, p, held, run, add } = setup()
        c.slot = slot
        if (guard) held.add('Block')
        run(0.15)
        assert.equal(p.blocking, guard)
        c.combo = combo
        c.lastSlash = c.time
        const target = add('blood', -1.42)
        target.stun = 10
        c.ai.tick = () => {}
        let contacts = 0
        const hit = c.confirmHit.bind(c)
        c.confirmHit = (h, w, d) => {
          contacts++
          hit(h, w, d)
        }
        run(0.06, 'Attack')
        assert.equal(p.blocking, false)
        run(1.5, 'Attack')
        assert.equal(contacts, 2, [slot, combo, guard].join('/'))
        assert.equal(p.blocking, guard)
        assert.equal(p.stamina, 100 - 2 * arsenal[slot].cost)
        assert.ok(!c.attack && !c.queue)
      }
  }
})
test('a new press cannot re-charge the released first swing', () => {
  const { c, held, run } = setup()
  held.add('Block')
  run(0.05, 'Attack')
  held.add('Attack')
  run(0.14, 'Attack')
  assert.ok(c.attack.t >= 0.17)
  assert.ok(!c.attack.charged)
})
test('release and re-press within one tick split consecutive attacks even in guard', () => {
  const { c, held, run } = setup()
  held.add('Block')
  held.add('Attack')
  c.input.attackRelease = 0
  run(dt, 'Attack')
  c.input.attackRelease++
  run(0.18, 'Attack')
  assert.ok(c.attack.released && c.attack.t > 0.17 && !c.attack.charged)
  assert.ok(c.queue)
})
test('aiming a pistol preserves an early follow-up click without auto fire', () => {
  const { c, held, run } = setup()
  held.add('Block')
  run(0.6, 'Digit4')
  run(dt, 'Attack')
  run(0.1, 'Attack')
  assert.equal(c.ammo, 14)
  run(0.6)
  assert.equal(c.ammo, 13)
  assert.equal(c.zoom, 1)
})
test('an aimed target entering at blade contact is hit once, never through a wall', () => {
  for (const wall of [false, true]) {
    const { c, held, run, add, space } = setup()
    held.add('Block')
    c.ai.tick = () => {}
    if (wall) space.box(0, 10, -0.55, 2, 2, 0.1, 'wall')
    run(0.12, 'Attack')
    const a = add('walker', -1.31)
    run(0.5)
    assert.equal(a.health < 100, !wall)
    assert.equal(c.dirt[0], wall ? 0 : 0.24)
  }
})
test('queue attack while equipping, reload and dry fire', () => {
  const { c, run } = setup()
  run(0.2, 'Digit4')
  run(0.34, 'Attack')
  assert.equal(c.ammo, 14)
  run(1.5, 'KeyR')
  assert.equal(c.ammo, 15)
  assert.equal(c.reserve, 299)
  c.ammo = 0
  run(0.1, 'Attack')
  assert.equal(c.prompt, '[R] Doldur')
  run(0.45, 'Next')
  assert.equal(c.slot, 0)
})
test('leg impairment, disarmed crawler, persistent severed pieces and timed removal', () => {
  const { c, add, run } = setup()
  const a = add()
  a.limbIntegrity.leftLeg = 30
  const h = { actor: a, zone: 'leftLeg', point: eyes(a, 0.4), distance: 1.6 }
  c.ai.strike(h, new V(1, 0, 0), arsenal[0])
  assert.ok(a.crawler && !a.dead)
  assert.equal(c.fx.pieces.length, 1)
  assert.equal(a.rig.bones.leftThigh.visible, false)
  c.ai.strike({ ...h, zone: 'head' }, new V(0, 0.2, -1), arsenal[0])
  assert.ok(!a.dead && !a.missing.head)
  c.ai.strike({ ...h, zone: 'head' }, new V(0, 0, -1), arsenal[0])
  assert.ok(a.missing.head)
  assert.equal(c.ai.live.length, 0)
  run(3)
  assert.ok(c.fx.pieces.every((f) => f.rest && f.root.position.y >= 10))
  assert.equal(c.ai.corpses.length, 1)
  a.age = 239.99
  run(0.1)
  assert.equal(c.ai.corpses.length, 0)
})
test('arm interruption, destroyed sacs, cap knockoff and spring direction', () => {
  const { c, add } = setup()
  const a = add('spitter')
  a.action = { name: 'spit' }
  c.ai.strike({ actor: a, zone: 'sac', point: eyes(a, 1.4), distance: 1.4 }, new V(0, 0, -1), arsenal[0])
  assert.ok(a.missing.sac && !a.action && !a.rig.sac.visible)
  const b = add('walker', -2, true)
  b.action = { name: 'swipe', arm: 'leftArm' }
  c.ai.strike({ actor: b, zone: 'leftArm', point: eyes(b, 1.3), distance: 2 }, new V(1, 0, 0), arsenal[0])
  assert.ok(!b.action && !b.missing.leftArm && b.springs.leftUpperArm.v.z > 0)
  assert.ok(b.rig.cap)
  c.ai.strike({ actor: b, zone: 'head', point: eyes(b, 1.65), distance: 2 }, new V(0, 0, -1), arsenal[3])
  assert.ok(!b.rig.cap.visible)
})
test('cancel on release and loss of aim, search once per corpse', () => {
  const { p, c, held, add, run } = setup()
  const a = add()
  c.ai.strike({ actor: a, zone: 'torso', point: eyes(a, 1.35), distance: 1.6 }, new V(0, 0, -1), arsenal[2])
  run(2.5)
  const target = a.rig.bones.pelvis.getWorldPosition(new V())
  p.z = target.z + 1.2
  p.x = target.x
  p.pitch = -Math.atan2(eyes(p).y - target.y, 1.2)
  held.add('KeyF')
  run(0.58)
  assert.ok(c.search > 0.5, c.prompt)
  held.clear()
  run(0.05)
  assert.equal(c.search, 0)
  held.add('KeyF')
  run(0.31)
  p.yaw = Math.PI
  run(0.1)
  assert.equal(c.search, 0)
  p.yaw = 0
  run(1.25)
  assert.ok(a.looted && c.lootWorld.stats.searched === 1)
  const n = c.inventory.version
  run(1.5)
  assert.equal(c.inventory.version, n)
  assert.match(c.prompt, /Arandı/)
})
test('runner leap and follow-up keep striking distance without crowding the camera', () => {
  for (const x of [0, 2]) {
    const { p, run, add } = setup()
    const a = add('runner', -3)
    a.x = x
    let closest = Infinity
    for (let i = 0; i < 480; i++) {
      run(dt)
      closest = Math.min(closest, Math.hypot(a.x - p.x, a.z - p.z))
      if (x === 0) assert.ok(Math.abs(a.x - p.x) < 0.05, 'braking triggered a sideways detour')
    }
    assert.ok(closest >= 1.25 && closest < 1.6, String(closest))
    assert.ok(p.health < 84)
  }
})
test('walkers and runners can reach and hurt player, but solid walls block attacks', () => {
  for (const type of ['walker', 'runner']) {
    const { p, space, run, add } = setup()
    add(type, -3)
    run(3.4)
    assert.ok(p.health < 100, type)
    const b = setup()
    b.space.box(0, 10, -0.9, 5, 3, 0.22)
    b.add(type)
    b.run(3)
    assert.equal(b.p.health, 100)
  }
})
test('spit projectile, puddle lifetime and camp immunity', () => {
  const { p, c, add, run } = setup()
  add('spitter', -11)
  run(2.7)
  assert.ok(c.ai.acid.pools.length)
  assert.ok(p.health < 100)
  safeZones.push({ x: 0, y: 10, z: 0, radius: 8 })
  try {
    const before = p.health
    run(6)
    assert.equal(p.health, before)
    assert.equal(c.ai.acid.pools.length, 0)
    c.ai.noise()
    assert.equal(c.ai.live[0].aggro, 0)
  } finally {
    safeZones.pop()
  }
})
test('day and night gunshot distance, settled actor counts and recycled effects', () => {
  const { c, add } = setup()
  const near = add('walker', -39),
    far = add('runner', -64)
  c.ai.noise()
  assert.ok(near.aggro > 0 && !far.aggro)
  state.night = 1
  c.ai.noise()
  state.night = 0
  assert.ok(far.aggro > 0)
  for (let i = 0; i < 60; i++) c.fx.fly(new T.Group(), new V())
  assert.equal(c.fx.pieces.length, 50)
})
test('both hands stay aligned through locomotion, equip and every melee arc', () => {
  const { p, c, run } = setup()
  const camera = new T.PerspectiveCamera(74, 1.7, 0.05, 200)
  const world = new T.Scene()
  const frame = () => {
    c.model.update(dt, p, c, 0, world, camera)
    for (const a of c.model.arms) {
      const axis = new V(0, 0, -1).applyQuaternion(a.hand.getWorldQuaternion(new T.Quaternion()))
      const fore = new V(0, 1, 0).applyQuaternion(a.fore.getWorldQuaternion(new T.Quaternion()))
      const bend = (axis.angleTo(fore) * 180) / Math.PI
      assert.ok(bend <= 20, 'slot ' + c.slot + ' wrist bend ' + bend)
      for (const group of [a.hand, a.fore, a.hand.parent]) {
        const v = group.scale
        assert.ok(v.x === v.y && v.x === v.z)
      }
      if (c.slot === 4) {
        const back = new V(a.s, 0, 0).applyQuaternion(a.hand.quaternion)
        assert.ok(back.y > 0 && back.dot(new V(0, 1, 1)) > 0.05, 'palm exposed at ' + p.walk)
      }
    }
  }
  for (const [slot, id] of ['machete', 'pick', 'mace', 'pistol', null, 'bow', 'shotgun'].entries()) {
    c.inventory.hotbar[0] = id ? item(id) : null
    c.syncWeapon()
    assert.equal(c.slot, slot)
    for (let i = 0; i < 195; i++) {
      p.walk = i * 0.1
      p.vz = i < 55 ? -4 : -7
      p.sprint = i >= 55 && i < 99
      p.ground = i < 99 || (i >= 141 && i < 155)
      p.flying = i >= 155
      p.vy = p.ground || p.flying ? 0 : 6 - (i - 99) * 0.3
      p.landingTime = i >= 141 && i < 155 ? (155 - i) / 14 : 0
      p.landing = 1
      c.equip = Math.max(0, 0.41 - i * dt)
      c.drawAmount = slot === 5 ? Math.min(1, i / 180) : 0
      frame()
    }
    Object.assign(p, { vz: 0, ground: true, flying: false })
    if (slot < 3 || slot === 4) {
      for (let beat = 0; beat < 3; beat++) {
        p.stamina = 140
        run(dt, 'Attack')
        assert.equal(c.attack.combo, beat)
        for (let t = 0; t < 150 && c.attack; t++) {
          frame()
          run(dt)
        }
        assert.ok(!c.attack)
      }
    }
  }
})
test('a full-health Kaos Lordu takes the heavy Beast strike without a head extraction', async () => {
  const { Encounters } = await import('../src/encounters/encounters.js')
  const { lairs } = await import('../src/core/config.js')
  const { c, run } = setup()
  const site = lairs.find((v) => v.id === 'overlord')
  const boss = { site, health: site.hp, boss: true, dead: false, missing: {}, phase: 'rush' }
  c.ai.encounters = {
    active: boss,
    combat: c,
    tick() {},
    closest(origin, dir) {
      return { actor: boss, zone: 'head', distance: 1, point: origin.clone().add(dir) }
    },
    strike: Encounters.prototype.strike,
  }
  c.setBeastCheat(true)
  run(0.12, 'Block')
  assert.ok(!c.attack.grab && c.attack.boss === boss)
  assert.equal(boss.health, site.hp)
  run(0.8)
  assert.ok(!boss.dead && !boss.missing.head && boss.health > 0 && boss.health < site.hp)
  assert.equal(boss.stagger, 1)
  assert.ok(!c.attack && !c.model.lockRig.parent && !c.contacts.latch)
})
test('Beast needs three Blood Monster head contacts, including right-click and nighttime', () => {
  const previous = state.night
  try {
    for (const night of [0, 0.67, 1])
      for (const key of ['Attack', 'Block']) {
        state.night = night
        const { c, p, add, run } = setup()
        const a = add('blood', -1.3)
        a.max = a.health = 450 * (1 + 0.9 * night)
        c.ai.tick = () => {}
        c.setBeastCheat(true)
        const aim = a.rig.bones.head.localToWorld(new V(0, 0.075, 0)).sub(eyes(p))
        p.yaw = Math.atan2(-aim.x, -aim.z)
        p.pitch = Math.atan2(aim.y, Math.hypot(aim.x, aim.z))
        for (let i = 1; i <= 3; i++) {
          run(0.06, key)
          assert.equal(c.attack.grab, key === 'Block' && i === 3)
          run(1.1)
          assert.ok(
            Math.abs(a.health - (a.max * (3 - i)) / 3) < 1e-5,
            key + ' hit ' + i + ' remaining ' + a.health,
          )
          assert.equal(!!a.dead, i === 3)
          assert.equal(!!a.missing.head, i === 3)
        }
      }
  } finally {
    state.night = previous
  }
})

test('fast machete triples survive guard, hit-stop and extraction without a fourth swing', () => {
  for (const gap of [0, 0.06, 0.13, 0.17]) {
    const { p, c, run, held, add } = setup()
    const a = add('blood', -1.43)
    c.ai.tick = () => {}
    held.add('Block')
    const d = a.rig.bones.head.localToWorld(new V(0, 0.075, 0)).sub(eyes(p))
    p.yaw = Math.atan2(-d.x, -d.z)
    p.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z))
    run(0.3)
    const combos = []
    const strike = c.confirmHit.bind(c)
    c.confirmHit = (h, w, dir) => {
      combos.push(c.attack.combo)
      strike(h, w, dir)
    }
    if (gap === 0) {
      c.input.attackTaps = 3
      run(dt, 'Attack')
      c.input.attackTaps = 0
    } else for (let i = 0; i < 3; i++) run(gap, 'Attack')
    run(2)
    assert.deepEqual(combos, [0, 1, 2])
    assert.equal(p.stamina, 100 - 3 * arsenal[0].cost)
    assert.ok(p.blocking && !c.attack && !c.queue && !c.bladeTaps && !c.contacts.latch)
  }
})

test('blade sweeps through the sight line laterally in all three cuts', async () => {
  const { swing } = await import('../src/combat/weapons.js')
  for (const [combo, t] of [0.38, 0.42, 0.47].entries()) {
    const cut = (time) => swing({ combo, weapon: arsenal[0], t: time, duration: 1 })
    const hit = cut(t)
    const point = hit.handle.clone().addScaledVector(hit.direction, combo === 2 ? 0.46 : 0.436)
    assert.ok(Math.hypot(point.x, point.y) < 0.001)
    const delta = cut(t + 0.2).handle.sub(cut(t - 0.2).handle)
    assert.ok(Math.abs(delta.x) > 0.5 && Math.abs(delta.y) < 0.12)
  }
})

test('all cutting edges and crowns cross the sight line in their authored direction, at every quality', async () => {
  const { swing, setStroke } = await import('../src/combat/weapons.js')
  const before = state.quality
  try {
    for (const [slot, ids] of [
      [0, ['cross', 'reverse', 'diagonal', 'rising', 'thrust', 'overhead', 'cleave']],
      [2, ['swing', 'reverse', 'smash', 'diagonal', 'short', 'crush']],
    ]) {
      const { c, p, add } = setup()
      c.slot = slot
      const target = add()
      p.pitch = 0
      for (const [sequence, id] of ids.entries()) {
        const a = { weapon: c.weapon(), t: 0, charged: sequence === ids.length - 1, combo: sequence % 3 }
        setStroke(a, sequence)
        assert.equal(a.stroke, id)
        const apex = a.duration * a.peak
        const edge = (t) => {
          const s = swing(a, t)
          return s.handle.clone().addScaledVector(s.direction, s.radius)
        }
        const point = edge(apex)
        assert.ok(Math.hypot(point.x, point.y) < 1e-5)
        const delta = edge(apex + 0.0001).sub(edge(apex - 0.0001))
        const pose = swing(a, apex)
        assert.ok(Math.abs(delta.length() / 0.0002 - pose.velocity) < 0.2, id)
        assert.ok(delta.normalize().dot(pose.attackVector) > 0.999, id)
        let zone
        for (state.quality of ['ultraLow', 'low', 'medium', 'high']) {
          const h = c.sweepHit(a, a.weapon)
          assert.ok(h && h.actor === target, id)
          assert.ok(h.dir.dot(delta) > 0.999)
          if (zone) assert.equal(h.zone, zone)
          zone = h.zone
        }
      }
    }
  } finally {
    state.quality = before
  }
})

test('the swept crown can catch an off-axis edge without striking through a wall', () => {
  const { c, add, p, space } = setup()
  c.slot = 2
  p.pitch = 0
  const target = add()
  c.startAttack(c.weapon())
  let glancing
  for (let n = 1; n <= 45; n++) {
    target.x = 0.01 * n
    pose(target, 0, 0)
    if (c.ai.closest(eyes(p), aim(p), 2.42)) continue
    const h = c.sweepHit(c.attack, c.attack.weapon)
    if (h) {
      glancing = h
      break
    }
  }
  assert.ok(glancing?.actor === target)
  c.attack.hits.clear()
  space.box(0, 10, -0.6, 1, 2, 0.15, 'wall')
  assert.ok(!c.sweepHit(c.attack, c.attack.weapon))
})

test('a miss has no hit feedback, a hit resists only the weapon and the aim returns to rest', () => {
  for (const slot of [0, 2, 4])
    for (const miss of [true, false]) {
      const { c, add, p, run } = setup()
      const sounds = []
      const count = (e) => {
        if (e.detail?.kind === 'melee') sounds.push(e.detail)
      }
      bus.addEventListener('sound', count)
      try {
        if (!miss) {
          const target = add('blood', -1.37)
          target.stun = 5
        }
        c.slot = slot
        const angles = [p.yaw, p.pitch]
        run(dt, 'Attack')
        for (let n = 0; n < 80 && !c.attack.sampled; n++) run(dt)
        assert.equal(sounds.length, Number(!miss))
        assert.equal(c.hitstop > 0, !miss)
        if (!miss) {
          const t = c.attack.t,
            worldTime = c.ai.time
          run(0.016)
          assert.equal(c.attack.t, t)
          assert.ok(c.ai.time > worldTime)
        }
        run(1.75)
        assert.deepEqual([p.yaw, p.pitch], angles)
        const camera = new T.PerspectiveCamera()
        c.feedback.apply(camera)
        assert.ok(camera.position.length() < 0.0001 && Math.abs(camera.rotation.z) < 0.0001)
        assert.equal(sounds.length, Number(!miss))
      } finally {
        bus.removeEventListener('sound', count)
      }
    }
})

test('held Beast combo hits once per marker, finishes, eases back and clears on death', () => {
  for (const fps of [24, 30, 60, 120, 144]) {
    const { c, p, held, add, run } = setup()
    const victim = add('blood', -1.32)
    victim.max = victim.health = 10000
    p.pitch = -0.19
    c.ai.tick = () => {}
    const original = c.active
    c.setBeastCheat(true)
    const hits = [],
      actions = new Set(),
      strike = c.confirmHit.bind(c)
    c.confirmHit = (h, w, dir) => {
      assert.ok(!actions.has(c.attack))
      actions.add(c.attack)
      hits.push([w.index, w.finisher, dir])
      strike(h, w, dir)
    }
    held.add('Attack')
    run(dt, 'Attack')
    let acc = 0
    for (let frame = 0; frame < fps * 3 && hits.length < 6; frame++) {
      acc += 1 / fps
      while (acc >= dt) {
        acc -= dt
        c.tick(dt)
      }
    }
    assert.deepEqual(
      hits.map((h) => h[0]),
      [0, 1, 2, 3, 4, 5],
    )
    assert.ok(
      hits[4][1] && hits[2][2].x > 0.6 && hits[3][2].x < -0.6 && hits[4][2].y > 0.5 && hits[5][2].y < -0.5,
    )
    assert.ok(c.beastIntensity > 0 && c.beastIntensity <= 1 && !c.active)
    held.delete('Attack')
    run(4)
    assert.equal(hits.length, 6)
    assert.equal(c.beastIntensity, 0)
    c.endLife()
    assert.equal(c.active, original)
    assert.ok(!p.beast && !c.attack && !c.beastTime && !c.contacts.latch && !c.beastPulse)
  }
})
