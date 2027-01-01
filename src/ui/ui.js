import { state, toggleTime, setHour, phase } from '../core/state.js'
import { safeZones, lairs, pois, random, cycle, fuelStops } from '../core/config.js'
import { getTerrainHeight as H, roads, trails } from '../world/terrain.js'
export const el = (id) => document.getElementById(id)
export function prepare() {
  const rng = random(),
    c = document.createElement('canvas')
  c.width = 1120
  c.height = 820
  const g = c.getContext('2d')
  g.fillRect(0, 0, c.width, c.height)
  for (let i = 0; i < 39600; i++) {
    const x = rng() * 1120,
      y = rng() * 820,
      r = rng()
    g.clearRect(x, y, r * r * 3 + 0.22, r * 1.8)
    if (i % 93 === 0) g.clearRect(x, y, r * 15, 1.5)
  }
  document.querySelector('h1').style.setProperty('--wear', 'url(' + c.toDataURL() + ')')
  for (const [k, v] of [
    ['W A S D', 'Hareket'],
    ['E', 'Al / Ara / Kapı'],
    ['SHIFT', 'Koş'],
    ['T', 'El feneri'],
    ['SPACE', 'Zıpla'],
    ['M', 'Bölge haritası'],
    ['SPACE ×2', 'Tırman / Tutun'],
    ['TAB / I', 'Envanter'],
    ['C / CTRL', 'Eğil / Kay / Yuvarlan'],
    ['ESC', 'Duraklat'],
    ['1–4 / TEKER', 'Silah değiştir'],
    ['R', 'Doldur'],
    ['SOL / SAĞ', 'Vur / Savun veya nişan al'],
    ['F', 'Basılı tut · Ceset ara'],
    ['H', 'Sargı'],
    ['N', 'Gündüz / Gece'],
  ]) {
    el('keys').insertAdjacentHTML('beforeend', '<div><kbd>' + k + '</kbd>' + v + '</div>')
  }
}
export function bind(p, input, combat) {
  el('quality').onchange = (e) => {
    state.quality = e.target.value
  }
  el('debugBeast').onclick=()=>{
    combat.setBeastCheat(!combat.permanentBeast)
    debugLabels()
  }
  function debugLabels() {
    el('debugBeast').textContent='Beast Mod — '+(combat.permanentBeast?'AÇIK':'KAPALI')
    el('quality').value = state.quality
    el('debugHealth').textContent = 'Can 1000 — ' + (p.savedHealth ? 'AÇIK' : 'KAPALI')
    el('debugFlight').textContent = 'Uçma + Görünmezlik — ' + (p.flying ? 'AÇIK' : 'KAPALI')
  }
  el('debugHealth').onclick = () => {
    if (p.savedHealth) {
      p.maxHealth = p.savedHealth.maxHealth
      p.health = Math.min(p.maxHealth, Math.max(0, p.savedHealth.health))
      p.savedHealth = null
    } else {
      p.savedHealth = { health: p.health, maxHealth: p.maxHealth }
      p.health = p.maxHealth = 1000
    }
    debugLabels()
    hud(p, combat.prompt)
  }
  el('debugFlight').onclick = () => {
    p.toggleFlight()
    if (p.flying) combat.ai.forgetPlayer()
    debugLabels()
  }
  el('gore').onchange = (e) => {
    state.gore = e.target.selectedIndex === 0
    if (!state.gore) combat.fx.clear()
    for (const a of [...combat.ai.live, ...combat.ai.corpses])
      for (const mark of Object.values(a.wounds)) mark.visible = state.gore
  }
  function mode(next) {
    input.clear()
    state.mode = next
    document.body.dataset.mode = next
    if (next === 'map') drawMap(p, combat.lootWorld)
    if (['inventory', 'death'].includes(next) && document.pointerLockElement) document.exitPointerLock()
    if (next === 'pause') {
      debugLabels()
      el('cycle').textContent = 'Gündüz / Gece Geçişi'
      if (document.pointerLockElement) document.exitPointerLock()
      el('paused').textContent = p.health <= 0 ? 'HAYATTA KALAMADIN' : 'DURAKLATILDI'
      el('continue').hidden = p.health <= 0
    }
  }
  el('sense').oninput = (e) => (state.sensitivity = +e.target.value)
  el('volume').oninput = (e) => (state.volume = +e.target.value)
  el('cycle').onclick = () => {
    toggleTime()
    el('cycle').textContent = state.transition.hour === 11.5 ? 'Devam edince · Gündüz' : 'Devam edince · Gece'
  }
  document.querySelectorAll('#presets button').forEach(
    (button, i) =>
      (button.onclick = () => {
        setHour(cycle.presets[i])
        el('cycle').textContent = 'Devam edince · ' + button.textContent
      }),
  )
  return mode
}
function markers(p, fn, map = false) {
  for (const stop of fuelStops) fn(stop, 'B', '#63edc2', false, false)
  for (const o of lairs) fn(o, "✦", o.color, false, false)
  for (const o of [...pois, ...safeZones]) {
    const safe = o.zoneType === 'safeZones',
      town = o.zoneType === 'town'
    fn(o, safe ? '●' : town ? '◆' : '✚', safe ? '#ffac29' : town ? '#fff4d6' : '#73bdff', safe, town)
  }
}
function drawMap(p, loot) {
  const g = el('chart').getContext('2d')
  g.save()
  g.scale(1300 / 1500, 1300 / 1500)
  g.translate(750, 750)
  for (let i = -750; i < 750; i += 4)
    for (let j = -750; j < 750; j += 4) {
      const h = H(i, j),
        a = Math.floor(22 + Math.min(60, h * 0.25) + (H(i - 3, j - 2) - h) * 3 + (h % 15 < 0.86 ? 13 : 0))
      g.fillStyle = 'rgb(' + a + ',' + (a + 11) + ',' + (a + 10) + ')'
      g.fillRect(i, j, 4.1, 4.1)
    }
  g.strokeStyle = '#c6bb9542'
  g.lineWidth = 1.5
  g.beginPath()
  for (let x = -748; x < 748; x += 5)
    for (let z = -748; z < 748; z += 5) {
      const h = Math.floor(H(x, z) / 16)
      if (Math.floor(H(x + 5, z) / 16) !== h) {
        g.moveTo(x + 2, z)
        g.lineTo(x + 2, z + 5)
      }
      if (Math.floor(H(x, z + 5) / 16) !== h) {
        g.moveTo(x, z + 2)
        g.lineTo(x + 5, z + 2)
      }
    }
  g.stroke()
  g.strokeStyle = '#fff2'
  g.lineWidth = 1.5
  g.beginPath()
  for (let i = -750; i <= 750; i += 150) {
    g.moveTo(i, -750)
    g.lineTo(i, 750)
    g.moveTo(-750, i)
    g.lineTo(750, i)
  }
  g.stroke()
  g.strokeStyle = '#cab89070'
  g.lineWidth = 4
  g.setLineDash([5, 7])
  for (const path of trails) {
    g.beginPath()
    for (const v of path) g.lineTo(v.x, v.z)
    g.stroke()
  }
  g.setLineDash([])
  for (const path of roads) {
    g.beginPath()
    for (const v of path) g.lineTo(v.x, v.z)
    g.strokeStyle = '#191d21'
    g.lineWidth = 14
    g.stroke()
    g.strokeStyle = '#c9bda4'
    g.lineWidth = 7
    g.stroke()
  }
  g.textAlign = 'center'
  g.shadowColor = '#111'
  g.shadowBlur = 6
  markers(p, (o, icon, color, safe, town) => {
    g.fillStyle = o.boss || icon === 'B' || loot.visited.has(o) ? color : '#b2b3a9'
    if (loot.opened.has(o)) icon = '✓'
    else if (icon !== 'B' && !o.boss && !loot.visited.has(o) && !safe) icon = '◇'
    g.font = 'bold 48px Arial'
    g.fillText(icon, o.x + (safe ? -30 : 0), o.z + 14)
    if (!safe) {
      g.font = '700 ' + (town ? 46 : 38) + 'px "Barlow Condensed"'
      g.fillText(o.name, o.x, o.z - 42)
    }
  }, true)
  g.font = 'bold 38px Arial'
  for (const a of loot.routes) {
    if (a.searched) continue
    g.fillStyle = '#ff9654'
    g.fillText('▲', a.x - 34, a.z + 8)
  }
  g.fillStyle = '#fff'
  g.font = 'bold 40px "Barlow Condensed"'
  g.fillText('↑ K', 665, -650)
  g.fillText('150 m', -615, 669)
  g.fillRect(-690, 682, 150, 5)
  g.translate(p.x, p.z)
  g.rotate(-p.yaw)
  g.beginPath()
  g.moveTo(0, 0)
  g.arc(0, 0, 111, -2.21, -0.93)
  g.closePath()
  g.fillStyle = '#8effda66'
  g.fill()
  g.beginPath()
  g.moveTo(0, -25)
  g.lineTo(15, 16)
  g.lineTo(0, 10)
  g.lineTo(-15, 16)
  g.closePath()
  g.fillStyle = '#8affdd'
  g.fill()
  g.restore()
}
export function label(id, value) {
  const node = el(id)
  if (node.textContent !== String(value)) node.textContent = value
}
const phases = { dawn: 'GÜN DOĞUMU', day: 'GÜNDÜZ', dusk: 'GÜN BATIMI', night: 'GECE — TEHLİKELİ' }
let mx = Infinity,
  mz = Infinity,
  lastYaw,
  minute = -1,
  day = -1
const points = []
// One turn plus two half-screen gutters. The strip only changes on translation.
function bearings(p) {
  const g = el('compass').getContext('2d')
  g.clearRect(0, 0, 3840, 106)
  g.textAlign = 'center'
  g.fillStyle = '#fff'
  g.font = '700 34px "Barlow Condensed"'
  for (let i = -14; i <= 86; i++) {
    const x = 520 + (i * 2800) / 72
    g.fillRect(x, 51, 2, i % 3 === 0 ? 20 : 10)
    if (i % 18 === 0) g.fillText(['K', 'D', 'G', 'B'][(i / 18 + 4) % 4], x, 39)
  }
  const list = []
  markers(p, (o, icon, color, safe) => {
    const d = Math.hypot(o.x - p.x, o.z - p.z)
    const x = ((Math.atan2(o.x - p.x, p.z - o.z) / (2 * Math.PI) + 1) % 1) * 2800
    if (d >= 5)
      list.push({
        x,
        d,
        color,
        icon,
        title: (safe ? 'Güvenli Bölge' : o.name) + ' · ' + Math.round(d) + ' m',
      })
  })
  points.length = 0
  g.font = '26px Arial'
  for (const m of list.sort((a, b) => a.d - b.d)) {
    if (points.some((v) => Math.abs(v.x - m.x) < 36 || Math.abs(v.x - m.x) > 2764)) continue
    points.push(m)
    g.fillStyle = m.color
    for (let k = -1; k <= 1; k++) g.fillText(m.icon, 520 + m.x + k * 2800, 98)
  }
  mx = p.x
  mz = p.z
  lastYaw = undefined
}
export function hud(p, prompt) {
  const hp = Math.ceil(p.health),
    stamina = Math.round(p.stamina)
  if (el('health').value !== hp || el('health').max !== p.maxHealth) {
    el('health').max = p.maxHealth
    el('health').value = hp
    el('hurt').style.opacity = (1 - hp / p.maxHealth) ** 2
  }
  label('life', hp)
  if (el('energy').max !== p.maxStamina) el('energy').max = p.maxStamina
  if (el('energy').value !== stamina) el('energy').value = stamina
  label('prompt', p.hang ? p.prompt : prompt || p.prompt)
  const safe = safeZones.some(
    (o) => (p.x - o.x) ** 2 + (p.z - o.z) ** 2 < o.radius ** 2 && Math.abs(o.y - p.y) < 1.2,
  )
  if (el('safeBadge').hidden === safe) el('safeBadge').hidden = !safe
  const h = state.gameTimeHours,
    m = Math.floor(h * 60)
  if (m !== minute || day !== state.day) {
    minute = m
    day = state.day
    const pad = (n) => String(n).padStart(2, '0')
    label('digital', pad(Math.floor(m / 60)) + ':' + pad(m % 60))
    label('dayNum', 'GÜN ' + day)
    const key = phase(h)
    if (el('clock').dataset.phase !== key) {
      el('clock').dataset.phase = key
      label('phase', phases[key])
    }
  }
  if ((p.x - mx) ** 2 + (p.z - mz) ** 2 > 0.25) bearings(p)
  if (p.yaw === lastYaw) return
  lastYaw = p.yaw
  const x = ((((-p.yaw / (Math.PI * 2)) % 1) + 1) % 1) * 2800
  el('compass').style.transform = 'translate3d(' + (-x * 100) / 3840 + '%,0,0)'
  let focus,
    d = 68
  for (const m of points) {
    const diff = Math.abs(m.x - x),
      dist = Math.min(diff, 2800 - diff)
    if (dist < d) {
      d = dist
      focus = m
    }
  }
  label('bearing', focus?.title || '')
}
