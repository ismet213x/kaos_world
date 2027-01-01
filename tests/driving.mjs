import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { isolatePointer } from './lockedMouse.mjs'
const server = await createServer({ server: { host: '127.0.0.1', port: 5292, watch: null } })
await server.listen()
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 864, height: 510 } })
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
  await isolatePointer(page)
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
  mkdirSync('.test-output', { recursive: true })
  const shot = async (name) => {
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
    )
    await page.screenshot({ path: '.test-output/drive-' + name + '.jpg', quality: 89 })
  }
  await page.evaluate(() => {
    const { driving: d, p, input, state, combat } = kaos
    state.mode = 'pause'
    window.go = (n, keys = []) => {
      input.held = new Set(keys)
      for (let i = 0; i < n; i++) d.tick(1 / 120)
    }
    window.use = () => {
      input.pressed.add('KeyE')
      go(1)
    }
    window.place = (i, x, z, yaw, pitch = -0.17, up = 0) => {
      const c = d.cars[i],
        s = i ? -1 : 1
      Object.assign(p, {
        x: c.x + x * s,
        y: c.y + up,
        z: c.z + z * s,
        yaw: yaw + c.yaw,
        pitch,
        ground: true,
        onTerrain: true,
      })
      go(1)
    }
    place(0, -9, -13, -2.56, -0.15, 3)
    combat.ai.reset()
  })
  await shot('site')
  await page.evaluate(() => place(0, -3.8, 2.2, -0.99, -0.17))
  await shot('car')
  for (const i of [0, 1, 0]) {
    const info = await page.evaluate((i) => {
      const { driving: d } = kaos
      place(i, -1.72, 0.16, 0, 0)
      const away = d.prompt
      place(i, -1.72, 0.16, -1.27, -0.58)
      const prompt = d.prompt
      use()
      return { away, prompt, inside: !!d.active }
    }, i)
    console.log('entry', i, info)
    assert.ok(!info.away && info.inside)
    if (i === 0) {
      for (const [n, frame] of [
        [43, 'grasp'],
        [36, 'open'],
        [52, 'sit'],
        [107, 'dash'],
      ]) {
        await page.evaluate((n) => go(n), n)
        await shot(frame)
      }
    } else await page.evaluate(() => go(240))
    if (i === 1) {
      await page.evaluate(() => go(42, ['KeyD']))
      await shot('right')
      await page.evaluate(() => {
        kaos.p.pitch = -1.04
        go(44)
      })
      await shot('feet')
      await page.evaluate(() => go(59, ['KeyW', 'ShiftLeft']))
      assert.ok(
        await page.evaluate(() => kaos.driving.active.boost > 0.95 && kaos.driving.active.dive > 0.01),
      )
      await shot('gas')
      await page.evaluate(() => go(19, ['Space']))
      assert.ok(await page.evaluate(() => kaos.driving.active.brake > 0.93 && kaos.driving.active.dive < 0))
      await shot('brake')
      await page.evaluate(() => {
        kaos.p.pitch = -0.216
        go(45, ['Space'])
      })
    }
    await page.evaluate(() => go(75, ['KeyW', 'KeyD']))
    assert.ok(await page.evaluate(() => kaos.driving.active.lean > 0.003))
    await shot('corner')
    const test = await page.evaluate(() => {
      const { driving: d, p } = kaos
      const a = d.active
      go(20, ['KeyW', 'KeyD'])
      const speed = a.speed,
        steer = a.steer
      use()
      if (d.exiting) throw Error('moving exit')
      go(90, ['Space'])
      return [speed, steer, a.speed, p.inCar]
    })
    console.log('drive', test)
    assert.ok(test[0] > 3 && test[1] < 0 && !test[2] && test[3])
    await page.evaluate(() => {
      use()
      go(240)
    })
    assert.equal(await page.evaluate(() => kaos.p.inCar), false)
    await page.evaluate(() => kaos.driving.reset())
  }
  await page.evaluate(() => place(0, 0, 9, Math.PI, -0.14))
  await shot('shop')
  await page.evaluate(async () => {
    const { combat: c, driving: d, input, p } = kaos
    const { spawn } = await import('/src/ai/population.js')
    const { pose } = await import('/src/ai/motion.js')
    place(0, -1.72, 0.16, -1.27, -0.58)
    use()
    go(235)
    const car = d.active,
      ai = c.ai
    const targets = [3, 5, 7, 80].map((distance, i) => {
      const enemy = spawn('walker', car.x, car.y, car.z - distance, 321 + i)
      pose(enemy, 0, 0, p, c.space)
      ai.live.push(enemy)
      return enemy
    })
    input.pressed.add('KeyH')
    go(2)
    if (!d.hunt.remaining || targets[0].aggro <= 0 || targets[3].aggro > 0) throw Error('horn radius')
    window.testHunt = () => {
      const initial = c.inventory.count('metal')
      car.speed = 18
      go(48)
      if (d.hunt.remaining || d.hunt.score !== 3 || c.inventory.count('metal') !== initial + 3)
        throw Error('hunt reward')
      go(102, ['Space'])
      input.pressed.add('KeyH')
      go(1)
      if (d.hunt.remaining || c.inventory.count('metal') !== initial + 3) throw Error('repeat reward')
      d.reset()
      ai.reset()
    }
  })
  await shot('hunt')
  await page.evaluate(() => testHunt())
  console.log('horn, hunt, reward and cooldown ok')
  console.log(
    'shop',
    await page.evaluate(() => {
      const { combat: c, driving: d, p } = kaos
      for (const i of [0, 1]) {
        place(i, 3.9, 8.72, Math.PI, -0.51)
        c.inventory.add({ id: 'metal', quantity: 2 })
        const n = c.inventory.count('bandage')
        use()
        if (c.inventory.count('bandage') !== n + 1) throw Error('checkout ' + d.prompt)
        for (const [x, id] of [
          [-3.9, 'water'],
          [3.7, 'food'],
        ]) {
          place(i, x, 13.5, Math.PI, -0.35)
          c.inventory.add({ id: 'metal', quantity: 2 })
          const before = c.inventory.count(id)
          use()
          if (c.inventory.count(id) !== before + 1) throw Error(id + ' ' + d.prompt)
        }
      }
      return 'ok'
    }),
  )
  console.log(
    'collisions',
    await page.evaluate(async () => {
      const { combat: c, driving: d, p } = kaos
      const { spawn } = await import('/src/ai/population.js')
      const { collide } = await import('/src/driving/physics.js')
      const { pose } = await import('/src/ai/motion.js')
      place(0, -1.72, 0.16, -1.27, -0.58)
      use()
      go(235)
      const car = d.active,
        ai = c.ai,
        results = []
      for (const [speed, type, offset] of [
        [2, 'walker', 0],
        [6, 'walker', 0.45],
        [8, 'runner', -0.39],
        [16, 'blood', 0],
      ]) {
        const a = spawn(type, car.x + offset, car.y, car.z - 2.42, 213)
        ai.live.push(a)
        pose(a, 0, 0, p, c.space)
        car.speed = speed
        const hit = collide(car, ai),
          hp = a.health
        collide(car, ai)
        if (!hit || a.health !== hp || !car.bump || a.dead !== speed >= 12) throw Error('impact ' + hp)
        const height = () => a.rig.bones.pelvis.position.y
        let min = height()
        if (!a.dead) {
          for (let i = 0; i < 260; i++) {
            ai.update(a, 1 / 120, false)
            min = Math.min(min, height())
          }
          if ((speed > 4 && min > 0.32) || height() < 0.62 || a.carFall)
            throw Error('recovery ' + [min, height(), a.carFall])
          ai.live.splice(ai.live.indexOf(a), 1)
        }
        results.push([speed, hp, min, height()])
      }
      d.reset()
      return results
    }),
  )
  console.log(
    'pump and reverse',
    await page.evaluate(() => {
      const { driving: d } = kaos
      place(0, -1.72, 0.16, -1.27, -0.58)
      use()
      go(240)
      const car = d.active
      car.x -= 6
      car.z -= 8
      car.yaw = Math.PI
      go(220, ['KeyW'])
      const stop = car.z
      if (car.speed !== 0 || stop > -190 || stop < -191) throw Error('pump ' + [stop, car.speed])
      go(120, ['KeyS'])
      if (car.speed >= -1 || car.z >= stop) throw Error('reverse')
      d.reset()
      return 'ok'
    }),
  )
  console.log(
    'tracks',
    await page.evaluate(() => {
      const { driving: d } = kaos
      place(1, -1.72, 0.16, -1.27, -0.58)
      use()
      go(237)
      go(485, ['KeyW'])
      const n = d.tracks.mesh.count
      if (!n) throw Error('no tracks at ' + [d.active.x, d.active.z, d.active.speed])
      go(225, ['Space'])
      use()
      go(241)
      const { p } = kaos
      p.x += 3.1
      p.y += 1.3
      p.pitch = -0.44
      p.yaw = 0.49
      return n
    }),
  )
  await shot('tracks')
  await page.evaluate(() => {
    kaos.driving.reset()
    place(1, -1.72, 0.16, -1.27, -0.58)
    kaos.state.mode = 'play'
  })
  await page.waitForFunction(() => kaos.driving.prompt.includes('bin'))
  await page.keyboard.press('e')
  await page.waitForFunction(() => kaos.p.inCar && kaos.driving.time === 1.92)
  await page.keyboard.down('w')
  await page.waitForFunction(() => kaos.driving.active.speed > 6)
  await page.keyboard.up('w')
  await page.keyboard.down('Space')
  await page.waitForFunction(() => !kaos.driving.active.speed)
  await page.keyboard.up('Space')
  await page.keyboard.press('e')
  await page.waitForFunction(() => !kaos.p.inCar)
  console.log('live controls ok')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await server.close()
}
