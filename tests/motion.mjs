import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
const server = await createServer({ server: { host: '127.0.0.1', port: 5254, watch: null } })
await server.listen()
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 768, height: 480 } })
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
  const path = '.test-output/motion/'
  mkdirSync(path, { recursive: true })
  const shot = async (n) => {
    await page.waitForTimeout(120)
    await page.screenshot({ path: path + n + '.jpg', quality: 92 })
  }
  await page.goto(server.resolvedUrls.local[0])
  await page.click('#play:enabled', { timeout: 90000 })
  await page.waitForFunction(() => kaos.state.mode === 'play')
  const result = await page.evaluate(async () => {
    const { combat: c, p, state, world } = kaos
    Object.defineProperty(state, 'mode', { get: () => 'pause', set: () => {}, configurable: true })
    c.ai.reset()
    c.ai.maintain = () => {}
    c.cancel()
    const { item } = await import('/src/inventory/index.js')
    const { beginPunch, punchTick } = await import('/src/combat/fists.js')
    const d = world.space.doors.find((o) => o.x === -13 && o.z === 21.88)
    if (!d) throw Error('Kapı bulunamadı')
    window.leaf = d
    d.open = false
    world.pose(d, 0)
    Object.assign(p, {
      x: d.x,
      y: d.y,
      z: d.z - 0.36,
      yaw: 0,
      pitch: 0,
      ground: true,
      vx: 0,
      vy: 0,
      vz: 0,
      sprint: false,
      walk: 0,
    })
    c.model.reset()
    c.model.raise = 0
    p.prompt = ''
    p.interact(true, false)
    if (d.open || p.prompt.includes('Kapı')) throw Error('Arkadaki kapıya erişildi')
    p.yaw = Math.PI
    p.interact(false, false)
    if (!p.prompt.includes('Kapıyı Aç')) throw Error('Öndeki kapı algılanmadı')
    window.poseFrame = (id, beat, phase) => {
      c.cancel()
      c.inventory.hotbar[0] = id === 'fists' ? null : item(id)
      c.selected = c.requested = 0
      c.syncWeapon()
      c.cool = c.zoom = c.recoil = c.equip = c.reload = c.flash = c.model.raise = c.model.run = 0
      c.combo = beat
      c.lastPunch = c.lastSlash = c.time
      p.stamina = 100
      if (id === 'fists') {
        beginPunch(c)
        const a = c.attack
        for (let j = 0; j < Math.round(phase * 120); j++) punchTick(c, 1 / 120)
      } else if (c.shotgun) {
        if (beat === 0) c.reload = 0.56 * (1 - phase)
        if (beat === 1) {
          c.cool = 0.92 - phase
          c.pumpReady = c.time + c.cool
          c.recoil = 1.45 * Math.exp(-9 * phase)
          c.flash = phase < 0.061 ? 0.05 : 0
        }
      } else if (id === 'pistol') c.reload = 1.46 * (1 - phase)
      else {
        c.startAttack(c.weapon())
        c.attack.t = phase * c.attack.duration
      }
    }
    return d.open
  })
  assert.equal(result, false)
  await shot('door')
  await page.evaluate(() => {
    const { p, world } = kaos
    p.interact(true, false)
    for (let j = 0; j < 51; j++) {
      world.updateDoors(1 / 120, p)
      if (j === 20 && world.space.nearby(p.x, p.z, 3, [], true).includes(leaf.body))
        throw Error('Kapı oyuncuyu engelledi')
    }
    if (!leaf.open || leaf.t !== 1) throw Error('Kapı sıkıştı')
    p.reachTime = 0.16
    p.z = leaf.z - 1.7
  })
  await shot('open')
  for (const [name, yaw] of [
    ['living', 0.91],
    ['kitchen', -0.7],
    ['hall', 0.09],
  ]) {
    await page.evaluate(
      (yaw) => Object.assign(kaos.p, { z: leaf.z - 3.45, pitch: -0.29, yaw, reachTime: 0 }),
      yaw,
    )
    await shot(name)
  }
  for (const [name, yaw] of [
    ['home', 0.88],
    ['sink', -0.63],
  ]) {
    await page.evaluate((yaw) => {
      const d = kaos.world.space.doors.find((o) => o.x === -13 && Math.abs(o.z - (-48 + 5.88)) < 0.01)
      Object.assign(kaos.p, { x: d.x, y: d.y, z: d.z - 3.45, pitch: -0.26, yaw })
    }, yaw)
    await shot(name)
  }
  await page.evaluate(() => Object.assign(kaos.p, { x: -2, y: 10, z: 13, pitch: 0, yaw: 0 }))
  for (const [id, phases] of Object.entries({
    fists: [0.135, 0.175, 0.262],
    machete: [0.38, 0.42, 0.47],
    pick: [0.38, 0.42, 0.47],
    mace: [0.38, 0.42, 0.47],
    pistol: [0.4],
    shotgun: [0.53, 0.38],
  })) {
    for (let i = 0; i < phases.length; i++) {
      await page.evaluate((args) => poseFrame(...args), [id, i, phases[i]])
      await shot(id + i)
    }
  }
  await page.evaluate(() => poseFrame('shotgun', 1, 0.033))
  await shot('flash')
  for (const [label, equip] of [
    ['holster', 0.32],
    ['equip', 0.158],
  ]) {
    await page.evaluate((value) => {
      const c = kaos.combat
      c.cool = c.recoil = c.flash = c.pumpReady = 0
      c.model.raise = 0
      c.equip = value
    }, equip)
    await shot(label)
  }
  assert.deepEqual(errors, [])
  console.log('Kapı, oda ve hareket kareleri denetlendi')
} finally {
  await browser.close()
  await server.close()
}
