import { tx } from './db.js'

export const TYPES = ['top', 'layer', 'jacket', 'trousers', 'dress', 'shoes', 'accessory']
export const STATUSES = ['ready', 'wash', 'stored', 'gone']
export const OCCASIONS = ['everyday', 'work', 'smart', 'sport', 'festive', 'filming']
export const PATTERNS = ['plain', 'stripe', 'check', 'print', 'texture']
const WASH = { top: 1, layer: 3, trousers: 3, dress: 2, jacket: null, shoes: null, accessory: null }
export class Invalid extends Error {}

const str = (max) => v => { if (typeof v !== 'string' || v.length > max) throw new Invalid('That text is too long or not text.'); return v.trim() }
const oneOf = list => v => { if (!list.includes(v)) throw new Invalid(`Choose one of: ${list.join(', ')}.`); return v }
const level = v => { const n = Number(v); if (!Number.isInteger(n) || n < 1 || n > 5) throw new Invalid('Use a number from 1 to 5.'); return n }
const list = (check, max) => v => { if (!Array.isArray(v) || v.length > max) throw new Invalid('That list is not valid.'); return JSON.stringify([...new Set(v.map(check))]) }
const FIELDS = {
  type: oneOf(TYPES), name: v => { const s = str(120)(v); if (!s) throw new Invalid('Give it a name.'); return s },
  colours: list(v => str(30)(v).toLowerCase(), 5), pattern: oneOf(PATTERNS), material: str(60), fit: str(60), size: str(30), brand: str(60), shop: str(60),
  price: v => { if (v === null || v === '') return null; const n = Number(v); if (!(n >= 0 && n < 1e5)) throw new Invalid('Enter the price as a number.'); return n },
  boughtOn: v => { if (!v) return null; if (!/^\d{4}-\d\d-\d\d$/.test(v)) throw new Invalid('Enter a valid date.'); return v },
  warmth: level, formality: level, occasions: list(oneOf(OCCASIONS), 6), notes: str(500), status: oneOf(STATUSES),
  washLimit: v => { if (v === null || v === '') return null; const n = Number(v); if (!Number.isInteger(n) || n < 1 || n > 50) throw new Invalid('Wears before washing must be 1 to 50.'); return n },
}
const INTERNAL = { photo: v => v, cutout: v => v, tagged: v => (v ? 1 : 0) }

function clean(fields, internal) {
  const out = {}
  for (const [k, v] of Object.entries(fields)) {
    const f = FIELDS[k] || (internal && INTERNAL[k])
    if (f && v !== undefined) out[k] = f(v)
  }
  return out
}
function stats(db) {
  const m = new Map()
  for (const w of db.prepare('SELECT date,itemIds,source FROM wears ORDER BY date').all())
    for (const id of JSON.parse(w.itemIds)) {
      const s = m.get(id) || { timesWorn: 0, lastWorn: null }
      if (w.source !== 'assumed') s.timesWorn++
      s.lastWorn = w.date; m.set(id, s)
    }
  return m
}
const hydrate = (r, s) => r && ({ ...r, colours: JSON.parse(r.colours), occasions: JSON.parse(r.occasions), tagged: !!r.tagged, timesWorn: s.get(r.id)?.timesWorn || 0, lastWorn: s.get(r.id)?.lastWorn || null })

export const getItem = (db, id) => hydrate(db.prepare('SELECT * FROM items WHERE id=?').get(id), stats(db)) || null
export function listItems(db, { status } = {}) {
  const s = stats(db)
  return db.prepare('SELECT * FROM items ORDER BY id DESC').all().map(r => hydrate(r, s)).filter(i => !status || i.status === status)
}
export function createItem(db, fields, { internal = false } = {}) {
  const f = clean({ name: 'New item', type: 'top', ...fields }, internal)
  if (!('washLimit' in f)) f.washLimit = WASH[f.type]
  f.createdAt = Date.now()
  const k = Object.keys(f)
  const r = db.prepare(`INSERT INTO items(${k}) VALUES(${k.map(() => '?')})`).run(...Object.values(f))
  return getItem(db, Number(r.lastInsertRowid))
}
export function updateItem(db, id, fields, { internal = false } = {}) {
  const cur = getItem(db, id); if (!cur) return null
  const f = clean(fields, internal)
  if (f.type && f.type !== cur.type && (!('washLimit' in f) || f.washLimit === cur.washLimit) && cur.washLimit === WASH[cur.type]) f.washLimit = WASH[f.type]
  if (f.status === 'ready' && cur.status === 'wash') { f.wearsSinceWash = 0; f.washedAt = Date.now() }
  const k = Object.keys(f)
  if (k.length) db.prepare(`UPDATE items SET ${k.map(x => x + '=?')} WHERE id=?`).run(...Object.values(f), id)
  return getItem(db, id)
}
export const getWear = (db, date) => { const w = db.prepare('SELECT * FROM wears WHERE date=?').get(date); return w ? { date: w.date, itemIds: JSON.parse(w.itemIds), source: w.source, filming: !!w.filming, at: w.createdAt } : null }

function reverse(db, date) {
  const w = db.prepare('SELECT * FROM wears WHERE date=?').get(date); if (!w) return false
  for (const b of JSON.parse(w.before)) {
    if (b.skipped) continue
    const now = db.prepare('SELECT washedAt,status,wearsSinceWash FROM items WHERE id=?').get(b.id)
    if (!now || now.washedAt !== b.washedAt) continue // washed since, so the count already restarted
    const n = Math.max(0, now.wearsSinceWash - 1)
    db.prepare('UPDATE items SET wearsSinceWash=?, status=? WHERE id=?').run(n, now.status === 'wash' && b.status === 'ready' ? 'ready' : now.status, b.id)
  }
  db.prepare('DELETE FROM wears WHERE date=?').run(date)
  return true
}
export function recordWear(db, { date, itemIds, source = 'confirmed', filming = false }) {
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) throw new Invalid('That date is not valid.')
  const ids = [...new Set(itemIds)]
  if (!ids.length || !ids.every(i => getItem(db, i))) throw new Invalid('Some of those clothes are no longer in your closet.')
  const had = getWear(db, date), dayEnd = new Date(date + 'T23:59:59').getTime()
  if (had && had.itemIds.length === ids.length && ids.every(i => had.itemIds.includes(i))) { // same clothes: only the certainty changes
    db.prepare('UPDATE wears SET source=?, filming=? WHERE date=?').run(had.source === 'confirmed' ? 'confirmed' : source, filming ? 1 : 0, date); return getWear(db, date)
  }
  return tx(db, () => {
    reverse(db, date)
    const before = []
    for (const id of ids) {
      const i = db.prepare('SELECT id,status,wearsSinceWash,washLimit,washedAt FROM items WHERE id=?').get(id)
      if (i.washedAt > dayEnd) { before.push({ id, skipped: true }); continue } // washed since that day
      before.push(i)
      const n = i.wearsSinceWash + 1
      db.prepare('UPDATE items SET wearsSinceWash=?, status=? WHERE id=?').run(n, i.status === 'ready' && i.washLimit && n >= i.washLimit ? 'wash' : i.status, id)
    }
    db.prepare('INSERT INTO wears VALUES(?,?,?,?,?,?)').run(date, JSON.stringify(ids), source, filming ? 1 : 0, JSON.stringify(before), Date.now())
    return getWear(db, date)
  })
}
export const undoWear = (db, date) => tx(db, () => reverse(db, date))
export function laundryDone(db) {
  const t = Date.now()
  return Number(db.prepare("UPDATE items SET status='ready', wearsSinceWash=0, washedAt=? WHERE status='wash'").run(t).changes)
}
