import test from 'node:test'; import assert from 'node:assert/strict'
import { openDb } from '../src/db.js'
import * as I from '../src/items.js'
const mk = () => openDb(':memory:')
const wear = (db, date, ...itemIds) => I.recordWear(db, { date, itemIds })
test('wash limits by type', () => {
  const db = mk(); const [t, l, s] = ['top', 'trousers', 'shoes'].map(type => I.createItem(db, { type, name: type }).id)
  wear(db, '2026-12-01', t, l, s); assert.equal(I.getItem(db, t).status, 'wash'); assert.equal(I.getItem(db, l).status, 'ready')
  wear(db, '2026-12-02', l, s); wear(db, '2026-12-03', l, s)
  assert.equal(I.getItem(db, l).status, 'wash'); assert.equal(I.getItem(db, s).status, 'ready'); assert.equal(I.getItem(db, s).timesWorn, 3)
})
test('same day twice counts once, changing the look reverses the first', () => {
  const db = mk(); const a = I.createItem(db, { type: 'top', name: 'a' }).id, b = I.createItem(db, { type: 'top', name: 'b' }).id
  wear(db, '2026-12-01', a); wear(db, '2026-12-01', a); assert.equal(I.getItem(db, a).timesWorn, 1); assert.equal(I.getItem(db, a).wearsSinceWash, 1)
  wear(db, '2026-12-01', b); assert.equal(I.getItem(db, a).status, 'ready'); assert.equal(I.getItem(db, a).timesWorn, 0); assert.equal(I.getItem(db, b).status, 'wash')
})
test('laundry leaves stored alone; undo restores, but never after a wash', () => {
  const db = mk(); const a = I.createItem(db, { type: 'top', name: 'a' }).id, s = I.createItem(db, { type: 'top', name: 's', status: 'stored' }).id
  wear(db, '2026-12-01', a); I.undoWear(db, '2026-12-01'); assert.deepEqual([I.getItem(db, a).status, I.getItem(db, a).wearsSinceWash], ['ready', 0])
  wear(db, '2026-12-01', a); assert.equal(I.laundryDone(db), 1); assert.equal(I.getItem(db, s).status, 'stored')
  I.undoWear(db, '2026-12-01'); assert.deepEqual([I.getItem(db, a).status, I.getItem(db, a).wearsSinceWash], ['ready', 0])
})
test('assumed wears do not count towards times worn', () => {
  const db = mk(); const a = I.createItem(db, { type: 'top', name: 'a' }).id
  I.recordWear(db, { date: '2026-12-01', itemIds: [a], source: 'assumed' }); const i = I.getItem(db, a)
  assert.deepEqual([i.timesWorn, i.lastWorn, i.status], [0, '2026-12-01', 'wash'])
})
test('bad fields refused, internal fields ignored from outside', () => {
  const db = mk(); assert.throws(() => I.createItem(db, { type: 'cape', name: 'x' }), I.Invalid); assert.throws(() => I.createItem(db, { name: ' ' }), I.Invalid)
  assert.equal(I.createItem(db, { name: 'x', photo: '../../etc/passwd' }).photo, null)
})
