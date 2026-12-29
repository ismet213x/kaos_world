import { db, recipes, usable } from '../inventory/index.js'
import { weaponSlots } from '../combat/weapons.js'
import { el } from './ui.js'
import { emit } from '../core/state.js'
const paths = {
  machete: 'M5 31L18 20l4 4L9 36H5zM19 18L52 2Q48 14 36 19L24 23z',
  pick: 'M9 34L32 11l4 4L14 38zM13 3Q43 0 51 30L36 16l-6-5z',
  mace: 'M5 34L32 12l5 5L10 38zM28 8L36 9 38 2 48 3 54 12 47 15 45 23 35 21z',
  bow: 'M7 34 Q40 32 48 4 L51 4 Q42 37 7 37Z M7 34L48 4 46 4 7 32Z M13 7L25 11 20 12 41 31 39 33 17 14 17 18Z',
  arrow: 'M4 31L13 26 18 26 43 8 39 7 53 2 47 15 46 10 20 29 17 34 6 39 10 33Z',
  shotgun: 'M1 23L15 18H25V14H54V17H35V19H49V23H33L31 21H25V26H20L18 22L14 24L3 31Z',
  shells: 'M13 8H24V31H13ZM12 33H25V37H12ZM31 8H42V31H31ZM30 33H43V37H30Z',
  pistol: 'M5 7H52V16H32L28 24H19L16 35H5L10 17H5zM21 17L20 22H26L28 17Z',
  fists:
    'M12 11Q12 6 17 6L18 17H20L20 4Q24 1 27 4V17H29V3Q33 1 36 4V17H38V7Q43 6 44 10V23L39 29V35H17L16 29 8 21V15L10 14 16 20 28 20 28 18H12Z',
  cloth: 'M5 26L19 6 48 10 39 30 12 30zM8 30L37 33 47 19 40 37 8 34z',
  bandage: 'M9 7H47V32H9zM25 10V16H19V22H25V29H31V22H37V16H31V10z',
  strong: 'M28 1L48 7V22L28 38 8 22V7Z M25 8V14H18V21H25V28H31V21H38V14H31V8Z',
  metal: 'M6 22L18 12 38 15 28 26zM7 24L28 28V36L7 31zM30 27L40 16V25L30 35zM22 10L29 3 50 6 43 14Z',
  food: 'M15 7Q28 2 41 7V33Q28 37 15 33Z M17 9V11H39V9ZM17 28V30H39V28ZM28 13Q17 21 28 26Q39 21 28 13Z',
  water: 'M22 2H34V6H22z M22 8H34L35 12 39 16V33L36 36H20L17 33V16L21 12Z M20 17V19H36V17ZM20 29V31H36V29Z',
  alcohol: 'M22 2H34V8H22ZM22 10H34L39 15V35H17V15ZM26 16V21H21V25H26V30H30V25H35V21H30V16Z',
  ammo: 'M10 32V14L14 6 18 14V32ZM23 32V10L27 2 31 10V32ZM36 32V14L40 6 44 14V32ZM10 34H44V36H10Z',
  note: 'M14 3H35L43 11V36H14Z M18 14V16H38V14ZM18 21V23H38V21ZM18 28V30H31V28Z',
  key: 'M24 22A11 11 0 1 1 28 16L49 16V27H44V22H40V26H35V22Z M16 9A4 4 0 1 0 16 17A4 4 0 1 0 16 9',
  sample: 'M18 3H38V7H18ZM20 9H36V28A8 8 0 0 1 20 28ZM23 11V18H33V11Z',
  vest: 'M18 2H23Q28 14 33 2H38L40 13 45 17V35H11V17L16 13ZM17 17V20H39V17ZM17 24V27H39V24Z',
}
export const icon = (id) =>
  '<svg viewBox="0 0 56 40" fill-rule="evenodd" fill="currentColor" aria-hidden="true"><path d="' +
  paths[id] +
  '"/></svg>'
const ranks = ['Yaygın', 'Seyrek', 'Nadir']
const meter = (v) =>
  v?.durability != null ? '<i class="dur"><i style="width:' + v.durability + '%"></i></i>' : ''
const btn = (op, text, off = false) =>
  '<button data-op="' + op + '" ' + (off ? 'disabled' : '') + '>' + text + '</button>'
export function inventoryUI(c, play) {
  const bag = c.inventory,
    root = el('inventory')
  let index = 0
  function draw() {
    const selected = bag.slots[index]
    el('capacity').textContent = bag.slots.filter(Boolean).length + ' / ' + bag.slots.length
    el('pack').innerHTML = bag.slots
      .map((v, i) => {
        const b = v && db[v.id],
          j = bag.hotbar.indexOf(v)
        return (
          '<button data-cell="' +
          i +
          '" aria-label="' +
          (b?.name || 'Boş yuva') +
          '" class="cell rank' +
          (b?.rarity || 0) +
          (index === i ? ' chosen' : '') +
          '">' +
          (!v
            ? '<small>' + String(i + 1).padStart(2, '0') + '</small>'
            : icon(v.id) +
              '<span>' +
              b.name +
              '</span>' +
              meter(v) +
              (b.max > 1 ? '<b>×' + v.quantity + '</b>' : j < 0 ? '' : '<b>' + (j + 1) + '</b>')) +
          '</button>'
        )
      })
      .join('')
    el('loadout').innerHTML = bag.hotbar
      .map(
        (v, i) =>
          '<button data-slot="' +
          i +
          '" class="' +
          (i === c.requested ? 'chosen' : '') +
          '"><b>' +
          (i + 1) +
          '</b>' +
          icon(v?.id || 'fists') +
          '<span>' +
          (v ? db[v.id].name : 'Yumruklar') +
          '</span></button>',
      )
      .join('')
    let body = '<h2>Boş yuva</h2><p>Bulduğun eşyalar burada saklanır.</p>'
    if (selected) {
      const b = db[selected.id],
        w = weaponSlots[b.weapon]
      body =
        '<div class="rank' +
        b.rarity +
        '"><small>' +
        ranks[b.rarity] +
        ' &nbsp; / &nbsp; ' +
        b.category +
        '</small><h2>' +
        b.name +
        '</h2><p>' +
        b.info +
        '</p></div>'
      if (w) {
        const dur = Math.ceil(selected.durability)
        body +=
          '<div class="attributes">' +
          [
            ['Hasar', (w.id === 'shotgun' ? '13 × ' : '') + Math.round(w.damage * (dur ? 1 : 0.6))],
            ['Hız', (1 / (w.duration || 0.177)).toFixed(1) + '/sn'],
            ['Uzuv Koparma', ['Orta', 'Yüksek', 'Çok yüksek', 'Orta', null, 'Yok', 'Yüksek'][b.weapon]],
            ['Dayanıklılık', '%' + dur],
          ]
            .map(([k, v]) => '<div>' + k + '<b>' + v + '</b></div>')
            .join('') +
          '</div>' +
          meter(selected)
        body +=
          '<div class="assign">Kuşan ' +
          bag.hotbar.map((v, i) => btn('assign' + i, v === selected ? 'Çıkar' : i + 1)).join('') +
          '</div>'
      }
      body +=
        '<div class="actions">' +
        (usable.includes(b.id) ? btn('use', 'Kullan') : '') +
        (w ? btn('fix', 'Tamir Et', selected.durability === 100) + btn('scrap', 'Parçala') : '') +
        btn('drop', 'Bırak') +
        '</div>'
      if (w)
        body +=
          '<p class="cost">Tamir için 2 Hurda Metal · +%40<br>Parçalayınca 3 Hurda Metal kazanırsın.</p>'
    }
    el('selected').innerHTML = body
    el('recipes').innerHTML = Object.entries(recipes)
      .map(([id, need]) =>
        btn(
          'craft' + id,
          icon(id) +
            '<span>' +
            db[id].name +
            '<small>' +
            Object.entries(need)
              .map(([k, n]) => n + ' ' + db[k].name)
              .join(' + ') +
            '</small></span><b>Üret</b>',
          Object.entries(need).some(([k, n]) => bag.count(k) < n),
        ),
      )
      .join('')
  }
  function act(e) {
    const t = e.target.closest('button')
    if (!t) return
    const { cell, slot, op } = t.dataset
    const v = bag.slots[index]
    let msg = ''
    if (cell != null) index = +cell
    else if (slot != null) {
      const i = +slot
      if (v?.durability != null) bag.assign(v, i)
      else if (bag.hotbar[i]) index = bag.slots.indexOf(bag.hotbar[i])
    } else if (op === 'resume') return play()
    else if (op?.startsWith('craft')) {
      msg = bag.craft(op.slice(5))
      c.say(msg)
    } else if (v) {
      if (op.startsWith('assign')) {
        const i = +op.at(-1)
        if (bag.hotbar[i] === v) bag.unequip(i)
        else bag.assign(v, i)
      }
      if (op === 'use') msg = c.use(v)
      if (op === 'fix') msg = bag.repair(v)
      if (op === 'scrap') msg = bag.dismantle(v)
      if (op === 'drop') {
        c.lootWorld.drop([bag.remove(v)])
        msg = db[v.id].name + ' bırakıldı'
      }
    }
    c.syncWeapon()
    el('feedback').textContent = msg || ''
    emit('sound', 'click')
    draw()
  }
  root.onclick = act
  root.oncontextmenu = (e) => {
    e.preventDefault()
    if (e.target.closest('[data-cell]')) act(e)
  }
  return () => {
    index = Math.max(0, bag.slots.findIndex(Boolean))
    el('feedback').textContent = ''
    draw()
  }
}
