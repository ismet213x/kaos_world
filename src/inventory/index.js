import { weaponSlots } from '../combat/weapons.js'
import { emit } from '../core/state.js'

export const db = {}
function define(id, name, max, category, info, rarity = 0) {
  db[id] = { id, name, max, category, info, rarity }
}
for (const [index, w] of weaponSlots.entries()) {
  if (!w) continue
  define(
    w.id,
    w.label,
    1,
    w.id === 'bow' ? 'Sessiz silah' : w.magazine ? 'Ateşli silah' : 'Yakın dövüş',
    [
      'Hızlı ve keskin.',
      'Zırhlı hedeflere ağır darbe.',
      'Güçlü bir savuruşla sersemletir.',
      'Sağ tuşla nişan al. R ile doldur.',
      null,
      'Sağ tuşu basılı tutarak ger, bırakınca ateş et. Uzak hedefler için biraz yukarı nişan al.',
      'Sağ tuşla nişan al, sol tuşla ateş et. R ile tek tek fişek yükle.',
    ][index],
    [0, 1, 2, 2, null, 2, 2][index],
  )
  db[w.id].weapon = index
}
define('arrow', 'Ok', 99, 'Mühimmat', 'Av yayı için sessiz ok.', 2)
define('shells', 'Pompalı Fişeği', 99, 'Mühimmat', 'Pompalı için saçma fişeği.', 2)
define('ammo', 'Tabanca Mermisi', 99, 'Mühimmat', 'Tabanca için yedek mermi.', 1)
define('bandage', 'Sargı', 5, 'İlk yardım', '35 can yeniler. H ile hızlı kullan.')
define('strong', 'Güçlendirilmiş Sargı', 5, 'İlk yardım', '75 can yeniler.', 2)
define('cloth', 'Bez', 10, 'Malzeme', 'Sargı yapımında kullanılır.')
define('alcohol', 'Alkol', 10, 'Tıbbi malzeme', 'Sargı yapımında kullanılan dezenfektan.')
define('metal', 'Hurda Metal', 15, 'Malzeme', '2 hurda ile silahı %40 tamir et.')
define(
  'food',
  'Konserve Yiyecek',
  5,
  'Yiyecek',
  '20 can ve 30 dayanıklılık verir. 8 saniye hızlı toparlanma.',
)
define('water', 'Su Şişesi', 5, 'İçecek', 'Dayanıklılığı doldurur. 12 saniye hızlı toparlanma.')
define('sample', 'Toksik Örnek', 10, 'Malzeme', 'Güçlendirilmiş sargı üretiminde kullanılır.', 2)
define('key', 'Karakol Anahtarı', 3, 'Anahtar', 'Bir karakol silah odasını sessizce açar.', 2)
define('vest', 'Koruyucu Yelek', 1, 'Koruma', 'Sonraki 40 hasarı emer.', 2)
define('note', 'Çatıdaki Not', 1, 'Not', 'Gün batmadan dön. Gece sokaklarda kalma.')
export const recipes = { bandage: { cloth: 2, alcohol: 1 }, strong: { bandage: 1, sample: 1 } }
export function item(id, quantity = 1) {
  const w = db[id].weapon
  return {
    id,
    quantity,
    ...(w != null ? { durability: 100, dirt: 0, ...(weaponSlots[w]?.magazine ? { ammo: 0 } : {}) } : {}),
  }
}
export const usable = ['bandage', 'strong', 'food', 'water', 'vest']
export class Inventory {
  constructor() {
    this.reset()
  }
  reset() {
    this.slots = Array(30).fill(null)
    this.hotbar = Array(4).fill(null)
    this.slots[0] = item('bandage')
    this.version = 0
  }
  count(id) {
    return this.slots.reduce((n, v) => (v?.id === id ? n + v.quantity : n), 0)
  }
  room(id) {
    const cap = db[id].max
    return this.slots.reduce((n, v) => n + (!v ? cap : v.id === id ? cap - v.quantity : 0), 0)
  }
  // The hotbar references actual pack entries, never independent item copies.
  assign(v, i) {
    if (!this.slots.includes(v) || !v || db[v.id].weapon == null || !(i >= 0 && i < 4)) return
    const from = this.hotbar.indexOf(v)
    if (from >= 0) this.hotbar[from] = this.hotbar[i]
    this.hotbar[i] = v
    this.version++
  }
  unequip(i) {
    this.hotbar[i] = null
    this.version++
  }
  remove(v) {
    const i = this.slots.indexOf(v)
    if (!v || i < 0) return
    const j = this.hotbar.indexOf(v)
    if (j >= 0) this.hotbar[j] = null
    this.slots[i] = null
    this.version++
    return v
  }
  take(id, n = 1) {
    if (this.count(id) < n) return false
    for (let i = this.slots.length - 1; i >= 0 && n; i--) {
      const v = this.slots[i]
      if (v?.id !== id) continue
      const used = Math.min(n, v.quantity)
      n -= used
      v.quantity -= used
      if (!v.quantity) this.remove(v)
    }
    this.version++
    return true
  }
  add(v, auto = true) {
    let remaining = v.quantity
    const { max, weapon } = db[v.id]
    for (const stack of this.slots) {
      if (!remaining) break
      if (stack?.id !== v.id) continue
      const n = Math.min(max - stack.quantity, remaining)
      stack.quantity += n
      remaining -= n
    }
    while (remaining) {
      const i = this.slots.indexOf(null)
      if (i < 0) break
      const quantity = Math.min(max, remaining)
      const value = (this.slots[i] = { ...v, quantity })
      if (auto && weapon != null) this.assign(value, this.hotbar.indexOf(null))
      remaining -= quantity
    }
    if (remaining < v.quantity) this.version++
    return remaining
  }
  // Simulate the transaction before consuming materials. A recipe may free its own space.
  exchange(cost, id, n = 1, discard = null) {
    if (Object.entries(cost).some(([key, num]) => this.count(key) < num)) return 'Malzeme yetersiz'
    const draft = new Inventory()
    draft.slots = this.slots.map((v) => v && { ...v })
    if (discard) draft.slots[this.slots.indexOf(discard)] = null
    for (const [k, q] of Object.entries(cost)) draft.take(k, q)
    if (draft.room(id) < n) return 'Çanta Dolu!'
    if (discard) this.remove(discard)
    for (const [k, q] of Object.entries(cost)) this.take(k, q)
    this.add(item(id, n))
    return '+' + n + ' ' + db[id].name
  }
  craft(id) {
    if (recipes[id]) return this.exchange(recipes[id], id)
  }
  repair(v) {
    if (!this.slots.includes(v) || v?.durability == null) return
    if (v.durability >= 100) return 'Tamir gerekmiyor'
    if (!this.take('metal', 2)) return '2 Hurda Metal gerekli'
    v.durability = Math.min(100, v.durability + 40)
    return db[v.id].name + ' tamir edildi'
  }
  dismantle(v) {
    if (!this.slots.includes(v) || v?.durability == null) return
    const ammo = weaponSlots[db[v.id].weapon].ammoId
    if (v.ammo && this.room(ammo) < v.ammo) return 'Şarjör için çantada yer aç'
    if (v.ammo) {
      const draft = new Inventory()
      draft.slots = this.slots.map((x) => x && { ...x })
      draft.add(item(ammo, v.ammo))
      draft.slots[this.slots.indexOf(v)] = null
      if (draft.room('metal') < 3) return 'Çanta Dolu!'
      this.add(item(ammo, v.ammo))
    }
    return this.exchange({}, 'metal', 3, v)
  }
  use(v, p) {
    if (!v || !this.slots.includes(v) || !usable.includes(v.id)) return
    const id = v.id,
      wrap = id === 'bandage' || id === 'strong'
    if (wrap && (p.health >= (p.maxHealth ?? 100) || p.wrap > 0))
      return p.wrap > 0 ? 'Sargı uygulanıyor' : 'Canın zaten tam'
    if (id === 'vest' && p.armor > 0) return 'Yelek zaten kuşanıldı'
    v.quantity--
    if (!v.quantity) this.remove(v)
    this.version++
    if (wrap) {
      p.health = Math.min(p.maxHealth ?? 100, p.health + (id === 'strong' ? 75 : 35))
      p.wrap = 0.85
      emit('sound', 'wrap')
    } else if (id === 'vest') p.armor = 40
    else {
      const food = id === 'food'
      p.health = Math.min(p.maxHealth ?? 100, p.health + (food ? 20 : 0))
      p.stamina = food ? Math.min(p.maxStamina, p.stamina + 30) : p.maxStamina
      p.boost = Math.max(p.boost || 0, food ? 8 : 12)
      emit('sound', 'click')
    }
    return db[id].name + ' kullanıldı'
  }
}
const drops = {
  walker: [
    ['cloth', 0.6],
    ['metal', 0.4],
    ['ammo', 0.27, 3],
    ['bandage', 0.13],
    ['alcohol', 0.1],
    ['food', 0.08],
    ['water', 0.11],
  ],
  runner: [
    ['ammo', 0.71, 6],
    ['alcohol', 0.39],
    ['bandage', 0.33],
    ['water', 0.29],
    ['metal', 0.42],
  ],
  blood: [
    ['metal', 1, 6],
    ['bandage', 1, 2],
    ['ammo', 0.87, 12],
    ['machete', 0.13],
  ],
  reaper: [
    ['ammo', 1, 14],
    ['metal', 1, 5],
    ['bandage', 1, 2],
    ['mace', 0.095],
    ['pistol', 0.055],
  ],
  spitter: [
    ['sample', 0.28],
    ['alcohol', 0.48],
    ['bandage', 0.32],
    ['ammo', 0.11, 3],
  ],
  police: [
    ['ammo', 0.93, 10],
    ['bandage', 0.59],
    ['key', 0.31],
    ['pistol', 0.06],
  ],
}
export function searchCorpse(a, rng = Math.random) {
  if (!a.dead || a.looted) return []
  const table = drops[a.police ? 'police' : a.type]
  const items = []
  for (const [id, chance, max = 1] of table)
    if (rng() < chance) items.push(item(id, 1 + Math.floor(rng() * max)))
  if (!items.length) items.push(item('cloth'))
  a.looted = true
  return items
}
