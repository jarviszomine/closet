import './setup.js'
import test from 'node:test'; import assert from 'node:assert/strict'
import { openDb, setKv, bump } from '../src/db.js'; import { createItem, updateItem, getItem, getWear, recordWear, laundryDone } from '../src/items.js'
import { buildToday, getDay, useLook, wear, answerDay, undoDay, setFilming } from '../src/today.js'; import { tick } from '../src/server.js'; import { occasionOf } from '../src/calendar.js'; import { suggest } from '../src/outfits.js'; import { productDetails } from '../src/fetchlink.js'
const D = '2026-12-22', at = t => new Date(`${D}T${t}:00Z`).getTime(), ics = t => ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:1', 'DTSTAMP:20261201T000000Z', 'DTSTART:20261222T130000Z', 'DTEND:20261222T140000Z', 'SUMMARY:' + t, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
const mk = (db, type, name, o = {}) => createItem(db, { type, name, colours: ['navy'], ...o }).id
const kit = () => { const db = openDb(':memory:'); setKv(db, 'place', { lat: 51, lon: 0 }); return { db, tee: mk(db, 'top', 'Tee'), stripe: mk(db, 'top', 'Striped tee', { pattern: 'stripe' }), coat: mk(db, 'jacket', 'Coat', { warmth: 5 }), jeans: mk(db, 'trousers', 'Jeans'), shoes: mk(db, 'shoes', 'Trainers') } }
const dep = (o = {}) => { const d = { t: at('07:10'), now: () => d.t, calendarLinks: async () => [], fetchCalendar: async () => ics('x'), forecast: async () => ({ tempMin: 14, tempMax: 18, rain: false }), ask: async () => ({ picks: [{ look: 1, reason: 'ok' }] }), ...o }; return d }
test('1: an incomplete outfit is completed once clothes arrive; new settings rebuild it', async () => {
  const db = openDb(':memory:'), d = dep(); mk(db, 'top', 'Tee'); assert.equal((await buildToday(db, D, d)).missing.length, 2); mk(db, 'trousers', 'J'); mk(db, 'shoes', 'S'); assert.deepEqual((await buildToday(db, D, d)).missing, [])
  const k = kit(); await buildToday(k.db, D, d); d.forecast = async () => ({ tempMin: 1, tempMax: 3, rain: false }); bump(k.db); assert.ok((await buildToday(k.db, D, d)).look.itemIds.includes(k.coat))
})
test('2: waking offline retries the weather and the alert', async () => {
  const k = kit(), no = async () => { throw Error('offline') }, d = dep({ t: at('08:00'), forecast: no }), out = []; let net = false
  const o = { card: null, backupDir: '/nonexistent', send: async (_, m) => net ? (out.push(m), { sent: 1, failed: 0 }) : { sent: 0, failed: 1 } }; setKv(k.db, 'jobs', { backedUp: D })
  await tick(k.db, '/none', d, o); assert.equal(out.length, 0); net = true; d.t += 60000; d.forecast = async () => ({ tempMin: -2, tempMax: 3, rain: false }); await tick(k.db, '/none', d, o); await tick(k.db, '/none', d, o)
  assert.equal(out.length, 1); assert.ok(out[0].day.look.itemIds.includes(k.coat)); assert.match(out[0].body, /3°/)
})
test('3: changing the type resets the wash limit, an edited one stays', () => {
  const db = openDb(':memory:'), a = mk(db, 'top', 'New item'); assert.equal(updateItem(db, a, { type: 'shoes', washLimit: '1' }).washLimit, null); const b = mk(db, 'top', 'x'); assert.equal(updateItem(db, b, { type: 'trousers', washLimit: '5' }).washLimit, 5)
})
test('5: the morning job keeps an outfit he chose', async () => {
  const k = kit(), d = dep(); useLook(k.db, D, [k.stripe, k.jeans, k.shoes]); setKv(k.db, 'jobs', { backedUp: D, alerted: D }); await tick(k.db, '/none', d, {}); assert.deepEqual(getDay(k.db, D).look.itemIds, [k.stripe, k.jeans, k.shoes])
})
test('6: changes made during a build win', async () => {
  const k = kit(); let hit = 0; const d = dep({ ask: async () => { if (!hit++) setFilming(k.db, D, true); return { picks: [{ look: 1, reason: 'ok' }] } } }); updateItem(k.db, k.tee, { formality: 5 }); const x = await buildToday(k.db, D, d); assert.ok(x.filming && x.look.itemIds.includes(k.tee)); assert.equal(hit, 2)
  const j = kit(), e = dep({ ask: async () => { useLook(j.db, D, [j.stripe, j.jeans, j.shoes]); return { picks: [{ look: 1, reason: 'ok' }] } } }); assert.deepEqual((await buildToday(j.db, D, e)).look.itemIds, [j.stripe, j.jeans, j.shoes])
})
test('7: confirming after laundry leaves clean clothes clean', () => {
  const k = kit(), y = '2026-12-01'; recordWear(k.db, { date: y, itemIds: [k.tee], source: 'assumed' }); laundryDone(k.db); recordWear(k.db, { date: y, itemIds: [k.tee] }); assert.deepEqual([getItem(k.db, k.tee).status, getItem(k.db, k.tee).timesWorn], ['ready', 1])
  recordWear(k.db, { date: '2026-12-02', itemIds: [k.tee] }); assert.equal(getItem(k.db, k.tee).status, 'ready')
})
test('8 and 9: undo asks again tomorrow and keeps other days\' learning', async () => {
  const k = kit(), d = dep(); await buildToday(k.db, '2026-12-21', d); wear(k.db, '2026-12-21'); await buildToday(k.db, D, d); wear(k.db, D); undoDay(k.db, D)
  assert.equal(k.db.prepare('SELECT count(*) n FROM signals').get().n, 1); laundryDone(k.db); useLook(k.db, D, [k.stripe, k.jeans, k.shoes]); await buildToday(k.db, '2026-12-23', d); assert.equal(getWear(k.db, D).source, 'assumed')
})
test('11: one dead calendar does not hide the others', async () => {
  const k = kit(), x = await buildToday(k.db, D, dep({ calendarLinks: async () => ['dead', 'ok'], fetchCalendar: async l => { if (l === 'dead') throw Error(); return ics('Job interview') } })); assert.equal(x.plan.title, 'Job interview'); assert.ok(x.notes.some(n => /Calendar 1 of 2/.test(n)))
})
test('12: everyday titles are not misread, and the filming switch overrides', async () => {
  for (const [t, k] of [['School run', 'casual'], ['Payment run', undefined], ['Dry run with client', 'work'], ['Hotel reception check-in', undefined], ['Record store', undefined], ['Morning run', 'sport'], ['Reel shoot', 'filming'], ['Record video', 'filming']]) assert.equal(occasionOf(t)?.kind, k, t)
  const k = kit(), d = dep({ calendarLinks: async () => ['a'], fetchCalendar: async () => ics('Reel shoot') }); assert.equal((await buildToday(k.db, D, d)).filming, true); setFilming(k.db, D, false); assert.equal((await buildToday(k.db, D, d)).filming, false)
})
test('13: a hostile page stays quick', () => { for (const s of ['<script ', '<meta ', '<script type="application/ld+json">{']) { const t = performance.now(); productDetails(s.repeat(3e5), 'https://a.com/'); assert.ok(performance.now() - t < 1500, s) } })
test('wide temperature range still gets a layer; yes works when a piece was deleted', async () => {
  const k = kit(), r = suggest([k.tee, k.coat, k.jeans, k.shoes].map(i => getItem(k.db, i)), { date: D, tempMin: 9, tempMax: 24 }); assert.deepEqual(r.missing, []); assert.ok(r.looks[0].itemIds.includes(k.coat))
  await buildToday(k.db, D, dep()); k.db.prepare('DELETE FROM items WHERE id=?').run(k.shoes); answerDay(k.db, D, 'yes'); assert.ok(getDay(k.db, D).answered)
})
