import test from 'node:test'; import assert from 'node:assert/strict'
import { suggest, matches } from '../src/outfits.js'
let n = 0
const it = (type, name, o = {}) => ({ id: ++n, type, name, colours: ['white'], pattern: 'plain', material: '', fit: '', warmth: 2, formality: 2, occasions: [], status: 'ready', lastWorn: null, ...o })
const ctx = { date: '2026-12-22', tempMin: 14, tempMax: 18 }
const base = () => ({ t: it('top', 'White tee'), t2: it('top', 'Navy tee', { colours: ['navy'] }), b: it('trousers', 'Jeans', { colours: ['denim'] }), s: it('shoes', 'Trainers') })
const used = r => new Set(r.looks.flatMap(l => l.itemIds))
test('empty closet and everything in the wash say what is missing', () => {
  assert.deepEqual(suggest([], ctx), { looks: [], missing: ['top', 'trousers', 'shoes'], unavailable: [] })
  assert.equal(suggest(Object.values(base()).map(i => ({ ...i, status: 'wash' })), ctx).looks.length, 0)
})
test('partial look when shoes are missing', () => { const c = base(); const r = suggest([c.t, c.b], ctx); assert.deepEqual(r.missing, ['shoes']); assert.deepEqual(r.looks[0].itemIds, [c.t.id, c.b.id]) })
test('cold always adds warmth, heat never does', () => {
  const c = base(), h = it('layer', 'Hoodie', { warmth: 3 }), all = [...Object.values(c), h]
  assert.ok(suggest(all, { ...ctx, tempMin: 5, tempMax: 8 }).looks.every(l => l.itemIds.includes(h.id)))
  assert.ok(!used(suggest(all, { ...ctx, tempMin: 18, tempMax: 28 })).has(h.id))
  assert.ok(suggest(Object.values(c), { ...ctx, tempMin: 2, tempMax: 5 }).missing.includes('warm layer'))
})
test('rain excludes suede; shorts not in the cold; festive only when festive', () => {
  const c = base(), su = it('shoes', 'Boots', { material: 'suede' }), sh = it('trousers', 'Black shorts'), k = it('top', 'Silk kurta', { occasions: ['festive'] }), all = [...Object.values(c), su, sh, k]
  assert.ok(!used(suggest(all, { ...ctx, rain: true })).has(su.id)); assert.ok(!used(suggest(all, { ...ctx, tempMin: 5 })).has(sh.id)); assert.ok(!used(suggest(all, ctx)).has(k.id))
  assert.ok(suggest(all, { ...ctx, occasion: 'festive', formality: 4 }).looks[0].itemIds.includes(k.id))
})
test('avoid rules, disliked pairs, required and excluded pieces', () => {
  const c = base(), sk = it('trousers', 'Black jeans', { fit: 'skinny' }), all = [...Object.values(c), sk], rules = [{ avoid: { types: ['trousers'], words: ['skinny'] } }]
  assert.ok(!used(suggest(all, { ...ctx, rules })).has(sk.id)); assert.ok(used(suggest(all, ctx)).has(sk.id))
  assert.ok(suggest(all, { ...ctx, blockedPairs: [[c.b.id, c.t.id]] }).looks.every(l => !(l.itemIds.includes(c.t.id) && l.itemIds.includes(c.b.id))))
  const q = suggest(all, { ...ctx, require: [c.t2.id] }); assert.ok(q.looks.length && q.looks.every(l => l.itemIds.includes(c.t2.id)))
  assert.deepEqual(suggest(all.map(i => i.id === c.t2.id ? { ...i, status: 'wash' } : i), { ...ctx, require: [c.t2.id] }).unavailable, [c.t2.id])
  assert.ok(!used(suggest(all, { ...ctx, exclude: [c.t.id] })).has(c.t.id)); assert.equal(matches({}, c.t), false)
})
test('filming prefers plain and something not recently on camera; recent wears drop', () => {
  const c = base(), st = it('top', 'Fine stripe', { pattern: 'stripe', colours: ['blue'] }), all = [...Object.values(c), st]
  const f = suggest(all, { ...ctx, filming: true, recentFilming: [c.t.id] }).looks[0].itemIds; assert.ok(f.includes(c.t2.id))
  assert.ok(suggest([{ ...c.t, lastWorn: '2026-12-21' }, c.t2, c.b, c.s], ctx).looks[0].itemIds.includes(c.t2.id))
})
test('300 items stay quick', () => {
  const kinds = ['top', 'top', 'layer', 'jacket', 'trousers', 'shoes'], cs = ['red', 'navy', 'white', 'olive', 'grey']
  const all = Array.from({ length: 300 }, (_, i) => it(kinds[i % 6], 'x' + i, { colours: [cs[i % 5]] })), t = performance.now()
  const r = suggest(all, ctx); assert.equal(r.looks.length, 20); assert.ok(performance.now() - t < 500, String(performance.now() - t))
})
