import { combatSound } from './combat.js'
import { beastAudio, meleeSound } from './melee.js'
import { bus, state } from '../core/state.js'
export class AudioEngine {
  hearing = 0
  lastSteps = new WeakMap()
  nextStep = 0
  start() {
    if (this.ctx) return this.ctx.resume()
    const c = (this.ctx = new AudioContext())
    this.master = c.createGain()
    this.master.connect(c.destination)
    this.buffer = c.createBuffer(1, c.sampleRate * 3, c.sampleRate)
    const a = this.buffer.getChannelData(0)
    for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1
    this.roar = fetch((import.meta.env?.BASE_URL ?? './') + 'assets/audio/blood-roar.wav')
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status))
        return response.arrayBuffer()
      })
      .then((data) => c.decodeAudioData(data))
      .catch((error) => {
        console.warn('Kan Yırtıcısı sesi yüklenemedi', error)
        return null
      })
    this.wind = this.noise(185, 0.16, 0)
    bus.addEventListener('sound', (e) => this.play(e.detail))
  }
  noise(freq, gain, d, type = 'lowpass') {
    const c = this.ctx,
      src = c.createBufferSource(),
      f = c.createBiquadFilter(),
      v = c.createGain()
    src.buffer = this.buffer
    src.loop = !d
    f.type = type
    f.frequency.value = freq
    v.gain.value = gain
    src.connect(f).connect(v).connect(this.master)
    src.start()
    if (d) {
      v.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + d)
      src.stop(c.currentTime + d)
    }
    return { f, v }
  }
  tone(freq, end, d, level) {
    const c = this.ctx,
      t = c.currentTime,
      o = c.createOscillator(),
      g = c.createGain()
    o.frequency.value = freq
    o.frequency.exponentialRampToValueAtTime(end, t + d)
    g.gain.value = level
    g.gain.exponentialRampToValueAtTime(0.0001, t + d)
    o.connect(g).connect(this.master)
    o.start()
    o.stop(t + d)
  }
  footstep(surface, intensity, output = this.master) {
    // A muted heel followed by a much softer sole scrape. Vary the source
    // offset as well as the pitch so adjacent steps don't sound identical.
    const c = this.ctx
    const pitch = 0.92 + Math.random() * 0.16
    const level =
      intensity * (0.88 + Math.random() * 0.17) * (output === this.master ? 1 - 0.2 * this.hearing : 1)
    const freq = { road: 650, grass: 1140, rock: 1020, cement: 550, wood: 390, metal: 1210 }[surface] || 590
    const touch = (freq, gain, delay, duration, type) => {
      const src = c.createBufferSource(),
        filter = c.createBiquadFilter(),
        volume = c.createGain()
      const t = c.currentTime + delay
      src.buffer = this.buffer
      filter.type = type
      filter.Q.value = 0.68
      filter.frequency.setValueAtTime(freq * pitch, t)
      filter.frequency.exponentialRampToValueAtTime(freq * 0.63, t + duration)
      volume.gain.setValueAtTime(0, t)
      volume.gain.linearRampToValueAtTime(gain * level, t + 0.009)
      volume.gain.exponentialRampToValueAtTime(0.00001, t + duration)
      src.connect(filter).connect(volume).connect(output)
      src.start(t, Math.random() * 2.6)
      src.stop(t + duration)
    }
    touch(surface === 'wood' ? 213 : 166, 0.056, 0, 0.138, 'lowpass')
    touch(freq, surface === 'grass' ? 0.019 : 0.016, 0.029, 0.123, 'bandpass')
  }
  play(id) {
    if (id === 'beastOn' || id === 'beastOff' || id.kind === 'swing' || id.kind === 'melee')
      return meleeSound(this, id)
    if (typeof id === 'string' && id.startsWith('swing'))
      return meleeSound(this, { kind: 'swing', weapon: 'fists', heavy: id === 'swing3' })
    if (id === 'bloodRoar') {
      const started = this.ctx.currentTime
      this.roar.then((buffer) => {
        if (!buffer) return combatSound(this, 'lord')
        const offset = this.ctx.currentTime - started
        if (offset >= buffer.duration) return
        const source = this.ctx.createBufferSource()
        source.buffer = buffer
        source.connect(this.master)
        source.start(0, offset)
      })
      return
    }
    if (typeof id === 'object') return this.footstep(id.step, id.intensity)
    if (combatSound(this, id)) return
    if (id === 'door') {
      this.tone(289, 115, 0.62, 0.065)
      this.noise(960, 0.15, 0.44)
      return
    }
    if (id === 'click') {
      this.noise(4600, 0.25, 0.054)
      return
    }
    if (['jump', 'slide', 'climb', 'vault'].includes(id)) {
      this.noise(id === 'climb' ? 940 : 540, 0.44, id === 'slide' ? 0.88 : 0.48)
      this.tone(120, 61, 0.24, 0.09)
      return
    }
    if (id === 'land') {
      this.noise(320, 0.38, 0.22)
      this.tone(110, 45, 0.27, 0.083)
      return
    }
  }
  // Listen to actual foot plants instead of starting a second movement timer.
  // Only the mix changes. These cues never produce AI noise or reveal UI markers.
  nearbySteps({ p, ai }) {
    const cos = Math.cos(p.yaw),
      sin = Math.sin(p.yaw)
    let closest = 19,
      side = 0,
      selected
    for (const actor of ai.live) {
      const dx = actor.x - p.x,
        dz = actor.z - p.z
      const distance = Math.hypot(dx, actor.y - p.y, dz)
      const beat = Math.floor(actor.phase / Math.PI)
      const previous = this.lastSteps.get(actor.rig)
      this.lastSteps.set(actor.rig, beat)
      if (
        beat === previous ||
        previous === undefined ||
        actor.dead ||
        actor.crawler ||
        actor.travel ||
        Math.abs(actor.vy) > 0.2 ||
        distance >= closest
      )
        continue
      closest = distance
      selected = actor
      side = (dx * cos - dz * sin) / Math.max(0.5, distance)
    }
    if (!selected || this.ctx.currentTime < this.nextStep) return
    this.nextStep = this.ctx.currentTime + 0.074
    const pan = this.ctx.createStereoPanner()
    pan.pan.value = 0.88 * side
    pan.connect(this.master)
    const heavy = selected.type === 'blood'
    const level = this.hearing * (1 - closest / 19) ** 1.6 * (heavy ? 2.75 : 1.9)
    this.footstep(heavy ? 'wood' : 'road', level, pan)
  }
  tick(distance, dt, combat) {
    if (!this.ctx) return
    const active = state.mode === 'play' && combat?.p.beast
    beastAudio(this, combat, active && state.volume > 0)
    this.hearing += ((active ? 1 : 0) - this.hearing) * (1 - Math.exp(-dt * 7))
    if (active && state.volume > 0) this.nearbySteps(combat)
    this.master.gain.setTargetAtTime(
      state.volume * (state.mode === 'play' ? 1 : 0.3),
      this.ctx.currentTime,
      0.04,
    )
    this.wind.f.frequency.value =
      215 + 85 * Math.sin(state.elapsed * 0.72) + state.night * 125 + this.hearing * 34
    this.wind.v.gain.value = 0.19 + state.night * 0.15
    if (distance < 11 && Math.random() < dt * 15)
      this.noise(
        1800 + Math.random() * 2900,
        (0.32 + 0.073 * this.hearing) / (1 + distance),
        Math.random() * 0.1 + 0.02,
      )
  }
}
