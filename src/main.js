import { frameGrab } from './combat/beast.js'
import { Driving } from './driving/index.js'
import { prepareHands } from './combat/kor.js'
import { loadCast, korSource } from './encounters/cast.js'
import './encounters/encounters.css'
import { release } from './parkour/hang.js'
import './ui/style.css'
import { createRenderer } from './core/renderer.js'
import { loadAssets, loadModel } from './core/assets.js'
import { state, resetClock, advanceClock } from './core/state.js'
import { mix } from './core/config.js'
import { Input, lockMouse } from './core/input.js'
import { loop } from './core/loop.js'
import { weather } from './world/weather.js'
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
  const [{ Encounters }, { Rescue }, { region }] = await Promise.all([
    import('./encounters/encounters.js'),
    import('./encounters/rescue.js'),
    import('./world/region.js'),
    document.fonts.ready,
    loadCast().then(() => prepareHands(korSource())),
    loadAssets((f) => el('play').style.setProperty('--progress', f * 100 + '%')),
  ])
  const world = region(scene),
    atmosphere = weather(view, world),
    p = new Controller(world.space),
    audio = new AudioEngine()
  const input = new Input(p, (next) => mode(next))
  const combat = new Combat({ player: p, world, camera, scene, input })
  const driving = new Driving(combat, scene, await loadModel('driver'), audio)
  const encounters = new Encounters(combat, scene, {source: await loadModel('shieldBoss'), driving, audio})
  p.onDodge = () => {
    if (!audio.ctx) return
    const { f } = audio.noise(1700, .37, .24, 'bandpass')
    f.frequency.exponentialRampToValueAtTime(310, audio.ctx.currentTime + .2)
  }
  const rescue = new Rescue(view)
  const setMode = bind(p, input, combat)
  const inventory = inventoryUI(combat, play)
  function mode(next) {
    if (next === 'resume') {
      play()
      return
    }
    // The lock promise and pointerlockchange may both signal the same
    // transition. The second notification must not clear the first input.
    if (next === 'play' && state.mode === 'play') return
    if (next !== 'play') {
      release(p)
      if (next === 'death' || next === 'cinematic') {
        driving.leave()
        combat.endLife()
      } else combat.cancel()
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
    if (document.pointerLockElement && state.mode !== 'cinematic') mode('play')
  })
  el('play').onclick = el('continue').onclick = play
  function respawn(rescued = false) {
    driving.reset()
    const boosted = !!p.savedHealth,
      flying = p.flying
    encounters.reset(!rescued)
    if (!rescued) resetClock()
    world.rebound(1)
    p.spawn = streetStart(world.space, p.spawn)
    eyeHeight = p.spawn.y + 1.62
    input.look.zoomScale = 1
    camera.fov = 74
    p.reset()
    if (boosted) {
      p.savedHealth = { health: p.health, maxHealth: p.maxHealth }
      p.health = p.maxHealth = 1000
    }
    if (flying) p.toggleFlight()
    snapshot()
    if (rescued) {
      combat.endLife()
      if (combat.permanentBeast) combat.setBeastCheat(true)
      combat.ai.reset()
      combat.contacts.clear()
      combat.arrows.clear()
      combat.fx.clear()
      combat.model.reset()
      combat.reload = combat.zoom = combat.recoil = combat.hitstop = combat.mist = 0
      combat.lootWorld.stopFocus()
      combat.say('Kızılvadi · Yeniden ayaktasın', 3)
      mode(document.pointerLockElement ? 'play' : 'pause')
    } else {
      combat.reset()
      play()
    }
  }
  el('again').onclick = el('restart').onclick = () => respawn()
  if (import.meta.env.DEV) window.kaos = { combat, world, p, state, view, input, mode, encounters, rescue, driving }
  let first = true,
    eyeHeight = p.y + p.eye,
    walkBlend = 0,
    jumpBlend = 0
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
        if (!driving.tick(dt)) p.tick(dt, input)
        else {
          input.take('KeyQ')
          p.dodgeTime = p.pushX = p.pushZ = 0
          p.dodgeCooldown = Math.max(0,p.dodgeCooldown-dt)
        }
        combat.tick(dt)
        if (p.inCar || driving.prompt) combat.prompt = driving.prompt
        world.updateDoors(dt, p)
        if (p.health <= 0) {
          const b = encounters.active
          if (b && !b.dead && b.actor.root.visible) {
            mode('cinematic')
            p.light = false
            combat.ai.batch.begin(camera)
            combat.ai.batch.finish()
            combat.ai.skins.begin()
            combat.ai.skins.finish()
            rescue.begin(b, p)
          } else mode('death')
        }
      }
    },
    (dt, alpha) => {
      view.adapt(dt, state.mode === 'play' || state.mode === 'cinematic')
      if (state.mode === 'cinematic') {
        state.elapsed += dt
        audio.tick(100, dt)
        if (rescue.render(dt, world, atmosphere, p)) respawn(true)
        return
      }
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
        const follow = 1 - Math.exp(-dt * 19)
        walkBlend = mix(walkBlend, p.ground && !p.slide ? Math.min(1, Math.hypot(p.vx, p.vz) / 4) : 0, follow)
        jumpBlend = mix(jumpBlend, p.jumped ? Math.sin(Math.PI * Math.min(1, p.airTime / 0.69)) : 0, follow)
        const walk = Math.sin(2 * mix(prev.walk, p.walk, alpha)) * walkBlend * (p.sprint ? 0.031 : 0.018)
        const jump = jumpBlend
        const compress = p.landing * Math.sin(Math.PI * p.landingTime)
        const point = mix(prev.y + prev.eye, p.y + p.eye, alpha) + walk - 0.098 * compress + 0.035 * jump
        eyeHeight =
          Math.abs(point - eyeHeight) > 0.48 || !p.ground || p.onTerrain
            ? point
            : mix(eyeHeight, point, 1 - Math.exp(-dt * 20))
        camera.position.set(mix(prev.x, p.x, alpha), eyeHeight, mix(prev.z, p.z, alpha))
        const sway = Math.sin(mix(prev.walk, p.walk, alpha)) * walkBlend * 0.018 * (1 - combat.zoom)
        camera.position.x += Math.cos(p.yaw) * sway
        camera.position.z -= Math.sin(p.yaw) * sway
        const roll = Math.sin((Math.PI * p.rolling) / 0.49)
        const shake = combat.shake * (combat.feedback.reduced ? 0.016 : 0.057)
        const impact = combat.ai.shake ** 2
        const jitter = combat.ai.shake * 68
        camera.position.y += impact * 0.48 * Math.sin(jitter)
        const punch = combat.attack?.punch ? combat.attack : null
        const kick = punch ? punch.drive * (punch.combo % 2 ? 1 : -1) : 0
        const stagger=Math.sin(Math.PI*(p.dizzy||0)/1.65)
        camera.position.y-=stagger*stagger*.41
        const dip = combat.search ? 0.032 * Math.sin((Math.PI * combat.search) / 1.2) : 0
        // Keep impact feedback around the sight line so it cannot steer the mouse.
        camera.rotation.set(
          p.pitch +
            impact * 0.32 * Math.cos(jitter) -
            (p.mantle?.bar?.action ? 0.127 * Math.sin((Math.PI * p.mantle.t) / p.mantle.time) : 0) -
            roll * 0.44 +
            combat.recoil * (combat.shotgun ? 0.053 : 0.028) -
            dip - stagger*stagger*.85 +
            Math.abs(kick) * 0.009,
          p.yaw + kick * 0.009,
          stagger*.105*Math.sin(6*(p.dizzy||0)) + sway * 0.28 +
            (combat.feedback.reduced ? .24 : 1)*(
            (combat.attack && !punch
              ? (combat.slot === 2 ? .039 : .024) *
                Math.sin((2 * Math.PI * combat.attack.t) / combat.attack.duration) *
                (combat.attack.stroke==='reverse'||combat.attack.stroke==='rising' ? -1 : 1)
              : 0) +
            kick * (punch?.combo >= 2 ? 0.031 : 0.016) +
            (punch?.beast ? (punch.combo%2?1:-1)*(-0.031 * punch.coil + 0.018 * punch.drive) : 0)) +
            roll * 0.31 -
            p.slide * 0.115 +
            jump * 0.019 +
            shake * Math.sin(combat.time * 51) +
            impact * 0.62 * Math.sin(jitter * 0.73),
          'YXZ',
        )
        combat.feedback.apply(camera)
        combat.lootWorld.opening?.frame(camera)
        const bank = p.dodgeBank * (combat.feedback.reduced ? .32 : 1)
        camera.rotateZ(-bank * .092)
        const baseFov = combat.feedback.fov(combat) +
          Math.abs(bank) * 4.6 +
          (p.leap ? 74 + 6.4 * Math.exp(-p.leap.time * 3.2) : p.sprint ? 82 : 74) +
          combat.severKick * (combat.feedback.reduced ? 4 : 13) +
          (punch?.combo === 3 ? Math.abs(kick) * 2.5 : 0)
        camera.fov = mix(
          camera.fov,
          mix(baseFov, combat.shotgun ? 59 : combat.bow ? 52 : 47, combat.zoom),
          1 - Math.exp(-dt * 19),
        )
        input.look.updateZoom(camera.fov, combat.zoom > 0)
        if (state.mode === 'play') {
          hud(p, combat.prompt)
          combatHUD(combat)
        }
      }
      if (state.mode==='play') frameGrab(combat,camera)
      driving.draw(camera)
      camera.updateProjectionMatrix()
      if (state.mode === 'play') world.rebound(dt)
      world.cull(camera.position.x, camera.position.z, camera)
      const d = atmosphere(dt, p)
      audio.tick(d, dt, combat)
      if (state.mode !== 'menu') combat.ai.draw()
      if(state.mode!=='menu' && !p.inCar) {
        camera.updateMatrixWorld()
        combat.prepareView(state.mode==='play'?dt:0,view)
        const sway = p.dodgeBank * (combat.feedback.reduced ? .35 : 1) * (1 - combat.zoom*.8)
        combat.model.camera.rotation.z = -.068*sway
        combat.model.camera.position.x = .032*sway
      }
      renderer.render(scene, camera)
      if (state.mode !== 'menu' && !p.inCar) combat.draw(state.mode === 'play' ? dt : 0, view)
      if (first) {
        first = false
        el('play').disabled = false
        el('play').querySelector('span').textContent = 'OYNA'
      }
    },
    (elapsed) => {
      if (state.mode !== 'play') return
      encounters.advance(elapsed)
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
