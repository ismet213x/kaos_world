import { cycle, smooth, mix } from './config.js'
export const bus = new EventTarget()
export function emit(type, detail) {
  bus.dispatchEvent(new CustomEvent(type, { detail }))
}
export const state = {
  mode: 'menu',
  gore: true,
  quality: 'medium',
  sensitivity: 1,
  volume: 0.52,
  night: 0,
  elapsed: 0,
  gameTimeHours: cycle.start,
  day: 1,
  transition: null,
}
const keys = cycle.keys
function convert(value, index) {
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1],
      b = keys[i]
    if (value <= b[index]) return mix(a[1 - index], b[1 - index], (value - a[index]) / (b[index] - a[index]))
  }
  return 0
}
export function resetClock() {
  Object.assign(state, { quality: 'medium', elapsed: 0, day: 1, gameTimeHours: cycle.start, night: 0, transition: null })
}
export function setHour(hour) {
  const from = state.gameTimeHours
  const delta = ((hour - from + 36) % 24) - 12
  state.transition = { from, delta, hour, t: 0 }
}
export function toggleTime() {
  const h = state.transition?.hour ?? state.gameTimeHours
  setHour(h >= 19.5 || h < 5.5 ? 11.5 : 22.5)
}
export function phase(h) {
  return h < 5.5 || h >= 19.5 ? 'night' : h < 7.25 ? 'dawn' : h < 17.25 ? 'day' : 'dusk'
}
export function advanceClock(dt) {
  if (state.mode !== 'play') return false
  const change = state.transition,
    old = state.gameTimeHours
  let h
  if (change) {
    change.t += dt / cycle.transition
    h = (change.from + smooth(change.t) * change.delta + 24) % 24
    if (change.t >= 1) {
      state.transition = null
      h = change.hour
    }
  } else {
    const seconds = convert(old, 0) + dt,
      period = keys.at(-1)[1]
    state.day += Math.floor(seconds / period)
    h = convert(seconds % period, 1)
  }
  state.gameTimeHours = h
  state.night = 1 - smooth(h - 5.5) + smooth(h - 19.5)
  const warn = old < 18.75 && h >= 18.75 && h < 19.6
  if (warn) emit('sound', 'sunset')
  return warn
}
