import { decal } from '../world/rooms.js'
import { bossMotion } from '../animation/secondary.js'
import * as T from 'three'
import { arenaRadius, lairs, smooth, clamp } from '../core/config.js'
import { state, emit } from '../core/state.js'
import { spawn } from '../ai/population.js'
import { eyes, visible, V } from '../combat/queries.js'
import { Rewards } from './rewards.js'
import { ShieldBoss } from './shield.js'
import { Actor, sprite } from './cast.js'

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const sound = (id) => emit('sound', id)
const ray = new T.Raycaster(),
  head = new V(),
  point = new V(),
  hits = []
const messages = {
  rise: 'Mühür kırılıyor',
  cleared: 'Bölge temizlendi',
  fall: 'Yenildi',
  slash: 'Savun veya geri çekil',
  rush: 'Yana kaç',
  wave: 'Halkadan atla',
  venom: 'Zehir çemberinden çık',
  spit: 'Asit yaylımı',
}

// The cue and its damage check share the same centre, radius and clock.
function circle(color, inner, alpha) {
  const o = new T.Mesh(
    new T.RingGeometry(inner, 1, 80),
    new T.MeshBasicMaterial({
      color,
      side: T.DoubleSide,
      transparent: true,
      opacity: alpha,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  )
  o.rotation.x = -Math.PI / 2
  return o
}
export class Encounters {
  active = null
  cleared = new Set()
  timers = new Map()
  constructor(combat, scene, options) {
    this.rewards = new Rewards(combat, scene)
    this.combat = combat
    this.ai = combat.ai
    this.ai.encounters = this
    this.p = combat.p
    this.panel = document.querySelector('#encounter')
    if (options?.source) this.shield = new ShieldBoss(this, scene, options)
    this.cast = new Map()
    for (const site of lairs) {
      const lord = site.id === 'overlord'
      const actor = new Actor(site.id)
      const group = new T.Group()
      const shadow = new T.Mesh(new T.PlaneGeometry(3.1, 2.36), decal('contact'))
      shadow.rotation.x = -Math.PI / 2
      const aura = sprite(site.color, 4, 4, 0.3)
      const cue = circle(site.color, 0.944, 0.93),
        fill = circle(site.color, 0, 0.22)
      const line = new T.Mesh(new T.PlaneGeometry(1, 1), fill.material)
      line.rotation.x = -Math.PI / 2
      const pointer = new T.ConeGeometry(0.123, 0.23, 4)
      pointer.rotateX(Math.PI)
      const emblem = new T.MeshBasicMaterial({ color: site.color, toneMapped: false })
      const markers = Array.from({ length: site.guards }, () => new T.Mesh(pointer, emblem))
      group.add(...markers)
      const motes = new T.BufferGeometry()
      const coords = new Float32Array(96 * 3)
      motes.setAttribute('position', new T.BufferAttribute(coords, 3))
      const sparks = new T.Points(
        motes,
        new T.PointsMaterial({
          color: site.color,
          size: 0.066,
          transparent: true,
          depthWrite: false,
          blending: T.AdditiveBlending,
        }),
      )
      sparks.frustumCulled = false
      actor.root.scale.setScalar(lord ? 1.33 : 1.04)
      group.add(actor.root, shadow, aura, cue, fill, line, sparks)
      group.visible = false
      scene.add(group)
      this.cast.set(site.id, { actor, group, shadow, aura, cue, fill, line, sparks, coords, markers })
    }
  }
  reset(full = true) {
    if (full) this.shield?.reset()
    else this.shield?.hide()
    if (this.active) {
      if (!full && this.active.dead) this.rewards.spawn(this.active.site)
      this.active.group.visible = false
      for (const guard of this.active.guards) {
        const i = this.ai.live.indexOf(guard)
        if (i >= 0) this.ai.live.splice(i, 1)
      }
    }
    this.active = null
    this.panel.hidden = true
    if (full) {
      this.cleared.clear()
      this.timers.clear()
      this.rewards.clear()
    }
  }
  start(site) {
    const lord = site.id === 'overlord',
      guards = []
    const view = this.cast.get(site.id)
    view.actor.reset()
    for (const marker of view.markers) marker.visible = false
    view.cue.visible = view.fill.visible = false
    view.group.visible = true
    view.actor.root.scale.setScalar(lord ? 1.33 : 1.04)
    view.actor.root.visible = false
    view.shadow.visible = view.aura.visible = view.line.visible = view.sparks.visible = false
    for (let i = 0; i < site.guards; i++) {
      const angle = (2 * Math.PI * i) / site.guards
      const type = i === 0 && lord ? 'spitter' : i % 3 === 1 ? 'runner' : 'walker'
      const a = spawn(
        type,
        site.x + Math.sin(angle) * 12,
        site.h,
        site.z + Math.cos(angle) * 12,
        371 + i * 106,
        false,
        state.night,
      )
      a.guard = true
      a.aggro = 12
      this.ai.live.push(a)
      guards.push(a)
    }
    this.active = {
      ...view,
      site,
      lord,
      guards,
      x: site.x,
      y: site.h,
      z: site.z,
      boss: true,
      missing: {},
      health: site.hp,
      phase: 'rise',
      t: 0,
      clock: 0,
      count: 0,
      dead: false,
      hit: 0,
      warning: '',
      cd: 0,
    }
    this.panel.style.setProperty('--accent', site.color)
    this.panel.hidden = false
    this.phase('rise', lord ? 2.9 : 2.55)
    this.animate(0)
  }
  phase(name, duration = 0) {
    const b = this.active
    b.phase = name
    b.t = 0
    b.duration = duration
    b.fired = false
    b.cue.visible = b.fill.visible = b.line.visible = false
    b.warning = messages[name] || ''
    if (name === 'rise') {
      const { site, actor, lord } = b
      // Keep the entry clear if a player lands near the centre.
      b.z = site.z + (distance(site, this.p) < 5 ? (this.p.z >= site.z ? -6 : 6) : 0)
      actor.root.visible = b.aura.visible = b.sparks.visible = true
      actor.root.rotation.set(0, Math.atan2(this.p.x - b.x, this.p.z - b.z), 0)
      actor.play('taunt', duration)
      sound(lord ? 'lord' : 'plague')
    } else if (name === 'fall') {
      b.actor.play('collapse', duration)
      sound('shatter')
    }
  }
  mark(x, z, r, opacity = 0.19) {
    const b = this.active
    for (const o of [b.cue, b.fill]) {
      o.visible = true
      o.position.set(x, b.y + 0.054, z)
      o.scale.setScalar(Math.max(0.01, r))
    }
    b.fill.material.opacity = opacity
  }
  attack(name, wind, recovery) {
    const b = this.active,
      p = this.p
    this.phase(name, wind + recovery)
    b.wind = wind
    b.tx = p.x
    b.tz = p.z
    b.fromX = b.x
    b.fromZ = b.z
    b.angle = Math.atan2(p.x - b.x, p.z - b.z)
    b.actor.root.rotation.y = b.angle
    b.actor.play(name === 'slash' ? 'attack' : 'special', wind + recovery, 0.12)
    if (name === 'rush') {
      b.length = Math.min(12, distance(b, p) + 1.6)
      b.line.visible = true
      b.line.position.set(
        b.x + (Math.sin(b.angle) * b.length) / 2,
        b.y + 0.05,
        b.z + (Math.cos(b.angle) * b.length) / 2,
      )
      b.line.rotation.set(-Math.PI / 2, b.angle, 0, 'YXZ')
      b.line.scale.set(2.4, b.length, 1)
      b.fill.material.opacity = 0.38
    }
    sound(b.lord ? 'swell' : 'spitter')
  }
  duel(dt) {
    const b = this.active,
      p = this.p,
      d = distance(b, p),
      rage = b.health <= b.site.hp * 0.42
    const speed = rage ? 1.23 : 1
    const angle = Math.atan2(p.x - b.x, p.z - b.z)
    const lineOfSight = () => visible(this.ai.space, eyes(b, 1.65), eyes(p))
    const hurt = (value) => {
      if (Math.abs(p.y - b.y) < 2.2 && lineOfSight()) this.ai.hurt(value * (rage ? 1.14 : 1))
    }
    if (b.phase === 'hunt') {
      b.actor.root.rotation.y = angle
      b.cd -= dt
      if (b.cd <= 0 && distance(b.site, p) <= 21 && d < 22 && lineOfSight()) {
        if (b.lord && b.count % 3 === 1) this.attack('wave', 0.95, 1.47)
        else if (d < (b.lord ? 3.4 : 2.65)) this.attack('slash', b.lord ? 0.54 : 0.64, 0.82)
        else if (b.lord) this.attack('rush', 0.86, 1.18)
        else if (b.count % 2 === 0) this.attack('venom', 1.13, 1.04)
        else this.attack('spit', 0.86, 1.06)
        b.count++
        return
      }
      const step = b.lord
        ? Math.min(3.85 * speed * dt, Math.max(0, d - 2.18))
        : clamp(d - 8, -1, 1) * 1.82 * speed * dt
      const moving = this.walk(b.x + Math.sin(angle) * step, b.z + Math.cos(angle) * step)
      const clip = moving ? (b.lord ? 'run' : 'walk') : 'idle'
      if (b.actor.current !== b.actor.clips[clip]) b.actor.play(clip)
      return
    }
    const f = clamp(b.t / b.wind)
    if (b.phase === 'venom' && !b.fired) this.mark(b.tx, b.tz, 3.15, 0.08 + 0.3 * f)
    if (b.phase === 'wave') {
      const r = b.t < b.wind ? 2.3 * f : 2.3 + (b.t - b.wind) * 13
      this.mark(b.x, b.z, r, b.t < b.wind ? 0.17 : 0.025)
      if (b.t >= b.wind && !b.fired && (Math.abs(d - r) < 0.54 || (b.t - b.wind < dt && d < 2.3))) {
        b.fired = true
        if (p.y - b.y < 0.48) hurt(34)
      }
      if (b.t >= b.wind && !b.slam) {
        sound('shatter')
        b.slam = true
      }
    } else if (b.phase === 'rush' && b.t >= b.wind) {
      const u = smooth((b.t - b.wind) / 0.4)
      b.line.visible = false
      this.walk(b.fromX + Math.sin(b.angle) * b.length * u, b.fromZ + Math.cos(b.angle) * b.length * u)
      if (!b.fired && u < 1 && distance(b, p) < 1.65) {
        b.fired = true
        hurt(39)
      }
    } else if (!b.fired && b.t >= b.wind) {
      b.fired = true
      b.cue.visible = b.fill.visible = false
      if (b.phase === 'slash') {
        sound('swing3')
        if (d < (b.lord ? 3.65 : 2.94) && Math.cos(angle - b.angle) > 0.23) hurt(b.lord ? 36 : 19)
      } else if (b.phase === 'venom') {
        if (Math.hypot(p.x - b.tx, p.z - b.tz) < 3.15) hurt(17)
        // One pool per telegraph, so overlapping ticks cannot triple the damage.
        this.ai.acid.splash(new V(b.tx, b.y + 0.08, b.tz))
      } else if (b.phase === 'spit') {
        for (const s of [-1, 0, 1])
          this.ai.acid.launch(eyes(b, 1.83), {
            x: b.tx + Math.cos(b.angle) * s * 2.46,
            y: p.y,
            eye: p.eye,
            z: b.tz - Math.sin(b.angle) * s * 2.46,
          })
      }
    }
    if (b.t >= b.duration) {
      this.phase('hunt')
      b.slam = false
      b.cd = (b.lord ? 0.55 : 0.94) / speed
    }
  }
  walk(x, z) {
    const b = this.active
    if (Math.hypot(x - b.site.x, z - b.site.z) > 17.6 || Math.hypot(b.x - x, b.z - z) < 0.0001) return false
    b.x = x
    b.z = z
    return true
  }
  closest(origin, dir, max, skip) {
    const b = this.active
    if (!b && this.shield && !skip?.has(this.shield)) return this.shield.closest(origin, dir, max)
    if (
      !b ||
      b.dead ||
      distance(b.site, this.p) > 21 ||
      !b.actor.root.visible ||
      b.phase === 'rise' ||
      origin.distanceTo(eyes(b, 1.4)) > max + 2.8
    )
      return
    const root = b.actor.root
    root.updateMatrixWorld(true)
    ray.set(origin, dir)
    ray.far = max
    hits.length = 0
    root.traverseVisible((o) => {
      if (!o.isMesh || o.name.startsWith('Relic')) return
      if (o.isSkinnedMesh) {
        o.boundingSphere ??= new T.Sphere()
        o.boundingSphere.set(point.set(0, 1, 0), 3.5)
      }
      o.raycast(ray, hits)
    })
    let best
    for (const h of hits) if (!best || h.distance < best.distance) best = h
    if (!best) return
    root.getObjectByName('Head').getWorldPosition(head)
    return {
      actor: b,
      zone: best.point.distanceTo(head) < (b.lord ? 0.45 : 0.36) ? 'head' : 'torso',
      point: best.point,
      distance: best.distance,
    }
  }
  strike(h, dir, w) {
    if (this.shield && h.actor === this.shield) return this.shield.strike(h, dir, w)
    const b = this.active
    if (b !== h.actor || b.dead || b.phase === 'rise') return
    b.health = Math.max(0, b.health - w.damage * (h.zone === 'head' ? 1.65 : 1))
    b.hit = 0.17
    b.stagger = h.zone === 'head' || w.id === 'shotgun' ? 1 : Math.max(0.4, b.stagger || 0)
    this.combat.fx.puff(h.point, new T.Color(b.site.color).getHex(), 7, dir, 0.024, 0.35, 7)
    sound('impact')
    if (!b.health) {
      b.dead = true
      this.cleared.add(b.site.id)
      this.timers.set(b.site, 600)
      this.phase('fall', 3.1)
      this.ai.acid.shots.length = this.ai.acid.pools.length = 0
      this.combat.say(b.site.boss + ' yenildi', 4)
    }
  }
  advance(elapsed) {
    for (const [site, seconds] of this.timers) {
      if (seconds > elapsed) this.timers.set(site, seconds - elapsed)
      else {
        this.timers.delete(site)
        this.cleared.delete(site.id)
        this.combat.say(site.boss + ' geri döndü · ' + site.name, 4)
      }
    }
  }
  tick(dt) {
    this.rewards.tick(dt)
    this.shield?.tick(dt)
    const p = this.p
    if (!this.active) {
      if (!p.flying) {
        const site = lairs.find(
          (s) => !this.cleared.has(s.id) && distance(s, p) <= arenaRadius && Math.abs(s.h - p.y) < 2.5,
        )
        if (site) this.start(site)
      }
      return
    }
    const b = this.active,
      { site, lord, actor } = b
    const radius = distance(site, p)
    if (radius > 53 || p.flying) {
      this.reset(false)
      return
    }
    b.clock += dt
    b.t += dt
    {
      for (let i = b.guards.length - 1; i >= 0; i--) if (b.guards[i].dead) b.guards.splice(i, 1)
      for (let i = 0; i < b.markers.length; i++) {
        const marker = b.markers[i],
          a = b.guards[i]
        marker.visible = !!a
        if (!a) continue
        a.aggro = 4
        marker.position.set(a.x, a.y + (a.crawler ? 0.85 : 2.19) + 0.054 * Math.sin(b.clock * 4), a.z)
        marker.rotation.y = b.clock * 2
      }
    }
    if (b.phase === 'rise') {
      const f = b.t / b.duration
      this.mark(b.x, b.z, 1 + 6 * f, 0.25 * (1 - f))
      if (lord && !b.fired && b.t >= 1.29) {
        b.fired = true
        sound('shatter')
        this.ai.shake = 0.16
      }
      if (f >= 1) {
        this.phase('hunt')
        b.cd = 0.35
      }
    } else if (b.phase === 'fall') {
      if (b.t > b.duration) {
        this.reset(false)
        return
      }
      const f = b.t / b.duration
      this.mark(b.x, b.z, lord ? 1 + 12 * f : 7 - 6.9 * f, 0.17 * (1 - f))
      if (!b.fired && f > 0.55) {
        b.fired = true
        sound(lord ? 'shatter' : 'acid')
        if (lord) this.ai.shake = 0.19
      }
    } else this.duel(dt)
    actor.mixer.update(dt)
    this.animate(dt)
    bossMotion(this.active, dt)
    const message =
      b.warning || (radius > 21 ? 'Meydanın içine dön' : b.health < site.hp * 0.42 ? 'Öfke evresi' : '')
    const title = site.boss
    if (this.panel.children[0].textContent !== title) this.panel.children[0].textContent = title
    if (this.panel.children[2].textContent !== message) this.panel.children[2].textContent = message
    this.panel.children[1].style.transform = 'scaleX(' + b.health / site.hp + ')'
  }
  animate(dt) {
    const b = this.active,
      t = b.clock,
      root = b.actor.root
    const arrival = b.phase === 'rise' ? 1 - smooth(b.t / 1.36) : 0
    const death = b.dead ? smooth((b.t - 1.9) / 1.2) : 0
    const lift = b.lord ? 3.8 * arrival : -2.91 * arrival + 0.093 * Math.sin(t * 3) * (1 - death)
    const dissolve = b.dead && !b.lord ? smooth((b.t - 0.88) / 2.18) : 0
    root.scale.setScalar(b.lord ? 1.33 : 1.04 * (1 - dissolve * 0.97))
    root.rotation.y += dissolve * dt * 5
    b.hit = Math.max(0, b.hit - dt)
    root.position.set(b.x, b.y + 0.025 + lift + (b.lord ? -death * 1.43 : dissolve * 1.52), b.z)
    const landing = b.lord && b.phase === 'rise' ? Math.sin(Math.PI * smooth((b.t - 1.26) / 0.45)) : 0
    const buckle = b.dead ? smooth((b.t - 0.14) / 0.49) * (1 - smooth((b.t - 0.79) / 0.68)) : 0
    const load =
      b.wind && !b.dead && b.phase !== 'hunt' && b.phase !== 'rise'
        ? smooth(b.t / (b.wind * 0.88)) * (1 - smooth((b.t - b.wind + 0.12) / 0.18))
        : 0
    root.position.y -= 0.057 * landing + 0.079 * buckle + 0.034 * load
    root.rotation.z =
      Math.sin(b.hit * 22) * b.hit * 0.74 + 0.074 * buckle + (b.phase === 'slash' ? -0.083 : 0.034) * load
    root.rotation.x = landing * 0.099 + buckle * 0.089 + load * (b.phase === 'rush' ? 0.15 : -0.063)
    b.shadow.visible = root.visible
    b.shadow.position.set(b.x, b.y + 0.046, b.z)
    b.shadow.scale.setScalar((b.lord ? 1 : 0.84) * (1 + 0.52 * arrival + 0.18 * death))
    b.shadow.material.opacity = (1 - arrival * 0.85) * (1 - death)
    b.aura.position.set(b.x, b.y + 1.42, b.z)
    b.aura.material.opacity = (0.23 + arrival * 0.6 + b.hit * 3) * (1 - death)
    const burst = b.dead ? 1 + death * (b.lord ? 3 : -0.88) : 1 + arrival
    b.sparks.position.set(b.x, b.y, b.z)
    for (let i = 0; i < 96; i++) {
      const u = (i * 0.618 + t * (0.29 + (i % 5) * 0.035)) % 1
      const a = i * 2.4 + t * (b.lord ? -1 : 1)
      const r = burst * (0.64 + (i % 8) * 0.124) * (1 - 0.29 * u)
      b.coords[3 * i] = Math.sin(a) * r
      b.coords[3 * i + 1] = (b.lord && !b.dead ? 1 - u : u) * 3.1 * (b.dead && !b.lord ? 1 + dissolve : burst)
      b.coords[3 * i + 2] = Math.cos(a) * r
    }
    b.sparks.geometry.attributes.position.needsUpdate = true
  }
}
