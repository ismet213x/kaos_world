import { safeAt } from '../combat/queries.js'
import { item } from '../inventory/index.js'

// Two slightly detuned reeds with a short attack, routed through game volume.
function honk({ ctx, master }) {
  if (!ctx) return
  const now = ctx.currentTime
  const amp = ctx.createGain(),
    filter = ctx.createBiquadFilter()
  filter.frequency.value = 1570
  filter.connect(amp).connect(master)
  amp.gain.setValueAtTime(0, now)
  amp.gain.linearRampToValueAtTime(0.125, now + 0.026)
  amp.gain.setValueAtTime(0.112, now + 0.41)
  amp.gain.exponentialRampToValueAtTime(0.0001, now + 0.53)
  for (const pitch of [338, 426]) {
    const tone = ctx.createOscillator()
    tone.type = 'sawtooth'
    tone.frequency.setValueAtTime(pitch * 0.96, now)
    tone.frequency.linearRampToValueAtTime(pitch, now + 0.036)
    tone.frequency.linearRampToValueAtTime(pitch * 0.985, now + 0.49)
    tone.connect(filter)
    tone.start(now)
    tone.stop(now + 0.54)
  }
}

export class RoadHunt {
  remaining = 0
  score = 0
  cooldown = 0
  wait = 0
  pending = 0
  tick(dt, car, c, audio) {
    this.wait = Math.max(0, this.wait - dt)
    this.cooldown = Math.max(0, this.cooldown - dt)
    if (!car) {
      this.remaining = 0
      return
    }
    if (c.input.take('KeyH') && !this.wait) {
      this.wait = 0.85
      honk(audio)
      if (!safeAt(c.p)) {
        c.ai.noise(65)
        if (!this.cooldown && !this.remaining) {
          this.remaining = 25
          this.score = 0
          this.start = car.roadKills
          c.say('Sürü Avı  ·  25 saniyede araçla 3 zombi öldür  ·  Ödül 3 Hurda Metal', 4)
        }
      }
    }
    if (this.remaining > 0) {
      this.score = Math.min(3, car.roadKills - this.start)
      this.remaining = Math.max(0, this.remaining - dt)
      if (this.score === 3) {
        this.remaining = 0
        this.cooldown = 60
        this.pending += 3
        if (audio.ctx) audio.tone(640, 970, 0.28, 0.078)
        if (c.inventory.room('metal') < this.pending) c.say('Sürü Avı tamamlandı · Ödül için çantada yer aç')
      } else if (!this.remaining) c.say('Süre doldu  ·  Sürü Avı  ' + this.score + '/3')
    }
    if (this.pending && c.inventory.room('metal') >= this.pending) {
      c.say('Sürü Avı tamamlandı  ·  +' + this.pending + ' Hurda Metal')
      this.pending = c.inventory.add(item('metal', this.pending))
    }
  }
}
