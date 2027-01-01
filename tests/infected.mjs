import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
const server = await createServer({ server: { host: '127.0.0.1', port: 5216, watch: null } })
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
  const path = '.test-output/infected/'
  mkdirSync(path, { recursive: true })
  const shot = async (n) => {
    await page.waitForTimeout(325)
    await page.screenshot({ path: path + n + '.jpg', quality: 92 })
  }
  await page.goto(server.resolvedUrls.local[0])
  await page.click('#play:enabled', { timeout: 90000 })
  await page.waitForFunction(() => kaos.state.mode === 'play')
  for (const [quality, far, size] of [
    ['ultraLow', 60, 512],
    ['low', 105, 1024],
    ['high', 200, 3072],
    ['medium', 145, 2048],
  ]) {
    await page.evaluate((value) => {
      const select = document.getElementById('quality')
      select.value = value
      select.dispatchEvent(new Event('change'))
    }, quality)
    await page.waitForFunction(
      ([far, size]) =>
        kaos.view.camera.far === far && kaos.view.scene.userData.sun.shadow.map?.width === size,
      [far, size],
    )
  }
  await page.evaluate(async () => {
    const { p, combat: c, state, world } = kaos
    const { spawn } = await import('/src/ai/population.js')
    const { hit, knockOff } = await import('/src/ai/damage.js')
    const { punches } = await import('/src/combat/fists.js')
    const { pose } = await import('/src/ai/rig.js')
    const { V } = await import('/src/combat/queries.js')
    const { surface } = await import('/src/ai/surfaces.js')
    const { sculpt } = await import('/src/ai/sculpt.js')
    const { weapons, meshes } = await import('/src/core/assets.js')
    const { firearmMounts } = await import('/src/combat/weaponScans.js')
    const { Box3 } = await import('/tests/skinCheck.js')
    for (const [id, name] of [
      ['pistol', 'cylinder'],
      ['shotgun', 'pump'],
    ]) {
      const part = weapons[id]?.getObjectByName(name)
      if (!(part?.geometry.attributes.position.count > 300) || !part.material.map)
        throw Error(id + ' hareketli parça')
      const box = new Box3().setFromObject(weapons[id], true)
      if (Math.abs(box.min.z - firearmMounts[id].muzzle) > 0.012) throw Error(id + ' namlu')
    }
    for (const [id, tip] of [
      ['mace', 0.666],
      ['machete', 0.561],
    ]) {
      const box = new Box3().setFromObject(weapons[id], true)
      if (Math.abs(box.max.y - tip) > 0.015 || box.min.y > -0.06 || !weapons[id].children[0].material.map)
        throw Error(id + ' sap')
    }
    if (!meshes.wreck?.[0].material.map) throw Error('Araç yüklenmedi')
    const ai = c.ai
    ai.spawnTimer = 99999
    ai.live = []
    ai.corpses = []
    state.mode = 'pause'
    document.querySelectorAll('body > :not(canvas)').forEach((el) => (el.style.display = 'none'))
    Object.assign(p, { x: 0, y: 10, z: 20, yaw: 0, pitch: -0.31, eye: 1.57 })
    const render = c.model.render.bind(c.model)
    c.model.render = () => {}
    window.arrange = (mode) => {
      ai.live = []
      ai.corpses = []
      state.gameTimeHours = mode === 'night' ? 22.5 : 16.5
      state.night = +(mode === 'night')
      c.fx.clear()
      ai.acid.pools = []
      ai.acid.shots = []
      const face = mode === 'face',
        swell = mode === 'swell',
        fall = mode === 'fallen',
        acid = mode === 'acid'
      p.pitch = fall ? -0.87 : face || swell ? -0.075 : acid ? -0.24 : -0.325
      p.eye = fall ? 2.81 : face ? 1.59 : swell ? 1.45 : 1.57
      c.attack = null
      c.model.block = 0
      if (['guard', 'jab', 'hook', 'idle'].includes(mode)) {
        c.model.render = render
        c.slot = 4
        c.model.raise = 0
        p.pitch = -0.055
        c.model.block = +(mode === 'guard')
        if (mode === 'jab' || mode === 'hook')
          c.attack = {
            punch: true,
            combo: mode === 'jab' ? 0 : 3,
            weapon: punches[mode === 'jab' ? 0 : 3],
            arc: 0.8,
            drive: 1,
            coil: 0,
            retract: 0,
          }
        return
      }
      if (typeof mode === 'number') {
        c.model.render = render
        c.slot = mode
        c.model.raise = 0
        return
      }
      if (acid) {
        ai.acid.launch(new V(-0.83, 11.47, 18.54), p)
        ai.acid.splash(new V(0.5, 10, 17.6))
        for (let i = 0; i < 4; i++) {
          ai.acid.tick(0.01, p, () => {})
          c.fx.tick(0.01)
        }
        return
      }
      const types = face
        ? ['walker']
        : swell
          ? ['spitter']
          : ['walker', 'runner', 'spitter', 'walker', 'reaper', 'blood']
      types.forEach((type, i) => {
        const a = spawn(
          type,
          (i - (types.length - 1) / 2) * 1.21,
          10,
          face ? 19.38 : swell ? 18.87 : 16.72,
          i === 5 ? 998 : 4502 + i * 91,
          i === 3,
        )
        a.yaw = mode === 'profile' ? 0.92 : 0
        if (mode === 'profile') a.aggro = 3
        if (mode === 'stagger') {
          hit(a, 'torso', new V(a.x, a.y + 1, a.z), new V(0.25, 0, -0.95), punches[3], c.fx, 0, 1)
          for (let j = 0; j < 9; j++) {
            a.time += 1 / 60
            pose(a, 1 / 60, 0, p, world.space)
          }
        }
        if (mode === 'chase') {
          a.aggro = 4
          const d = type === 'blood' ? 9.55 : type === 'runner' ? 4.73 : type === 'walker' ? 1.21 : 1.35
          a.z -= d * 0.5
          for (let j = 0; j < 30; j++) {
            a.time += 1 / 60
            a.z += d / 60
            pose(a, 1 / 60, 0, p, world.space)
          }
        }
        if (mode === 'crawl') {
          a.crawler = true
          a.missing.leftLeg = true
          if (i % 2) a.missing.leftArm = true
          p.pitch = -0.54
        }
        if (mode === 'bellow' && type === 'blood') {
          a.aggro = 4
          a.roar = 0.97
        }
        if (swell) a.action = { name: 'spit', wind: 0.85, count: 0, time: 0.755 }
        if (fall) {
          a.dead = true
          a.age = 1.94
          a.looted = true
          if (a.rig.sac) a.rig.sac.visible = false
        }
        if (mode === 'attack') {
          a.action = {
            name: ['smash', 'double', 'spray', 'swipe', 'double', 'swipe'][i],
            arm: 'leftArm',
            wind: 0.45,
            time: 0.33,
            count: 0,
          }
        }
        if (mode !== 'stagger' && mode !== 'chase') pose(a, 0, state.night, p, world.space)
        if (mode === 'pieces') {
          const dir = new V(0, 0, -1)
          const mark = a.rig.bones.head.localToWorld(new V(0, 0.1, 0))
          ai.live.push(a)
          const h = ai.closest(mark.clone().add(new V(0, 0, 0.85)), dir, 1.1, false, 0, null, true)
          if (!h || h.zone !== 'head') throw Error(a.rig.model + ' aim: ' + h?.zone)
          const parts =
            a.rig.model === 'human'
              ? ['head', 'leftArm', 'rightLeg', 'rightArm', 'leftLeg']
              : ['head', 'leftArm', 'rightLeg']
          let headMap, limbMap
          for (const zone of parts) {
            knockOff(a, zone, dir, c.fx, false, i % 2 === 1)
            const piece = c.fx.pieces.at(-1)
            const meshes = piece.node.children.filter((o) => o.isMesh)
            if (a.rig.model === 'human') {
              const m = meshes.find((o) => o.material.map)
              if (zone === 'head') headMap = m.material.map
              else {
                limbMap ??= m.material.map
                if (headMap === m.material.map || limbMap !== m.material.map)
                  throw Error('Uzuv dokusu ' + zone)
                const box = new Box3().setFromBufferAttribute(m.geometry.attributes.position)
                const size = box.getSize(new V()).length()
                if (!(size > 0.21 && size < 1.32)) throw Error(zone + ' boyut ' + size)
              }
            }
            if (!meshes.length || !meshes.some((o) => o.material.map)) throw Error(a.rig.model + '/' + zone)
            piece.root.position.z += 1.2
            if (zone === 'head') piece.root.position.y = 11.25
            if (zone === 'leftArm') piece.root.position.x += 0.12
          }
          return
        }
        if (fall) ai.corpses.push(a)
        else ai.live.push(a)
      })
    }
    for (const kind of ['face', 'shirt', 'bile', 'skin', 'denim', 'pool', 'acid', 'hand']) {
      const m = surface(kind)
      if (m !== surface(kind) || !m.map.isCanvasTexture || !m.bumpMap || !m.roughnessMap) throw Error(kind)
    }
    for (const key in sculpt)
      if (!sculpt[key].attributes.position.array.every(Number.isFinite)) throw Error(key)
  })
  const reports = {}
  for (const mode of [
    'line',
    'bellow',
    'face',
    'swell',
    'attack',
    'profile',
    'stagger',
    'chase',
    'night',
    'crawl',
    'fallen',
    'acid',
    'pieces',
    'idle',
    'guard',
    'jab',
    'hook',
    4,
    3,
    0,
    1,
    2,
  ]) {
    await page.evaluate((v) => window.arrange(v), mode)
    await shot(mode)
    if (['line', 'bellow', 'profile', 'chase', 'attack', 'fallen', 'crawl', 'stagger'].includes(mode)) {
      reports[mode] = await page.evaluate(async () =>
        (await import('/tests/skinCheck.js')).inspectSkins(kaos.combat.ai.skins),
      )
    }
    if (mode === 'line') {
      const checks = reports.line
      assert.equal(checks.length, 6)
      assert.equal(new Set(checks.map((v) => v.model)).size, 4)
      assert.equal(checks.filter((c) => c.model === 'human').length, 3)
      for (const c of checks) {
        const heavy = c.model === 'blood'
        assert.ok(
          c.longest < 0.42 &&
            Math.abs(c.low) < 0.04 &&
            (heavy ? c.hi > 2.12 && c.hi < 2.76 : c.hi > 1.56 && c.hi < 1.96),
          JSON.stringify(c),
        )
        assert.equal(c.mixer, ['spitter', 'reaper'].includes(c.model))
      }
    }
  }
  ;(await import('node:fs')).writeFileSync(path + 'edges.json', JSON.stringify(reports))
  for (const [pose, figures] of Object.entries(reports)) {
    for (const { model, edges } of figures) {
      for (const [material, mm] of edges) assert.ok(mm < 140, `${pose} / ${model} / ${material} — ${mm} mm`)
    }
  }
  await page.evaluate(async () => {
    const { p, world, combat } = kaos
    const { getTerrainHeight } = await import('/src/world/terrain.js')
    const b = world.hangBars.find(
      (v) =>
        v.board &&
        v.nz === -1 &&
        Math.abs(v.rise) > 0.09 &&
        v.y - getTerrainHeight(v.x, v.z) < 2 &&
        Math.abs(v.x) < 50,
    )
    const x = b.x,
      z = b.z + b.nz * 0.64
    Object.assign(p, { x, y: getTerrainHeight(x, z), z, yaw: Math.atan2(b.nx, b.nz), pitch: 0, ground: true })
    combat.ai.live = []
    for (let i = 0; i < 79; i++)
      p.tick(1 / 120, { down: () => false, take: (key) => key === 'Space' && (i === 0 || i === 26) })
    if (p.ladder || !p.hang?.bar.board) throw Error('Tahtaya tutunulamadı')
  })
  await shot('board')
  console.log('captured', path, errors.slice(0, 4))
  assert.equal(errors.length, 0)
} finally {
  await browser.close()
  await server.close()
}
