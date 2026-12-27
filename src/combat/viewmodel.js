import { hangPose } from '../parkour/hands.js'
import { state } from '../core/state.js'
import { guardPose } from './fists.js'
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { weapons } from '../core/assets.js'
import { clamp, mix } from '../core/config.js'
import { surface } from '../ai/surfaces.js'
import { sculpt } from '../ai/sculpt.js'
import { joint } from '../ai/shapes.js'
import { V } from './queries.js'
import { arsenal, swing } from './weapons.js'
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
  orientation = new T.Quaternion()
function arm(scene, grip, s, mt) {
  const hand = joint(grip),
    palm = joint(hand, s * 0.035, -0.006, 0.012),
    digits = []
  piece(palm, rounded, mt.leather, 0, 0, 0, 0.043, 0.095, 0.079)
  piece(palm, rounded, mt.pad, s * 0.019, 0.002, 0.003, 0.012, 0.075, 0.062)
  for (let i = 0; i < 4; i++) {
    const digit = joint(hand, s * (0.035 - 0.001 * i), 0.031 - i * 0.0195, -0.01)
    const hinge = joint(digit, -s * 0.023, 0, -0.017)
    const tip = joint(hinge, -s * (i === 3 ? 0.021 : 0.028), 0, 0.003)
    const width = i === 3 ? 0.016 : i === 2 ? 0.018 : 0.019
    const base = piece(digit, sculpt.finger, mt.leather, -s * 0.011, 0, -0.008, width * 1.17, 0.039, 0.024)
    base.rotation.set(0, -s * 0.63, -s * Math.PI * 0.5, 'YXZ')
    piece(hinge, sculpt.finger, mt.pad, -s * 0.007, 0, 0, width * 1.11, 0.024, 0.022).rotation.z = -s * 1.57
    piece(hinge, sculpt.finger, mt.skin, -s * 0.019, 0, 0.001, width, 0.032, 0.018).rotation.set(
      0,
      s * 0.155,
      -s * 1.57,
      'YXZ',
    )
    piece(tip, sculpt.finger, mt.skin, -s * 0.003, 0, 0.011, 0.016, width * 1.79, width * 0.96).rotation.set(
      -1.57,
      -s * 0.24,
      0,
      'YXZ',
    )
    piece(tip, rounded, mt.nail, -s * 0.011, 0, 0.018, 0.0025, 0.009, 0.01).rotation.y = -s * 0.24
    digits.push(digit)
    piece(palm, rounded, mt.pad, s * 0.019, 0.03 - i * 0.0195, -0.018, 0.014, width, 0.032)
    piece(palm, rounded, mt.seam, s * 0.025, 0.032 - i * 0.0195, 0.013, 0.003, 0.002, 0.028)
  }
  const thumb = joint(hand, s * 0.033, 0.029, 0.034)
  piece(thumb, sculpt.finger, mt.leather, -s * 0.017, 0, 0, 0.026, 0.052, 0.028).rotation.set(
    0,
    -s * 0.14,
    -s * 1.79,
    'YXZ',
  )
  piece(thumb, sculpt.finger, mt.skin, -s * 0.046, 0.005, -0.011, 0.023, 0.042, 0.022).rotation.set(
    0,
    -s * 0.58,
    -s * 1.62,
    'YXZ',
  )
  piece(thumb, rounded, mt.nail, -s * 0.054, 0.008, -0.004, 0.014, 0.011, 0.0026).rotation.y = -s * 0.55
  const wrist = joint(hand, s * 0.036, -0.022, 0.055)
  const fore = joint(scene)
  piece(fore, taper, mt.skin, 0, 0.012, 0, 0.092, 0.144, 0.084)
  piece(fore, taper, mt.sleeve, 0, -0.116, 0, 0.15, 0.216, 0.148)
  for (let i = 0; i < 4; i++)
    piece(
      fore,
      taper,
      i === 2 ? mt.seam : mt.sleeve,
      0,
      -0.033 - i * 0.019,
      0,
      0.141 + i * 0.005,
      0.029,
      0.132 + i * 0.007,
    ).rotation.x = 0.055 * i
  piece(fore, taper, mt.leather, 0, 0.064, 0, 0.103, 0.048, 0.094)
  piece(fore, taper, mt.pad, 0, 0.053, 0, 0.106, 0.008, 0.097)
  for (let i = 0; i < 3; i++)
    piece(fore, ball, mt.scar, s * -0.015, 0.008 - i * 0.011, 0.043, 0.033, 0.003, 0.005).rotation.z = 0.36
  if (s < 0) {
    const watch = piece(fore, rounded, mt.pad, 0.009, 0.064, 0.045, 0.061, 0.048, 0.017)
    piece(watch, rounded, mt.dial, 0, 0, 0.53, 0.81, 0.68, 0.1)
    for (let j = 0; j < 6; j++) piece(watch, rounded, mt.pad, -0.28 + j * 0.104, 0, 0.6, 0.065, 0.32, 0.022)
    for (let j = 0; j < 4; j++) piece(watch, rounded, mt.dial, -0.28 + j * 0.104, 0, 0.62, 0.034, 0.23, 0.021)
  }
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
  for (let j = 0; j < 3; j++)
    piece(fore, ball, mt.scar, s * 0.015, 0, 0.04, 0.003, 0.062, 0.006).rotation.z = 0.13 * j
  for (let j = 0; j < 3; j++)
    piece(fore, taper, mt.wrap, 0, 0.037 - j * 0.01, 0, 0.108, 0.012, 0.102).rotation.x = 0.06 * (j - 1)
  return { hand, wrist, fore, digits, thumb, stains, s }
}
function weaponModel(parent, w, index, mt) {
  const group = joint(parent),
    model = weapons[w.id]
  const dirt = { value: 0 }
  if (model) {
    group.add(model)
    if (index === 3) model.rotation.y = Math.PI / 2
    else {
      model.position.y = [0.083, 0.206, 0.017][index]
      model.rotation.y = [1.15, 0.31, 0][index]
      if (index === 2) model.scale.set(1.15, 1.11, 1.15)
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
      wrap: finish(0x83735a),
      skin: finish(0x99735f, 0.92, 'hand'),
      nail: finish(0xa0806a, 0.74, 'hand'),
      scar: finish(0x76483b),
      leather: finish(0x382f29, 0.88),
      pad: finish(0x191c1a, 0.6),
      sleeve: finish(0x494b3b, 0.95, 'denim'),
      seam: finish(0x33372b),
      blood: finish(0x672019),
      dial: new T.MeshBasicMaterial({ color: 0x94c481 }),
    }
    this.mt = mt
    Object.assign(mt.blood, { ...surface('pool'), transparent: true, depthWrite: false, opacity: 0.75 })
    this.grip = joint(this.scene)
    this.models = arsenal.map((w, i) => weaponModel(this.grip, w, i, mt))
    this.arms = [arm(this.scene, this.grip, 1, mt), arm(this.scene, this.grip, -1, mt)]
    this.slide = weapons.pistol?.getObjectByName('service_pistol_slide_a')
    this.mag = weapons.pistol?.getObjectByName('service_pistol_magazine_loaded')
    this.muzzle = joint(this.grip, 0, 0.061, -0.174)
    const shine = new T.MeshBasicMaterial({ color: 0xffc454, toneMapped: false })
    for (let i = 0; i < 7; i++) {
      const spike = piece(this.muzzle, ball, shine, 0, 0, -0.029, 0.015, 0.137, 0.063)
      spike.rotation.z = i * 0.449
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
  reset() {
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
    this.air = false
    this.raise = 1
  }
  update(dt, p, c, n, world, camera) {
    const gripping = !!(p.hang || p.leap || p.mantle?.bar)
    if (!gripping && this.wasGripping) this.raise = 0.84
    this.wasGripping = gripping
    const k = 1 - Math.exp(-dt * 14),
      i = c.slot,
      gun = i === 3,
      heavy = i === 1 || i === 2
    const fists = i === 4
    if (c.equip > 0.175) this.raise = clamp(1 - (c.equip - 0.175) / 0.175)
    else this.raise = c.attack?.punch ? 0 : Math.max(0, this.raise - dt / 0.265)
    this.airPose = mix(this.airPose, +!!(!p.ground && !p.ladder && !p.mantle), k)
    this.reach = mix(this.reach, +!!(p.ladder || p.mantle), k)
    this.mt.leather.roughness = 0.7 - (c.dirt[i] || 0) * 0.19
    const recoil = c.recoil,
      load = c.reload ? 1 - c.reload / 1.46 : 0
    const rack = Math.sin(clamp((load - 0.72) / 0.2) * Math.PI),
      tilt = Math.sin(load * Math.PI)
    this.models.forEach((o, j) => {
      o.group.visible = !gripping && i === j
      o.dirt.value = c.dirt[j]
    })
    this.muzzle.visible = gun && c.flash > 0
    this.fire.intensity = this.muzzle.visible ? 0.43 : 0
    if (this.slide) this.slide.position.x = 0.0302 - 0.037 * (recoil + rack)
    if (this.mag) this.mag.position.y = -0.223 * Math.sin(clamp((load - 0.11) / 0.58) * Math.PI)
    const dyaw = clamp((p.yaw - this.lastYaw) * 0.29, -0.063, 0.063),
      dp = clamp((p.pitch - this.lastPitch) * 0.26, -0.052, 0.052)
    this.lastYaw = p.yaw
    this.lastPitch = p.pitch
    this.sway.lerp(pos.set(dyaw, -dp, 0), k)
    if (p.ground && this.air) this.land = 0.062
    this.air = !p.ground
    this.land *= 1 - k
    this.run = mix(
      this.run,
      +!!(p.ground && p.sprint && !c.attack && !c.reload && recoil < 0.03 && !c.block),
      k,
    )
    this.block = mix(this.block, +c.block, k)
    this.drop = mix(this.drop, p.ladder || p.mantle || p.rolling ? 1 : c.search ? 0.48 : 0, k)
    const equip = Math.sin((Math.PI * c.equip) / 0.35)
    const speed = p.ground ? clamp(Math.hypot(p.vx, p.vz) / 5) : 0
    const step = Math.sin(p.walk) * speed,
      strafe = clamp((p.vx * Math.cos(p.yaw) - p.vz * Math.sin(p.yaw)) * 0.022, -0.18, 0.18)
    const jump = p.jumped && !p.ground && !p.mantle ? clamp(p.airTime * 9) * clamp((p.vy + 8) / 3) : 0
    const rise = jump * clamp(p.vy / 6),
      fall = jump * clamp(-p.vy / 6)
    const g = this.grip
    if (!fists) {
      g.position.set(
        gun ? 0.137 : heavy ? 0.244 : 0.247,
        gun ? -0.176 : heavy ? -0.234 : -0.178,
        gun ? -0.455 : heavy ? -0.565 : -0.494,
      )
      const dir = vec.set(heavy ? 0.38 : 0.34, 1, heavy ? -1.11 : -0.91).normalize()
      if (c.attack) {
        const { direction, blend, forward, f } = swing(c.attack)
        const active = blend
        dir.lerp(direction, active).normalize()
        const x = direction.x * 0.39,
          y = direction.y * 0.29 - 0.115
        g.position.lerp(pos.set(x, y, -0.48 - 0.12 * Math.sin(f * Math.PI) - forward * 0.12), blend)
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
        g.rotateY(c.attack ? Math.sin(swing(c.attack).f * Math.PI) * 0.75 : 0)
      }
      g.position.x += this.sway.x + step * 0.014 - this.run * 0.095 - this.block * 0.05
      g.position.y +=
        this.sway.y +
        Math.sin(p.walk * 2) * speed * 0.01 +
        Math.sin(c.time * 2) * 0.004 -
        this.land -
        0.01 * clamp(p.vy, -3, 4) -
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
      if (p.wrap > 0) g.position.y -= 0.31 * Math.sin((Math.PI * p.wrap) / 0.85)
    }
    const wrapping = Math.sin((Math.PI * (p.wrap || 0)) / 0.85)
    for (const a of this.arms) {
      const right = a.s === 1
      // The free hand swings relative to the body, never around the machete handle.
      const parent = gripping || fists || (!right && (i === 0 || wrapping > 0)) ? this.scene : g
      if (a.hand.parent !== parent) parent.add(a.hand)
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
      } else if (right) {
        a.hand.position.set(0, heavy && c.attack ? 0.03 * swing(c.attack).f : 0, 0)
        if (gun) {
          a.digits[0].rotation.y = -0.58
          a.digits[0].children[0].rotation.y = 0.42
        } else for (const d of a.digits) d.children[0].rotation.y = i === 0 ? 0.23 : i === 2 ? 0.145 : 0.06
      } else if (heavy) {
        a.hand.position.set(
          0,
          (i === 1 ? 0.26 : 0.165) + (c.attack ? 0.041 * Math.sin(swing(c.attack).f * Math.PI) : 0),
          0,
        )
        a.hand.rotation.y = 0.44 + (c.attack ? swing(c.attack).f * 0.42 : 0)
      } else if (gun) {
        a.hand.position.set(
          -0.021 - rack * 0.028,
          -0.028 + 0.095 * rack - 0.23 * Math.sin(clamp((load - 0.06) / 0.65) * Math.PI),
          -0.017,
        )
        a.hand.rotation.y = 0.33
      } else {
        const pump = this.run * speed * (0.5 - 0.5 * Math.sin(p.walk))
        const lift = Math.max(jump, this.block, c.attack ? swing(c.attack).blend : 0)
        a.hand.position.set(
          -0.28 + pump * 0.056 + lift * 0.035,
          -0.36 + 0.055 * this.run + pump * 0.087 + lift * 0.12 - this.drop * 0.42 - equip * 0.28,
          -0.375 - pump * 0.093 - lift * 0.066,
        )
        a.hand.rotation.set(-0.28 + pump * 0.28, 0.44, -0.59 + pump * 0.22)
      }
      for (let j = 0; j < a.stains.length; j++)
        a.stains[j].visible = state.gore && c.dirt[i] * a.stains.length > j
      const end = a.wrist.getWorldPosition(pos)
      const shrug = p.hang
        ? Math.sin(c.time * 3.25) * 0.014 +
          0.014 * Math.sin(2 * p.hang.step) * p.hang.shimmy +
          (p.stamina < 30 ? 0.006 * Math.sin(c.time * 37) : 0)
        : 0
      base.set(a.s * 0.34, -0.411 + shrug, -0.038)
      const v = vec.copy(end).sub(base)
      a.fore.position.lerpVectors(base, end, 0.713)
      a.fore.scale.y = v.length() / 0.304
      a.fore.quaternion.setFromUnitVectors(up, v.normalize())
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
