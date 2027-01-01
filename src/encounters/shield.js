import * as T from 'three'
import { police, clamp, smooth } from '../core/config.js'
import { emit } from '../core/state.js'
import { materials } from '../core/assets.js'
import { V, eyes, trace, visible, clearAt } from '../combat/queries.js'
import { shieldRig } from './shieldRig.js'

const home = police[0]
const site = { id: 'shield', name: home.name, x: home.x, z: home.z + 12.5, h: home.h + 0.07, hp: 2400 }
const ray = new T.Raycaster(),
  hits = [],
  v = new V(),
  delta = new V()
const warning = {
  raise: 'Kalkan darbesi · Yana kaç',
  slam: 'Şok dalgası',
  recover: 'Sırtı açık · Arkasına geç',
  aim: 'Beton fırlatıyor',
  throw: 'Yana kaç',
  stagger: 'Sarsıldı',
}
function blockLabel() {
  const canvas = document.createElement('canvas')
  canvas.width = 384
  canvas.height = 84
  const ctx = canvas.getContext('2d')
  ctx.font = 'bold 54px Arial'
  ctx.textAlign = 'center'
  ctx.lineWidth = 9
  ctx.strokeStyle = '#251609'
  ctx.strokeText('BLOKLANDI', 192, 64)
  ctx.fillStyle = '#ffcc74'
  ctx.fillText('BLOKLANDI', 192, 64)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  const s = new T.Sprite(
    new T.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }),
  )
  s.renderOrder = 8
  return s
}
export class ShieldBoss {
  boss = true
  site = site
  missing = {}
  constructor(encounters, scene, { source, driving, audio }) {
    this.encounters = encounters
    this.c = encounters.combat
    this.p = this.c.p
    this.audio = audio
    this.driving = driving
    this.actor = shieldRig(source)
    this.chunk = new T.Mesh(new T.DodecahedronGeometry(0.44, 0), materials.cement)
    this.chunk.scale.set(1.27, 0.77, 0.81)
    this.chunk.castShadow = true
    this.velocity = new V()
    this.target = new V()
    this.label = blockLabel()
    this.ring = new T.Mesh(
      new T.RingGeometry(0.92, 1, 72),
      new T.MeshBasicMaterial({
        color: 0xffad51,
        side: T.DoubleSide,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    )
    this.ring.rotation.x = -Math.PI / 2
    scene.add(this.actor.root, this.chunk, this.label, this.ring)
    this.reset()
  }
  reset() {
    this.dead = false
    this.health = site.hp
    this.x = site.x
    this.z = site.z
    this.y = site.h
    this.angle = this.flash = this.stagger = this.step = this.walk = this.time = this.ramDelay = 0
    this.hide()
  }
  hide() {
    if (this.active) {
      this.encounters.panel.hidden = true
      this.encounters.panel.classList.remove('shieldBoss')
    }
    this.active =
      this.actor.root.visible =
      this.ring.visible =
      this.chunk.visible =
      this.label.visible =
        false
    this.phase = 'walk'
    this.t = 0
    this.cool = 0.68
    this.wave = this.blockTime = 0
    this.air = false
  }
  begin(phase) {
    this.phase = phase
    this.t = 0
  }
  closest(origin, direction, max) {
    if (!this.active || this.dead || origin.distanceToSquared(this.actor.root.position) > (max + 4) ** 2)
      return
    ray.set(origin, direction)
    ray.far = max
    hits.length = 0
    ray.intersectObjects([this.actor.model, this.actor.weak], false, hits)
    const hit = hits[0]
    if (!hit) return
    const dx = origin.x - this.x,
      dz = origin.z - this.z
    const facing =
      (dx * Math.sin(this.angle) + dz * Math.cos(this.angle)) / Math.max(0.001, Math.hypot(dx, dz))
    return {
      actor: this,
      point: hit.point,
      distance: hit.distance,
      zone: 'torso',
      blocked: facing > 0.43,
      critical: facing < -0.34 || hit.object === this.actor.weak,
    }
  }
  strike(hit, dir, weapon) {
    if (!this.active || this.dead) return
    if (hit.blocked) {
      if (this.blockTime < 0.46) {
        this.c.fx.puff(hit.point, 0xffc564, 10, delta.copy(dir).negate(), 0.026, 0.29, 9)
        if (this.audio.ctx) {
          this.audio.tone(735, 605, 0.32, 0.099)
          this.audio.tone(1720, 1550, 0.185, 0.048)
          this.audio.noise(3300, 0.22, 0.1, 'highpass')
        }
      }
      this.blockTime = 0.54
      this.label.position.copy(hit.point)
      this.label.position.y += 0.23
      this.label.scale.set(1, 0.22, 1).multiplyScalar(clamp(hit.distance * 0.35, 0.72, 6))
      this.label.visible = true
      return
    }
    this.damage(weapon.damage * (hit.critical ? 2 : 1))
    this.c.fx.puff(
      hit.point,
      hit.critical ? 0xff741d : 0xa18b74,
      hit.critical ? 10 : 4,
      delta.copy(dir).negate(),
      0.025,
    )
  }
  damage(amount) {
    this.health = Math.max(0, this.health - amount)
    this.flash = 0.18
    if (this.health) return
    this.dead = true
    this.air = false
    this.chunk.visible = this.ring.visible = this.label.visible = false
    this.wave = this.blockTime = 0
    this.encounters.panel.hidden = true
    this.begin('death')
    this.c.rage = 50
    this.p.health = this.p.maxHealth
    emit('sound', 'shatter')
    this.c.fx.puff(eyes(this, 1.5), 0xff6331, 26, undefined, 0.085, 0.83, 6)
    this.encounters.rewards.spawn({ ...site, x: site.x + (this.p.x > site.x ? -8 : 8) })
  }
  vehicle() {
    const car = this.driving.active
    if (!car || Math.abs(car.y - this.y) > 2) return
    const dx = this.x - car.x,
      dz = this.z - car.z,
      c = Math.cos(car.yaw),
      s = Math.sin(car.yaw)
    const side = dx * c - dz * s,
      front = -dx * s - dz * c
    if (Math.abs(side) > 1.68 || Math.abs(front) > 3.06 || front * car.speed <= 0) return
    const speed = Math.abs(car.speed)
    car.speed = -Math.sign(car.speed) * Math.min(5, speed * 0.36)
    if (speed < 2 || this.ramDelay > 0) return
    this.ramDelay = 1.55
    car.bump = clamp(speed * 0.091, 0.37, 1)
    car.diveRate -= Math.sign(front) * 0.91
    this.stagger = 0.54
    if (!this.air) this.chunk.visible = false
    if (this.phase !== 'recover') this.begin('stagger')
    emit('sound', 'impact')
    this.damage(clamp(speed * 7, 24, 155))
  }
  hurt(amount, x, z, push) {
    const p = this.p
    if (p.dodging || p.flying || p.health <= 0) return
    this.c.ai.hurt(amount)
    if (p.inCar) {
      const car = this.driving.active
      if (car) {
        car.bump = 0.95
        car.speed *= 0.61
      }
    } else {
      const k = push / Math.max(0.1, Math.hypot(p.x - x, p.z - z))
      p.pushX = (p.x - x) * k
      p.pushZ = (p.z - z) * k
    }
  }
  slam() {
    this.begin('recover')
    this.wave = 0.01
    this.crossed = false
    this.ring.position.set(this.x, this.y + 0.052, this.z)
    this.ring.visible = true
    this.c.fx.puff(this.ring.position, 0xc6b494, 21, undefined, 0.115, 0.6, 3)
    emit('sound', 'shatter')
    if (this.audio.ctx) this.audio.tone(106, 30, 0.46, 0.28)
  }
  waveTick(dt) {
    if (!this.wave) return
    const p = this.p,
      r = (this.wave += dt * 10.8)
    this.ring.scale.setScalar(r)
    this.ring.material.opacity = 0.94 - 0.68 * smooth(r / 7.2)
    if (!this.crossed && Math.hypot(p.x - this.x, p.z - this.z) <= r + 0.28) {
      this.crossed = true
      if (Math.abs(p.y - this.y) < 0.9 && visible(this.c.space, eyes(this, 0.8), eyes(p, 0.76)))
        this.hurt(32, this.x, this.z, 17)
    }
    if (r >= 7.2) {
      this.wave = 0
      this.ring.visible = false
    }
  }
  launch() {
    this.air = true
    const start = this.chunk.position
    const flight = clamp(start.distanceTo(this.target) / 17, 0.66, 1.85)
    this.velocity.subVectors(this.target, start).divideScalar(flight)
    this.velocity.y += 9 * flight
    this.life = flight + 0.62
    emit('sound', 'vault')
  }
  projectile(dt) {
    if (!this.air) return
    const p = this.p,
      rock = this.chunk,
      pos = rock.position
    delta.copy(this.velocity).multiplyScalar(dt)
    delta.y -= 9 * dt * dt
    this.velocity.y -= 18 * dt
    const wall = trace(this.c.space, pos, v.copy(delta).normalize(), delta.length() + 0.21)
    if (wall.material) pos.copy(wall.point)
    else pos.add(delta)
    rock.rotation.x += dt * 5
    rock.rotation.z += dt * 3
    const touch =
      Math.hypot(p.x - pos.x, p.z - pos.z) < (p.inCar ? 1.39 : 0.65) &&
      pos.y > p.y - 0.1 &&
      pos.y < p.y + 1.96
    if (!wall.material && !touch && (this.life -= dt) > 0) return
    this.air = rock.visible = false
    this.c.fx.puff(pos, 0xc4b393, 19, undefined, 0.115, 0.53, 4)
    emit('sound', 'impact')
    if (
      eyes(p, 0.85).distanceTo(pos) < 2.25 &&
      visible(this.c.space, v.copy(pos).lerp(eyes(this, 1.4), 0.02), eyes(p, 0.85))
    )
      this.hurt(25, this.x, this.z, 9)
  }
  tick(dt) {
    const p = this.p,
      root = this.actor.root,
      panel = this.encounters.panel
    if (p.flying || Math.hypot(p.x - site.x, p.z - site.z) > 34 || this.encounters.active) {
      if (this.active) this.hide()
      return
    }
    if (this.dead && !this.active) return
    this.t += dt
    this.time += dt
    this.flash = Math.max(0, this.flash - dt)
    this.stagger = Math.max(0, this.stagger - dt)
    this.ramDelay = Math.max(0, this.ramDelay - dt)
    this.cool = Math.max(0, this.cool - dt)
    if (this.dead) {
      this.actor.pose(this)
      if (this.t >= 1.46) {
        this.c.fx.puff(eyes(this, 0.47), 0x948778, 24, undefined, 0.14, 0.68, 2)
        this.hide()
      }
      return
    }
    const dx = p.x - this.x,
      dz = p.z - this.z,
      d = Math.hypot(dx, dz)
    const yaw = Math.atan2(dx, dz)
    if (!this.active) {
      this.active = root.visible = true
      this.angle = yaw
      panel.hidden = false
      panel.classList.add('shieldBoss')
      panel.style.setProperty('--accent', '#ff793e')
      panel.children[0].textContent = 'KEMİK KALKAN'
    }
    this.vehicle()
    if (this.dead) return
    if (this.blockTime > 0) {
      this.blockTime -= dt
      this.label.position.y += dt * 0.56
      this.label.material.opacity = clamp(this.blockTime * 5)
      this.label.visible = this.blockTime > 0
    }
    const walk = this.phase === 'walk'
    const sight = walk && visible(this.c.space, eyes(this, 1.88), eyes(p, 1.06))
    let speed = 0
    if (walk) {
      const turn = Math.atan2(Math.sin(yaw - this.angle), Math.cos(yaw - this.angle))
      this.angle += clamp(turn, -dt * 1.53, dt * 1.53)
      if (sight && Math.abs(turn) < 0.55 && !this.cool && (d > 4.9 || p.inCar)) {
        this.begin('aim')
        this.chunk.visible = true
        this.target.set(p.x, p.y + 0.83, p.z)
      } else if (sight && Math.abs(turn) < 0.75 && !this.cool && d <= 4.9) {
        this.begin('raise')
      } else if (d > 2.48 && !p.inCar && sight) {
        const x = clamp(this.x + (dx / d) * dt * 1.53, site.x - 12, site.x + 12)
        const z = clamp(this.z + (dz / d) * dt * 1.53, site.z - 2.34, site.z + 2.29)
        if (clearAt(this.c.space.nearby(x, z, 1.1), x, this.y, z, 3.2, 0.94)) {
          speed = Math.hypot(x - this.x, z - this.z) / dt
          this.step += speed * dt * 3.14
          this.x = x
          this.z = z
        }
      }
    } else if (this.phase === 'raise' && this.t >= 0.84) this.begin('slam')
    else if (this.phase === 'slam' && this.t >= 0.164) this.slam()
    else if (this.phase === 'aim') {
      if (this.t < 0.55) this.target.set(p.x, p.y + 0.83, p.z)
      if (this.t >= 0.89) this.begin('throw')
    } else if (this.phase === 'throw') {
      if (this.t >= 0.119 && !this.air && this.chunk.visible) this.launch()
      if (this.t >= 0.86) {
        this.begin('walk')
        this.cool = 1.78
      }
    } else if ((this.phase === 'recover' && this.t >= 2.5) || (this.phase === 'stagger' && this.t >= 0.54)) {
      this.begin('walk')
      this.cool = 0.51
    }
    this.walk += (speed / 1.53 - this.walk) * (1 - Math.exp(-dt * 10))
    root.position.set(this.x, this.y, this.z)
    root.rotation.y = this.angle
    this.actor.pose(this)
    if (!this.air && this.chunk.visible) this.actor.hand.getWorldPosition(this.chunk.position)
    this.waveTick(dt)
    this.projectile(dt)
    if (d < 1.25 && !p.inCar && Math.abs(p.y - this.y) < 2.85) {
      const k = ((1.25 - d) * 12) / Math.max(0.05, d)
      p.pushX = dx * k
      p.pushZ = dz * k
    }
    panel.children[1].style.transform = 'scaleX(' + this.health / site.hp + ')'
    const message = warning[this.phase] || 'Kalkanı aş · Sırtına vur'
    if (panel.children[2].textContent !== message) panel.children[2].textContent = message
  }
}
