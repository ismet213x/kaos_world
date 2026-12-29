import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
const server = await createServer({ server: { host: '127.0.0.1', port: 5229, watch: null } })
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
  const path = '.test-output/encounters/'
  mkdirSync(path, { recursive: true })
  const shot = async (n) => {
    await page.waitForTimeout(325)
    await page.screenshot({ path: path + n + '.jpg', quality: 92 })
  }
  await page.goto(server.resolvedUrls.local[0])
  await page.click('#play:enabled', { timeout: 90000 })
  await page.waitForFunction(() => kaos.state.mode === 'play')
  await page.evaluate(async () => {
    const { state, combat: c, encounters: e, p } = kaos
    const { lairs } = await import('/src/core/config.js')
    const { arsenal } = await import('/src/combat/weapons.js')
    const { V, eyes } = await import('/src/combat/queries.js')
    const check = (v, m) => {
      if (!v) throw Error(m)
    }
    const tick = (sec) => {
      for (let i = 0; i < Math.round(sec * 120); i++) e.tick(1 / 120)
    }
    window.enter = (id) => {
      c.cancel()
      state.mode = 'pause'
      const s = lairs[id]
      c.ai.reset()
      e.reset()
      Object.assign(p, { x: s.x, y: s.h, z: s.z + 34, yaw: 0, pitch: 0, health: 100, ground: true })
      tick(0.2)
      check(!e.active, 'outside arena')
      p.z = s.z + 18
      tick(0.1)
      check(!e.active && !c.ai.live.length, 'outside outer ring')
      p.z = s.z + 17.83
      tick(0.1)
      const b = e.active
      check(b.guards.length === (id ? 11 : 9) && b.actor.root.visible && b.phase === 'rise', 'joint entry')
      check(b.health === (id ? 1520 : 1000), 'boss health')
      c.ai.spawnTimer = 10
      for (let i = 0; i < 60; i++) c.ai.tick(1 / 120)
      check(
        b.guards.every((a) => Math.abs(a.y - s.h) < 0.09),
        'guard floor',
      )
      p.z = s.z + 9
      tick(id ? 2.35 : 2)
      check(b.phase === 'hunt' && b.guards.every((a) => !a.dead), 'hunt alongside guards')
      for (const a of b.guards)
        c.ai.strike({ actor: a, point: eyes(a, 1), distance: 3, zone: 'torso' }, new V(0, 0, -1), {
          ...arsenal[0],
          damage: 780,
        })
      tick(0.1)
      check(b.phase === 'hunt' && b.actor.root.visible, 'rise ' + b.phase)
      c.ai.spawnTimer = 10
      const shoot = (damage) => {
        const dir = b.actor.root.getObjectByName('Chest').getWorldPosition(new V()).sub(eyes(p)).normalize()
        const h = c.ai.closest(eyes(p), dir, 40, false, 0, null, true)
        check(h?.actor === b, 'hitbox ' + s.id)
        c.confirmHit(h, { ...arsenal[0], damage }, dir)
      }
      shoot(10)
      check(b.health < s.hp, 'damage')
      window.win = () => {
        check(
          b.markers.every((m) => !m.visible),
          'stale markers',
        )
        tick(1.54)
        check(p.health < 100, 'first attack ' + b.phase)
        tick(2.8)
        if (!id)
          check(
            c.ai.acid.shots.length === 3 && c.ai.acid.shots.every((s) => Number.isFinite(s.v.y)),
            'volley',
          )
        else check(b.phase === 'wave', 'wave ' + b.phase)
        shoot(4000)
        check(b.phase === 'fall' && b.dead, 'death')
        tick(1.73)
        check(b.dead && b.actor.root.visible, 'collapse')
        tick(1.59)
        check(!e.active && e.cleared.has(s.id), 'clear')
      }
      window.dodge = () => {
        tick(0.38)
        p.x += 5
        tick(1.47)
        check(p.health === 100, 'avoidable telegraph')
        p.z = s.z + 56
        tick(0.05)
        check(!e.active && !b.group.visible, 'leave zone')
      }
      window.lose = () => {
        const start = c.ai.time
        for (let i = 0; i < 120 * 35 && p.health > 0; i++) c.ai.tick(1 / 120)
        check(p.health <= 0, 'boss damage over time')
        state.mode = 'play'
        return c.ai.time - start
      }
    }
    Object.assign(state, { quality: 'low', gore: false, sensitivity: 1.27, volume: 0.25 })
  })
  for (const id of [0, 1]) {
    await page.evaluate((id) => window.enter(id), id)
    await shot('boss' + id)
    await page.evaluate(() => window.win())
    console.log('Galibiyet', id)
  }
  const survival = []
  for (const id of [0, 1]) {
    await page.evaluate((id) => {
      window.enter(id)
      window.dodge()
    }, id)
    survival.push(
      await page.evaluate((id) => {
        if (id) kaos.state.quality = 'ultraLow'
        window.enter(id)
        return window.lose()
      }, id),
    )
    await page.waitForFunction(() => kaos.state.mode === 'cinematic')
    for (const t of [1.64, 3.42, 4.47, 5.55, 9.82, 11.13, 12.95]) {
      await page.waitForFunction((t) => kaos.rescue.time >= t, t, { timeout: 90000 })
      if (t === 11.13)
        assert.equal(await page.evaluate(() => kaos.view.renderer.info.render.calls > 20), true)
      if (t < 12.95 && id === 0) await shot('sequence' + t)
    }
    await page.waitForFunction(() => kaos.state.mode === 'play' && kaos.p.health === 100)
    assert.deepEqual(
      await page.evaluate(() => [
        kaos.state.quality,
        kaos.state.gore,
        kaos.state.sensitivity,
        kaos.state.volume,
        kaos.encounters.active,
      ]),
      [id ? 'ultraLow' : 'low', false, 1.27, 0.25, null],
    )
    console.log('Yeniden doğuş', id)
  }
  console.log('Sabit hedefte hayatta kalma süresi', survival)
  assert.ok(survival[1] < survival[0])
  await page.evaluate(() => {
    kaos.p.health = 0
  })
  await page.click('#again')
  await page.waitForFunction(() => kaos.state.mode === 'play')
  assert.equal(await page.evaluate(() => kaos.state.quality), 'ultraLow')
  assert.deepEqual(errors, [])
  console.log('Boss testleri geçti')
} finally {
  await browser.close()
  await server.close()
}
