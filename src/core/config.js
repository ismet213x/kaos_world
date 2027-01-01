// At this depth daylight haze masks over 99.5% of the scene.
export const VIEW_DISTANCE = 145
export const ULTRA_LOW_DISTANCE = 60
export const SIZE = 1500,
  HALF = SIZE / 2,
  FLOOR = 3.4
export const towns = [
  { name: 'Kızılvadi', x: 0, z: 0, h: 10, rows: 6, cols: 4 },
  { name: 'Taşkaya', x: -350, z: -380, h: 84, rows: 4, cols: 4 },
  { name: 'Demirhane', x: 390, z: -300, h: 30, rows: 4, cols: 2 },
].map((p) => ({ ...p, zoneType: 'town' }))
export const police = [
  { x: 21, z: -178, h: 19 },
  { x: 0, z: -561, h: 62 },
  { x: 411, z: 120, h: 16 },
].map((p, i) => ({ ...p, name: ['Vadi', 'Geçit', 'Doğu'][i] + ' Karakolu', zoneType: 'police' }))
export const fuelStops = [
  { name: 'Geçit Petrol', x: -218, z: -182, h: 56, side: 1 },
  { name: 'Göl Petrol', x: 210, z: 337, h: 25, side: -1 },
]
export const farms = [
  [-155, 120, 22],
  [-420, 254, 60],
  [142, 278, 25],
  [285, -155, 38],
  [-180, -284, 53],
  [485, 340, 72],
  [-470, -96, 97],
  [103, -395, 75],
  [-36, 418, 27],
  [310, 490, 48],
].map(([x, z, h]) => ({ x, z, h, zoneType: 'rural' }))
export const arenaRadius = 17.84
export const lairs = [
  { id:'plague', name:'Zehir Sarnıcı', boss:'Veba Çağıran', x:-155, z:-92, h:22, color:'#b8ea55', guards:9, hp:1000 },
  { id:'overlord', name:'Kül Hisarı', boss:'Kaos Lordu', x:220, z:-308, h:34, color:'#ff6147', guards:11, hp:1520 },
]
export const safeZones = [],
  containerAnchors = [],
  armoryRooms = []
export const pois = [...towns, ...police]
export function random(seed = 36) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const mix = (a, b, f) => a + (b - a) * f
export const smooth = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x))

// [hour, elapsed seconds]. A shorter night keeps the long daylight traversals playable.
export const cycle = {
  start: 11.5,
  transition: 1.35,
  keys: [
    [0, 0],
    [5.5, 200],
    [7.25, 290],
    [17.25, 935],
    [19.5, 1035],
    [24, 1200],
  ],
  presets: [6.25, 11.5, 18.75, 22.5],
}
