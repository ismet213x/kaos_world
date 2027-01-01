import { icon } from './inventory.js'
import { db } from '../inventory/index.js'
import { el, label } from './ui.js'
import { state } from '../core/state.js'
export function setupCombatHUD() {
  for (let i = 0; i < 4; i++) el('slots').insertAdjacentHTML('beforeend', '<span id="slot' + i + '"></span>')
}
export function combatHUD(c) {
  const bag = c.inventory
  for (let i = 0; i < 4; i++) {
    const v = bag.hotbar[i],
      slot = el('slot' + i),
      id = v?.id || 'fists'
    if (slot.dataset.id !== id) {
      slot.dataset.id = id
      slot.innerHTML = '<b>' + (i + 1) + '</b>' + icon(id)
    }
    if (slot.classList.contains('active') !== (i === c.requested))
      slot.classList.toggle('active', i === c.requested)
  }
  const beast = c.p.beast
  const meter = el('rage')
  const mode = beast ? 'active' : c.rage >= 50 ? 'ready' : ''
  if (meter.className !== mode) meter.className = mode
  if (beast) {
    const shade = el('beastShade')
    // Quantize the vignette instead of repainting a full-screen gradient each frame.
    const strength = 0.74 + 0.14 * c.beastIntensity + 0.12 * c.beastPulse / 0.26
    const opacity = String(Math.round(strength * 32) / 32)
    if (shade.style.opacity !== opacity) shade.style.opacity = opacity
    shade.classList.toggle('rush', c.p.sprint && state.quality !== 'ultraLow')
    shade.classList.toggle('surge', c.beastIntro > 0.1)
  } else if (el('beastShade').style.opacity) {
    el('beastShade').style.opacity = ''
    el('beastShade').className = ''
  }
  const ratio = beast ? c.beastTime / 45 : c.rage / 50
  el('rageFill').style.transform = 'scaleX(' + ratio + ')'
  label(
    'rageLabel',
    beast
      ? 'BEAST MOD   ' + (c.permanentBeast ? '∞' : Math.ceil(c.beastTime) + ' sn')
      : c.rage >= 50
        ? '[B]  DÖNÜŞ'
        : 'ÖFKE   ' + c.rage + ' / 50',
  )
  const v = beast ? null : bag.hotbar[c.requested]
  label('weapon', beast ? 'Canavar Yumrukları' : v ? db[v.id].name : 'Yumruklar')
  label(
    'count',
    v?.id === 'bow'
      ? bag.count('arrow') + ' ok'
      : v?.id === 'shotgun' || v?.id === 'pistol'
        ? c.reload
          ? 'Dolduruluyor…'
          : v.ammo + ' / ' + c.reserve
        : c.block
          ? 'Savunma'
          : '',
  )
  if (el('condition').hidden === !!v) el('condition').hidden = !v
  if (v && el('condition').value !== v.durability) el('condition').value = v.durability
  label(
    'wraps',
    '[H] Sargı  ×' +
      (bag.count('bandage') + bag.count('strong')) +
      (c.lootWorld.stats.reaper ? '  ·  Biçici ×' + c.lootWorld.stats.reaper : '') +
      (c.p.armor ? '  ·  Zırh ' + Math.ceil(c.p.armor) : ''),
  )
  el('ring').style.setProperty(
    '--angle',
    Math.min(360, 360 * (c.lootWorld.progress || c.search / 1.2)) + 'deg',
  )
  el('hit').style.opacity = c.confirm / 0.18
  el('hit').style.color = c.crit ? '#ffb538' : c.killed ? '#ff7133' : '#fff9e9'
  el('tension').hidden = !c.drawAmount
  el('tension').value = c.drawAmount
  const aimClass = c.zoom > 0.5 ? 'ads' : c.slot === 3 ? '' : c.p.sprint ? 'fast' : c.attack ? 'swing' : ''
  if (el('aim').className !== aimClass) el('aim').className = aimClass
  el('prompt').classList.toggle('inspecting', !!(c.lootWorld.opening || c.lootWorld.focus?.presentation))
  el('mist').style.opacity = state.gore ? c.mist / 0.45 : 0
  const panel = el('loot')
  if (panel.firstChild?.entry !== c.messages[0] || panel.childElementCount !== c.messages.length) {
    panel.replaceChildren(
      ...c.messages.map((entry) => {
        const node = document.createElement('div')
        node.textContent = entry.text
        node.entry = entry
        return node
      }),
    )
  }
  for (const node of panel.children) node.style.opacity = Math.min(1, node.entry.life * 2)
}
export function summary(c) {
  const a = c.lootWorld,
    s = a.stats
  el('summary').innerHTML = [
    ['Hayatta kalınan gün / gece', s.day + ' / ' + s.night],
    ['Gezgin', s.walker],
    ['Koşucu', s.runner],
    ['Tüküren', s.spitter],
    ['Biçici', s.reaper],
    ['Kan Yırtıcısı', s.blood],
    ['Polis Zombi', s.police],
    ['Kafa vuruşu', s.head],
    ['Koparılan uzuv', s.limbs],
    ['Aranan ceset', s.searched],
    ['Açılan silah odası', a.opened.size + ' / 3'],
    ['Ziyaret edilen bölge', a.visited.size + ' / 9'],
  ]
    .map(([name, value]) => '<div>' + name + '<b>' + value + '</b></div>')
    .join('')
}
