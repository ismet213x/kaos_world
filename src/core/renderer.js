import * as T from 'three'
import { VIEW_DISTANCE, ULTRA_LOW_DISTANCE } from './config.js'
import { state } from './state.js'
// Use sustained frame cost, not individual spikes. DOM overlays stay at native resolution.
export function frameBudget(apply) {
  let frames = 0,
    elapsed = 0,
    scale = 1,
    good = 0
  return (dt, playing) => {
    if (!playing) {
      frames = elapsed = good = 0
      if (scale !== 1) apply((scale = 1))
      return
    }
    if (!(dt > 0)) return
    frames++
    elapsed += Math.min(dt, 0.05)
    if (elapsed < 1.2) return
    const cost = elapsed / frames
    frames = elapsed = 0
    good = cost < 0.0172 ? good + 1 : 0
    if (cost > 0.0185 && scale === 1) apply((scale = 0.85))
    else if (good >= 4 && scale !== 1) {
      good = 0
      apply((scale = 1))
    }
  }
}
export function createRenderer() {
  const renderer = new T.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
    canvas: document.querySelector('#view'),
  })
  renderer.setPixelRatio(Math.min(2, devicePixelRatio))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  renderer.toneMapping = T.ACESFilmicToneMapping
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(74, 1, 0.045, VIEW_DISTANCE)
  camera.rotation.order = 'YXZ'
  scene.add(camera)
  let scale = 1,
    quality = 'medium'
  const ratio = () =>
    Math.min(2, devicePixelRatio * (quality === 'high' ? 1.22 : 1)) *
    (quality === 'ultraLow' ? 0.51 : quality === 'low' ? 0.7 : 1) *
    scale
  const budget = frameBudget((value) => {
    scale = value
    renderer.setPixelRatio(ratio())
  })
  const resize = () => {
    renderer.setPixelRatio(ratio())
    renderer.setSize(innerWidth, innerHeight)
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
  }
  function adapt(dt, playing) {
    const base =
      state.quality === 'ultraLow'
        ? ULTRA_LOW_DISTANCE
        : state.quality === 'low'
          ? 105
          : state.quality === 'high'
            ? 200
            : VIEW_DISTANCE
    camera.far = base
    if (quality !== state.quality) {
      quality = state.quality
      renderer.domElement.style.filter = quality === 'low' ? 'saturate(0.74)' : ''
      resize()
    }
    budget(dt, playing)
  }
  window.addEventListener('resize', resize)
  resize()
  return { scene, camera, renderer, adapt }
}
