import { carryMotion, handMotion } from '../animation/secondary.js'
import { rack as pumpCurve, shellTime } from './shotgun.js'
import { hangPose } from '../parkour/hands.js'
import { state } from '../core/state.js'
import { guardPose } from './fists.js'
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { weapons } from '../core/assets.js'
import { clamp, mix, smooth } from '../core/config.js'
import { surface } from '../ai/surfaces.js'
import { gripWorld } from './beast.js'
import { alignFist, connectWrist, seatGrip } from './wrist.js'
import { korHand, poseKor } from './kor.js'
import { joint } from '../ai/shapes.js'
import { V } from './queries.js'
import { flexBow } from './rangedModels.js'
import { weaponSlots, swing } from './weapons.js'
const rounded = new RoundedBoxGeometry(1, 1, 1, 3, 0.375),
  ball = new T.SphereGeometry(0.5, 15, 10),
  taper = new T.CylinderGeometry(0.46, 0.54, 1, 14)
const up = new V(0, 1, 0),
  moon = new T.Color(0x80a8fa)
function piece(parent, geo, mat, x, y, z, w, h, d) {
  const mesh = new T.Mesh(geo, mat)
  parent.add(mesh)
  mesh.scale.set(w, h, d)
  mesh.position.set(x, y, z)
  return mesh
}
function finish(color, roughness = 0.95, kind = 'hide') {
  return new T.MeshStandardMaterial({ color, roughness, ...surface(kind) })
}
const pos = new V(),
  base = new V(),
  vec = new V(),
  angle = new T.Euler(),
  bladeTwist = new T.Quaternion(),
  orientation = new T.Quaternion()
function arm(scene, grip, s, mt) {
  const hand = joint(grip),
    palm = joint(hand, s * 0.035, -0.006, 0.012),
    digits = []
  for (let i = 0; i < 4; i++) {
    const digit = joint(hand)
    joint(digit)
    digits.push(digit)
  }
  const thumb = joint(hand)
  const wrist = joint(hand, s * 0.034, -0.01, 0.087)
  const fore = joint(scene)
  piece(fore, taper, mt.sleeve, 0, -0.14, 0, 0.138, 0.22, 0.13)
  for (let i = 0; i < 3; i++)
    piece(
      fore,
      taper,
      i === 1 ? mt.seam : mt.sleeve,
      0,
      -0.04 - i * 0.012,
      0,
      0.124 + i * 0.005,
      0.016,
      0.12 + i * 0.005,
    )
  const stains = []
  for (let j = 0; j < 3; j++) {
    const streak = piece(
      palm,
      new T.PlaneGeometry(),
      mt.blood,
      s * (0.005 - j * 0.005),
      0.018 - j * 0.012,
      0.04,
      0.014 + j * 0.005,
      0.043,
      1,
    )
    streak.rotation.z = 0.24 + j * 0.12
    stains.push(streak)
  }
  const sleeve = fore.children.map((mesh) => ({ mesh, y: mesh.position.y, scale: mesh.scale.clone() }))
  const result = { hand, wrist, fore, digits, thumb, stains, s, sleeve }
  korHand(result, mt)
  return result
}
function weaponModel(parent, w, index, mt) {
  const group = joint(parent),
    model = weapons[w.id]?.clone(true)
  const dirt = { value: 0 }
  if (index > 4) {
    if (model) group.add(model)
    return { group, dirt }
  }
  if (model) {
    group.add(model)
    if (index === 3) model.rotation.y = Math.PI / 2
    else {
      model.position.y = [0.083, 0.206, 0.017][index]
      model.rotation.y = [1.15, 0.31, 0][index]
      if (index === 2) {
        model.scale.setScalar(1.12)
        // The crown is the outermost contact on the original ornate mace.
        const spike = new T.ConeGeometry(0.014, 0.064, 7)
        const iron = finish(0x645953, 0.48)
        iron.metalness = 0.64
        for (let n = 0; n <= 8; n++) {
          const angle = (Math.PI * n) / 4
          const normal = n === 8 ? new V(0, 1, 0) : new V(Math.cos(angle), 0.35, Math.sin(angle)).normalize()
          const tip = new T.Mesh(spike, iron)
          tip.position.set(0, 0.548, 0).addScaledVector(normal, 0.066)
          tip.quaternion.setFromUnitVectors(up, normal)
          group.add(tip)
        }
      }
      model.traverse((o) => {
        if (!o.isMesh) return
        const mat = (o.material = o.material.clone())
        mat.onBeforeCompile = (shader) => {
          shader.uniforms.wear = dirt
          shader.vertexShader =
            'varying vec3 wp;\n' +
            shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nwp=position;')
          shader.fragmentShader =
            'varying vec3 wp; uniform float wear;\n' +
            shader.fragmentShader.replace(
              '#include <color_fragment>',
              `#include <color_fragment>
 float streak=sin(wp.x*313.+wp.z*407.+sin(wp.y*77.))+sin(wp.z*540.-wp.x*67.+wp.y*22.);
 float marks=smoothstep(.48,.61,wp.y+.077*streak+wear*.17);
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.131,.008,.006),marks*min(.91,wear*2.));`,
            )
        }
        mat.customProgramCacheKey = () => w.id
      })
    }
  } else {
    piece(group, taper, mt.leather, 0, 0, 0, 0.043, 0.26, 0.044)
    if (index === 3) piece(group, rounded, mt.pad, 0, 0.067, -0.068, 0.044, 0.047, 0.195)
    else piece(group, rounded, mt.pad, 0, 0.35, 0, 0.053, 0.51, 0.047)
  }
  return { group, dirt }
}
export class ViewModel {
  scene = new T.Scene()
  camera = new T.PerspectiveCamera(61, 1, 0.009, 4)
  sway = new V()
  constructor() {
    const mt = {
      vein: finish(0x732622, 0.55, 'hand'),
      skin: finish(0x99735f, 0.92, 'hand'),
      leather: finish(0x382f29, 0.88),
      pad: finish(0x191c1a, 0.6),
      sleeve: finish(0x262d3a, 0.95, 'denim'),
      seam: finish(0x33372b),
      blood: finish(0x672019),
    }
    mt.skin.vertexColors = mt.vein.vertexColors = true
    this.mt = mt
    Object.assign(mt.blood, { ...surface('pool'), transparent: true, depthWrite: false, opacity: 0.75 })
    this.grip = joint(this.scene)
    this.models = weaponSlots.map((w, i) => w && weaponModel(this.grip, w, i, mt))
    this.pump = this.models[6].group.getObjectByName('pump')
    this.pumpRest = this.pump?.position.z || 0
    this.shell = piece(this.grip, taper, finish(0x8b3825), 0, 0, 0, 0.024, 0.065, 0.024)
    piece(this.shell, taper, finish(0xc8a465), 0, -0.45, 0, 1.07, 0.18, 1.07)
    this.nocked = weapons.arrow?.clone() ?? new T.Group()
    this.models[5].group.add(this.nocked)
    this.arms = [arm(this.scene, this.grip, 1, mt), arm(this.scene, this.grip, -1, mt)]
    this.slide = this.models[3].group.getObjectByName('service_pistol_slide_a')
    this.mag = this.models[3].group.getObjectByName('service_pistol_magazine_loaded')
    this.muzzle = joint(this.grip, 0, 0.061, -0.174)
    const pixels = new Uint8Array(64 * 64 * 4)
    for (let i = 0; i < 4096; i++) {
      const x = ((i % 64) - 31.5) / 32,
        y = (Math.floor(i / 64) - 31.5) / 32
      const a = Math.atan2(y, x)
      const r = Math.hypot(x, y) * (1 + 0.19 * Math.sin(5 * a) + 0.08 * Math.sin(13 * a))
      pixels.set(
        [
          255,
          160 + 95 * clamp(1 - 3 * r),
          54 + 191 * clamp(1 - 3 * r),
          255 * (1 - smooth(r)) * Math.exp(-2.9 * r),
        ],
        4 * i,
      )
    }
    const flashMap = new T.DataTexture(pixels, 64, 64)
    flashMap.magFilter = T.LinearFilter
    flashMap.needsUpdate = true
    this.flares = []
    for (let i = 0; i < 3; i++) {
      const flame = new T.Sprite(
        new T.SpriteMaterial({
          map: flashMap,
          blending: T.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        }),
      )
      flame.position.z = -0.013 - 0.049 * i
      flame.scale.set(0.26 - 0.047 * i, 0.21 - 0.048 * i, 1)
      this.flares.push(flame)
      this.muzzle.add(flame)
    }
    this.fill = new T.HemisphereLight(0xe8eeff, 0xb08a69, 2)
    this.key = new T.DirectionalLight(0xffd09c, 3)
    this.fire = new T.PointLight(0xffa12d, 0, 1.9)
    this.grip.add(this.fire)
    this.fire.position.set(0, 0.12, -0.26)
    this.scene.add(this.fill, this.key)
    this.lastYaw = 0
    this.lastPitch = 0
    this.drop = 0
    this.run = 0
    this.block = 0
    this.land = 0
  }
  lockRig = new T.Group()
  pullback = 0
  lastGrip = new V()
  lastGripTurn = new T.Quaternion()
  bladeScale = 1
  releaseGrip() {
    if (!this.lockRig.parent) return
    for (const a of this.arms) this.scene.add(a.hand, a.fore)
    this.lockRig.removeFromParent()
  }
  reset() {
    this.releaseGrip()
    this.pullback = 0
    this.inertia = null
    this.sway.set(0, 0, 0)
    this.lastYaw =
      this.lastPitch =
      this.run =
      this.land =
      this.drop =
      this.reach =
      this.block =
      this.airPose =
        0
    this.walkBlend = this.airVelocity = this.jumpPose = 0
    this.raise = 1
  }
  update(dt, p, c, n, world, camera) {
    const gripping = !!(p.hang || p.leap || p.mantle?.bar)
    if (!gripping && this.wasGripping) this.raise = 0.84
    this.wasGripping = gripping
    const k = 1 - Math.exp(-dt * 14),
      i = c.slot,
      gun = i === 3 || c.shotgun,
      heavy = i === 1 || i === 2
    const fists = i === 4
    const latch = c.contacts?.latch
    const locked = c.attack?.grab && camera && world.isScene && !gripping
    if (locked) {
      if (!this.lockRig.parent) world.add(this.lockRig)
      this.lockRig.position.copy(camera.position)
      this.lockRig.quaternion.copy(camera.quaternion)
      this.lockRig.updateMatrixWorld(true)
    } else this.releaseGrip()
    this.beastWeight = mix(this.beastWeight || 0, p.beast ? 1 : 0, 1 - Math.exp(-dt * 6))
    if (c.equip > 0.24) this.raise = smooth((0.41 - c.equip) / 0.17)
    else this.raise = c.attack?.punch ? 0 : Math.max(0, this.raise - dt / 0.24)
    this.airPose = mix(this.airPose, +!!(!p.flying && !p.ground && !p.ladder && !p.mantle), k)
    this.reach = mix(this.reach, +!!(p.ladder || p.mantle), k)
    this.mt.leather.roughness = 0.7 - (c.dirt[i] || 0) * 0.19
    const recoil = c.recoil,
      load = c.reload ? 1 - c.reload / (c.shotgun ? shellTime : 1.46) : 0
    const rack = Math.sin(clamp((load - 0.72) / 0.2) * Math.PI),
      tilt = Math.sin(load * Math.PI)
    const cycle =
      c.shotgun && c.pumpReady > c.time ? pumpCurve(weaponSlots[6].duration - (c.pumpReady - c.time)) : 0
    if (this.pump) this.pump.position.z = this.pumpRest + 0.128 * cycle
    this.shell.visible = c.shotgun && !gripping && load > 0.08 && load < 0.76
    const feed = smooth(load / 0.64) * (1 - smooth((load - 0.71) / 0.29))
    this.shell.position.set(-0.048 - 0.071 * (1 - feed), -0.154 + 0.156 * feed, -0.102 - 0.07 * feed)
    this.shell.rotation.x = 1.54 * feed
    this.muzzle.scale.setScalar(c.shotgun ? 1.85 : 1)
    this.models.forEach((o, j) => {
      if (!o) return
      o.group.visible = !p.beast && !gripping && i === j && !latch
      o.dirt.value = c.dirt[j]
    })
    this.muzzle.position.set(0, c.shotgun ? 0.086 : 0.061, c.shotgun ? -0.715 : -0.174)
    if (c.bow) {
      const d = c.drawAmount
      const bow = this.models[i].group.children[0]
      if (bow) flexBow(bow, d + 0.065 * Math.sin(135 * (0.46 - c.cool)) * (c.cool / 0.46) ** 6)
      this.nocked.visible = c.reserve > 0 && c.cool < 0.19
      this.nocked.position.set(0.025, 0.043 - 0.145 * smooth(c.cool / 0.19), 0.125 + 0.448 * d - 0.844)
    }
    this.muzzle.visible = gun && c.flash > 0
    const burn = clamp(c.flash / 0.061)
    this.fire.position.copy(this.muzzle.position)
    this.fire.intensity = burn * (c.shotgun ? 1.38 : 0.41)
    if (burn)
      for (const flame of this.flares) {
        flame.material.opacity = Math.sqrt(burn)
        flame.material.rotation = 23 * c.time + 7 * flame.position.z
      }
    if (this.slide) this.slide.position.x = 0.0302 - 0.037 * (recoil + rack)
    if (this.mag) this.mag.position.y = -0.223 * Math.sin(clamp((load - 0.11) / 0.58) * Math.PI)
    const dyaw = clamp((p.yaw - this.lastYaw) * 0.29, -0.063, 0.063),
      dp = clamp((p.pitch - this.lastPitch) * 0.26, -0.052, 0.052)
    this.lastYaw = p.yaw
    this.lastPitch = p.pitch
    this.sway.lerp(pos.set(dyaw, -dp, 0), k)
    this.airVelocity = mix(this.airVelocity, p.flying || p.ladder ? 0 : (p.vy ?? 0), 1 - Math.exp(-dt * 21))
    this.land = p.landingTime ? 0.067 * p.landing * Math.sin(Math.PI * p.landingTime) : 0
    this.run = mix(
      this.run,
      +!!(p.ground && p.sprint && !c.attack && !c.zoom && !c.reload && recoil < 0.03 && !c.block),
      k,
    )
    this.block = mix(this.block, +c.block, k)
    this.drop = mix(
      this.drop,
      p.ladder || p.mantle || p.rolling ? 1 : c.lootWorld?.focus?.opening ? 0.44 : c.search ? 0.48 : 0,
      k,
    )
    const equip =
      c.equip > 0.24 ? smooth((0.41 - c.equip) / 0.17) : smooth(Math.max(this.raise, c.equip / 0.24))
    this.walkBlend = mix(this.walkBlend, p.ground ? clamp(Math.hypot(p.vx, p.vz) / 5) : 0, k)
    const speed = this.walkBlend
    const step = Math.sin(p.walk) * speed,
      strafe = clamp((p.vx * Math.cos(p.yaw) - p.vz * Math.sin(p.yaw)) * 0.022, -0.18, 0.18)
    this.jumpPose = mix(this.jumpPose, p.jumped && !p.ground && !p.mantle ? 1 : 0, k)
    const jump = this.jumpPose * clamp((this.airVelocity + 8) / 3)
    const rise = jump * clamp(this.airVelocity / 6),
      fall = jump * clamp(-this.airVelocity / 6)
    const g = this.grip
    const strike = c.attack && !fists ? swing(c.attack) : null
    if (!fists) {
      g.position.set(
        gun ? 0.137 : heavy ? 0.244 : 0.247,
        gun ? -0.176 : heavy ? -0.234 : -0.178,
        gun ? -0.455 : heavy ? -0.565 : -0.494,
      )
      const dir = vec.set(heavy ? 0.38 : 0.34, 1, heavy ? -1.11 : -0.91).normalize()
      if (c.attack) {
        const { direction, blend, f } = strike
        const active = blend
        dir.lerp(direction, active).normalize()
        if (strike.handle) g.position.lerp(strike.handle, blend)
        else {
          // The striking edge crosses the sight line at the apex.
          const extent = i === 1 ? 0.864 : 0.535
          const peak = Math.sin(f * Math.PI) ** 2
          const x = mix(direction.x * 0.4, -extent * direction.x, peak)
          const y = mix(direction.y * 0.31 - 0.115, -extent * direction.y, peak)
          g.position.lerp(pos.set(x, y, -0.48 - 0.12 * peak), blend)
        }
      }
      if (gun)
        g.rotation.set(
          0.12 + recoil * 0.31 + tilt * 0.25,
          0.18 + tilt * 0.64,
          -0.036 + recoil * c.twist - 0.7 * tilt,
          'YXZ',
        )
      else {
        dir.lerp(pos.set(-0.93, 0.43, -0.26), this.block).normalize()
        g.quaternion.setFromUnitVectors(up, dir)
        if (strike)
          g.rotateY(
            strike.blend *
              (strike.roll ?? (c.attack.combo === 1 ? -0.87 : 0.75) * Math.sin(strike.f * Math.PI)),
          )
      }
      g.position.x += this.sway.x + step * 0.014 - this.run * 0.095 - this.block * 0.05
      g.position.y +=
        this.sway.y +
        Math.sin(p.walk * 2) * speed * 0.01 +
        Math.sin(c.time * 2) * 0.004 -
        this.land -
        (p.flying ? 0 : 0.01 * clamp(this.airVelocity, -3, 4)) -
        this.run * 0.11 -
        this.drop * 0.56 -
        equip * 0.52 +
        recoil * 0.042 +
        tilt * 0.056 +
        this.block * 0.123
      g.position.z += recoil * 0.087 + this.run * 0.047
      g.rotateZ(strafe - this.run * 0.65 + step * 0.033)
      g.rotateX(-this.run * 0.49 - equip * 0.38)
      if (!c.attack && !c.reload) {
        g.position.x += jump * 0.038
        g.position.y += jump * 0.052 - rise * 0.076 - fall * 0.043
        g.position.z += jump * 0.057
        g.rotateZ(0.26 * jump - 0.22 * fall - 0.19 * rise)
        g.rotateX(0.16 * rise - 0.22 * fall)
      }
      if (gun && c.zoom) {
        // Align the sights with the camera ray, retaining the slide and shot impulse.
        g.position.lerp(pos.set(0, -0.084 + recoil * 0.013, -0.335 + recoil * 0.043), c.zoom)
        g.quaternion.slerp(
          orientation.setFromEuler(angle.set(0.16 * recoil, 0, recoil * c.twist * 0.4, 'YXZ')),
          c.zoom,
        )
      }
      if (c.bow) {
        const d = c.drawAmount
        g.position.set(
          -0.22 + 0.161 * d + 0.0015 * smooth((d - 0.89) / 0.11) * Math.sin(36 * c.time),
          -0.156 + 0.098 * d - this.drop * 0.56 - equip * 0.48,
          -0.635 - 0.269 * d,
        )
        g.position.x += (this.sway.x + step * 0.014) * (1 - d)
        g.position.y += (this.sway.y + step * 0.011 - this.run * 0.08) * (1 - d) + recoil * 0.046
        g.rotation.set(
          0.09 * (1 - d) + 0.17 * recoil + 0.046 * d,
          -0.21 + 0.146 * d,
          -0.48 + 0.26 * d + step * 0.02 * (1 - d),
          'YXZ',
        )
      } else if (c.shotgun) {
        g.position.set(
          0.165 * (1 - c.zoom),
          -0.178 + 0.081 * c.zoom - this.drop * 0.58 - equip * 0.5,
          -0.365 + 0.054 * c.zoom,
        )
        const free = 1 - c.zoom,
          run = this.run * free,
          stride = Math.sin(p.walk * 2)

        g.position.x += free * (this.sway.x + step * 0.012) + run * (step * 0.048 - 0.054)
        g.position.y +=
          free * (this.sway.y + step * 0.009 + stride * speed * 0.009 - this.land - 0.035 * this.airPose) +
          run * (0.021 * stride - 0.048) +
          recoil * 0.019 -
          cycle * 0.019
        g.position.z += recoil * 0.062 + run * (0.038 + 0.018 * stride)
        g.rotation.set(
          0.084 * free + 0.009 * c.zoom + recoil * 0.206 + run * (stride * 0.051 - 0.14) - cycle * 0.046,
          0.157 * free + 0.235 * tilt + run * (0.47 + 0.067 * step) + 0.044 * recoil,
          -0.043 -
            0.42 * tilt +
            run * (0.12 * step - 0.32) +
            0.16 * cycle +
            free * (strafe * 0.6 + 0.022 * step),
          'YXZ',
        )
      }
      if (p.wrap > 0) g.position.y -= 0.31 * Math.sin((Math.PI * p.wrap) / 0.85)
    }
    carryMotion(this, p, c, dt, gripping || fists)
    if (strike?.handle && !latch) {
      // Cancel remaining guard, sprint and bob offsets only as the edge
      // crosses the sight line, then ease back into the carry animation.
      const cut = Math.sin(strike.f * Math.PI) ** 2
      g.position.lerp(strike.handle, cut)
      orientation.setFromUnitVectors(up, strike.direction)
      orientation.multiply(bladeTwist.setFromAxisAngle(up, strike.roll))
      g.quaternion.slerp(orientation, cut)
    }
    this.models[0].group.scale.setScalar(1)
    if (latch && camera) {
      // Project the actual clone handle through the world lens, then compensate
      // for the shorter viewmodel lens. The weapon itself never changes cameras.
      latch.node.updateMatrixWorld(true)
      latch.art.getWorldPosition(pos)
      if (!latch.mace) {
        camera.worldToLocal(pos)
        const k = Math.tan((this.camera.fov * Math.PI) / 360) / Math.tan((camera.fov * Math.PI) / 360)
        g.position.z = clamp(pos.z, -0.89, -0.51)
        this.bladeScale = clamp((k * g.position.z) / Math.min(-0.18, pos.z), 0.4, 1.04)
        pos.applyMatrix4(camera.projectionMatrix)
      } else pos.project(camera)
      const span = -g.position.z * 0.59
      g.position.x = clamp(pos.x, -0.84, 0.84) * span * camera.aspect
      g.position.y = clamp(pos.y, -0.84, 0.84) * span
      if (latch.mace) g.position.z += 0.058 * latch.draw
      latch.node.getWorldQuaternion(orientation)
      g.quaternion.copy(camera.quaternion).invert().multiply(orientation)
      this.lastGrip.copy(g.position)
      this.lastGripTurn.copy(g.quaternion)
    } else if (this.pullback && c.attack?.extracted) {
      this.pullback = Math.max(0, this.pullback - dt)
      const amount = smooth(this.pullback / 0.095)
      if (i === 0) this.models[0].group.scale.setScalar(mix(1, this.bladeScale, amount))
      g.position.lerp(this.lastGrip, amount)
      g.quaternion.slerp(this.lastGripTurn, amount)
      g.position.z += 0.044 * Math.sin(amount * Math.PI)
    } else this.pullback = 0
    const wrapping = Math.sin((Math.PI * (p.wrap || 0)) / 0.85)
    for (const a of this.arms) {
      const right = a.s === 1
      // The free hand swings relative to the body, never around the machete handle.
      const parent = locked
        ? this.lockRig
        : gripping || fists || (!right && (i === 0 || wrapping > 0))
          ? this.scene
          : g
      if (a.hand.parent !== parent) parent.add(a.hand)
      if (locked && a.fore.parent !== this.lockRig) this.lockRig.add(a.fore)
      a.hand.rotation.set(0, 0, 0)
      a.hand.visible = a.fore.visible = true
      for (const d of a.digits) {
        d.rotation.set(0, 0, 0)
        d.children[0].rotation.y = 0
      }
      a.thumb.rotation.set(0, 0, 0)
      if (gripping) hangPose(a, p, c, camera, this.camera)
      else if (fists) guardPose(a, this, p, c, step)
      else if (!right && wrapping > 0) {
        a.hand.position.set(-0.21 + 0.24 * wrapping, -0.39 + 0.258 * wrapping, -0.37)
        a.hand.rotation.z = -1.32
      } else if (c.bow) {
        const d = c.drawAmount
        if (!right) {
          a.hand.position.set(-0.004, -0.008, 0)
          a.hand.rotation.set(-0.08, 0.22, -0.08)
        } else {
          const release = c.cool / 0.46,
            nock = Math.sin(Math.PI * release)
          a.hand.position.set(
            0.015 + 0.105 * nock,
            0.005 - 0.179 * nock,
            0.147 + 0.448 * d + 0.422 * smooth((release - 0.35) / 0.65),
          )
          a.hand.rotation.set(-0.09, 0.32, 0.97 + 0.32 * d + nock * 0.31)
          for (let j = 0; j < a.digits.length; j++) {
            const digit = a.digits[j]
            digit.rotation.y = (j < 2 ? 0.22 : 0.49) - release * 0.62
            digit.children[0].rotation.y = j < 2 ? 0.65 : 0.95
          }
        }
      } else if (c.shotgun && !right) {
        a.hand.position.set(
          -0.006 - 0.047 * tilt + 0.017 * feed,
          -0.014 - 0.124 * tilt + 0.117 * feed,
          -0.37 + 0.128 * cycle + 0.212 * feed,
        )
        a.hand.rotation.set(1.23 - 0.41 * feed, 0.18, 0.67 - 1.14 * feed)
        for (const digit of a.digits) digit.children[0].rotation.y = -0.77 + 0.54 * feed
      } else if (right) {
        a.hand.position.set(0, heavy && strike ? 0.03 * strike.f * strike.blend : 0, 0)
        if (gun) {
          if (c.shotgun) {
            a.hand.position.set(0, -0.009, 0.035)
            a.hand.rotation.set(-0.26, 0, 0.64)
            for (const d of a.digits) d.children[0].rotation.y = 0.74
          }
          if (!c.shotgun) a.hand.position.set(0.007, -0.015, 0.039)
          a.digits[0].rotation.y = -0.58
          a.digits[0].children[0].rotation.y = 0.42
        } else for (const d of a.digits) d.children[0].rotation.y = i === 0 ? 0.23 : i === 2 ? 0.145 : 0.06
      } else if (heavy) {
        a.hand.position.set(
          0,
          (i === 1 ? 0.26 : 0.165) + (strike ? 0.041 * Math.sin(strike.f * Math.PI) : 0),
          0,
        )
        a.hand.rotation.y = 0.44 + (strike ? strike.f * 0.42 * strike.blend : 0)
      } else if (gun) {
        a.hand.position.set(
          -0.008 - rack * 0.028,
          -0.023 + 0.095 * rack - 0.23 * Math.sin(clamp((load - 0.06) / 0.65) * Math.PI),
          0.023,
        )
        a.hand.rotation.y = 0.33
      } else {
        const pump = this.run * speed * (0.5 - 0.5 * Math.sin(p.walk))
        const lift = Math.max(jump, this.block, strike?.blend || 0)
        const tuck = strike?.handle ? strike.blend * smooth((0.15 - g.position.x) / 0.34) : 0
        a.hand.position.set(
          -0.28 + pump * 0.056 + lift * 0.035 - 0.068 * tuck,
          -0.36 +
            0.055 * this.run +
            pump * 0.087 +
            lift * 0.12 -
            0.074 * tuck -
            this.drop * 0.42 -
            equip * 0.28,
          -0.375 - pump * 0.093 - lift * 0.066 + 0.018 * tuck,
        )
        a.hand.rotation.set(-0.28 + pump * 0.28, -0.44, -1.86 + pump * 0.22)
      }
      for (let j = 0; j < a.stains.length; j++)
        a.stains[j].visible = state.gore && c.dirt[i] * a.stains.length > j
      if (right && (c.shotgun || c.bow) && !gripping) a.thumb.rotation.set(0, -0.35, 0.25)
      handMotion(this, p, c, a)
      if (!right && !gripping) {
        const nudge = Math.sin(Math.PI * clamp((p.reachTime || 0) / 0.32))
        const pull = p.mantle ? Math.sin(Math.PI * clamp(p.mantle.t / p.mantle.time)) : 0
        const reach = Math.max(nudge, pull)
        if (reach) {
          const h = a.hand
          pos.set(-0.117, 0.019 + 0.081 * pull, -0.564)
          if (parent === g) g.worldToLocal(pos)
          h.position.lerp(pos, reach)
          h.rotation.z += reach * 0.42
          for (const d of a.digits) d.rotation.y -= reach * 0.91
        }
      }
      poseKor(a, c, gripping, this.beastWeight, this.mt)
      const shrug = p.hang
        ? Math.sin(c.time * 3.25) * 0.014 +
          0.014 * Math.sin(2 * p.hang.step) * p.hang.shimmy +
          (p.stamina < 30 ? 0.006 * Math.sin(c.time * 37) : 0)
        : 0
      base.set(a.s * 0.34, -0.411 + shrug, -0.038)
      if (c.shotgun && !gripping) {
        if (right) base.set(0.248, -0.345, 0.088)
        else base.set(-0.234, -0.48, -0.078)
      }
      if (c.bow && right && !gripping) {
        // Align the drawing elbow with the string, leaving room behind the nock.
        base.set(0.24, -0.32, 0.095)
      }
      if (locked) gripWorld(a, c, camera)
      if (latch && camera && parent === g) {
        // Project both handle contact points independently (the off-hand is
        // farther down the shaft). Retain a little space for finger thickness.
        pos
          .set(0, right ? 0 : 0.165, 0)
          .applyMatrix4(latch.art.matrixWorld)
          .project(camera)
        const z = g.position.z - (right ? 0 : 0.088)
        const span = -z * 0.59
        pos.set(clamp(pos.x, -0.84, 0.84) * span * camera.aspect, clamp(pos.y, -0.84, 0.84) * span, z)
        g.worldToLocal(pos)
        a.hand.position.copy(pos)
      }
      if (!gripping && !p.ladder) {
        if (parent === g) seatGrip(a, base, this.airPose, i < 3)
        else alignFist(a, base, this.airPose)
      }
      const end = a.wrist.getWorldPosition(pos)
      if (locked) this.lockRig.worldToLocal(end)
      const v = vec.copy(end).sub(base)
      const length = v.length()
      v.normalize()
      a.fore.position.copy(end).addScaledVector(v, -0.087)
      a.fore.quaternion.setFromUnitVectors(up, v)
      // Keep all joints orthonormal. Only sleeve meshes receive length scaling.
      a.fore.scale.setScalar(1)
      for (const sleeve of a.sleeve) {
        sleeve.mesh.position.y = 0.087 + ((sleeve.y - 0.087) * length) / 0.304
        sleeve.mesh.scale.copy(sleeve.scale).multiplyScalar(a.hand.scale.x)
        sleeve.mesh.scale.y = (sleeve.scale.y * length) / 0.304
      }
      if (locked) v.applyQuaternion(camera.quaternion)
      connectWrist(a, v, length, this.beastWeight)
    }
    this.scene.environment = world.environment
    this.scene.environmentIntensity = world.environmentIntensity
    this.fill.intensity = 2.2 - 1.3 * n + (p.light ? 0.64 : 0)
    this.key.intensity = 3.1 - 1.96 * n
    this.key.color.set(0xffd49d).lerp(moon, n)
    if (world.userData?.sun) this.key.color.copy(world.userData.sun.color)
    this.key.position.set(0.54 - n, 0.366 + n * 0.035, -1)
    if (world.userData?.sun)
      this.key.position
        .subVectors(world.userData.sun.position, world.userData.sun.target.position)
        .normalize()
    this.key.position.applyAxisAngle(up, p.yaw).applyAxisAngle(vec.set(1, 0, 0), -p.pitch)
  }
  render(renderer, camera) {
    this.camera.aspect = camera.aspect
    this.camera.updateProjectionMatrix()
    renderer.autoClear = false
    renderer.clearDepth()
    renderer.render(this.scene, this.camera)
    renderer.autoClear = true
  }
}
