// Short, self-stopping Web Audio voices. All sounds share the wind noise
// buffer, but begin at different offsets. A separate gain fades the Beast
// layer on death/pause without ducking footsteps, the world or the UI.
function layer(e, output, shape, from, to, gain, duration, delay = 0, attack = 0.003) {
  const c = e.ctx
  const t = c.currentTime + delay
  const envelope = c.createGain()
  let source, frequency
  const tone = shape === 'sine'
  if (tone) {
    source = c.createOscillator()
    frequency = source.frequency
    source.connect(envelope)
  } else {
    source = c.createBufferSource()
    source.buffer = e.buffer
    const filter = c.createBiquadFilter()
    filter.type = shape
    filter.Q.value = 0.8
    frequency = filter.frequency
    source.connect(filter).connect(envelope)
  }
  const pitch = 0.945 + Math.random() * 0.11
  frequency.setValueAtTime(from * pitch, t)
  frequency.exponentialRampToValueAtTime(to * pitch, t + duration)
  envelope.gain.setValueAtTime(0, t)
  envelope.gain.linearRampToValueAtTime(gain * (0.94 + Math.random() * 0.12), t + attack)
  envelope.gain.exponentialRampToValueAtTime(0.00001, t + duration)
  envelope.connect(output)
  if (tone) source.start(t)
  else source.start(t, Math.random() * (e.buffer.duration - duration))
  source.stop(t + duration)
}

function swing(e, output, { weapon, heavy, charged, beast, finisher }) {
  const weight = charged ? 1.34 : heavy ? 1.15 : 1
  if (weapon === 'machete') {
    layer(e, output, 'bandpass', 3070, 640, 0.23 * weight, 0.17, 0, 0.035)
    if (heavy || charged) layer(e, output, 'lowpass', 890, 210, 0.34, 0.23, 0.012, 0.047)
  } else if (weapon === 'mace' || weapon === 'pick') {
    layer(e, output, 'lowpass', 645, 108, 0.55 * weight, 0.33, 0, 0.063)
    layer(e, output, 'bandpass', 1400, 520, 0.16, 0.23, 0.028, 0.048)
    if (charged) layer(e, output, 'sine', 95, 42, 0.093, 0.29, 0.017, 0.058)
  } else {
    layer(e, output, 'bandpass', beast ? 1160 : 820, 240, (beast ? 0.34 : 0.2) * weight, 0.147, 0, 0.024)
    if (beast || heavy) layer(e, output, 'lowpass', 530, 91, finisher ? 0.55 : 0.35, 0.172, 0, 0.035)
  }
}

function contact(e, output, hit) {
  const { power = 0.7, intensity = 0, beast, weapon, heavy, finisher, zone } = hit
  const weight = (0.71 + 0.29 * power) * (1 + intensity * 0.21)
  const bone = zone === 'head' || zone.endsWith('Leg')
  const mace = weapon === 'mace' || weapon === 'pick'
  // Leading transient at contact. A softer second voice stretches into the
  // resistance interval rather than playing a second strike at extraction.
  layer(e, output, 'lowpass', bone ? 3520 : 1370, 220, 0.57 * weight, 0.096)
  if (weapon === 'machete') {
    layer(e, output, 'bandpass', 5760, 910, 0.46 * weight, 0.108)
    layer(e, output, 'bandpass', 1760, 470, heavy ? 0.48 : 0.28, heavy ? 0.25 : 0.146, 0.024, 0.012)
    layer(e, output, 'sine', heavy ? 157 : 218, 59, 0.137 * weight, 0.142)
  } else if (mace) {
    layer(e, output, 'sine', 108, 31, 0.39 * weight, heavy ? 0.52 : 0.39)
    layer(e, output, 'lowpass', 570, 131, 0.62 * weight, 0.265, 0.018)
    layer(e, output, 'sine', 718, 664, 0.066 * weight, 0.328, 0.013)
    layer(e, output, 'sine', 1573, 1480, 0.037, 0.19, 0.016)
    if (heavy) layer(e, output, 'bandpass', 1900, 416, 0.29, 0.23, 0.058)
  } else {
    layer(e, output, 'sine', bone ? 169 : 124, beast ? 34 : 48, (beast ? 0.28 : 0.185) * weight, 0.224)
    if (bone || beast) layer(e, output, 'bandpass', bone ? 3760 : 1530, 419, 0.39 * weight, 0.154, 0.012)
    if (finisher) {
      layer(e, output, 'sine', 83, 30, 0.28, 0.437, 0.052, 0.012)
      layer(e, output, 'lowpass', 1110, 228, 0.52, 0.31, 0.064)
    }
  }
}

export function meleeSound(e, id) {
  if (id === 'beastOn') {
    e.beastEntry = true
    return
  }
  if (id === 'beastOff') {
    fadeBeast(e)
    layer(e, e.master, 'bandpass', 920, 132, 0.28, 0.84, 0, 0.094)
    layer(e, e.master, 'sine', 104, 33, 0.16, 0.59, 0, 0.035)
    return
  }
  const output = id.beast && e.beastMix ? e.beastMix : e.master
  if (id.kind === 'melee') contact(e, output, id)
  else swing(e, output, id)
}

function fadeBeast(e) {
  if (e.beastMix) e.beastMix.gain.setTargetAtTime(0, e.ctx.currentTime, 0.041)
  e.beastMix = null
  e.beastEntry = false
}

export function beastAudio(e, c, active) {
  if (!active) {
    if (e.beastMix || !c?.p.beast) fadeBeast(e)
    return
  }
  const now = e.ctx.currentTime
  if (!e.beastMix) {
    e.beastMix = e.ctx.createGain()
    e.beastMix.connect(e.master)
    e.nextHeart = now
    e.nextBreath = now + 0.25
  }
  const out = e.beastMix
  if (e.beastEntry) {
    e.beastEntry = false
    layer(e, out, 'sine', 136, 31, 0.23, 0.71, 0, 0.009)
    layer(e, out, 'bandpass', 250, 1580, 0.38, 0.62, 0, 0.132)
    layer(e, out, 'lowpass', 870, 120, 0.71, 0.61, 0.303, 0.044)
    layer(e, out, 'sine', 82, 35, 0.22, 0.52, 0.342)
  }
  const stress = 0.79 * c.beastIntensity + (c.p.sprint ? 0.21 : 0)
  if (now >= e.nextHeart) {
    const length = 60 / (84 + 44 * stress)
    const level = (c.beastIntro ? 0.139 : 0.083) + stress * 0.038
    layer(e, out, 'sine', 82, 43, level, 0.19, 0, 0.011)
    layer(e, out, 'sine', 98, 51, level * 0.72, 0.145, length * 0.225, 0.009)
    e.nextHeart = now + length
  }
  if (now >= e.nextBreath) {
    const interval = 1.55 - stress * 0.62
    layer(e, out, 'bandpass', 461, 1280, 0.12 + stress * 0.058, 0.49 * interval, 0, 0.13)
    layer(e, out, 'bandpass', 750, 243, 0.186 + stress * 0.061, 0.61 * interval, 0.36 * interval, 0.055)
    e.nextBreath = now + interval
  }
}
