import * as T from 'three'
import { clamp, fuelStops, smooth } from '../core/config.js'
import { state } from '../core/state.js'
import { clearAt, floorAt, eyes, aim, trace } from '../combat/queries.js'
import { getTerrainHeight as H } from '../world/terrain.js'
import { buildCar, bodyParts, driverHands } from './model.js'
import { RoadHunt } from './hunt.js'
import { move, collide, resetCar, grass, suspension } from './physics.js'

const V = T.Vector3,
  sin = Math.sin,
  cos = Math.cos,
  abs = Math.abs
const local = new V(),
  dir = new V(),
  pt = new V(),
  q = new T.Quaternion(),
  e = new T.Euler()
const ray = new T.Ray(),
  panel = new T.Box3(new V(-0.96, 0.49, -0.84), new V(-0.74, 1.54, 0.24))
const duration = 1.92
const seat = new V(-0.38, 1.395, 0.267)
const ease = (t, a, b) => smooth((t - a) / (b - a))

// Only parked cars participate in the static collision and trace grid.
function park(car, space, enabled) {
  for (const b of car.boxes) {
    space.visit(b.x0, b.z0, b.x1, b.z1, (k) => {
      const cell = space.cells.get(k),
        i = cell.indexOf(b)
      if (i >= 0) cell.splice(i, 1)
      if (!cell.length) space.cells.delete(k)
    })
  }
  car.boxes.length = 0
  if (!enabled) return
  for (let i = -2; i <= 2; i++) {
    const x = car.x + 0.88 * i * sin(car.yaw),
      z = car.z + 0.88 * i * cos(car.yaw)
    const w = 1.63 * abs(cos(car.yaw)) + 0.87 * abs(sin(car.yaw)),
      d = 1.63 * abs(sin(car.yaw)) + 0.87 * abs(cos(car.yaw))
    car.boxes.push(space.box(x, car.y - 0.16, z, w, abs(i) === 2 ? 1.29 : 1.92, d, 'metal', { car }))
  }
}
class Tracks {
  dummy = new T.Object3D()
  next = 0
  gap = 0
  constructor(scene) {
    this.mesh = new T.InstancedMesh(
      new T.PlaneGeometry(0.195, 0.32),
      new T.MeshBasicMaterial({
        color: 0x292118,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
      720,
    )
    this.mesh.count = 0
    this.mesh.frustumCulled = false
    scene.add(this.mesh)
  }
  tick(car, dt) {
    if ((this.gap += abs(car.speed) * dt) < 0.31) return
    this.gap -= 0.31
    for (const side of [-0.75, 0.75]) {
      const x = car.x + side * cos(car.yaw) + 1.26 * sin(car.yaw),
        z = car.z - side * sin(car.yaw) + 1.26 * cos(car.yaw)
      if (!grass(x, z)) continue
      const o = this.dummy
      o.position.set(x, H(x, z) + 0.023, z)
      dir.set(H(x - 0.17, z) - H(x + 0.17, z), 0.34, H(x, z - 0.17) - H(x, z + 0.17)).normalize()
      o.quaternion.setFromUnitVectors(T.Object3D.DEFAULT_UP, dir)
      o.rotateY(car.yaw)
      o.rotateX(-Math.PI / 2)
      o.updateMatrix()
      this.mesh.setMatrixAt(this.next++ % 720, o.matrix)
      this.mesh.count = Math.min(720, this.next)
      this.mesh.instanceMatrix.needsUpdate = true
    }
  }
}

export class Driving {
  active = null
  outside = new V()
  gaze = new T.Quaternion()
  time = 0
  constructor(c, scene, source, audio) {
    this.c = c
    this.audio = audio
    const parts = bodyParts(source)
    this.cars = fuelStops.map(() => ({ ...buildCar(scene, parts), boxes: [] }))
    this.hands = driverHands(scene, c.model.arms[0].kor.geometry)
    this.tracks = new Tracks(scene)
    this.reset()
  }
  reset() {
    this.leave()
    this.hunt = new RoadHunt()
    this.cars.forEach((car, i) => {
      resetCar(car, fuelStops[i])
      park(car, this.c.space, true)
      this.pose(car, 0)
    })
    this.tracks.mesh.count = this.tracks.next = this.tracks.gap = 0
  }
  leave() {
    const car = this.active
    if (!car) return
    car.speed = car.steer = 0
    car.lean = car.dive = car.heave = car.load = car.lateral = car.bump = 0
    car.leanRate = car.diveRate = car.heaveRate = car.throttle = car.brake = car.boost = 0
    this.time = 0
    this.pose(car, 0)
    this.active = null
    this.exiting = false
    this.prompt = ''
    const p = this.c.p
    p.inCar = false
    document.body.classList.remove('driving')
    p.yaw = this.yaw
    p.pitch = this.pitch
    p.x = this.outside.x
    p.z = this.outside.z
    p.y = this.outside.y - p.eye
    p.ground = true
    p.cool = 0.28
    p.prompt = ''
    this.c.input.clear()
    park(car, this.c.space, true)
    for (const hand of this.hands) hand(car, this.c.camera, 0, 0)
    this.engine(false)
  }
  focus() {
    const { p, space, input, inventory } = this.c
    this.prompt = ''
    if (!p.ground || p.ladder || p.hang || p.mantle || p.leap || p.slide || p.rolling || p.flying) return
    for (const car of this.cars) {
      if (abs(p.x - car.x) > 3 || abs(p.z - car.z) > 3) continue
      const eye = eyes(p),
        direction = aim(p)
      car.root.worldToLocal(local.copy(eye))
      if (local.x > -0.86 || abs(local.z + 0.24) > 1.35) continue
      dir.copy(direction).applyQuaternion(q.copy(car.root.quaternion).invert())
      if (dir.x < 0.36 || !ray.set(local, dir).intersectBox(panel, pt) || pt.distanceTo(local) > 2.1) continue
      const wall = trace(space, eye, direction, pt.distanceTo(local))
      if (wall.material && wall.solid?.car !== car) continue
      this.prompt = '[E] Araca bin'
      if (!input.take('KeyE')) return
      this.c.cancel()
      this.c.lootWorld.stopFocus()
      this.c.reload = this.c.zoom = this.c.aimTime = this.c.drawAmount = 0
      this.outside.copy(eye)
      this.yaw = p.yaw
      this.pitch = p.pitch
      this.gaze.setFromEuler(e.set(p.pitch, p.yaw, 0, 'YXZ'))
      p.inCar = true
      p.vx = p.vz = p.vy = 0
      p.sprint = false
      p.prompt = ''
      document.body.classList.add('driving')
      this.active = car
      this.time = 0
      this.exiting = false
      park(car, space, false)
      return
    }
    for (const stop of fuelStops) {
      if (abs(p.x - stop.x) > 8 || abs(p.z - stop.z) > 10) continue
      const hit = trace(space, eyes(p), aim(p), 2.45)
      const sale = hit.solid?.checkout
      if (!sale) continue
      const [id, price, name] = sale === true ? ['bandage', 2, 'Sargı'] : sale
      this.prompt = '[E] ' + price + ' Hurda Metal → 1 ' + name
      if (input.take('KeyE')) this.c.say(inventory.exchange({ metal: price }, id))
      return
    }
  }
  exit(car) {
    if (abs(car.speed) > 0.65) {
      this.c.say('İnmek için önce dur')
      return
    }
    const { p, space } = this.c
    for (const dz of [0.4, -0.4, 1.45, -1.55]) {
      const x = car.x - 1.79 * cos(car.yaw) + dz * sin(car.yaw),
        z = car.z + 1.79 * sin(car.yaw) + dz * cos(car.yaw)
      const y = floorAt(space, x, car.y + 0.42, z, 0.33)
      if (abs(y - car.y) > 0.68 || !clearAt(space.nearby(x, z), x, y, z, 1.87, 0.41)) continue
      this.outside.set(x, y + p.eye, z)
      this.pitch = -0.27
      this.yaw = car.yaw - 1.29
      this.gaze.setFromEuler(e.set(this.pitch, this.yaw, 0, 'YXZ'))
      this.exiting = true
      car.speed = 0
      return
    }
    this.c.say('Sürücü tarafında yer yok')
  }
  tick(dt) {
    const { p, input, space, ai } = this.c
    if (!this.active) this.focus()
    const car = this.active
    this.hunt.tick(
      dt,
      car && this.time === duration && !this.exiting && !p.flying ? car : null,
      this.c,
      this.audio,
    )
    if (!car) return false
    if (p.flying) {
      this.outside.set(car.x, car.y + 2.3 + p.eye, car.z)
      this.yaw = p.yaw
      this.pitch = p.pitch
      this.leave()
      return false
    }
    const use = input.take('KeyE')
    input.take('Space')
    if (input.take('KeyT')) p.light = !p.light
    if (this.time < duration || this.exiting) {
      const old = this.time
      this.time = clamp(old + dt * (this.exiting ? -1 : 1), 0, duration)
      if (this.time === 0) {
        this.leave()
        return true
      }
      if (
        this.audio.ctx &&
        ((old < 0.34 && this.time >= 0.34) ||
          (old < 1.68 && this.time >= 1.68) ||
          (old > 1.68 && this.time <= 1.68) ||
          (old > 0.34 && this.time <= 0.34))
      ) {
        this.audio.tone(158, 42, 0.18, 0.17)
        this.audio.noise(810, 0.16, 0.097)
      }
      this.prompt = ''
      const settle = this.exiting ? 1 - Math.exp(-dt * 15) : 1
      p.yaw += (car.yaw - p.yaw) * settle
      p.pitch += (-0.216 - p.pitch) * settle
      if (this.exiting) {
        car.steer *= Math.exp(-dt * 9)
        car.load = car.lateral = car.brake = car.throttle = car.boost = 0
        car.bump *= Math.exp(-dt * 6)
        suspension(car, dt)
      }
      if (this.time === duration)
        this.c.say(
          'W/S  Gaz ve geri  ·  Shift  Hızlan  ·  A/D  Dön  ·  Boşluk  Fren  ·  H  Korna  ·  E  İn',
          4,
        )
    } else {
      if (use) this.exit(car)
      const look = clamp(p.yaw - car.yaw, -1.53, 1.53)
      const wall = this.exiting ? 0 : move(car, input, space, dt)
      const impact = collide(car, ai)
      if ((impact || wall > 2) && this.audio.ctx) {
        this.audio.tone(116, 32, 0.31, 0.24)
        this.audio.noise(317, 0.42, 0.17)
      }
      this.tracks.tick(car, dt)
      p.yaw = car.yaw + look
      p.pitch = clamp(p.pitch, -1.39, 0.41)
      this.prompt = abs(car.speed) < 0.65 ? '[E] Araçtan in' : ''
    }
    p.x = car.x + seat.x * cos(car.yaw) + seat.z * sin(car.yaw)
    p.z = car.z - seat.x * sin(car.yaw) + seat.z * cos(car.yaw)
    p.y = car.y
    p.fx = -sin(p.yaw)
    p.fz = -cos(p.yaw)
    return true
  }
  engine(on) {
    const { ctx, master } = this.audio
    if (!ctx) return
    if (on && !this.motor) {
      const osc = ctx.createOscillator(),
        amp = ctx.createGain(),
        filter = ctx.createBiquadFilter()
      osc.type = 'sawtooth'
      filter.frequency.value = 155
      amp.gain.value = 0
      osc.connect(filter).connect(amp).connect(master)
      osc.start()
      this.motor = { osc, amp, filter }
    }
    if (!this.motor) return
    const { osc, amp, filter } = this.motor,
      t = ctx.currentTime
    const speed = abs(this.active?.speed || 0),
      rev = speed / (1 + 0.49 * Math.floor(speed / 9))
    const boost = this.active?.boost || 0
    osc.frequency.setTargetAtTime(33 + rev * 5 + boost * 12, t, 0.095)
    filter.frequency.setTargetAtTime(105 + rev * 16 + boost * 64, t, 0.15)
    amp.gain.setTargetAtTime(on ? 0.068 + rev * 0.003 : 0, t, 0.07)
  }
  pose(car, open) {
    car.root.position.set(car.x, car.y, car.z)
    car.root.rotation.set(car.pitch, car.yaw, car.roll, 'YXZ')
    car.suspension.rotation.set(car.dive, 0, car.lean)
    car.suspension.position.y = 0.5 + car.heave
    car.legs(car, this.active === car ? ease(this.time, 1.1, 1.52) : 0)
    car.door.rotation.y = -open * 1.13
    car.wheel.rotation.z = car.steer * 2.21
    const curvature = Math.tan(car.steer) / 2.7
    car.wheels.forEach((o, i) => {
      const steer = i < 2 ? Math.atan((2.7 * curvature) / (1 + o.position.x * curvature)) : 0
      o.rotation.set(car.spin, steer, 0, 'YXZ')
    })
    car.gauges[0].rotation.z = -2.35 - (abs(car.speed) * 3.6 * Math.PI) / 80
    car.gauges[1].rotation.z =
      -2.35 -
      (this.active === car ? 0.72 + (abs(car.speed) * 0.21) / (1 + 0.48 * Math.floor(abs(car.speed) / 9)) : 0)
    car.root.updateMatrixWorld(true)
  }
  draw(cam) {
    const car = this.active,
      t = this.time
    for (const o of this.cars) {
      o.root.visible = o === car || o.root.position.distanceToSquared(cam.position) < cam.far ** 2
      o.cabin.visible = o === car || o.root.position.distanceToSquared(cam.position) < 24 ** 2
    }
    if (!car) return
    this.engine(state.mode === 'play' && t > 1.62)
    const open = ease(t, 0.34, 0.88) * (1 - ease(t, 1.29, 1.71))
    this.pose(car, open)
    car.display(car, this.hunt)
    const approach = ease(t, 0, 0.31),
      pull = ease(t, 0.32, 0.87),
      sit = ease(t, 0.84, 1.44)
    local.set(-1.47 - 0.48 * pull, 1.437 - 0.065 * pull, 0.4 + 0.04 * pull)
    car.root.localToWorld(local)
    cam.position.lerpVectors(this.outside, local, approach)
    local.copy(seat)
    const f = state.elapsed
    const strength = this.c.feedback.reduced ? 0.24 : 1
    local.y += (sin(f * 49) * car.bump * 0.044 + car.heave * 0.52 - car.lean * 0.19) * strength
    local.z += (car.dive * 0.63 + sin(f * 36) * car.bump * 0.047) * strength
    local.z -= 0.095 * ease(-this.c.p.pitch, 0.48, 1.12)
    local.x += car.lateral * 0.046 * strength
    car.root.localToWorld(local)
    cam.position.lerp(local, sit)
    cam.position.y -= 0.167 * sin(Math.PI * sit)
    pt.set(0, 0, 0)
    car.handle.getWorldPosition(pt)
    cam.lookAt(pt)
    cam.quaternion.slerp(this.gaze, 1 - approach)
    const tilt = car.bump * strength
    q.copy(car.root.quaternion).multiply(
      localTurn.setFromEuler(
        e.set(
          this.c.p.pitch + car.dive * 0.31 * strength + 0.047 * tilt * sin(f * 41),
          this.c.p.yaw - car.yaw + car.lateral * 0.034 * strength,
          0.054 * tilt * sin(f * 35) + car.lean * 0.29 * strength,
          'YXZ',
        ),
      ),
    )
    cam.quaternion.slerp(q, ease(t, 0.66, 1.42))
    const reach = ease(t, 0.02, 0.32) * (1 - ease(t, 0.65, 0.92))
    for (const hand of this.hands) hand(car, cam, reach, ease(t, 1.22, 1.82))
  }
}
const localTurn = new T.Quaternion()
