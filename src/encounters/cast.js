import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'

export const castNames = ['plague', 'overlord', 'kor', 'walker', 'arena', 'foundry', 'chain']
const cast = new Map()
export async function loadCast() {
  const loader = new GLTFLoader()
  await Promise.all(
    castNames.map(async (id) => {
      const file = await loader.loadAsync(import.meta.env.BASE_URL + 'assets/encounters/' + id + '.glb')
      file.scene.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = o.receiveShadow = true
          if (o.isSkinnedMesh) o.frustumCulled = false
          if (id === 'walker' && /Socket|Joint/.test(o.name)) o.visible = false
        }
      })
      cast.set(id, file)
    }),
  )
}
export function korSource() {
  return cast.get('kor')?.scene
}
export function model(id) {
  return clone(cast.get(id).scene)
}
let glow
export function haloMap() {
  if (!glow) {
    const c = document.createElement('canvas')
    c.width = c.height = 96
    const g = c.getContext('2d'),
      r = g.createRadialGradient(48, 48, 0, 48, 48, 48)
    for (const [p, a] of [
      [0, 1],
      [0.15, 0.52],
      [0.4, 0.17],
      [1, 0],
    ])
      r.addColorStop(p, 'rgba(255,255,255,' + a + ')')
    g.fillStyle = r
    g.fillRect(0, 0, 96, 96)
    glow = new T.CanvasTexture(c)
  }
  return glow
}
export function sprite(color, w, h, opacity = 1) {
  const s = new T.Sprite(
    new T.SpriteMaterial({
      map: haloMap(),
      color,
      transparent: true,
      opacity,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
  )
  s.scale.set(w, h, 1)
  return s
}
export class Actor {
  constructor(id) {
    this.root = model(id)
    this.mixer = new T.AnimationMixer(this.root)
    this.clips = Object.fromEntries(cast.get(id).animations.map((c) => [c.name, this.mixer.clipAction(c)]))
    this.play('idle')
  }
  play(name, duration, fade = 0.15) {
    const a = this.clips[name]
    if (this.current === a && !duration) return
    const old = this.current
    a.reset().setLoop(duration ? T.LoopOnce : T.LoopRepeat, duration ? 1 : Infinity)
    a.clampWhenFinished = !!duration
    a.setDuration(duration || a.getClip().duration)
      .setEffectiveWeight(1)
      .play()
    if (old && old !== a) old.crossFadeTo(a, fade, false)
    this.current = a
  }
  reset() {
    this.mixer.stopAllAction()
    this.current = null
    this.play('idle')
    this.mixer.update(0)
  }
}
