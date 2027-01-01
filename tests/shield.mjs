import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { isolatePointer } from './lockedMouse.mjs'
import { mkdirSync } from 'node:fs'
mkdirSync('.test-output', { recursive: true })
const server = await createServer({ server: { host: '127.0.0.1', port: 5296, watch: null } })
await server.listen()
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 920, height: 552 } })
  await isolatePointer(page)
  const errors = []
  page.on('pageerror', (e) => {
    if (!errors.length) console.log(e.stack)
    errors.push(e.message)
  })
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) {
      if (errors.length < 3) console.log(m.text())
      errors.push(m.text())
    }
  })
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url())
  })
  const shot = async (name) => {
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
    )
    await page.screenshot({ path: '.test-output/kalkan-' + name + '.jpg', quality: 90 })
  }
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForFunction(
    () =>
      document.querySelector('#play:enabled') ||
      document.querySelector('#play').textContent.includes('BAŞLATILAMADI'),
    null,
    { timeout: 90000 },
  )
  assert.deepEqual(errors, [])
  await page.click('#play:enabled')
  await page.waitForFunction(() => kaos.state.mode === 'play')
  await page.evaluate(async () => {
    const { p, combat: c, encounters: e, state, input } = kaos
    const { V, eyes } = await import('/src/combat/queries.js')
    const b = e.shield
    state.mode = 'pause'
    c.ai.reset()
    input.clear()
    const site = b.site
    const place = (x, z) => {
      Object.assign(p, {
        x: site.x + x,
        z: site.z + z,
        y: site.h,
        ground: true,
        onTerrain: true,
        yaw: Math.atan2(x, z),
        pitch: 0,
        vx: 0,
        vz: 0,
        vy: 0,
        pushX: 0,
        pushZ: 0,
        dodgeTime: 0,
        dodgeCooldown: 0,
      })
    }
    const tick = (n) => {
      for (let i = 0; i < n; i++) b.tick(1 / 120)
    }
    const strike = (id, damage, back = false) => {
      const from = eyes(p),
        target = back ? b.actor.weak.getWorldPosition(new V()) : new V(b.x, b.y + 1.72, b.z)
      const dir = target.sub(from).normalize()
      const h = c.ai.closest(from, dir, 25)
      if (h?.actor !== b) throw Error('miss ' + id)
      c.confirmHit(h, { id, damage, ammoId: id === 'pistol' ? 'ammo' : undefined, stop: 0.043 }, dir)
      return [h.blocked, h.critical, b.health]
    }
    const ok = (value, label) => {
      if (!value) throw Error(label)
    }
    Object.assign(window, { b, c, e, p, input, place, tick, strike, ok })
    place(0, 4.65)
    tick(2)
  })
  await shot('front')
  console.log(await page.evaluate(() => [strike('pistol', 31), strike('machete', 57)]))
  await shot('block')
  await page.evaluate(() => {
    ok(b.health === 2400, 'front')
    tick(163)
  })
  await shot('raise')
  await page.evaluate(() => {
    tick(63)
  })
  await shot('wave')
  console.log(
    'slam',
    await page.evaluate(() => {
      tick(53)
      const hp = p.health
      ok(b.phase === 'recover' && hp < 100 && p.pushZ > 0, 'slam ' + [hp, b.phase])
      place(0, -4)
      return hp
    }),
  )
  await shot('back')
  console.log(
    'back',
    await page.evaluate(() => {
      const result = strike('pistol', 30, true)
      ok(b.health === 2340, 'back')
      return result
    }),
  )
  await page.evaluate(() => {
    b.reset()
    place(2, 8)
    tick(170)
  })
  await shot('aim')
  await page.evaluate(() => tick(52))
  await shot('throw')
  console.log(
    'thrown',
    await page.evaluate(() => {
      const before = p.health
      tick(134)
      ok(p.health < before, 'throw ' + [p.health, b.phase, b.chunk.position.toArray()])
      return p.health
    }),
  )
  await page.evaluate(() => {
    b.reset()
    place(0, 9)
    tick(216)
    ok(b.air, 'airborne')
    const old = p.health
    place(-6, 9)
    tick(144)
    ok(old === p.health, 'miss follows player')
    place(0, 38)
    tick(1)
    ok(e.panel.hidden && !b.active, 'hide on distance')
    b.reset()
    place(0, 4)
    tick(1)
    b.cool = 2
    b.angle = Math.PI / 2
    const normal = strike('pistol', 30)
    ok(!normal[0] && !normal[1] && b.health === 2370, 'side hit')
  })
  await page.evaluate(() => {
    b.reset()
    place(0, 4)
    tick(1)
    input.held.add('KeyD')
    input.pressed.add('KeyQ')
    for (let i = 0; i < 15; i++) p.tick(1 / 120, input)
    ok(p.dodging && p.x > b.x + 1, 'right dodge')
  })
  await shot('dodge')
  console.log(
    'dodge, vehicle and reward',
    await page.evaluate(() => {
      const hp = p.health
      c.ai.hurt(24)
      ok(hp === p.health, 'i-frame')
      b.slam()
      b.wave = 6.6
      b.waveTick(0.01)
      ok(hp === p.health && !p.pushX, 'dodged ring')
      input.clear()
      for (let i = 0; i < 30; i++) p.tick(1 / 120, input)
      c.ai.hurt(2)
      ok(p.health < hp, 'expired i-frame')
      const { driving: d } = kaos
      const car = (d.active = d.cars[0])
      Object.assign(car, { x: b.x, z: b.z + 2.9, y: b.y, yaw: 0, speed: 25 })
      p.inCar = true
      b.vehicle()
      const left = b.health
      ok(left > 2000 && left < 2400 && car.speed < 0 && b.stagger, 'ram')
      d.active = null
      p.inCar = false
      b.angle = 0
      place(0, -3)
      strike('pistol', 1600, true)
      ok(b.dead && c.rage === 50 && p.health === p.maxHealth && e.panel.hidden, 'death')
      tick(190)
      ok(!b.active && !b.actor.root.visible, 'cleanup')
      const box = e.rewards.boxes.get('shield')
      ok(box.solid && box.items.some((v) => v.id === 'key'), 'reward chest')
      Object.assign(p, { x: box.root.position.x, z: box.root.position.z + 1.65, yaw: 0, pitch: -0.59 })
      ok(e.rewards.target(p) === box, 'chest reachable')
      const count = c.inventory.count('key')
      e.rewards.interact(box, true)
      for (let i = 0; i < 235; i++) e.rewards.tick(1 / 120)
      ok(c.inventory.count('key') === count + 1, 'chest contents')
      return left
    }),
  )
  await page.evaluate(() => {
    e.reset()
    place(0, 4.1)
    kaos.state.mode = 'play'
  })
  await page.keyboard.down('a')
  await page.keyboard.press('q')
  await page.waitForFunction(() => kaos.p.dodgeCooldown > 0, null, { timeout: 5000 })
  await page.keyboard.up('a')
  await page.waitForFunction(() => kaos.p.dodgeTime === 0 && kaos.encounters.shield.active, null, {
    timeout: 5000,
  })
  await page.evaluate(() => {
    ok(p.x < b.site.x - 1.7 && !e.panel.hidden, 'live dodge and boss')
  })
  assert.deepEqual(errors, [])
  console.log('ok')
} finally {
  await browser.close()
  await server.close()
}
