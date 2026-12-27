import { release } from './parkour/hang.js'
import './ui/style.css'
import { createRenderer } from './core/renderer.js'
import { loadAssets } from './core/assets.js'
import { state, resetClock, advanceClock } from './core/state.js'
import { mix } from './core/config.js'
import { Input, lockMouse } from './core/input.js'
import { loop } from './core/loop.js'
import { weather } from './world/weather.js'
import { region } from './world/region.js'
import { Controller, streetStart } from './player/controller.js'
import { AudioEngine } from './audio/audio.js'
import { bind, el, prepare, hud } from './ui/ui.js'
import { Combat } from './combat/index.js'
import { setupCombatHUD, combatHUD } from './ui/combat.js'
import './ui/combat.css'
import './ui/inventory.css'
import { inventoryUI } from './ui/inventory.js'
import { summary } from './ui/combat.js'
prepare()
async function init() {
  const view = createRenderer(),
    { renderer, camera, scene } = view
  await Promise.all([
    document.fonts.ready,
    loadAssets((f) => el('play').style.setProperty('--progress', f * 100 + '%')),
  ])
  const world = region(scene),
    atmosphere = weather(view, world),
    p = new Controller(world.space),
    audio = new AudioEngine()
  const input = new Input(p, (next) => mode(next))
  const combat = new Combat({ player: p, world, camera, scene, input })
  const setMode = bind(p, input, combat)
  const inventory = inventoryUI(combat, play)
  function mode(next) {
    if (next === 'resume') {
      play()
      return
    }
    if (next !== 'play') {
      release(p)
      combat.cancel()
    }
    setMode(next)
    if (next === 'inventory') inventory()
    if (next === 'death') summary(combat)
  }
  setupCombatHUD()
  async function play() {
    audio.start()
    try {
      await lockMouse(renderer.domElement)
      if (document.pointerLockElement) mode('play')
    } catch (e) {
      console.warn('Fare kilidi alınamadı', e)
      mode('pause')
    }
  }
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement) mode('play')
  })
  el('play').onclick = el('continue').onclick = play
  el('again').onclick = el('restart').onclick = () => {
    resetClock()
    world.rebound(1)
    p.spawn = streetStart(world.space, p.spawn)
    eyeHeight = p.spawn.y + 1.62
    input.look.zoomScale = 1
    camera.fov = 74
    p.reset()
    snapshot()
    combat.reset()
    play()
  }
  if (import.meta.env.DEV) window.kaos = { combat, world, p, state, view, input, mode }
  let first = true,
    eyeHeight = p.y + p.eye
  const prev = {}
  function snapshot() {
    prev.x = p.x
    prev.y = p.y
    prev.z = p.z
    prev.eye = p.eye
    prev.walk = p.walk
  }
  snapshot()
  atmosphere(0, p)
  world.cull(p.x, p.z)
  combat.ai.batch.warmup()
  combat.model.scene.environment = scene.environment
  await Promise.all([
    renderer.compileAsync(scene, camera),
    combat.ai.skins.warmup(renderer, camera),
    renderer.compileAsync(combat.model.scene, combat.model.camera),
  ])
  loop(
    (dt) => {
      if (state.mode === 'play') {
        snapshot()
        if (combat.hitstop <= 0) p.tick(dt, input)
        combat.tick(dt)
        if (combat.hitstop <= 0) world.updateDoors(dt, p)
        if (p.health <= 0) mode('death')
      }
    },
    (dt, alpha) => {
      view.adapt(dt, state.mode === 'play')
      if (state.mode === 'menu' || state.mode === 'play') state.elapsed += dt
      if (state.mode === 'menu') {
        const t = state.elapsed
        camera.position.set(
          -5.4 + 0.42 * Math.sin(t * 0.138),
          23.8 + 0.18 * Math.cos(t * 0.126),
          25.7 + 0.56 * Math.cos(t * 0.157),
        )
        camera.rotation.set(-0.103, -0.024 + 0.024 * Math.sin(t * 0.13), 0, 'YXZ')
        camera.fov = 62
      } else {
        if (
          state.mode !== 'play' ||
          Math.abs(prev.x - p.x) + Math.abs(prev.y - p.y) + Math.abs(prev.z - p.z) > 2
        )
          alpha = 1
        const walk = p.ground && !p.slide ? Math.sin(mix(prev.walk, p.walk, alpha)) * 0.038 : 0
        const jump = p.jumped ? Math.sin(Math.PI * Math.min(1, p.airTime / 0.69)) : 0
        const compress = Math.sin(Math.PI * p.landing)
        const point = mix(prev.y + prev.eye, p.y + p.eye, alpha) + walk - 0.098 * compress + 0.035 * jump
        eyeHeight =
          Math.abs(point - eyeHeight) > 0.48 || !p.ground
            ? point
            : mix(eyeHeight, point, 1 - Math.exp(-dt * 20))
        camera.position.set(mix(prev.x, p.x, alpha), eyeHeight, mix(prev.z, p.z, alpha))
        const roll = Math.sin((Math.PI * p.rolling) / 0.49)
        const shake = combat.shake * 0.066
        const impact = combat.ai.shake ** 2
        const jitter = combat.ai.shake * 68
        camera.position.y += impact * 0.48 * Math.sin(jitter)
        const punch = combat.attack?.punch ? combat.attack : null
        const kick = punch ? punch.drive * (punch.combo % 2 ? 1 : -1) : 0
        const dip = combat.search ? 0.032 * Math.sin((Math.PI * combat.search) / 1.2) : 0
        // Keep impact feedback around the sight line so it cannot steer the mouse.
        camera.rotation.set(
          p.pitch + impact * 0.32 * Math.cos(jitter) -
            (p.mantle?.bar?.action ? 0.127 * Math.sin((Math.PI * p.mantle.t) / p.mantle.time) : 0) -
            roll * 0.44 +
            combat.recoil * 0.028 -
            dip +
            Math.abs(kick) * 0.009,
          p.yaw + kick * 0.009,
          kick * (punch?.combo >= 2 ? 0.044 : 0.022) +
            roll * 0.31 -
            p.slide * 0.115 +
            jump * 0.019 +
            shake * Math.sin(combat.time * 51) + impact * 0.62 * Math.sin(jitter * 0.73),
          'YXZ',
        )
        const baseFov =
          (p.leap ? 74 + 6.4 * Math.exp(-p.leap.time * 3.2) : p.sprint ? 82 : 74) +
          combat.severKick * 17 +
          (punch?.combo === 3 ? Math.abs(kick) * 2.5 : 0)
        camera.fov = mix(camera.fov, mix(baseFov, 47, combat.zoom), 1 - Math.exp(-dt * 19))
        input.look.updateZoom(camera.fov, combat.zoom > 0)
        if (state.mode === 'play') {
          hud(p, combat.prompt)
          combatHUD(combat)
        }
      }
      camera.updateProjectionMatrix()
      if (state.mode === 'play') world.rebound(dt)
      world.cull(camera.position.x, camera.position.z)
      const d = atmosphere(dt, p)
      audio.tick(d, dt)
      if (state.mode !== 'menu') combat.ai.draw()
      renderer.render(scene, camera)
      if (state.mode !== 'menu') combat.draw(state.mode === 'play' ? dt : 0, view)
      if (first) {
        first = false
        el('play').disabled = false
        el('play').querySelector('span').textContent = 'OYNA'
      }
    },
    (elapsed) => {
      if (state.mode !== 'play') return
      input.look.flush(p)
      camera.rotation.set(p.pitch, p.yaw, 0, 'YXZ')
      if (advanceClock(elapsed)) combat.say('Güneş batıyor — gece yaklaşıyor…', 5)
    },
  )
}
init().catch((e) => {
  console.error(e)
  el('play').querySelector('span').textContent = 'BAŞLATILAMADI'
})
