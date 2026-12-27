import { AI, label } from '../ai/index.js'
import { Effects } from './effects.js'
import { ViewModel } from './viewmodel.js'
import { V, aim, eyes, trace } from './queries.js'
import { arsenal, swing } from './weapons.js'
import { Inventory, db, searchCorpse } from '../inventory/index.js'
import { Loot } from '../inventory/loot.js'
import { beginPunch, punchTick } from './fists.js'
import { part, joint } from '../ai/shapes.js'
import { emit, state } from '../core/state.js'
import { clamp, smooth } from '../core/config.js'
import * as T from 'three'
export class Combat {
  constructor({ world, player, scene, input, camera }) {
    this.space = world.space
    this.p = player
    this.input = input
    this.camera = camera
    this.fx = new Effects(world.space, player)
    this.ai = new AI({ world, player, scene, camera, fx: this.fx })
    this.inventory = new Inventory()
    this.lootWorld = new Loot(world, this)
    player.lootFocus = (e) => {
      if (!e && this.time < this.nextFocus && !input.down('KeyE')) return !!this.lootWorld.focus
      this.nextFocus = this.time + 0.04
      return this.lootWorld.check(e)
    }
    player.onGrip = (bar, kick) => {
      this.cancel()
      this.lootWorld.stopFocus()
      this.p.wrap = this.reload = this.zoom = this.aimTime = this.flash = this.lamp.intensity = 0
      for (const k of ['KeyF', 'KeyE', 'Attack', 'KeyR', 'KeyH', 'Block']) {
        input.take(k)
        input.held?.delete(k)
      }
      if (kick) world.flex?.(bar)
      this.fx.puff(bar, 0xb18e65, kick ? 14 : 8, undefined, 0.015, 0.39, 11)
    }
    this.lamp = new T.PointLight(0xffbc69, 0, 6)
    scene.add(this.lamp)
    this.model = new ViewModel()
    this.reset()
  }
  reset() {
    this.nextFocus = this.nextBody = 0
    this.ai.reset()
    this.fx.clear()
    this.inventory.reset()
    this.lootWorld.reset()
    this.model.reset()
    this.messages = []
    this.p.wrap = this.p.boost = this.p.armor = 0
    Object.assign(this, {
      time: 0,
      lastUpdate: 0,
      slot: 4,
      selected: 0,
      active: null,
      lastPunch: -5,
      crit: false,
      mist: 0,
      severKick: 0,
      requested: 0,
      equip: 0,
      reload: 0,
      cool: 0,

      combo: 0,
      attack: null,
      hitstop: 0,
      flash: 0,
      recoil: 0,
      twist: 0,
      dirt: [0, 0, 0, 0, 0],
      confirm: 0,
      killed: false,
      search: 0,
      target: null,
      block: false,
      aimTime: 0,
      zoom: 0,

      prompt: '',
      shake: 0,
      queue: 0,
    })
    this.p.blocking = false
    this.lamp.intensity = 0
  }
  get ammo() {
    return this.active?.ammo || 0
  }
  set ammo(n) {
    if (this.active?.id === 'pistol') this.active.ammo = n
  }
  get reserve() {
    return this.inventory.count('ammo')
  }
  say(text, duration = 3.4) {
    if (!text) return
    this.messages.unshift({ text, life: duration })
    if (this.messages.length > 6) this.messages.pop()
  }
  cancel() {
    this.attack = null
    this.combo = 0
    this.lastPunch = -5
    this.queue = 0
    this.search = 0
    this.target = null
    this.lootWorld.stop()
    this.block = this.p.blocking = false
  }
  syncWeapon() {
    const v = this.inventory.hotbar[this.selected]
    if (v === this.active) return
    this.cancel()
    this.active = v
    this.slot = v ? db[v.id].weapon : 4
    this.reload = this.cool = this.zoom = this.aimTime = this.recoil = 0
    if (v) this.dirt[this.slot] = v.dirt
    this.model.raise = 1
    emit('sound', 'draw')
  }
  switchTo(i) {
    if (i === this.requested) return
    this.cancel()
    this.requested = i
    this.equip = 0.35
    this.reload = this.cool = 0
    emit('sound', 'draw')
  }
  weapon() {
    const base = arsenal[this.slot]
    const factor = this.active?.durability === 0 ? 0.6 : 1
    return { ...base, damage: base.damage * factor, wear: base.wear * factor }
  }
  wear(amount) {
    if (!this.active) return
    const was = this.active.durability
    this.active.durability = Math.max(0, was - amount)
    if (was && !this.active.durability) this.say('Silah yıprandı · Hasar −%40')
  }
  use(v) {
    const msg = this.inventory.use(v, this.p)
    if (this.p.wrap > 0) this.cancel()
    this.say(msg)
    return msg
  }
  // Use the displayed camera when available, including eye smoothing while stepping and rolling.
  origin() {
    const origin = eyes(this.p)
    if (this.camera && this.camera.position.distanceTo(origin) < 0.45) return this.camera.position.clone()
    return origin
  }
  direction() {
    return this.camera && this.camera.position.distanceTo(eyes(this.p)) < 0.45
      ? this.camera.getWorldDirection(new V())
      : aim(this.p)
  }
  confirmHit(h, w, dir) {
    const wasDead = h.actor.dead
    const previous = h.actor.missing[h.zone]
    this.ai.strike(h, dir, w)
    this.confirm = 0.18
    this.crit = h.zone === 'head'
    this.killed = !wasDead && h.actor.dead
    const stats = this.lootWorld.stats
    if (this.killed) {
      stats[h.actor.police ? 'police' : h.actor.type]++
      if (h.actor.type === 'reaper') this.say('Biçici öldürüldü · ' + stats.reaper)
    }
    if (this.crit && !wasDead) {
      stats.head++
      this.say('Kafa Vuruşu!')
    }
    emit('sound', 'confirm')
    if (this.slot !== 3) {
      this.dirt[this.slot] = Math.min(1, this.dirt[this.slot] + (this.slot === 4 ? 0.12 : 0.24))
      if (this.active) this.active.dirt = this.dirt[this.slot]
      this.wear((this.slot + 1) * (w.heavy ? 1.1 : 0.6) + 0.55)
      this.hitstop = w.id === 'fists' ? w.stop : 0.015
    }
    if (!previous && h.actor.missing[h.zone] && h.zone !== 'sac') {
      stats.limbs++
      this.hitstop = 0.055
      this.severKick = 0.18
      if (h.distance < 2.2) this.mist = 0.45
    }
  }
  fire() {
    const w = this.weapon()
    if (this.ammo <= 0) {
      emit('sound', 'empty')
      this.cool = 0.24
      return
    }
    this.ammo--
    this.wear(0.45)
    this.cool = 0.177
    this.recoil = 1
    this.flash = 0.061
    this.twist = (Math.random() - 0.5) * 0.17
    const origin = this.origin(),
      dir = this.direction(),
      wall = trace(this.space, origin, dir, w.reach)
    const h = this.ai.closest(origin, dir, wall.distance)
    if (h) this.confirmHit(h, w, dir)
    else if (wall.material) this.fx.puff(wall.point, 0xffc35a, 9, dir.clone().negate(), 0.024, 0.31)
    const q =
      this.camera?.quaternion ||
      new T.Quaternion().setFromEuler(new T.Euler(this.p.pitch, this.p.yaw, 0, 'YXZ'))
    const start = origin.clone().add(new V(0.11, -0.093, -0.61).applyQuaternion(q))
    this.lamp.position.copy(start)
    this.lamp.intensity = 12
    this.fx.tracer(start, h?.point || wall.point)
    this.fx.puff(start, 0xb6ada3, 4, new V(0, 1, 0), 0.043, 0.33, -1)
    const shell = joint(
      null,
      ...origin
        .clone()
        .add(new V(0.14, -0.069, -0.39).applyQuaternion(q))
        .toArray(),
    )
    part(shell, 'tube', 0xd89c36, 0, 0, 0, 0.017, 0.042, 0.017)
    this.fx.fly(shell, new V(2.2, 1.54, 0.5).applyQuaternion(q), 0.015, 5, 'brass')
    this.ai.noise()
    emit('sound', 'shot')
  }
  startAttack(w) {
    if (this.p.stamina < w.cost) {
      this.prompt = 'Dayanıklılık yetersiz'
      return
    }
    this.p.stamina -= w.cost
    this.attack = {
      weapon: w,
      t: 0,
      duration: w.duration * (this.combo === 3 ? 0.87 : 1),
      combo: this.combo,
      tilt: (Math.random() - 0.5) * 0.089,
      hits: new Set(),
      last: null,
    }
    this.combo = (this.combo + 1) % 4
    emit('sound', w.id)
  }
  sweep(dt) {
    const a = this.attack,
      w = a.weapon
    if (this.input.down('Attack') && !a.charged && a.t / a.duration < 0.2) {
      a.charge = (a.charge || 0) + dt
      if (a.charge < 0.31) {
        a.t = (a.duration * 0.18 * a.charge) / 0.31
        return
      }
      a.charged = true
      a.weapon = { ...w, heavy: true, damage: w.damage * 1.28, force: w.force * 1.27 }
      this.p.stamina = Math.max(0, this.p.stamina - 6)
    }
    a.t += dt
    const { active, direction, f } = swing(a)
    if (active) {
      const q = new T.Quaternion().setFromEuler(new T.Euler(this.p.pitch, this.p.yaw, 0, 'YXZ'))
      const dir = direction.applyQuaternion(q)
      const origin = this.origin()
      const prev = a.last || dir
      const impact = dir.clone().sub(prev).multiplyScalar(8).addScaledVector(dir, 0.35).normalize()
      const samples = Math.max(1, Math.ceil((prev.angleTo(dir) * w.reach) / 0.07))
      for (let i = 1; i <= samples; i++) {
        const ray = prev
          .clone()
          .lerp(dir, i / samples)
          .normalize()
        const limit = trace(this.space, origin, ray, w.reach).distance
        const h =
          this.ai.closest(origin, ray, limit, false, 0.105, a.hits) ||
          (state.gore && this.ai.closest(origin, ray, limit, true, 0.072, a.hits))
        if (h) {
          a.hits.add(h.actor)
          this.confirmHit(h, w, impact)
        }
      }
      a.last = dir
      if (f > 0.43 && f < 0.61 && ((a.combo === 1 && w.id === 'mace') || (a.combo === 0 && w.id === 'pick')))
        this.shake = 0.14
    }
    if (a.t >= a.duration) this.attack = null
  }
  loot(dt) {
    if (
      this.p.hang ||
      this.p.leap ||
      this.attack ||
      this.equip ||
      this.reload ||
      this.p.ladder ||
      this.p.mantle
    ) {
      this.search = 0
      this.target = null
      return
    }
    let target = this.target
    if (this.time >= this.nextBody || (!this.search && this.input.down('KeyF'))) {
      this.nextBody = this.time + 0.04
      target = null
      for (const a of this.ai.corpses) {
        if ((a.x - this.p.x) ** 2 + (a.z - this.p.z) ** 2 + (a.y - this.p.y) ** 2 > 12.25) continue
        const origin = this.origin(),
          dir = this.direction()
        const range = trace(this.space, origin, dir, 2.8).distance
        target = this.ai.closest(origin, dir, range, true, 0.037)?.actor
        break
      }
    }
    if (target !== this.target || !this.input.down('KeyF')) this.search = 0
    this.target = target
    if (!target) return
    if (target.looted) {
      this.prompt = label(target) + ' · Arandı'
      return
    }
    this.prompt = '[F - Basılı Tut] Üstünü Ara · ' + label(target)
    if (!this.input.down('KeyF')) return
    if (Math.floor(this.search * 4) !== Math.floor((this.search + dt) * 4) || !this.search)
      emit('sound', 'search')
    this.search += dt
    if (this.search >= 1.2) {
      this.lootWorld.receive(searchCorpse(target), target)
      this.lootWorld.stats.searched++
      this.search = 0
    }
  }
  tick(dt) {
    const p = this.p,
      input = this.input
    this.prompt = ''
    if (this.hitstop > 0) {
      this.hitstop -= dt
      return
    }
    this.time += dt
    for (const m of this.messages) m.life -= dt
    for (let j = this.messages.length - 1; j >= 0; j--)
      if (this.messages[j].life <= 0) this.messages.splice(j, 1)
    for (const k of ['wrap', 'boost']) p[k] = Math.max(0, p[k] - dt)
    const stowed = p.hang || p.leap || p.mantle?.bar
    if (stowed) {
      for (const k of ['KeyF', 'KeyE', 'Attack', 'KeyR', 'KeyH', 'Block']) {
        input.take(k)
        input.held?.delete(k)
      }
      this.lootWorld.stopFocus()
    }
    if (!stowed && input.take('KeyH')) {
      const v =
        this.inventory.slots.find((v) => v?.id === 'bandage') ||
        this.inventory.slots.find((v) => v?.id === 'strong')
      if (v) this.use(v)
      else this.say('Sargı yok')
    }
    if (p.ladder || p.mantle || p.rolling) this.lootWorld.stopFocus()
    if (p.ladder || p.mantle || p.rolling || input.down('KeyE') || input.down('KeyF')) {
      if (this.attack || this.queue || this.combo) this.cancel()
    }
    for (const k of ['flash', 'cool', 'confirm', 'shake', 'queue', 'mist', 'severKick'])
      this[k] = Math.max(0, this[k] - dt)
    if (!this.flash) this.lamp.intensity = 0
    this.recoil *= Math.exp(-dt * 15)
    for (let i = 0; i < 4; i++) if (input.take('Digit' + (i + 1))) this.switchTo(i)
    if (input.take('Next')) this.switchTo((this.requested + 1) % 4)
    if (input.take('Prev')) this.switchTo((this.requested + 3) % 4)
    if (this.equip > 0) {
      this.equip = Math.max(0, this.equip - dt)
      if (this.equip < 0.175 && this.selected !== this.requested) {
        const queue = this.queue
        this.selected = this.requested
        this.syncWeapon()
        this.queue = queue
      }
    }
    const handling = input.down('KeyE') || input.down('KeyF') || p.wrap
    const swingNow = input.take('Attack')
    if (swingNow && this.slot === 4 && this.equip < 0.175 && this.requested === this.selected) this.equip = 0
    const busy = stowed || p.ladder || p.mantle || p.rolling || this.equip || handling
    const reload = input.take('KeyR')
    if (reload && !busy && this.slot === 3 && !this.reload && this.ammo < 15 && this.reserve) {
      this.reload = 1.46
      emit('sound', 'mag')
    }
    if (this.reload) {
      const before = this.reload
      this.reload = Math.max(0, before - dt)
      if (before > 0.32 && this.reload <= 0.32) emit('sound', 'rack')
      if (!this.reload) {
        const count = Math.min(15 - this.ammo, this.reserve)
        this.ammo += count
        this.inventory.take('ammo', count)
      }
    }
    if (swingNow && !stowed && !handling && !p.ladder && !p.mantle && !p.rolling && !this.reload)
      this.queue = this.equip + (this.slot === 4 ? 0.65 : 0.16)
    if (busy) {
      this.attack = null
      if (!this.equip) this.queue = 0
    }
    if (!busy && this.queue && !this.cool && !this.attack && !this.reload) {
      this.queue = 0
      if (this.slot === 3) this.fire()
      else if (this.slot === 4) beginPunch(this)
      else this.startAttack(this.weapon())
    }
    if (this.attack?.punch) punchTick(this, dt)
    else if (this.attack) this.sweep(dt)
    this.block = p.blocking = !!(
      !busy &&
      this.slot !== 3 &&
      !this.attack &&
      input.down('Block') &&
      p.stamina > 3
    )
    this.ai.tick(dt)
    this.loot(dt)
    if (!stowed && !this.attack && !this.reload && !this.equip && !p.wrap) this.lootWorld.interact(dt)
    else this.lootWorld.stop()
    if (!this.lastUpdate || this.time - this.lastUpdate > 0.09) {
      this.lootWorld.update()
      this.lastUpdate = this.time
    }
    const aiming = this.slot === 3 && input.down('Block') && !busy && !this.reload && !this.search
    this.aimTime = clamp(this.aimTime + dt * (aiming ? 5.5 : -8))
    this.zoom = smooth(this.aimTime)
    if (this.slot === 3 && !this.ammo && !this.prompt && !this.reload) this.prompt = '[R] Doldur'
  }
  draw(dt, view) {
    this.model.update(dt, this.p, this, state.night, view.scene, view.camera)
    this.model.render(view.renderer, view.camera)
  }
}
