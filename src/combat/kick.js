import { clamp } from '../core/config.js'
import { state } from '../core/state.js'

// Critically damped impulse, integrated analytically. Angles live in the
// rendered camera only. Mouse input and the player's yaw/pitch stay untouched.
class Spring {
  value = 0
  velocity = 0
  clear() {
    this.value = this.velocity = 0
  }
  step(dt, rate) {
    const decay = Math.exp(-rate * dt)
    const slope = this.velocity + rate * this.value
    this.value = (this.value + slope * dt) * decay
    this.velocity = (this.velocity - rate * slope * dt) * decay
    if (Math.abs(this.value) + Math.abs(this.velocity) < 0.00001) this.clear()
  }
}
export class MeleeFeedback {
  bank = new Spring()
  pitch = new Spring()
  drive = new Spring()
  rate = 24
  transformed = false
  reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
  clear() {
    this.bank.clear()
    this.pitch.clear()
    this.drive.clear()
    this.transformed = false
  }
  hit(w, direction, p) {
    const side = direction.x * Math.cos(p.yaw) - direction.z * Math.sin(p.yaw)
    const mace = w.id === 'mace',
      blade = w.id === 'machete'
    this.rate = mace ? 16 : blade ? 30 : w.beast ? 28 : 24
    const power = (0.6 + w.impact.power * 0.4) * (w.finisher ? 1.42 : w.impact.finishing ? 1.13 : 1)
    const k =
      power * (this.reduced ? 0.25 : state.quality === 'ultraLow' ? 0.61 : state.quality === 'low' ? 0.78 : 1)
    this.bank.velocity +=
      (mace ? 2.15 : blade ? 1.74 : w.beast ? 2.2 : 0.95) * k * (side * 0.7 + Math.sign(side) * 0.3)
    this.pitch.velocity +=
      (mace ? 0.84 : blade ? 0.53 : w.beast ? 1.08 : 0.58) * k * (0.95 + direction.y * 0.68)
    this.drive.velocity += (mace ? 1.29 : blade ? 0.89 : w.beast ? 2.71 : 1.4) * k
  }
  tick(c, dt) {
    if (this.transformed !== c.p.beast) {
      this.clear()
      this.transformed = c.p.beast
      if (this.transformed && !this.reduced) {
        this.rate = 16
        this.pitch.velocity = 1.1
        this.drive.velocity = 1.6
      }
    }
    this.bank.step(dt, this.rate)
    this.pitch.step(dt, this.rate)
    this.drive.step(dt, this.rate)
  }
  apply(camera) {
    camera.rotation.z += clamp(this.bank.value, -0.065, 0.065)
    camera.rotation.x += clamp(this.pitch.value, -0.027, 0.027)
    camera.translateZ(-clamp(this.drive.value, 0, 0.055))
  }
  fov(c) {
    if (!c.p.beast) return 0
    const burst = Math.sin(Math.PI * clamp((0.82 - c.beastIntro) * 2.6))
    return (this.reduced ? 0.35 : 1) * (3.4 + burst * 4.3 + (c.p.sprint ? 3.25 : 0) + c.beastIntensity * 1.25)
  }
}
