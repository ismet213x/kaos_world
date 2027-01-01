// Run after npm run build on a desktop with Chrome or Edge installed.
import { castNames } from '../src/encounters/cast.js'
import { files } from '../src/core/glb.js'
import { isolatePointer } from './lockedMouse.mjs'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { createServer, preview } from 'vite'
const production = process.argv.includes('--production')
const options = { host: '127.0.0.1', port: production ? 4185 : 5185 }
const server = production
  ? await preview({ preview: options })
  : await createServer({ server: { ...options, watch: null } })
if (!production) await server.listen()
const output = '.test-output/' + (production ? 'build' : 'dev')
mkdirSync(output, { recursive: true })
let browser
try {
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || 'chrome',
    headless: true,
    args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  let roarLoads = 0
  const errors = [],
    glbs = []
  page.setDefaultTimeout(22000)
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) errors.push(m.text())
  })
  page.on('pageerror', (e) => {
    console.error(e.message, e.stack)
    errors.push(e.message)
  })
  page.on('response', (r) => {
    if (r.url().endsWith('/assets/audio/blood-roar.wav') && r.ok()) roarLoads++
    if (r.url().endsWith('.glb')) glbs.push(decodeURIComponent(r.url().split('/').pop()))
    if (r.status() >= 400) errors.push(r.url())
  })
  page.on('requestfailed', (r) => errors.push(r.url()))
  const shot = (name) => page.screenshot({ path: output + '/' + name + '.jpg', quality: 91 })
  const mode = (name) => page.waitForSelector('body[data-mode=' + name + ']', { state: 'attached' })
  const press = (code) => page.keyboard.press(code)
  await isolatePointer(page)
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForSelector('#play:enabled')
  assert.deepEqual(glbs.sort(), [...Object.values(files), ...castNames].map((v) => v + '.glb').sort())
  assert.equal(await page.title(), 'Kaos World')
  await shot('menu')
  await page.click('#play')
  await mode('play')
  assert.equal(await page.evaluate(() => document.pointerLockElement?.id), 'view')
  await page.waitForSelector('#digital:visible')
  const badge = await page.locator('#clock').boundingBox()
  assert.ok(badge.x > 1000 && badge.y < 80 && badge.height < 98)
  assert.match(await page.locator('#digital').textContent(), /^11:3\d$/)
  await page.waitForFunction(() => document.querySelector('#weapon').textContent === 'Yumruklar')
  await page.waitForTimeout(650)
  await shot('start')
  assert.equal(await page.locator('#safeBadge').isVisible(), false)
  if (!production) {
    const intact = await page.evaluate(() =>
      kaos.combat.model.arms.every((arm) => {
        const { edge, pos } = arm.bridge
        const { position, normal } = arm.kor.geometry.attributes
        return (
          edge.length > 12 &&
          edge.every(
            ({ j, cos, sin }, i) =>
              normal.getX(j) * cos + normal.getY(j) * sin > 0 &&
              pos.getX(i) === position.getX(j) &&
              pos.getY(i) === position.getY(j) &&
              pos.getZ(i) === position.getZ(j),
          )
        )
      }),
    )
    assert.ok(intact, 'Kor wrist seam must stay closed with outward-facing normals')
  }
  const start = production ? null : await page.evaluate(() => ({ ...kaos.p.spawn }))
  await press('Tab')
  await mode('inventory')
  await page.waitForFunction(() => !document.pointerLockElement)
  await page.click('[data-cell="0"]')
  await shot('bag')
  assert.equal(await page.locator('.cell').count(), 30)
  await press('i')
  await mode('play')
  await press('4')
  await page.waitForSelector('#slot3.active')
  await page.mouse.wheel(0, 100)
  await page.waitForSelector('#slot0.active')
  const maxEnergy = await page.locator('#energy').evaluate((bar) => bar.max)
  assert.equal(maxEnergy, 140)
  const spent = page.waitForFunction((max) => document.querySelector('#energy').value < max, maxEnergy)
  await page.mouse.down()
  await page.mouse.up()
  await spent
  if (!production) {
    await page.waitForFunction(() => kaos.combat.ai.live.length >= 5)
    const drift = await page.evaluate(async () => {
      const { p, input } = kaos
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      // Isolate the reversible sample from physical pointer deltas between
      // frames. Use the same flush as the game loop for each synthetic frame.
      const move = (movementX, movementY) => {
        document.dispatchEvent(new MouseEvent('mousemove', { movementX, movementY }))
        input.look.flush(p)
      }
      input.look.flush(p)
      const start = [p.yaw, p.pitch]
      move(4, -3)
      if (p.yaw >= start[0] || p.pitch <= start[1]) throw Error('Fare örneği uygulanmadı')
      const turned = [p.yaw, p.pitch]
      move(790, 480)
      if (p.yaw !== turned[0] || p.pitch !== turned[1]) throw Error('Ani fare sıçraması')
      move(-4, 3)
      return Math.hypot(p.yaw - start[0], p.pitch - start[1])
    })
    assert.ok(drift < 1e-8, 'Fare açısı farkı ' + drift)
    assert.ok(await page.evaluate(() => kaos.p.ground && Math.abs(kaos.p.y - kaos.p.spawn.y) < 0.04))
    await shot('street')
    await press('Space')
    await page.waitForFunction(() => kaos.p.jumped && kaos.p.airTime > 0.21, null, { timeout: 6000 })
    await shot('jump')
    await page.waitForFunction(() => kaos.p.ground && !kaos.p.jumped, null, { timeout: 6000 })
    await page.evaluate(async () => {
      const { item } = await import('/src/inventory/index.js')
      const c = kaos.combat
      for (const id of ['machete', 'pick', 'mace', 'pistol']) c.inventory.add(item(id))
      c.inventory.hotbar[3].ammo = 15
      c.inventory.add(item('ammo', 300))
      c.syncWeapon()
      Object.assign(kaos.p, { x: -13, y: 20.42, z: 16, yaw: 0 })
      kaos.p.pitch = -0.035
    })
    await press('4')
    await page.waitForFunction(() => document.querySelector('#count').textContent === '15 / 300')
    await page.mouse.down({ button: 'right' })
    if (!production) await page.waitForFunction(() => kaos.combat.zoom === 1 && kaos.view.camera.fov < 48)
    else await page.waitForTimeout(900)
    await shot('aim')
    if (!production) {
      const scale = await page.evaluate(() => kaos.input.look.zoomScale)
      assert.ok(scale > 0.57 && scale < 0.6)
    }
    await page.mouse.down()
    await page.mouse.up()
    await page.waitForFunction(() => document.querySelector('#count').textContent === '14 / 300')
    await page.mouse.up({ button: 'right' })
    if (!production) await page.waitForFunction(() => !kaos.combat.zoom && kaos.input.look.zoomScale === 1)
    await press('r')
    await page.waitForFunction(() => document.querySelector('#count').textContent === '15 / 299')
    await page.mouse.wheel(0, 100)
    await page.waitForFunction(() => document.querySelector('#weapon').textContent === 'Pala')
    await page.mouse.down()
    await page.mouse.up()
    await page.waitForFunction((max) => document.getElementById('energy').value < max - 2, maxEnergy)
    await page.keyboard.down('Shift')
    await page.keyboard.down('w')
    if (!production) {
      await page.waitForFunction(() => kaos.combat.model.run > 0.95)
      await shot('sprint')
    }
    await page.waitForFunction((max) => document.getElementById('energy').value < max - 1, maxEnergy)
    await press('Space')
    await page.keyboard.up('w')
    await page.keyboard.up('Shift')
    if (!production)
      await page.waitForFunction(() => kaos.p.jumped && kaos.p.airTime > 0.15, null, { timeout: 6000 })
    await shot('play')
  }
  await press('m')
  await mode('map')
  await shot('map')
  await press('m')
  await mode('play')
  await press('t')
  await press('n')
  if (!production) {
    await page.waitForFunction(() => window.kaos.state.night > 0.84 && kaos.p.light)
    console.log(
      await page.evaluate(() => ({
        draw: kaos.view.renderer.info.render,
        buildings: kaos.world.buildings.length,
      })),
    )
  } else await page.waitForTimeout(2400)
  await shot('night')
  await page.evaluate(() => document.exitPointerLock())
  await mode('pause')
  assert.equal(await page.inputValue('#quality'), 'medium')
  for (const id of ['#debugHealth', '#debugFlight', '#debugBeast']) {
    await page.click(id)
    assert.match(await page.textContent(id), /AÇIK/)
    if (id === '#debugHealth') assert.equal(await page.textContent('#life'), '1000')
    await page.click(id)
    assert.match(await page.textContent(id), /KAPALI/)
  }
  await page.click('#cycle')
  await page.click('#continue')
  await mode('play')
  await page.evaluate(() => document.exitPointerLock())
  await mode('pause')
  await page.click('#restart')
  await mode('play')
  if (!production)
    assert.ok(await page.evaluate((old) => Math.hypot(kaos.p.x - old.x, kaos.p.z - old.z) >= 10, start))
  assert.equal(await page.locator('#health').evaluate((e) => e.value), 100)
  if (!production) {
    // Reproducible fixture for the real pointer-locked search and reload inputs.
    await page.evaluate(async () => {
      const { spawn } = await import('/src/ai/population.js')
      const { p, combat: c } = window.kaos
      const { item } = await import('/src/inventory/index.js')
      p.x = 0
      p.z = 18
      p.y = 10
      c.inventory.add(item('mace'))
      c.inventory.assign(c.inventory.hotbar[0], 2)
      c.ai.spawnTimer = 999
      c.ai.live = []
      const actor = spawn('walker', p.x, p.y, p.z - 1.18, 45238, true)
      actor.yaw = 0
      actor.sleeping = true
      c.ai.live.push(actor)
      p.pitch = -0.215
      p.yaw = 0
    })
    await press('3')
    await page.waitForFunction(() => kaos.combat.slot === 2 && !kaos.combat.equip && kaos.state.night < 0.03)
    await page.mouse.down()
    await page.mouse.up()
    await page.waitForFunction(() => kaos.combat.combo === 1 && !kaos.combat.attack)
    if (await page.evaluate(() => !kaos.combat.ai.corpses.length)) {
      await page.waitForFunction(() => kaos.combat.ai.live[0].knock === 0)
      await page.evaluate(() => {
        const { p, combat: c } = kaos,
          a = c.ai.live[0]
        const dx = a.x - p.x,
          dz = a.z - p.z,
          d = Math.hypot(dx, dz)
        p.x = a.x - (1.38 * dx) / d
        p.z = a.z - (1.38 * dz) / d
        // The first impact displaces the target. Centre the follow-up on the
        // current head pose, allowing the next frame to update the camera.
        const head = a.rig.bones.head
        const point = head.localToWorld(head.position.clone().set(0, 0.075, 0))
        p.yaw = Math.atan2(p.x - point.x, p.z - point.z)
        p.pitch = Math.atan2(point.y - p.y - p.eye, Math.hypot(point.x - p.x, point.z - p.z))
      })
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
      await page.mouse.down()
      await page.mouse.up()
    }
    await page.waitForFunction(() => kaos.combat.ai.corpses[0]?.age > 2.1, null, { timeout: 20000 })
    console.log('Çöküş tamamlandı')
    await page.evaluate(() => {
      const { p, combat: c } = kaos,
        a = c.ai.corpses[0]
      const chest = a.rig.bones.chest
      const center = chest.localToWorld(chest.position.clone().set(0, 0.092, 0))
      p.z = center.z + 1.05
      p.x = center.x
      p.yaw = 0
      p.pitch = Math.atan2(center.y - p.y - p.eye, 1.05)
    })
    await page.waitForFunction(
      () => document.querySelector('#prompt').textContent.includes('Üstünü Ara'),
      null,
      { timeout: 10000 },
    )
    console.log('Arama hedefi bulundu')
    await page.keyboard.down('f')
    await page.waitForFunction(() => kaos.combat.search > 0.31)
    await shot('search')
    await page.keyboard.up('f')
    await page.waitForFunction(() => kaos.combat.search === 0)
    await page.keyboard.down('f')
    await page.waitForFunction(() => kaos.combat.lootWorld.stats.searched === 1)
    await page.keyboard.up('f')
    await shot('loot')
    await page.evaluate(async () => {
      const { item } = await import('/src/inventory/index.js')
      const { combat: c, p } = kaos
      c.reset()
      p.reset()
      p.health = 40
      for (const id of [
        'machete',
        'pick',
        'mace',
        'pistol',
        'vest',
        'sample',
        'water',
        'food',
        'ammo',
        'metal',
        'alcohol',
        'cloth',
        'key',
      ])
        c.inventory.add(item(id, ['cloth', 'metal'].includes(id) ? 4 : 1))
      c.syncWeapon()
      c.wear(62)
    })
    await press('Tab')
    await mode('inventory')
    await page.click('[data-cell="1"]', { button: 'right' })
    await shot('gear')
    await page.click('[data-op="fix"]')
    assert.equal(await page.evaluate(() => kaos.combat.active.durability), 78)
    await page.click('[data-op="assign3"]')
    assert.equal(await page.evaluate(() => kaos.combat.active.id), 'pistol')
    await page.click('[data-op="scrap"]')
    await page.click('[data-op="craftbandage"]')
    assert.equal(await page.evaluate(() => kaos.combat.inventory.count('bandage')), 2)
    await page.click('[data-cell="4"]')
    await page.click('[data-op="drop"]')
    assert.equal(await page.evaluate(() => kaos.combat.slot), 4)
    await page.click('[data-op="resume"]')
    await mode('play')
    await press('h')
    await page.waitForFunction(() => kaos.p.wrap > 0.21 && kaos.p.wrap < 0.55)
    await shot('wrap')
    assert.equal(await page.evaluate(() => kaos.p.health), 75)
    await page.mouse.down()
    await page.waitForTimeout(130)
    await page.mouse.up()
    await page.evaluate(() => document.exitPointerLock())
    await mode('pause')
    await page.selectOption('#gore', { label: 'Hafif' })
    assert.equal(await page.evaluate(() => kaos.state.gore), false)
    await page.click('#continue')
    await mode('play')
    await page.evaluate(async () => {
      const { spawn } = await import('/src/ai/population.js')
      const { V } = await import('/src/combat/queries.js')
      const { arsenal } = await import('/src/combat/weapons.js')
      const { p, combat: c } = kaos
      const a = spawn('reaper', p.x, p.y, p.z - 1.5, 917)
      c.ai.live.push(a)
      const h = { actor: a, zone: 'torso', distance: 1.5, point: new V(a.x, a.y + 1.1, a.z) }
      for (let j = 0; j < 5 && !a.dead; j++) c.confirmHit(h, arsenal[2], new V(0, 0, -1))
    })
    await page.waitForFunction(
      () =>
        document.querySelector('#wraps').textContent.includes('Biçici ×1') &&
        document.querySelector('#loot').textContent.includes('Biçici öldürüldü'),
    )
    await page.evaluate(() => {
      kaos.p.health = 0
    })
    await mode('death')
    assert.match(await page.locator('#summary').textContent(), /Biçici1/)
    await shot('death')
    await page.click('#again')
    await mode('play')
    assert.ok(
      await page.evaluate(
        () =>
          kaos.combat.inventory.hotbar.every((v) => !v) &&
          kaos.combat.lootWorld.stats.searched === 0 &&
          kaos.combat.lootWorld.stats.reaper === 0 &&
          !kaos.combat.ai.corpses.length,
      ),
    )
    // Inspect both inclines in Taşkaya from across the roadway.
    for (const side of [1, -1]) {
      await page.evaluate(async (side) => {
        const { getTerrainHeight } = await import('/src/world/terrain.js')
        const { p } = kaos
        const x = -350 + side * 1.5, z = side > 0 ? -390 : -372
        Object.assign(p, { x, y: getTerrainHeight(x, z), z,
          yaw: side * 1.34, pitch: -0.19, vx: 0, vz: 0, vy: 0 })
      }, side)
      await page.waitForTimeout(500)
      await shot(side > 0 ? 'uphill' : 'downhill')
    }
  }
  assert.equal(roarLoads, 1)
  assert.deepEqual(errors, [])
  console.log('Tarayıcı testi geçti.', output)
} finally {
  await browser?.close()
  await server.close()
}
