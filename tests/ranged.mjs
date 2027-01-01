import { isolatePointer } from './lockedMouse.mjs'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
const server = await createServer({ server: { host: '127.0.0.1', port: 5236, watch: null } })
await server.listen()
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1088, height: 680 } })
  const errors = []
  page.on('pageerror', (e) => {
    console.error(e)
    errors.push(e.message)
  })
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) errors.push(m.text())
  })
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url())
  })
  const path = '.test-output/ranged/'
  mkdirSync(path, { recursive: true })
  const shot = async (n) => {
    await page.waitForTimeout(325)
    await page.screenshot({ path: path + n + '.jpg', quality: 92 })
  }
  await isolatePointer(page)
  await page.goto(server.resolvedUrls.local[0])
  await page.click('#play:enabled', { timeout: 90000 })
  await page.waitForFunction(() => kaos.state.mode === 'play')
  await page.evaluate(async () => {
    const { combat: c, p, encounters: e, state } = kaos
    const { lairs } = await import('/src/core/config.js')
    const { V, eyes } = await import('/src/combat/queries.js')
    const { spawn } = await import('/src/ai/population.js')
    c.ai.maintain = () => {}
    c.ai.reset()
    window.victory = (i) => {
      const site = lairs[i]
      Object.assign(p, { x: site.x, y: site.h, z: site.z + 2.1, yaw: 0, pitch: -0.46, ground: true })
      e.start(site)
      const b = e.active
      for (const a of b.guards) a.dead = true
      c.ai.live.length = 0
      e.tick(1 / 120)
      for (let n = 0; n < 370; n++) e.tick(1 / 120)
      c.confirmHit(
        { actor: b, zone: 'torso', point: eyes(b, 1.2) },
        { damage: 3000, ammoId: 'ammo' },
        new V(0, 0, -1),
      )
      for (let n = 0; n < 470; n++) e.tick(1 / 120)
      if (!e.cleared.has(site.id) || !e.rewards.boxes.get(site.id)?.solid) throw Error('No chest')
    }
    window.placeTarget = () => {
      p.pitch = -0.045
      p.yaw = 0
      c.ai.reset()
      const a = spawn('walker', p.x, p.y, p.z - 7, 321)
      c.ai.live.push(a)
      c.ai.update = (a, dt) => {
        a.time += dt
      }
      c.ai.noise = () => {
        window.noisy = true
      }
      window.target = a
    }
    window.victory(0)
  })
  for (const id of [0, 1]) {
    if (id) await page.evaluate(() => window.victory(1))
    await page.waitForFunction(() => kaos.combat.prompt.includes('Ödül'), null, { timeout: 6000 })
    await shot('closed' + id)
    await page.evaluate(() => {
      kaos.input.look.reset(performance.now())
      kaos.p.yaw = 0
      kaos.p.pitch = -0.51
    })
    await page.keyboard.press('KeyE')
    await page.waitForFunction(() =>
      [...kaos.encounters.rewards.boxes.values()].some((a) => a.opening && a.time > 0.95),
    )
    await shot('prize' + id)
    await page.waitForFunction((id) => kaos.combat.inventory.count(id) > 0, id ? 'shotgun' : 'bow')
    if (!id) {
      assert.deepEqual(
        await page.evaluate(() =>
          kaos.combat.inventory.slots.filter((v) => v?.id === 'arrow').map((v) => v.quantity),
        ),
        [99, 51],
      )
      await page.evaluate(() => {
        kaos.p.pitch = 0
      })
      await shot('bow')
      await page.evaluate(() => placeTarget())
      await page.mouse.down({ button: 'right' })
      await page.waitForFunction(() => kaos.combat.drawAmount === 1)
      await page.evaluate(() => {
        // Aim at the posed torso, including gravity over the seven metre flight.
        // The stationary walker may lean to either side of its spawn point.
        kaos.input.look.reset(performance.now())
        const origin = kaos.combat.origin()
        const delta = target.rig.bones.chest.getWorldPosition(origin.clone()).sub(origin)
        const distance = Math.hypot(delta.x, delta.z)
        kaos.p.yaw = Math.atan2(-delta.x, -delta.z)
        kaos.p.pitch = Math.atan2(delta.y + 4.905 * (distance / 65) ** 2, distance)
      })
      await shot('aim')
      await page.mouse.up({ button: 'right' })
      await page.waitForFunction(() => kaos.combat.inventory.count('arrow') === 149)
      await page.waitForFunction(() => {
        const arrow = kaos.combat.arrows.list[0]
        return arrow && (arrow.anchor || arrow.stuck || arrow.range >= 9)
      })
      const hit = await page.evaluate(() => ({
        target: target.health,
        max: target.max,
        anchored: !!kaos.combat.arrows.list[0]?.anchor,
        silent: !window.noisy,
      }))
      console.log(hit)
      assert.ok(hit.anchored && hit.silent && hit.target < hit.max)
      await shot('hit')
    } else {
      await page.keyboard.press('Digit2')
      await page.waitForFunction(() => kaos.combat.shotgun && kaos.combat.equip === 0)
      assert.equal(await page.evaluate(() => kaos.combat.reserve), 40)
      await page.evaluate(() => {
        kaos.p.pitch = 0
      })
      await page.keyboard.press('KeyR')
      await page.waitForFunction(() => kaos.combat.ammo === 5)
      await shot('shotgun')
      await page.keyboard.down('Shift')
      await page.keyboard.down('KeyD')
      await page.keyboard.down('KeyW')
      await page.waitForFunction(() => kaos.combat.model.run > 0.75, null, { timeout: 6000 })
      await shot('run')
      await page.keyboard.up('KeyD')
      await page.keyboard.up('KeyW')
      await page.keyboard.up('Shift')
      await page.waitForFunction(() => kaos.combat.model.run < 0.05)
      await page.evaluate(() => {
        kaos.state.quality = 'ultraLow'
      })
      await page.mouse.down({ button: 'right' })
      await page.waitForFunction(() => kaos.view.camera.fov < 60)
      assert.equal(await page.evaluate(() => kaos.view.camera.far), 60)
      await shot('sights')
      await page.evaluate(async () => {
        const { spawn } = await import('/src/ai/population.js')
        const { p, combat: c, state } = kaos
        state.quality = 'low'
        Object.assign(p, { y: 200, yaw: 0, pitch: -0.145 })
        p.toggleFlight()
        window.distant = spawn('walker', p.x, p.y, p.z - 1.42, 321)
        window.behind = spawn('walker', p.x, p.y, p.z - 2.28, 321)
        c.ai.live.push(distant, behind)
      })
      await page.waitForFunction(
        () => kaos.view.camera.far === 105 && kaos.combat.ai.skins.used.has(distant.rig),
      )
      await page.mouse.down()
      await page.mouse.up()
      await page.waitForFunction(() => kaos.combat.ammo === 4)
      assert.ok(await page.evaluate(() => distant.dead && behind.dead && window.noisy))
      await page.mouse.up({ button: 'right' })
      await page.waitForFunction(() => kaos.view.camera.far === 105)
      await page.evaluate(() => {
        kaos.p.toggleFlight()
        kaos.p.y = 34
      })
      await page.keyboard.press('Tab')
      await shot('inventory')
      assert.equal(await page.locator('.cell').count(), 30)
      await page.evaluate(() => {
        const e = kaos.encounters
        if (e.timers.size !== 2) throw Error('timers')
        e.advance(601)
        if (e.cleared.size !== 0) throw Error('cooldown')
        e.tick(0.016)
        if (e.active?.guards.length !== 11) throw Error('respawn')
      })
    }
  }
  assert.deepEqual(errors, [])
  console.log('Ödüller ve silahlar geçti')
} finally {
  await browser.close()
  await server.close()
}
