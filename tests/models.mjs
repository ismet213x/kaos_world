import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { writeFileSync, mkdirSync } from 'node:fs'
const server = await createServer({ server: { host: '127.0.0.1', port: 5250, watch: null } })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const p = await browser.newPage()
  p.on('console', (m) => {
    if (['warning', 'error'].includes(m.type())) console.log(m.text())
  })
  await p.route('**/audit.html', (r) =>
    r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Model incelemesi</title>' }),
  )
  await p.goto(server.resolvedUrls.local[0] + 'audit.html')
  const { info, pic } = await p.evaluate(async () => {
    const { files, glbLoader } = await import('/src/core/glb.js'),
      T = await import('/node_modules/.vite/deps/three.js')
    const r = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }),
      s = new T.Scene(),
      c = new T.OrthographicCamera(-0.63, 0.63, 0.63, -0.63, 0.01, 20),
      l = new T.DirectionalLight(0xffffff, 2.4)
    r.setSize(220, 220)
    s.background = new T.Color(0x83919a)
    l.position.set(2, 4, 3)
    s.add(l, new T.HemisphereLight(0xfff9ee, 0xc2d2ec, 2))
    const out = document.createElement('canvas')
    out.width = 5 * 220
    out.height = 4 * 220
    const ctx = out.getContext('2d')
    const info = {}
    let i = 0
    for (const [id, name] of Object.entries(files)) {
      const { scene, animations } = await glbLoader().loadAsync('/assets/models/' + name + '.glb')
      const round = (v) => v.toArray().map((n) => +n.toFixed(4)),
        entry = (info[id] = {
          name,
          tri: 0,
          tex: {},
          bones: {},
          meshes: [],
          clips: animations.map((a) => [a.name, a.duration, a.tracks.length]),
        })
      const measure = (o) => {
        const box = new T.Box3().setFromObject(o, true)
        return [round(box.min), round(box.max)]
      }
      function record(tag) {
        scene.updateMatrixWorld(true)
        entry[tag] = measure(scene)
        entry[tag + 'Joints'] = {}
        scene.traverse((o) => {
          if (o.isBone) {
            entry.bones[o.name] = o.parent.name
            entry[tag + 'Joints'][o.name] = round(o.getWorldPosition(new T.Vector3()))
          }
          if (o.isMesh && tag === 'rest') {
            o.geometry.computeBoundingBox()
            entry.meshInfo = [
              round(o.geometry.boundingBox.min),
              round(o.geometry.boundingBox.max),
              o.matrixWorld.toArray().map((n) => +n.toFixed(4)),
              o.isSkinnedMesh ? o.bindMatrix.toArray().map((n) => +n.toFixed(4)) : null,
            ]
            if (o.isSkinnedMesh) {
              const v = new T.Vector3()
              let max = 0
              for (let j = 0; j < o.geometry.attributes.position.count; j++) {
                const v0 = v
                  .fromBufferAttribute(o.geometry.attributes.position, j)
                  .applyMatrix4(o.matrixWorld)
                  .clone()
                const v1 = o.getVertexPosition(j, v).applyMatrix4(o.matrixWorld)
                max = Math.max(max, v0.distanceTo(v1))
              }
              entry.delta = max
            }
            entry.tri += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3
            entry.meshes.push([o.name, o.material.name, ...measure(o)])
            for (const [k, v] of Object.entries(o.material))
              if (v?.isTexture) entry.tex[k + v.id] = [v.image.width, v.image.height]
          }
        })
      }
      record('rest')
      const group = new T.Group()
      group.add(scene)
      s.add(group)
      const mixer = new T.AnimationMixer(scene)
      for (let a = 0; a < 2; a++) {
        if (a && animations.length) {
          mixer.clipAction(animations[0]).play()
          mixer.update(0.16)
          record('sample')
        }
        const b = new T.Box3().setFromObject(scene, true),
          mid = b.getCenter(new T.Vector3()),
          size = b.getSize(new T.Vector3()),
          h = Math.max(...size.toArray())
        group.scale.setScalar(1 / h)
        group.position.copy(mid).multiplyScalar(-1 / h)
        c.position.set(a ? 4 : 0, 0.48, a ? (animations.length ? 4 : 0) : 4)
        c.lookAt(0, 0, 0)
        r.render(s, c)
        ctx.drawImage(r.domElement, (i % 5) * 220, (2 * Math.floor(i / 5) + a) * 220)
        group.scale.setScalar(1)
        group.position.set(0, 0, 0)
        group.updateMatrixWorld(true)
      }
      s.remove(group)
      i++
    }
    return { info, pic: out.toDataURL('image/jpeg', 0.93).split(',')[1] }
  })
  mkdirSync('.test-output', { recursive: true })
  writeFileSync('.test-output/models.json', JSON.stringify(info, null, 2))
  writeFileSync('.test-output/models.jpg', Buffer.from(pic, 'base64'))
  for (const [id, e] of Object.entries(info))
    console.log(id, e.tri, e.clips, Object.keys(e.bones).length, [
      ...new Set(Object.values(e.tex).map((v) => v.join('x'))),
    ])
} finally {
  await browser.close()
  await server.close()
}
