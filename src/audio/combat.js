import { state } from '../core/state.js'
const samples = {
  sunset: [1400, 0.08, 1.1, 730, 716],
  grip: [780, 0.4, 0.16, 170, 66],
  creak: [1160, 0.16, 0.29, 245, 151],
  heave: [480, 0.37, 0.31, 129, 87],
  leap: [1230, 0.44, 0.39, 227, 88],
  leather: [960, 0.12, 0.13, 335, 121],
  wrap: [2150, 0.28, 0.68, 128, 85],
  pry: [2345, 0.67, 0.49, 817, 129],
  swing0: [840, 0.34, 0.14, 153, 71],
  swing1: [670, 0.42, 0.19, 142, 59],
  swing2: [520, 0.54, 0.25, 175, 51],
  swing3: [430, 0.6, 0.32, 115, 34],
  blunt: [330, 0.86, 0.32, 124, 36],
  hard: [1800, 0.45, 0.12, 243, 65],
  splat: [610, 0.58, 0.38, 92, 33],
  machete: [1150, 0.32, 0.21, 245, 72],
  pick: [560, 0.43, 0.53, 170, 56],
  mace: [341, 0.69, 0.66, 113, 39],
  draw: [2050, 0.14, 0.23, 513, 126],
  impact: [540, 0.94, 0.35, 148, 39],
  slice: [2800, 0.48, 0.29, 259, 61],
  break: [1850, 0.72, 0.21, 132, 39],
  critical: [2940, 0.5, 0.17, 212, 47],
  confirm: [3810, 0.05, 0.07, 1310, 1010],
  shot: [4800, 0.97, 0.23, 165, 32],
  mag: [2450, 0.33, 0.15, 332, 201],
  rack: [3800, 0.4, 0.18, 732, 377],
  ping: [6100, 0.13, 0.072, 3431, 3190],
  empty: [4210, 0.14, 0.054, 736, 441],
  hurt: [393, 0.5, 0.26, 138, 69],
  spit: [1030, 0.61, 0.29, 424, 80],
  acid: [5100, 0.33, 0.89, 340, 135],
  search: [2550, 0.21, 0.32, 186, 118],
  walker: [460, 0.22, 0.84, 131, 69],
  reaper: [950, 0.31, 0.8, 296, 72],
  runner: [1650, 0.21, 0.62, 575, 118],
  spitter: [670, 0.23, 0.66, 223, 84],
  swell: [1133, 0.32, 0.84, 66, 296],
}
export function combatSound(engine, id) {
  const spec = samples[id]
  if (!spec) return false
  const [freq, gain, d, pitch, end] = spec,
    c = engine.ctx
  const voice = ['reaper', 'walker', 'runner', 'spitter', 'swell'].includes(id)
  const volume = voice ? 1 + state.night * 0.62 : 1
  const { f } = engine.noise(freq, gain * volume, d, voice ? 'bandpass' : 'lowpass')
  f.frequency.exponentialRampToValueAtTime(id === 'swell' ? 2400 : freq * 0.31, c.currentTime + d)
  engine.tone(pitch, end, d * 0.79, gain * (voice ? 0.41 : 0.21) * volume)
  if (voice) {
    for (let i = 1; i < 5; i++)
      engine.tone(pitch * (1 + i * 0.26), end * (1 + i * 0.13), d, (0.04 * volume) / i)
  }
  if (['break', 'slice', 'acid', 'critical', 'swell'].includes(id)) {
    for (let i = 1; i <= 4; i++) engine.tone(143 + i * 37, 74 + i * 4, 0.056 * i, 0.047)
  }
  if (id === 'shot') {
    engine.noise(425, 0.86, 0.63)
    engine.tone(109, 40, 0.31, 0.47)
  }
  return true
}
