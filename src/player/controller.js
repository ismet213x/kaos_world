import { aim, eyes, trace } from '../combat/queries.js'
import { catchBar, inReach, hanging, timberTop } from '../parkour/hang.js'
import { clamp, mix, towns } from '../core/config.js'
import { emit } from '../core/state.js'
import { getTerrainHeight as terrain, groundType } from '../world/terrain.js'
import { surface, intersects } from './space.js'
const radius = 0.309,
  stand = 1.78,
  duck = 1.04,
  step = 0.265
const approach = (a, b, k) => a + clamp(b - a, -k, k)
export function streetStart(space, previous, rng = Math.random) {
  const town = towns[0]
  const spots = []
  for (const dz of [-39, -31, -26, -12, -6, 2, 6, 13, 18, 24, 31, 38]) {
    for (const lane of [-1.55, 1.55]) {
      const x = town.x + lane,
        z = town.z + dz
      if (previous && Math.hypot(x - previous.x, z - previous.z) < 10) continue
      const y = terrain(x, z)
      const yaw = dz > 0 ? 0 : Math.PI
      const near = space.nearby(x, z, 4)
      if (
        near.some(
          (b) =>
            b.top > y + 0.05 &&
            b.y < y + 2.3 &&
            (intersects(b, x, z, 1.2) || intersects(b, x, z - Math.cos(yaw) * 2, 1.2)),
        )
      )
        continue
      spots.push({ x, y, z, yaw })
    }
  }
  if (!spots.length && previous) return streetStart(space, null, rng)
  return spots[Math.floor(rng() * spots.length)] ?? { x: 0, y: terrain(0, 18), z: 18, yaw: 0 }
}
export class Controller {
  maxStamina = 140
  constructor(space, spawn = streetStart(space)) {
    this.space = space
    this.spawn = spawn
    this.reset()
  }
  reset() {
    const { x, y, z } = this.spawn
    Object.assign(this, {
      x,
      y,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: this.spawn.yaw ?? 0,
      pitch: this.spawn.pitch ?? -0.035,
      airTime: 0,
      landing: 0,
      landingTime: 0,
      airScale: 1,
      onTerrain: false,
      health: 175,
      maxHealth: 175,
      savedHealth: null,
      flying: false,
      safeLanding: false,
      armor: 0,
      boost: 0,
      wrap: 0,
      stamina: this.maxStamina,
      dodgeTime: 0,
      dodgeCooldown: 0,
      dodgeSide: 0,
      dodgeX: 0,
      dodgeZ: 0,
      pushX: 0,
      pushZ: 0,
      ground: true,
      height: stand,
      eye: 1.62,
      walk: 0,
      reachTime: 0,
      roll: 0,
      rolling: 0,
      coyote: 0.105,
      buffer: 0,
      slide: 0,
      mantle: null,
      hang: null,
      leap: null,
      ladder: null,
      cool: 0,
      jumped: false,
      releaseForward: false,
      light: false,
      sprint: false,
      prompt: '',
      exhausted: false,
    })
  }
  clear(x, y, z, h = this.height, ignore) {
    return !this.near.some(
      (b) =>
        b !== ignore &&
        intersects(b, x, z, radius) &&
        surface(b, x, z) > y + 0.005 &&
        surface(b, x, z) - b.h < y + h - 0.005,
    )
  }
  floor(x, z, cap) {
    const groundHeight = terrain(x, z)
    let y = groundHeight,
      mat = groundType(x, z)
    for (const b of this.near) {
      if (!intersects(b, x, z, radius)) continue
      const top = surface(b, x, z)
      if (top <= cap + 0.001 && top > y) {
        y = top
        mat = b.material
      }
    }
    // One-way footholds never obstruct jumps or shimmying below the timber.
    this.space.barsNear(x, z, 2, (b) => {
      if (!b.board && !b.building) return
      const offset = (x - b.x) * b.ax + (z - b.z) * b.az
      const top = timberTop(b, offset)
      if (top > cap + 0.001 || top <= y) return
      const depth = (x - b.x) * b.nx + (z - b.z) * b.nz
      if (b.board ? depth < 0.13 || depth > 0.35 : Math.abs(depth) > 0.26) return
      if (Math.abs(offset) > b.width / 2) return
      y = top
      mat = 'wood'
    })
    this.floorIsTerrain = y === groundHeight
    this.surface = mat
    return y
  }
  moveAxis(axis, delta) {
    if (!delta) return
    const x = axis === 'x' ? this.x + delta : this.x,
      z = axis === 'z' ? this.z + delta : this.z
    if (Math.max(Math.abs(x), Math.abs(z)) >= 749.6) return
    // In flight the heightfield is a floor, not a vertical wall. Resolve
    // it after both axes and the vertical displacement of the same substep.
    const cap = this.y + step
    const y = this.ground ? this.floor(x, z, cap) : terrain(x, z)
    if (y <= cap && this.clear(x, Math.max(y, this.y), z)) {
      this[axis] += delta
      if (this.ground && y >= this.y - step) this.y = y
    } else this[axis === 'x' ? 'vx' : 'vz'] = 0
  }
  toggleFlight() {
    this.flying = !this.flying
    this.mantle = this.hang = this.ladder = this.leap = null
    this.jumped = this.ground = this.sprint = this.releaseForward = false
    this.vx = this.vy = this.vz = this.airTime = this.landing = 0
    this.slide = this.roll = this.rolling = this.buffer = this.coyote = 0
    this.height = stand
    this.eye = 1.62
    this.airScale = 1
    this.onTerrain = false
    this.landingTime = 0
    this.safeLanding = !this.flying
    if (this.flying) return
    const { x, z } = this
    this.near = this.space.nearby(x, z, 3, this.near, true)
    this.y = Math.max(this.y, terrain(x, z))
    // Resolve overlapping solids from below without skipping a clear interior.
    let top
    do {
      top = this.y
      for (const b of this.near) {
        if (!intersects(b, x, z, radius)) continue
        const roof = surface(b, x, z)
        if (roof > this.y && roof - b.h < this.y + stand) this.y = roof
      }
    } while (this.y > top)
  }
  grade(dx, dz, distance) {
    if (distance < 0.001) return 0
    const scale = 0.5 / distance
    return (
      terrain(this.x + dx * scale, this.z + dz * scale) - terrain(this.x - dx * scale, this.z - dz * scale)
    )
  }
  vertical(dt) {
    const p = this.y
    this.vy -= 21 * dt
    let next = p + this.vy * dt
    if (this.vy > 0)
      for (const b of this.near)
        if (intersects(b, this.x, this.z, radius)) {
          const roof = surface(b, this.x, this.z) - b.h - this.height
          if (roof >= p - 0.001 && next > roof) {
            next = roof
            this.vy = 0
          }
        }
    const floor = this.floor(this.x, this.z, p + 0.01)
    this.onTerrain = this.floorIsTerrain
    if (next <= floor && (this.vy <= 0 || this.onTerrain)) {
      if (!this.ground) {
        // Only the velocity into the hillside contributes to the landing.
        // A real fall from a roof or cliff retains its vertical impact.
        let hit = -this.vy
        if (this.onTerrain && this.jumped && !this.leap) {
          const speed = Math.hypot(this.vx, this.vz)
          const slope = this.grade(this.vx, this.vz, speed)
          const normalSpeed = (hit + slope * speed) / Math.hypot(1, slope)
          hit = Math.max(hit - 6, normalSpeed)
        }
        if (hit > 3) {
          this.landingTime = 1
          this.landing = Math.min(1, hit / 8)
        }
        if (hit > 9 && this.roll > 0) {
          this.rolling = 0.49
          emit('sound', 'slide')
        }
        if (hit > 13 && !this.safeLanding)
          this.health = Math.max(0, this.health - (hit - 13) * 5 * (this.rolling > 0 ? 0.35 : 1))
        if (hit > 3) emit('sound', 'land')
      }
      this.leap = null
      this.airScale = 1
      this.y = floor
      this.vy = 0
      this.ground = true
      this.safeLanding = false
      this.jumped = false
      this.coyote = 0.105
    } else {
      this.onTerrain = false
      this.y = next
      this.ground = false
    }
  }
  ledge(vault = false) {
    let result = null,
      best = Infinity
    const { x, y, z, fx, fz } = this
    for (const b of this.near) {
      const top = surface(b, x, z),
        dy = top - y
      if (b.door || b.slope || dy < (vault ? 0.32 : 0.16) || dy > (vault ? 1.07 : 1.91)) continue
      for (let i = 0.32; i <= 1.65; i += 0.09) {
        const X = x + this.fx * i,
          Z = z + this.fz * i
        if (!intersects(b, X, Z, 0.055)) continue
        if (i > 1.6 || i >= best) break
        let dist = i + 0.37
        if (vault) while (dist < 2.06 && intersects(b, x + fx * dist, z + fz * dist, 0.32)) dist += 0.1
        const tx = x + fx * dist,
          tz = z + fz * dist
        if (!this.clear(tx, top + 0.018, tz) || !this.clear(x, top + 0.018, z)) break
        if (
          this.near.some(
            (o) =>
              intersects(o, x, z, radius) &&
              surface(o, x, z) - o.h > y + this.height - 0.005 &&
              surface(o, x, z) - o.h < top + this.height,
          )
        )
          break
        let free = true
        for (let j = 0; j <= dist; j += 0.12)
          if (!this.clear(x + j * fx, top + 0.018, z + j * fz)) {
            free = false
            break
          }
        if (!free || (!vault && !intersects(b, tx, tz, radius))) break
        best = i
        result = { x: tx, y: top + 0.018, z: tz }
        break
      }
    }
    return result
  }
  hoist(dest, time = 0.44) {
    this.leap = null
    this.mantle = { from: { x: this.x, y: this.y, z: this.z }, dest, t: 0, time }
    this.vx = this.vy = this.vz = 0
    this.ground = this.jumped = false
    this.coyote = this.buffer = 0
    emit('sound', time < 0.4 ? 'vault' : 'climb')
  }
  animate(dt) {
    const a = this.mantle,
      { from, dest } = a
    a.t += dt
    const f = clamp(a.t / a.time),
      s = clamp((f - 0.46) / 0.54),
      u = s * s * (3 - 2 * s)
    const down = dest.y < from.y
    this.x = mix(from.x, dest.x, down ? Math.min(1, f * 2) : u)
    this.z = mix(from.z, dest.z, down ? Math.min(1, f * 2) : u)
    this.y = mix(from.y, dest.y, down ? u : 1 - (1 - clamp(f * 2.16)) ** 2)
    if (f >= 1) {
      this.mantle = null
      this.cool = 0.42
    }
  }
  interact(e, w) {
    const hit = this.doorHit?.() ?? trace(this.space, eyes(this), aim(this), 2.55)
    const nearest = hit.solid?.door && this.space.doors.find((o) => o.body === hit.solid)
    if (nearest) {
      this.prompt = nearest.locked ? 'KİLİTLİ — SİLAH ODASI' : '[E] Kapıyı ' + (nearest.open ? 'Kapat' : 'Aç')
      if (e && !nearest.locked) {
        nearest.open = !nearest.open
        nearest.body.passPlayer = true
        this.reachTime = 0.32
        emit('sound', 'door')
      }
      return
    }
    if (this.cool > 0 || this.jumped) return
    for (const l of this.space.ladders) {
      const nearTop = Math.abs(this.y - l.top) < 0.76
      if (!nearTop && !l.inside && this.z < l.z - 0.1) continue
      if (
        this.y < l.y - 0.28 ||
        this.y > l.top + 0.76 ||
        Math.abs(l.x - this.x) > 0.77 ||
        Math.abs(l.z - this.z) > (nearTop ? 2.35 : 1.17)
      )
        continue
      this.prompt = nearTop ? '[E] Aşağı İn' : '[E] Tırman'
      if (e || (!nearTop && w && this.fz * (l.inside ? -1 : l.dir) > 0.55)) {
        this.ladder = l
        this.ground = false
        this.vx = this.vz = this.vy = 0
        this.coyote = 0
        this.x = l.x
        this.z = l.z + (l.inside ? 1 : -l.dir) * 0.45
        this.y = clamp(this.y, l.y, l.top - 0.1)
        emit('sound', 'climb')
      }
      break
    }
    if (e && !this.ladder) emit('interact', { player: this })
  }
  climb(dt, w, s, e, jump) {
    const l = this.ladder
    this.prompt = '[W / S] Tırman  ·  [E] Bırak'
    this.y += (+w - +s) * dt * 3.45
    if (e || jump || this.y < l.y - 0.02) {
      this.ladder = null
      this.cool = 0.5
      this.vy = jump ? 4 : 0
      this.y = Math.max(this.y, l.y)
    } else if (this.y >= l.top) {
      this.ladder = null
      this.releaseForward = l.inside
      this.hoist(
        { x: l.x, y: l.top + (l.inside ? 0.025 : 0.48), z: l.z + l.dir * (l.inside ? 2.23 : 1.18) },
        0.36,
      )
    }
  }
  tick(dt, input) {
    const key = (k) => input.down(k),
      tap = (k) => input.take(k)
    if (!key('KeyW')) this.releaseForward = false
    const dodge = tap('KeyQ')
    this.dodgeTime = Math.max(0, this.dodgeTime - dt)
    this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt)
    if (this.flying || this.ladder || this.mantle || this.hang)
      this.pushX = this.pushZ = this.dodgeTime = 0
    const jump = tap('Space'),
      e = tap('KeyE'),
      w = key('KeyW') && !this.releaseForward,
      s = key('KeyS')
    const crouch = key('KeyC') || key('ControlLeft') || key('ControlRight')
    const pressed = tap('KeyC') || tap('ControlLeft') || tap('ControlRight')
    this.reachTime = Math.max(0, (this.reachTime || 0) - dt)
    this.prompt = ''
    this.airTime = this.ground ? 0 : this.airTime + dt
    this.landingTime = Math.max(0, this.landingTime - dt * 4.6)
    if (!this.landingTime) this.landing = 0
    this.near = this.space.nearby(this.x, this.z, 3, this.near, true)
    this.fx = -Math.sin(this.yaw)
    this.fz = -Math.cos(this.yaw)
    for (const t of ['slide', 'rolling', 'roll', 'coyote', 'buffer', 'cool'])
      this[t] = Math.max(0, this[t] - dt)
    if (tap('KeyT')) {
      this.light = !this.light
      emit('sound', 'click')
    }
    if (this.flying) {
      const forward = Number(w) - Number(s)
      const side = Number(key('KeyD')) - Number(key('KeyA'))
      const down = key('ShiftLeft') || key('ShiftRight') || key('ControlLeft') || key('ControlRight')
      const speed = 27 / Math.max(1, Math.hypot(forward, side))
      this.vx = (this.fx * forward - this.fz * side) * speed
      this.vz = (this.fz * forward + this.fx * side) * speed
      this.vy = (Number(key('Space')) - Number(down)) * 23
      this.x = clamp(this.x + this.vx * dt, -749.5, 749.5)
      this.z = clamp(this.z + this.vz * dt, -749.5, 749.5)
      this.y = Math.max(terrain(this.x, this.z), this.y + this.vy * dt)
      this.lootFocus?.(e)
      return
    }
    if (this.hang) {
      hanging(this, dt, input, jump, pressed || s || tap('KeyS'))
      return
    }
    tap('KeyS')
    if (this.mantle) {
      this.animate(dt)
      return
    }
    if (this.ladder) {
      this.climb(dt, w, s, e, jump)
      return
    }
    if (!this.leap && !this.lootFocus?.(e)) this.interact(e, w)
    if (this.ladder) return
    if (pressed && !this.ground) this.roll = 0.43
    if (pressed && this.sprint && this.ground) {
      this.slide = 0.64
      emit('sound', 'slide')
    }
    this.height =
      crouch || this.slide || this.rolling || !this.clear(this.x, this.y, this.z, stand) ? duck : stand
    this.eye = mix(this.eye, this.height - 0.16, 1 - Math.exp(-dt * 14))
    const a = +w - +s,
      b = +key('KeyD') - +key('KeyA'),
      len = Math.max(1, Math.hypot(a, b))
    if (dodge && b && this.ground && !jump && !this.inCar && !this.slide && !this.rolling &&
        !this.leap && !this.dodgeCooldown && (this.beast || this.stamina >= 24)) {
      this.dodgeSide = b
      this.dodgeTime = 0.28
      this.dodgeCooldown = 1
      this.dodgeX = -this.fz * b
      this.dodgeZ = this.fx * b
      if (!this.beast) this.stamina -= 24
      this.onDodge?.()
    }
    if (this.stamina <= 0) this.exhausted = true
    if (this.stamina > 20) this.exhausted = false
    this.sprint = (key('ShiftLeft') || key('ShiftRight')) && a > 0 && !this.exhausted && this.height === stand
    this.stamina = this.beast ? this.maxStamina : clamp(this.stamina + (this.sprint ? -8 : this.boost > 0 ? 33.6 : 16.8) * dt, 0, this.maxStamina)
    const dx = this.fx * a - this.fz * b,
      dz = this.fz * a + this.fx * b
    const surfaceSpeed = (this.sprint ? 8.35 : this.height === duck ? 2.45 : 4.76) * (this.beast ? 1.36 : 1)
    const terrainStep = this.ground && Math.abs(this.y - terrain(this.x, this.z)) < 0.002
    const slope = terrainStep ? this.grade(dx, dz, Math.hypot(dx, dz)) : 0
    // Preserve speed measured along the surface, including diagonal traversals.
    const scale = this.ground ? 1 / Math.hypot(1, slope) : this.airScale
    const speed = (surfaceSpeed * scale) / len,
      // Faster starts, direction changes and braking, without changing air control or flight.
      k = (this.ground ? 48 * (this.beast ? 1.4 : 1) : 16) * dt
    if (this.leap) {
      this.leap.time += dt
      this.leap.buffer = jump ? 0.19 : Math.max(0, this.leap.buffer - dt)
    } else if (this.slide) {
      this.vx *= 1 - dt * 1.25
      this.vz *= 1 - dt * 1.25
    } else {
      this.vx = approach(this.vx, dx * speed, k)
      this.vz = approach(this.vz, dz * speed, k)
    }
    if (this.jumped && !this.ground) {
      const tryGrab = jump || (this.leap && this.leap.time > 0.13 && (key('Space') || this.leap.buffer))
      const g = (!this.leap || this.leap.time > 0.13) && inReach(this)
      const l = (!g || g.bar.canMountTop) && this.ledge()
      if (g && !l) {
        this.prompt = '[SPACE] Tutun'
        if (tryGrab) {
          catchBar(this, g)
          return
        }
      } else if (l) {
        this.prompt = '[SPACE] Tırman'
        if (tryGrab) {
          this.hoist(l)
          return
        }
      }
    }
    if (!this.leap && jump && (this.ground || this.coyote > 0 || this.vy < 0)) this.buffer = 0.125
    if (this.buffer > 0 && (this.ground || this.coyote > 0)) {
      const vault = this.sprint && this.ledge(true)
      if (vault) {
        this.hoist(vault, 0.34)
        return
      }
      this.vy = 7.37
      this.airScale = 1
      if (terrainStep) {
        const v = Math.hypot(this.vx, this.vz)
        const grade = this.grade(this.vx, this.vz, v)
        this.airScale = 1 / Math.hypot(1, grade)
        const planar = Math.min(v, surfaceSpeed * this.airScale)
        if (v > planar) {
          this.vx *= planar / v
          this.vz *= planar / v
        }
        this.vy += grade * planar * (grade > 0 ? 0.62 : 0.78)
      }
      this.landing = this.landingTime = 0
      this.coyote = this.buffer = 0
      this.ground = false
      this.jumped = true
      this.slide = 0
      emit('sound', 'jump')
    }
    // Sweep in substeps smaller than the capsule radius. Vertical motion tests the whole interval.
    // Integrate the same swept capsule for normal input, sidesteps and shockwaves.
    const f = this.dodgeTime / .28
    const burst = 18 * f * (2 - f) * scale
    const vx = this.vx * (1 - f) + this.dodgeX * burst + this.pushX
    const vz = this.vz * (1 - f) + this.dodgeZ * burst + this.pushZ
    this.pushX *= Math.exp(-dt * 8)
    this.pushZ *= Math.exp(-dt * 8)
    const n = Math.max(1, Math.ceil((Math.hypot(vx, vz) * dt) / 0.08))
    for (let i = 0; i < n; i++) {
      this.moveAxis('x', (vx * dt) / n)
      this.moveAxis('z', (vz * dt) / n)
      this.vertical(dt / n)
    }
    const v = Math.hypot(this.vx, this.vz) / (terrainStep ? scale : 1)
    if (this.ground && v > 0.35) {
      const oldBeat = Math.floor(this.walk / Math.PI)
      this.walk += v * dt * (this.sprint ? 1.43 : 1.85)
      if (!this.slide && !this.rolling && Math.floor(this.walk / Math.PI) !== oldBeat) {
        emit('sound', { step: this.surface, intensity: crouch ? 0.38 : this.sprint ? 1 : 0.71 })
      }
    }
  }
  get dodging() {
    return !this.inCar && !this.flying && this.dodgeTime > .09
  }
  get dodgeBank() {
    return this.dodgeTime ? this.dodgeSide * Math.sin(Math.PI * this.dodgeTime / .28) : 0
  }
}
