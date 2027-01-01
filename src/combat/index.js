import { ContactFX } from './contact.js'
import { impactProfile } from './impact.js'
import { MeleeFeedback } from './kick.js'
import { sweepHit, contactDynamics } from './sweep.js'
import { updateBeastFX } from './beastFX.js'
import { transform, clearBeast, beastTick, startBeast, strikeBeast } from './beast.js'
import { scatter, pumpTick, shellTime } from './shotgun.js'
import { AI, label } from '../ai/index.js'
import { Effects } from './effects.js'
import { ViewModel } from './viewmodel.js'
import { V, aim, eyes, trace } from './queries.js'
import { Arrows } from './arrows.js'
import { weaponSlots, setStroke } from './weapons.js'
import { Inventory, db, searchCorpse } from '../inventory/index.js'
import { Loot } from '../inventory/loot.js'
import { beginPunch, punchTick } from './fists.js'
import { part, joint } from '../ai/shapes.js'
import { emit, state } from '../core/state.js'
import { clamp, smooth } from '../core/config.js'
import * as T from 'three'
export class Combat {
  constructor({ world, player, scene, input, camera }) {
    this.feedback = new MeleeFeedback()
    this.contacts = new ContactFX(scene)
    this.space = world.space
    this.p = player
    this.input = input
    this.camera = camera
    this.arrows = new Arrows(scene)
    this.fx = new Effects(world.space, player)
    this.ai = new AI({ world, player, scene, camera, fx: this.fx })
    this.ai.onKill = (a) => {
      if (!this.p.beast) this.rage = Math.min(50, this.rage + (a.type === 'blood' ? 5 : 1))
    }
    this.inventory = new Inventory()
    this.lootWorld = new Loot(world, this)
    player.doorHit = () => trace(this.space, this.origin(), this.direction(), 2.55)
    player.lootFocus = (e) => {
      if (!e && this.time < this.nextFocus && !this.lootWorld.focus?.locked && !input.down('KeyE'))
        return !!this.lootWorld.focus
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
  setBeastCheat(on) {
    transform(this, on, on)
  }
  endLife() {
    this.cancel()
    this.feedback.clear()
    clearBeast(this)
    this.syncWeapon()
  }
  reset() {
    this.contacts.clear()
    this.model.releaseGrip?.()
    this.feedback.clear()
    clearBeast(this)
    this.arrows.clear()
    this.drawAmount = 0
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
      pumpReady: 0,
      ejection: null,
      sequence: 0,
      lastSlash: -5,
      chainNext: false,
      bladeTaps: 0,
      reloadPending: false,

      combo: 0,
      attack: null,
      hitstop: 0,
      flash: 0,
      recoil: 0,
      twist: 0,
      dirt: Array(weaponSlots.length).fill(0),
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
    if (this.permanentBeast) transform(this, true, true)
  }
  get ammo() {
    return this.active?.ammo || 0
  }
  set ammo(n) {
    if (this.magazineSize && this.active) this.active.ammo = n
  }
  get magazineSize() {
    return weaponSlots[this.slot]?.magazine
  }
  get bow() {
    return this.active?.id === 'bow'
  }
  get shotgun() {
    return this.active?.id === 'shotgun'
  }
  get reserve() {
    return this.inventory.count(weaponSlots[this.slot]?.ammoId ?? 'ammo')
  }
  say(text, duration = 3.4) {
    if (!text) return
    this.messages.unshift({ text, life: duration })
    if (this.messages.length > 6) this.messages.pop()
  }
  cancel() {
    this.contacts.end()
    this.model.releaseGrip?.()
    if (this.attack?.grab) {
      const { victim, rig } = this.attack
      if (victim.rig === rig) victim.clutch = victim.twist = 0
    }
    this.drawAmount = 0
    this.hitstop = 0
    this.sequence = 0
    this.attack = null
    this.combo = 0
    this.chainNext = false
    this.bladeTaps = 0
    this.reloadPending = false
    this.lastPunch = -5
    this.queue = 0
    this.search = 0
    this.target = null
    this.lootWorld.stop()
    this.block = this.p.blocking = false
  }
  syncWeapon() {
    const v = this.p.beast ? null : this.inventory.hotbar[this.selected]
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
    if (this.p.beast || i === this.requested) return
    this.cancel()
    this.requested = i
    this.equip = 0.41
    this.reload = this.cool = 0
    emit('sound', 'draw')
  }
  weapon() {
    const base = weaponSlots[this.slot]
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
  sweepHit(a, w) {
    return sweepHit(this, a, w)
  }
  confirmHit(h, w, dir) {
    const wasDead = h.actor.dead
    const previous = h.actor.missing[h.zone]
    const melee = !w.ammoId && !w.magazine && ['machete', 'mace', 'pick', 'fists'].includes(w.id)
    const combo = this.attack?.combo ?? w.index ?? 0
    if (melee) w = { ...w, heldStrike: true, index: combo, impact: contactDynamics(this.attack, w, h, dir) }
    this.ai.strike(h, dir, w)
    if (h.blocked) {
      this.confirm = 0
      this.killed = this.crit = false
      if (melee) {
        this.hitstop = .064
        if (this.attack) this.attack.contact = true
      }
      return
    }
    this.confirm = 0.18
    this.crit = h.zone === 'head' || !!h.critical
    this.killed = !wasDead && h.actor.dead
    const stats = this.lootWorld.stats
    if (this.killed && !h.actor.boss) {
      stats[h.actor.police ? 'police' : h.actor.type]++
      if (h.actor.type === 'blood') this.say('Kan Yırtıcısı öldürüldü · ' + stats.blood)
      if (h.actor.type === 'reaper') this.say('Biçici öldürüldü · ' + stats.reaper)
    }
    if (this.crit && !wasDead && !h.critical) {
      stats.head++
      this.say('Kafa Vuruşu!')
    }
    if (!melee) emit('sound', 'confirm')
    if (!w.ammoId) {
      this.dirt[this.slot] = Math.min(1, this.dirt[this.slot] + (this.slot === 4 ? 0.12 : 0.24))
      if (this.active) this.active.dirt = this.dirt[this.slot]
      this.wear((this.slot + 1) * (w.heavy ? 1.1 : 0.6) + 0.55)
      const profile = melee && !wasDead ? impactProfile(w, h.zone, this.killed, combo) : null
      this.hitstop = profile?.stop ?? w.stop
      if (profile) {
        this.feedback.hit(w, dir, this.p)
        emit('sound', {
          kind: 'melee',
          weapon: w.id,
          heavy: w.impact.finishing,
          finisher: !!w.finisher,
          beast: !!w.beast,
          intensity: w.intensity || 0,
          zone: h.zone,
          power: w.impact.power,
        })
      }
      if (this.attack) {
        this.attack.contact = true
        if (profile) {
          this.attack.depth = profile.depth
          this.attack.rebound = profile.rebound
        }
      }
      if (profile) this.contacts.begin(this, h, w, dir, profile)
    }
    if (!previous && h.actor.missing[h.zone] && h.zone !== 'sac') {
      stats.limbs++
      this.hitstop = Math.max(this.hitstop || 0, 0.055)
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
    this.cool = this.shotgun ? w.duration : 0.177
    if (this.shotgun) this.pumpReady = this.time + this.cool
    this.recoil = this.shotgun ? 1.45 : 1
    this.flash = 0.061
    this.twist = (Math.random() - 0.5) * 0.17
    const origin = this.origin(),
      dir = this.direction()
    const q =
      this.camera?.quaternion ||
      new T.Quaternion().setFromEuler(new T.Euler(this.p.pitch, this.p.yaw, 0, 'YXZ'))
    const start = origin
      .clone()
      .add(new V(this.shotgun ? 0.05 : 0.11, -0.093, this.shotgun ? -0.92 : -0.61).applyQuaternion(q))
    this.lamp.position.copy(start)
    this.lamp.intensity = this.shotgun ? 36 : 12
    if (this.shotgun) return scatter(this, w, origin, dir, q, start)
    const wall = trace(this.space, origin, dir, w.reach)
    const h = this.ai.closest(origin, dir, wall.distance, false, 0, null, true)
    if (h) this.confirmHit(h, w, dir)
    else if (wall.material) this.fx.puff(wall.point, 0xffc35a, 9, dir.clone().negate(), 0.024, 0.31)
    this.fx.tracer(start, h?.point ?? wall.point)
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
    if (this.time - this.lastSlash > 0.65) this.combo = 0
    const combo = this.combo
    w.stop = [0.03, 0.033, 0.048][combo]
    if (combo === 2) w.force *= 1.38
    this.attack = {
      weapon: w,
      linked: this.chainNext,
      t: 0,
      duration: w.duration + [0, 0.04, 0.21][combo],
      peak: [0.38, 0.42, 0.47][combo],
      combo: this.combo,
      tilt: (Math.random() - 0.5) * 0.089,
      hits: new Set(),
    }
    setStroke(this.attack, this.sequence++)
    this.chainNext = false
    this.combo = (this.combo + 1) % 3
  }
  sweep(dt) {
    if (this.contacts.latch) return
    const a = this.attack
    let w = a.weapon
    if (!a.released && this.input.down('Attack') && !a.charged && a.t / a.duration < 0.2) {
      a.charge = (a.charge || 0) + dt
      if (a.charge < 0.31) {
        // Let a normal mouse tap start the cut immediately. Only sustained
        // holds wait in the loaded pose for the heavy swing.
        a.t =
          w.id === 'machete' ? Math.min(a.charge, a.duration * 0.18) : (a.duration * 0.18 * a.charge) / 0.31
        return
      }
      a.charged = true
      setStroke(a, a.sequence)
      w = a.weapon = { ...w, heavy: true, damage: w.damage * 1.28, force: w.force * 1.27 }
      this.p.stamina = Math.max(0, this.p.stamina - 6)
    }
    a.t += dt
    const marker = a.duration * a.peak
    if (!a.sent && a.t >= marker - Math.min(marker * 0.54, w.id === 'mace' ? 0.115 : 0.078)) {
      a.sent = true
      emit('sound', { kind: 'swing', weapon: w.id, heavy: !!w.heavy || a.combo === 2, charged: !!a.charged })
    }
    if (!a.sampled && a.t >= marker) {
      a.sampled = true
      const h = this.sweepHit(a, w)
      if (h) {
        // Stop exactly on the same pose used by the swept edge, even when
        // the fixed step overshoots the marker by a few milliseconds.
        a.t = marker
        this.confirmHit(h, w, h.dir)
        return
      }
    }
    if (
      a.t >= a.duration ||
      (this.queue &&
        a.sampled &&
        a.t >= a.duration * (w.id === 'machete' ? 0.79 : 0.76) &&
        a.combo < 2 &&
        this.p.stamina >= w.cost)
    ) {
      this.lastSlash = this.time
      this.chainNext = a.t < a.duration
      this.attack = null
    }
  }
  loot(dt) {
    if (
      this.lootWorld.opening || this.lootWorld.focus?.presentation ||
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
    beastTick(this, dt)
    if (
      (this.attack?.grab || this.contacts.latch) &&
      (p.health <= 0 || p.flying || p.ladder || p.mantle || p.hang)
    )
      this.cancel()
    if (this.attack?.grab) {
      const { victim, rig, contact } = this.attack
      if (victim.rig !== rig || !(contact ? this.ai.corpses : this.ai.live).includes(victim)) this.cancel()
    }
    this.contacts.tick(this, dt)
    // Only the player's attacking arm resists at contact. Movement, incoming
    // attacks, the rest of the world and the input queue keep advancing.
    const attackStep = Math.max(0, dt - this.hitstop)
    this.hitstop = Math.max(0, this.hitstop - dt)
    this.feedback.tick(this, dt)
    this.time += dt
    for (const m of this.messages) m.life -= dt
    for (let j = this.messages.length - 1; j >= 0; j--)
      if (this.messages[j].life <= 0) this.messages.splice(j, 1)
    for (const k of ['wrap', 'boost']) p[k] = Math.max(0, p[k] - dt)
    const stowed = p.inCar || p.hang || p.leap || p.mantle?.bar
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
    // Preserve buffered inputs during the whole contact and extraction.
    if (!this.attack) this.queue = Math.max(0, this.queue - dt)
    for (const k of ['flash', 'cool', 'confirm', 'shake', 'mist', 'severKick'])
      this[k] = Math.max(0, this[k] - dt)
    if (!this.flash) this.lamp.intensity = 0
    pumpTick(this)
    this.recoil *= Math.exp(-dt * (this.shotgun ? 9 : 15))
    for (let i = 0; i < 4; i++) if (input.take('Digit' + (i + 1))) this.switchTo(i)
    if (input.take('Next')) this.switchTo((this.requested + 1) % 4)
    if (input.take('Prev')) this.switchTo((this.requested + 3) % 4)
    if (this.equip > 0) {
      this.equip = Math.max(0, this.equip - dt)
      if (this.equip <= 0.24 && this.selected !== this.requested) {
        const queue = this.queue
        this.selected = this.requested
        this.syncWeapon()
        this.queue = queue
      }
    }
    const handling = input.down('KeyE') || input.down('KeyF') || p.wrap || this.lootWorld.opening?.t < 1
    const taps = input.attackTaps || 1
    const swingNow = input.take('Attack')
    // A release and re-press can land between ticks, especially during hit-stop.
    if (this.attack && (!input.down('Attack') || input.attackRelease !== this.attack.releaseId))
      this.attack.released = true
    if (swingNow && this.slot === 4 && this.equip <= 0.24 && this.requested === this.selected) this.equip = 0
    const busy = p.dizzy > 0.85 || stowed || p.ladder || p.mantle || p.rolling || this.equip || handling
    if (this.shotgun && swingNow && this.ammo) this.reload = 0
    const requestedLoad = input.take('KeyR')
    if (this.shotgun && requestedLoad && !busy && this.ejection) this.reloadPending = true
    if (swingNow && this.ammo) this.reloadPending = false
    const reload = !this.shotgun ? requestedLoad : !this.ejection && (requestedLoad || this.reloadPending)
    if (reload || busy) this.reloadPending = false
    if (
      reload &&
      !busy &&
      this.magazineSize &&
      !this.reload &&
      this.ammo < this.magazineSize &&
      this.reserve
    ) {
      this.reload = this.shotgun ? shellTime : 1.46
      emit('sound', 'mag')
    }
    if (this.reload) {
      const before = this.reload
      this.reload = Math.max(0, before - dt)
      if (!this.shotgun && before > 0.32 && this.reload <= 0.32) emit('sound', 'rack')
      if (!this.reload) {
        const count = Math.min(this.magazineSize - this.ammo, this.reserve, this.shotgun ? 1 : Infinity)
        this.ammo += count
        this.inventory.take(weaponSlots[this.slot].ammoId, count)
        if (this.shotgun) {
          emit('sound', 'mag')
          if (this.ammo < this.magazineSize && this.reserve) this.reload = shellTime
        }
      }
    }
    if (
      swingNow &&
      !this.bow &&
      !stowed &&
      !handling &&
      !p.ladder &&
      !p.mantle &&
      !p.rolling &&
      !this.reload
    ) {
      // A three-cut sequence may arrive within a single render frame or while
      // the blade is lodged. Buffer at most two cuts behind the active one.
      if (this.slot === 0 && this.selected === this.requested) {
        this.bladeTaps = Math.min(this.attack ? 2 : 3, this.bladeTaps + taps)
      }
      this.queue = this.equip + (this.magazineSize ? 0.2 : 0.16)
    }
    if (busy) {
      if (this.attack) this.cancel()
      this.attack = null
      if (!this.equip) this.queue = this.bladeTaps = 0
    }
    if (this.shotgun) this.cool = Math.max(this.cool, this.pumpReady - this.time)
    const tap = input.take('Block')
    if (p.beast && tap && !busy && !this.attack) startBeast(this, true)
    if (!busy && this.queue && !this.cool && !this.attack && !this.reload) {
      this.queue = 0
      if (this.magazineSize) this.fire()
      else if (p.beast) startBeast(this, false)
      else if (this.slot === 4) beginPunch(this)
      else if (!this.bow) this.startAttack(this.weapon())
      if (this.attack) this.attack.releaseId = input.attackRelease
      if (this.slot === 0 && this.bladeTaps) {
        if (!this.attack) this.bladeTaps = 0
        else if (--this.bladeTaps) {
          this.attack.released = true
          this.queue = 0.16
        }
      }
    }
    if (attackStep > 0 && this.attack) {
      if (this.attack.beast) strikeBeast(this, attackStep)
      else if (this.attack.punch) punchTick(this, attackStep)
      else this.sweep(attackStep)
    }
    this.block = p.blocking = !!(
      !busy &&
      !p.beast &&
      !this.magazineSize &&
      !this.bow &&
      !this.attack &&
      input.down('Block') &&
      p.stamina > 3
    )
    if (this.bow) {
      if (busy || this.cool || !this.reserve) this.drawAmount = 0
      else if (input.down('Block') || tap) {
        if (!this.drawAmount) emit('sound', 'nock')
        this.drawAmount = clamp(this.drawAmount + dt / 1.5)
      } else if (this.drawAmount) {
        this.arrows.launch(this, this.drawAmount)
        this.drawAmount = 0
      }
    }
    this.ai.tick(dt)
    if (p.beast) p.stamina = p.maxStamina
    this.arrows.tick(this, dt)
    this.loot(dt)
    if (!stowed && !this.attack && !this.reload && !this.equip && !p.wrap) this.lootWorld.interact(dt)
    else this.lootWorld.stop()
    if (!this.lastUpdate || this.time - this.lastUpdate > 0.09) {
      this.lootWorld.update()
      this.lastUpdate = this.time
    }
    const aiming =
      (this.magazineSize || this.drawAmount) && input.down('Block') && !busy && !this.reload && !this.search
    this.aimTime = clamp(this.aimTime + dt * (aiming ? 5.5 : -8))
    this.zoom = smooth(this.aimTime)
    if (this.magazineSize && !this.ammo && !this.prompt && !this.reload)
      this.prompt = this.reserve ? '[R] Doldur' : 'Mermi yok'
    if (this.bow && !this.reserve && !this.prompt) this.prompt = 'Ok yok'
  }
  prepareView(dt, view) {
    this.contacts.alignToPose()
    this.model.update(dt, this.p, this, state.night, view.scene, view.camera)
    updateBeastFX(this, view, dt)
  }
  draw(dt, view) {
    this.model.render(view.renderer, view.camera)
  }
}
