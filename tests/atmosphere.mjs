import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
const server = await createServer({ server: { host: '127.0.0.1', port: 5214, watch: null } })
await server.listen()
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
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
  const path = '.test-output/atmosphere/'
  mkdirSync(path, { recursive: true })
  const shot = async (n) => {
    await page.waitForTimeout(325)
    await page.screenshot({ path: path + n + '.jpg', quality: 92 })
  }
  await page.goto(server.resolvedUrls.local[0])
  await page.click('#play:enabled', { timeout: 90000 })
  await page.waitForFunction(() => kaos.state.mode === 'play')
  await page.evaluate(() => {
    kaos.combat.ai.spawnTimer = 9999
  })
  await shot('start')
  for (const [key, h, yaw] of [
    ['dawn', 6.25, -1.155],
    ['sunset', 18.75, 1.18],
    ['night', 22.5, 1.05],
  ]) {
    await page.evaluate(
      ([h, yaw]) => {
        Object.assign(kaos.state, { gameTimeHours: h })
        Object.assign(kaos.p, { x: -12, y: 20.42, z: 16, pitch: 0.079, yaw })
      },
      [h, yaw],
    )
    await shot(key)
  }
  for (const kind of ['living', 'bedroom', 'market', 'workshop', 'police', 'kitchen']) {
    await page.evaluate((kind) => {
      const { p, world, state } = kaos
      state.gameTimeHours = 15
      const home = world.buildings.find((b) =>
        kind === 'workshop'
          ? b.industrial
          : kind === 'living' || kind === 'kitchen'
            ? b.floors === 1
            : b.x === -13 && b.z === 16,
      )
      const upper = kind === 'bedroom'
      Object.assign(p, {
        x: home.x + (kind === 'bedroom' ? -1.73 : kind === 'living' ? -0.85 : kind === 'kitchen' ? 0.32 : 0),
        z: home.z + (kind === 'bedroom' ? 1.71 : kind === 'living' ? 3.8 : kind === 'kitchen' ? 1 : 4.15),
        y: home.y + (upper ? 6.8 : 0),
        pitch: -0.21,
        yaw:
          kind === 'bedroom'
            ? 2.42
            : kind === 'living'
              ? 1.01
              : kind === 'kitchen'
                ? -0.51
                : kind === 'workshop'
                  ? 0.2
                  : 0,
      })
      if (kind === 'police') Object.assign(p, { x: 20.5, y: 19.21, z: -171.9 })
    }, kind)
    await shot(kind)
  }
  await page.evaluate(() => {
    const { p } = kaos
    Object.assign(p, { x: -5.5, y: 10, z: 16, yaw: Math.PI * 0.5, pitch: 0.38, ground: true })
  })
  await page.keyboard.press('Space')
  await page.waitForFunction(() => kaos.p.jumped && kaos.p.prompt.includes('Tutun'))
  await page.keyboard.press('Space')
  await page.waitForFunction(() => kaos.p.hang?.time > 0.32)
  await shot('grip')
  await page.keyboard.press('t')
  await page.keyboard.press('h')
  await page.keyboard.press('r')
  await page.mouse.click(312, 266)
  await page.waitForTimeout(125)
  assert.ok(
    await page.evaluate(() => kaos.p.light && !kaos.p.wrap && !kaos.combat.reload && !kaos.combat.attack),
  )
  await page.keyboard.press('t')
  await page.keyboard.press('Space')
  await page.waitForFunction(() => kaos.p.hang?.bar.y > 14 && kaos.p.hang.time > 0.46)
  await shot('upper')
  await page.keyboard.press('Tab')
  await page.waitForFunction(() => kaos.state.mode === 'inventory')
  assert.ok(await page.evaluate(() => !kaos.p.hang && !document.pointerLockElement))
  await page.keyboard.press('i')
  await page.waitForFunction(() => kaos.state.mode === 'play')
  await page.evaluate(() => document.exitPointerLock())
  await page.waitForSelector('#pause:visible')
  await shot('pause')
  await page.locator('#presets button').nth(2).click()
  await page.click('#continue')
  await page.waitForFunction(() => kaos.state.mode === 'play' && !kaos.state.transition)
  assert.ok(await page.evaluate(() => Math.abs(kaos.state.gameTimeHours - 18.75) < 0.25))
  await page.evaluate(async () => {
    const { item } = await import('/src/inventory/index.js')
    const { p, combat: c } = kaos
    c.lootWorld.receive([item('pistol'), item('ammo', 100)], {})
    const index = c.inventory.hotbar.findIndex((v) => v?.id === 'pistol')
    c.inventory.hotbar[index].ammo = 2
    c.switchTo(index)
    Object.assign(p, { x: -5.5, y: 10, z: 16, yaw: Math.PI * 0.5, pitch: 0.32, ground: true, vy: 0 })
  })
  await page.waitForFunction(() => kaos.combat.slot === 3 && !kaos.combat.equip)
  await page.keyboard.press('r')
  await page.waitForFunction(() => kaos.combat.reload > 0)
  await page.keyboard.press('Space')
  await page.waitForFunction(() => kaos.p.jumped && kaos.p.prompt.includes('Tutun'))
  await page.keyboard.press('Space')
  await page.waitForFunction(() => kaos.p.hang?.time > 0.32)
  assert.ok(
    await page.evaluate(() => !kaos.combat.reload && !kaos.combat.model.models.some((m) => m.group.visible)),
  )
  await page.keyboard.press('m')
  await page.waitForFunction(() => kaos.state.mode === 'map')
  const frozen = await page.evaluate(() => kaos.state.gameTimeHours)
  await page.waitForTimeout(300)
  assert.equal(await page.evaluate(() => kaos.state.gameTimeHours), frozen)
  await page.keyboard.press('m')
  await page.waitForFunction(() => kaos.state.mode === 'play' && kaos.p.ground)
  assert.ok(
    await page.evaluate(
      () => document.pointerLockElement && !kaos.p.hang && kaos.combat.model.models[3].group.visible,
    ),
  )
  assert.deepEqual(errors, [])
  console.log('3B Chrome OK')
} finally {
  await browser.close()
  await server.close()
}
