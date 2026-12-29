import * as T from 'three'
import { Actor, haloMap } from './cast.js'
import { Arena } from './arena.js'
import { emit, state } from '../core/state.js'
import { smooth, mix } from '../core/config.js'

const cues = [
  [0.1, 'pulse'],
  [0.87, 'pulse'],
  [1.27, 'blunt'],
  [2.5, 'walker'],
  [3.64, 'heave'],
  [4.68, 'leather'],
  [6.98, 'pulse'],
  [7.85, 'wake'],
  [9.13, 'pulse'],
]
const target = new T.Vector3()
const half = Math.PI / 2
// Apply a direction in the moving group's local space, preserving the authored bone lengths.
const frame = new T.Quaternion(),
  inverse = new T.Quaternion(),
  turnBone = new T.Quaternion()
const from = new T.Vector3(),
  to = new T.Vector3()
function pointBone(a, part, end, x, y, z, weight) {
  if (!weight) return
  const bone = a.bones[part]
  bone.parent.getWorldQuaternion(inverse).invert()
  from.copy(a.bones[end].position).normalize().applyQuaternion(bone.quaternion)
  to.set(x, y, z).normalize().applyQuaternion(frame).applyQuaternion(inverse)
  turnBone.setFromUnitVectors(from, to).multiply(bone.quaternion)
  bone.quaternion.slerp(turnBone, weight)
}
function bindPose(a) {
  a.bones = {}
  a.root.traverse((o) => {
    if (o.isBone) a.bones[o.name] = o
  })
  a.joints = [
    'Spine',
    'Chest',
    'Head',
    'ArmL',
    'ArmR',
    'ForeL',
    'ForeR',
    'ThighL',
    'ThighR',
    'ShinL',
    'ShinR',
  ].map((id) => a.bones[id])
  a.base = a.joints.map((j) => j.quaternion.clone())
}
function sample(a, dt) {
  for (let k = 0; k < a.joints.length; k++) a.joints[k].quaternion.copy(a.base[k])
  a.mixer.update(dt)
  for (let k = 0; k < a.joints.length; k++) a.base[k].copy(a.joints[k].quaternion)
}
function contact(parent, w, d) {
  const shade = new T.Mesh(
    new T.PlaneGeometry(w, d),
    new T.MeshBasicMaterial({
      map: haloMap(),
      color: 0x0c0709,
      transparent: true,
      depthWrite: false,
      opacity: 0.83,
    }),
  )
  shade.rotation.x = -half
  parent.add(shade)
  return shade
}
export class Rescue {
  constructor(view) {
    this.view = view
    this.reel = document.getElementById('reel')
    this.caption = document.getElementById('caption')
    this.iris = document.getElementById('iris')
    this.stage = new T.Group()
    this.stage.visible = false
    view.scene.add(this.stage)
    this.team = new T.Group()
    this.pivot = new T.Group()
    this.player = new Actor('pars')
    bindPose(this.player)
    this.player.root.position.y = -0.91
    this.pivot.add(this.player.root)
    this.carriers = [new Actor('walker'), new Actor('walker')]
    this.shadow = contact(this.team, 3.7, 1.65)
    for (const a of this.carriers) {
      a.shadow = contact(this.team, 1.5, 0.87)
      bindPose(a)
    }
    this.team.add(this.pivot, ...this.carriers.map((a) => a.root))
    this.light = new T.PointLight(0xffceab, 8, 7, 1.6)
    this.light.position.set(-1.6, 2.7, 2)
    this.rim = new T.PointLight(0, 14, 9, 1.55)
    this.rim.position.set(1.3, 2.2, -2.1)
    this.stage.add(this.team, this.light, this.rim)
  }
  begin(b, p) {
    this.time = this.cue = 0
    this.arena ??= new Arena()
    this.boss = b
    this.reel.hidden = false
    this.caption.textContent = 'KAOS ARENASI'
    this.stage.visible = true
    const angle = Math.atan2(p.x - b.x, p.z - b.z)
    const dx = p.x - b.site.x,
      dz = p.z - b.site.z
    const k = Math.min(1, 10 / (Math.hypot(dx, dz) || 1))
    this.stage.position.set(b.site.x + dx * k, b.site.h + 0.03, b.site.z + dz * k)
    this.stage.rotation.y = angle
    this.stage.updateMatrixWorld(true)
    this.rim.color.set(b.site.color)
    b.cue.visible = b.line.visible = b.fill.visible = b.sparks.visible = b.aura.visible = false
    b.actor.root.position.set(-2.2, 0, -5.6).applyMatrix4(this.stage.matrixWorld)
    b.actor.root.rotation.set(0, angle + 0.3, 0)
    b.actor.play('taunt', 3)
    this.player.reset()
    this.player.joints.forEach((j, index) => this.player.base[index].copy(j.quaternion))
    this.player.play('collapse', 1.42)
    for (const [i, a] of this.carriers.entries()) {
      a.reset()
      a.joints.forEach((j, index) => a.base[index].copy(j.quaternion))
      a.play('walk')
      a.current.time = i * 0.37
      a.root.scale.setScalar(0.74)
    }
  }
  carry(t, dt, camera) {
    const fall = smooth((t - 0.29) / 1.04),
      approach = smooth((t - 1.24) / 2.1)
    const bend = smooth((t - 2.89) / 0.7),
      lift = smooth((t - 3.55) / 1.02)
    const turn = smooth((t - 4.54) / 1.18),
      march = Math.max(0, t - 4.6)
    const bob = lift * 0.033 * Math.sin(march * 11.6)
    const sway = turn * Math.sin(march * 5.8 - 0.57)
    const impact = Math.sin(Math.PI * smooth((t - 1.21) / 0.26))
    const heave = Math.sin(Math.PI * smooth((t - 4.21) / 0.59))
    const { team, pivot, boss } = this
    boss.actor.mixer.update(dt)
    if (t >= 3 && boss.actor.current !== boss.actor.clips.idle) boss.actor.play('idle', null, 0.6)
    sample(this.player, dt)
    // A single moving frame keeps the unconscious survivor across both backs through the turn.
    team.rotation.y = half * turn
    team.position.set(march * 2.03 * turn, 0, 0.63 * turn)
    const drop = smooth((t - 0.48) / 0.86)
    pivot.position.set(
      0.13 * fall,
      0.91 - 0.724 * drop + 0.863 * lift + bob + 0.028 * heave,
      -0.066 * lift + 0.021 * sway,
    )
    this.shadow.position.set(0.13, 0.003, 0)
    this.shadow.material.opacity = (0.42 + drop * 0.52) * (1 - lift * 0.6)
    pivot.rotation.set(
      -half * fall + 0.13 * lift + 0.03 * sway,
      0.1 * fall,
      -half * fall + 0.11 * fall - 0.23 * lift,
      'YXZ',
    )
    this.team.getWorldQuaternion(frame)
    const relax = smooth((t - 0.77) / 0.63)
    // The unconscious head and hands lag behind the lift and the carriers'
    // footsteps. Both carriers still share a single reference for the load.
    this.player.bones.Head.rotateZ(-0.17 * relax + 0.09 * impact - 0.085 * heave + 0.05 * sway)
    this.player.bones.Chest.rotateY(0.072 * impact + 0.04 * sway)
    for (const side of ['L', 'R']) {
      const sign = side === 'L' ? 1 : -1
      const arm = 'Arm' + side,
        fore = 'Fore' + side
      pointBone(this.player, arm, fore, -0.71, -0.04 - 0.91 * lift, sign * (0.8 - 0.42 * lift), relax)
      pointBone(
        this.player,
        fore,
        'Palm' + side,
        -0.93 + 0.65 * lift,
        -0.04 - 1.01 * lift,
        sign * 0.32 + 0.11 * sway - sign * 0.085 * heave,
        relax,
      )
      pointBone(this.player, 'Thigh' + side, 'Shin' + side, -1, 0.12 - 0.04 * sign, sign * 0.14, relax)
      pointBone(
        this.player,
        'Shin' + side,
        'Foot' + side,
        -1,
        -0.34 + 0.05 * sign - lift * 0.72,
        sign * 0.14,
        relax,
      )
    }
    for (let i = 0; i < 2; i++) {
      const a = this.carriers[i],
        s = i * 2 - 1
      const stoop = bend - 0.44 * lift
      sample(a, dt * (1.38 - 0.99 * bend + 1.15 * lift))
      a.shadow.visible = a.root.visible = t > 1
      a.root.position.set(
        0.13 + s * (0.35 + 2.86 * (1 - approach)),
        -0.022,
        -2.55 * (1 - approach) - 0.41 * approach + 0.37 * lift,
      )
      a.shadow.position.set(a.root.position.x, 0.005, a.root.position.z)
      a.root.rotation.set(0, -s * 0.86 * (1 - approach) + s * 0.08, 0)
      a.bones.Spine.rotation.x += stoop * 1.36
      a.bones.Chest.rotateZ(-0.07 * s * bend + 0.04 * sway)
      a.bones.Head.rotateY(-s * 0.22 * (approach - lift) + 0.039 * sway)
      a.bones.Head.rotateX(-0.16 * heave + 0.034 * Math.sin(t * 6 + i))
      for (const side of ['L', 'R']) {
        const sign = side === 'L' ? 1 : -1
        pointBone(a, 'Arm' + side, 'Fore' + side, 0.37 * sign, -1 + 1.31 * lift, 0.4 - 1.39 * lift, bend)
        pointBone(a, 'Fore' + side, 'Palm' + side, -0.35 * sign, -1 + 1.94 * lift, 0.31 - 0.58 * lift, bend)
      }
    }
    const push = smooth(t / 2),
      wide = smooth((t - 1.68) / 2.4)
    camera.position
      .set(
        1.32 - 2 * push,
        1.47 + 0.55 * push - 0.99 * wide - 0.049 * impact,
        3.08 - 0.67 * push + 1.6 * wide,
      )
      .applyMatrix4(this.stage.matrixWorld)
    camera.lookAt(
      target
        .set(0.08 + turn * 0.44, 1.05 - 0.75 * fall + 0.54 * lift, 0)
        .applyMatrix4(this.stage.matrixWorld),
    )
    camera.rotateZ(-0.106 * Math.sin(fall * Math.PI) + 0.027 * fall)
    camera.fov = 45 + 6 * wide
  }
  render(dt, world, atmosphere, p) {
    const { camera, renderer, scene } = this.view
    const t = (this.time += dt)
    while (this.cue < cues.length && t >= cues[this.cue][0]) emit('sound', cues[this.cue++][1])
    const blink = smooth((t - 8.7) / 0.27) * (1 - smooth((t - 8.97) / 0.47))
    const black = Math.max(
      smooth((t - 6.78) / 0.67) * (1 - smooth((t - 7.88) / 0.92)),
      blink * 0.84,
      smooth((t - 12.19) / 0.69),
    )
    this.reel.style.setProperty('--lid', 9 + black * 42 + '%')
    this.iris.style.opacity = black
    this.caption.style.opacity = smooth((t - 10.28) / 0.61) * (1 - smooth((t - 11.9) / 0.62))
    if (t < 7.66) {
      this.carry(t, dt, camera)
      camera.updateProjectionMatrix()
      world.cull(camera.position.x, camera.position.z)
      atmosphere(dt, p)
      renderer.render(scene, camera)
    } else {
      if (this.stage.visible) {
        this.stage.visible = false
        renderer.shadowMap.needsUpdate = true
      }
      const up = smooth((t - 8.43) / 3.08)
      camera.position.set(-0.6 + 0.62 * up, 0.21 + 1.43 * up, 7.6 - up * 0.73)
      camera.rotation.set(
        mix(0.15, -0.12, up) + 0.061 * Math.sin(t * 3) * (1 - up),
        0.49 - 0.86 * smooth((t - 8.5) / 4),
        0.77 * (1 - up),
        'YXZ',
      )
      camera.fov = 65 + 9 * up
      camera.updateProjectionMatrix()
      // The camera belongs to the overworld, so rendering a separate scene does not update it.
      camera.updateMatrixWorld(true)
      this.arena.update(dt, state.quality === 'high' ? 2 : state.quality === 'medium' ? 1 : 0)
      renderer.toneMappingExposure = 1.14
      renderer.render(this.arena.scene, camera)
    }
    if (t >= 13) {
      this.reel.hidden = true
      renderer.shadowMap.needsUpdate = true
      return true
    }
    return false
  }
}
