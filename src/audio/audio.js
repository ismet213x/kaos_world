import { combatSound } from './combat.js'
import { bus, state } from '../core/state.js'
export class AudioEngine {
  start() {
    if (this.ctx) return this.ctx.resume()
    const c = (this.ctx = new AudioContext())
    this.master = c.createGain()
    this.master.connect(c.destination)
    this.buffer = c.createBuffer(1, c.sampleRate * 3, c.sampleRate)
    const a = this.buffer.getChannelData(0)
    for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1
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
  play(id) {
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
    const freq =
      { road: 1040, grass: 3800, rock: 2100, cement: 740, wood: 484, metal: 3240, land: 320 }[id] || 1200
    this.noise(freq * (0.88 + Math.random() * 0.25), id === 'land' ? 1 : 0.29, 0.22)
    this.tone(id === 'wood' ? 182 : 110, 45, id === 'land' ? 0.47 : 0.16, id === 'land' ? 0.36 : 0.14)
  }
  tick(distance, dt) {
    if (!this.ctx) return
    this.master.gain.setTargetAtTime(
      state.volume * (state.mode === 'play' ? 1 : 0.3),
      this.ctx.currentTime,
      0.04,
    )
    this.wind.f.frequency.value = 215 + 85 * Math.sin(state.elapsed * 0.72) + state.night * 125
    this.wind.v.gain.value = 0.19 + state.night * 0.15
    if (distance < 11 && Math.random() < dt * 15)
      this.noise(1800 + Math.random() * 2900, 0.32 / (1 + distance), Math.random() * 0.1 + 0.02)
  }
}
