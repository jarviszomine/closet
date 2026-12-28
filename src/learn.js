import { getItem, Invalid } from './items.js'
const WEIGHT = { wear: 1, like: 2, swap: -1, skip: -0.5, dislike: -3 }, HALF = 60 * 864e5
export function recordSignal(db, { kind, itemIds, reason = '', date = null }, at = Date.now()) {
  if (!(kind in WEIGHT)) throw new Invalid('Unknown feedback.')
  db.prepare('INSERT INTO signals(kind,itemIds,reason,at,date) VALUES(?,?,?,?,?)').run(kind, JSON.stringify(itemIds), String(reason).slice(0, 300), at, date)
}
export const forgetWear = (db, date) => { db.prepare("DELETE FROM signals WHERE kind='wear' AND date=?").run(date) }
export function taste(db, now = Date.now()) {
  const t = { items: {}, colours: {}, pairs: {} }, add = (o, k, v) => { o[k] = (o[k] || 0) + v }, seen = new Map()
  for (const s of db.prepare('SELECT * FROM signals WHERE at>?').all(now - 6 * HALF)) {
    const w = WEIGHT[s.kind] * 0.5 ** ((now - s.at) / HALF), ids = JSON.parse(s.itemIds)
    for (const [x, id] of ids.entries()) {
      if (!seen.has(id)) seen.set(id, getItem(db, id)); const i = seen.get(id); if (!i) continue
      add(t.items, id, w / (ids.length > 1 ? 2 : 1)); for (const c of i.colours) add(t.colours, c, w * 0.15)
      for (const b of ids.slice(x + 1)) add(t.pairs, id < b ? `${id}-${b}` : `${b}-${id}`, w / 2)
    }
  }
  return t
}
export const facts = db => db.prepare('SELECT * FROM facts ORDER BY id DESC').all().map(f => ({ ...f, rule: JSON.parse(f.rule) }))
export function addFact(db, text, rule = {}) {
  const t = String(text).trim().slice(0, 200); if (!t) throw new Invalid('Write what you want me to remember.')
  const old = facts(db).find(f => f.text.toLowerCase() === t.toLowerCase()); if (old) return old
  const id = Number(db.prepare('INSERT INTO facts(text,rule,at) VALUES(?,?,?)').run(t, JSON.stringify(rule), Date.now()).lastInsertRowid)
  return facts(db).find(f => f.id === id)
}
export const deleteFact = (db, id) => Number(db.prepare('DELETE FROM facts WHERE id=?').run(id).changes) > 0
