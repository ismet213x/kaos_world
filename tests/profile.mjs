import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { mkdirSync, writeFileSync } from 'node:fs'
const server = await createServer({ server: { host: '127.0.0.1', port: 5213, watch: null } })
await server.listen()
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  page.on('pageerror', (e) => console.error(e))
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) console.log(m.text())
  })
  await page.goto(server.resolvedUrls.local[0])
  await page.click('#play:enabled', { timeout: 90000 })
  await page.waitForFunction(() => kaos.state.mode === 'play')
  const result = await page.evaluate(async () => {
    const { view, p, combat } = kaos,
      renderer = view.renderer,
      gl = renderer.getContext()
    const { getTerrainHeight } = await import('/src/world/terrain.js')
    const output = {
      gpu: gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),
    }
    const render = renderer.render.bind(renderer)
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    let calls = 0,
      tri = 0
    renderer.render = (scene, camera) => {
      if (scene === view.scene) {
        renderer.info.autoReset = false
        renderer.info.reset()
      }
      render(scene, camera)
      calls = renderer.info.render.calls
      tri = renderer.info.render.triangles
    }
    for (const [label, x, z, y] of [
      ['town', -13, 16, 20.42],
      ['field', 90, 118],
      ['room', -13, 16, 17.02],
      ['nightStress', -13, 16, 20.42],
    ]) {
      Object.assign(p, { x, z, y: y ?? getTerrainHeight(x, z), pitch: -0.1, yaw: 0, health: 100 })
      const stress = label === 'nightStress'
      let strike
      if (stress) {
        const { spawn } = await import('/src/ai/population.js')
        const { eyes, V } = await import('/src/combat/queries.js')
        const { arsenal } = await import('/src/combat/weapons.js')
        const { ai, fx } = combat
        kaos.state.gameTimeHours = 22.5
        await frame()
        for (let i = 0; i < 12; i++) ai.maintain()
        strike = (i) => {
          const a = spawn('walker', x + Math.cos(i) * 1.83, y, z + Math.sin(i) * 1.83, 83 + i)
          ai.live.push(a)
          const dir = new V(Math.sin(i), 0.21, Math.cos(i)).normalize()
          for (const zone of ['leftArm', 'head']) {
            for (let j = 0; j < 4 && !a.missing[zone]; j++) {
              ai.strike({ actor: a, zone, distance: 1, point: eyes(a, 1.35) }, dir, arsenal[2])
            }
          }
        }
        for (let i = 0; i < 40; i++) strike(i)
        for (let i = 0; i < 112; i++) fx.stain(new V(x + Math.cos(i) * 2, y, z + Math.sin(i) * 2))
        await new Promise((r) => setTimeout(r, 2100))
      }
      let prev = await frame(),
        ms = [],
        cs = [],
        ts = []
      const start = renderer.info.programs.length
      for (let i = 0; i < 168; i++) {
        p.health = 100
        if (stress && i % 30 === 0) strike(120 + i)
        for (let n = 0; n < 4; n++)
          document.dispatchEvent(new MouseEvent('mousemove', { movementX: 31, movementY: 0 }))
        const now = await frame()
        if (i >= 24) {
          ms.push(now - prev)
          cs.push(calls)
          ts.push(tri)
        }
        prev = now
      }
      ms.sort((a, b) => a - b)
      const avg = (v) => +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2)
      output[label] = {
        frames: ms.length,
        mean: avg(ms),
        p95: +ms[Math.ceil(ms.length * 0.95) - 1].toFixed(2),
        p99: +ms[Math.ceil(ms.length * 0.99) - 1].toFixed(2),
        max: +ms.at(-1).toFixed(2),
        calls: avg(cs),
        maxCalls: Math.max(...cs),
        triangles: avg(ts),
        maxTriangles: Math.max(...ts),
        newPrograms: renderer.info.programs.length - start,
        yaw: p.yaw,
        actors: combat.ai.live.length,
        bodies: combat.ai.corpses.length,
        pieces: combat.fx.pieces.length,
        marks: combat.fx.marks.length,
      }
    }
    return output
  })
  console.log(result)
  mkdirSync('.test-output', { recursive: true })
  writeFileSync(
    '.test-output/profile-' + (process.argv[2] || 'current') + '.json',
    JSON.stringify(result, null, 2),
  )
} finally {
  await browser.close()
  await server.close()
}
