// Exercise real mouse events, loaded skinned actors and the two rendering
// cameras in Chrome. Step synchronously between draw frames for repeatability.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
const server = await createServer({ server: { host: '127.0.0.1', port: 5271, watch: null } })
await server.listen()
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const p = await browser.newPage({ viewport: { width: 960, height: 540 } })
  const errors = []
  p.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) errors.push(m.text())
  })
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url())
  })
  await p.goto(server.resolvedUrls.local[0])
  await p.click('#play:enabled', { timeout: 90000 })
  await p.waitForFunction(() => kaos.state.mode === 'play' && !!document.pointerLockElement)
  await p.evaluate(async () => {
    const { p, input, combat: c, state, view } = kaos
    const { item } = await import('/src/inventory/index.js')
    const { spawn } = await import('/src/ai/population.js')
    const { V } = await import('/src/combat/queries.js')
    const { pose } = await import('/src/ai/rig.js')
    const check = (ok, msg) => {
      if (!ok) throw Error(msg)
    }
    const mouse = (b, d) => window.dispatchEvent(new MouseEvent(d ? 'mousedown' : 'mouseup', { button: b }))
    const tap = (b) => {
      mouse(b, true)
      mouse(b, false)
    }
    const log = []
    const base = c.confirmHit.bind(c)
    c.confirmHit = (h, w, d) => {
      base(h, w, d)
      log.push([c.attack?.combo, h.zone, +h.actor.health.toFixed(2)])
    }
    const step = (n) => {
      for (let i = 0; i < n; i++) {
        c.tick(1 / 120)
        if (i % 4 === 0) {
          c.prepareView(1 / 30, view)
          for (const arm of c.model.arms)
            check(arm.hand.matrixWorld.elements.every(Number.isFinite), 'nonfinite hand')
        }
      }
    }
    const target = (night = 0) => {
      c.reset()
      c.ai.spawnTimer = 1e5
      input.clear()
      state.mode = 'play'
      state.night = night
      Object.assign(p, {
        x: 0,
        y: 10,
        z: 19,
        pitch: 0,
        yaw: 0,
        health: 100,
        stamina: 140,
        vy: 0,
        vx: 0,
        vz: 0,
        ground: true,
      })
      c.inventory.add(item('machete'))
      c.inventory.add(item('mace'))
      c.syncWeapon()
      const a = spawn('blood', 0, 10, 17.5, 151, false, night)
      a.stun = 5
      a.yaw = 0
      pose(a, 0, night, p, c.space)
      c.ai.live.push(a)
      step(8)
      log.length = 0
      return a
    }
    const aim = (a) => {
      const pt = a.rig.bones.head.localToWorld(new V(0, 0.075, 0))
      p.pitch = Math.atan2(pt.y - 11.62, Math.hypot(pt.x, 19 - pt.z))
      p.yaw = Math.atan2(-pt.x, 19 - pt.z)
      view.camera.position.set(0, 11.62, 19)
      view.camera.rotation.set(p.pitch, p.yaw, 0, 'YXZ')
      view.camera.updateMatrixWorld()
    }
    window.checkBlade = (gap, block) => {
      const a = target()
      if (block) mouse(2, true)
      step(19)
      aim(a)
      for (let j = 0; j < 3; j++) {
        tap(0)
        step(gap)
      }
      step(215)
      const r = { gap, block, hits: log.slice(), guard: p.blocking, left: c.bladeTaps, stamina: p.stamina }
      if (block) mouse(2, false)
      check(!c.attack && !c.contacts.latch && !c.queue && c.model.models[0].group.visible, 'orphan')
      state.mode = 'pause'
      return r
    }
    window.checkBeast = (night, button) => {
      const a = target(night)
      c.setBeastCheat(true)
      for (let j = 0; j < 3; j++) {
        aim(a)
        tap(button)
        step(122)
      }
      c.setBeastCheat(false)
      step(15)
      check(!c.model.lockRig.parent && c.slot === 0 && !p.beast, 'restore')
      state.mode = 'pause'
      return [night, button, log.slice(), a.dead]
    }
    window.checkBrawl = (quality, death) => {
      state.quality = quality
      view.adapt(0, false)
      const actor = target()
      const second = spawn('walker', 0.88, 10, 17.39, 277)
      second.stun = 5
      c.ai.live.push(second)
      const prior = c.active
      const original = c.model.mt.skin.map
      c.rage = 50
      input.pressed.add('KeyB')
      step(85)
      check(p.beast && c.slot === 4 && !c.active, 'weapon lock')
      check(c.beastFX.dots.visible, 'energy')
      const count = c.beastFX.dots.geometry.drawRange.count
      check(c.model.mt.skin.map !== original, 'skin')
      aim(actor)
      mouse(0, true)
      step(95)
      mouse(0, false)
      check(log.length >= 2 && log[0][0] === 0 && log[1][0] === 1, 'held chain ' + JSON.stringify(log))
      check(second.health === second.max, 'second target')
      if (death) {
        p.health = 0
        kaos.mode('death')
      } else {
        c.beastTime = 0.05
        step(35)
      }
      check(c.active === prior && c.slot === 0 && !p.beast && !c.attack, 'prior equipment')
      check(!c.beastFX.dots.visible && !c.beastFX.hands.size && !c.beastFX.palette.size, 'remnant FX')
      check(
        !view.renderer.domElement.classList.contains('beast-focus') && c.model.mt.skin.map === original,
        'materials',
      )
      check(!view.scene.getObjectByName('meleeContact') && !c.model.lockRig.parent, 'world objects')
      state.mode = 'pause'
      return count
    }
    window.checkCharge = (slot) => {
      const a = target()
      if (slot === 2) {
        c.selected = c.requested = 1
        c.syncWeapon()
      }
      aim(a)
      mouse(0, true)
      step(34)
      check(!log.length, 'premature damage')
      step(6)
      check(c.attack.charged && c.attack.stroke === (slot === 2 ? 'crush' : 'cleave'), 'charged animation')
      mouse(0, false)
      step(158)
      check(
        log.length === 1 && !c.attack && !c.contacts.latch && c.model.models[slot].group.visible,
        'charged contact',
      )
      state.mode = 'pause'
      return log[0]
    }
    window.interrupt = () => {
      const a = target()
      aim(a)
      tap(0)
      step(18)
      check(!!c.contacts.latch, 'no blade')
      input.pressed.add('Digit2')
      step(80)
      state.mode = 'pause'
      return [
        c.slot,
        c.contacts.latch === null,
        !view.scene.getObjectByName('meleeContact'),
        c.model.models[c.slot].group.visible,
      ]
    }
  })
  for (const block of [false, true])
    for (const gap of [0, 7, 16]) {
      const d = await p.evaluate(([gap, b]) => checkBlade(gap, b), [gap, block])
      assert.deepEqual(
        d.hits.map((hit) => hit.slice(0, 2)),
        [
          [0, 'head'],
          [1, 'head'],
          [2, 'head'],
        ],
      )
      assert.equal(d.guard, block)
      assert.equal(d.left, 0)
    }
  for (const night of [0, 1])
    for (const btn of [0, 2]) {
      const [, , hits, dead] = await p.evaluate(([n, b]) => checkBeast(n, b), [night, btn])
      assert.ok(dead && hits.length === 3 && hits.every((h) => h[1] === 'head') && hits[1][2] > 0)
    }
  assert.deepEqual(await p.evaluate(() => interrupt()), [2, true, true, true])
  for (const slot of [0, 2]) console.log('Yüklü saldırı', slot, await p.evaluate((i) => checkCharge(i), slot))
  for (const [quality, expected] of [
    ['ultraLow', 4],
    ['low', 8],
    ['medium', 16],
    ['high', 28],
  ]) {
    assert.equal(await p.evaluate((q) => checkBrawl(q, q === 'high'), quality), expected)
  }
  assert.deepEqual(errors, [])
  console.log('Yakın dövüş, savunma, dönüşüm ve dört kalite ayarı geçti')
} finally {
  await browser.close()
  await server.close()
}
