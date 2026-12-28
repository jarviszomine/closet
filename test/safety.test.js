import './setup.js'
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'
import { openStore } from '../src/profiles.js'; import { createApp, backupTick } from '../src/server.js'; import { createItem, updateItem } from '../src/items.js'; import { getKv, setKv, openDb } from '../src/db.js'; import { backup } from '../src/schedule.js'; import { tryOn } from '../src/tryon.js'
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'closet-f-')), store = openStore(path.join(dir, 'd')), bk = path.join(dir, 'b'), shirt = fs.readFileSync(new URL('./shirt.png', import.meta.url)), web = f => fs.readFileSync(new URL('../web/' + f, import.meta.url), 'utf8'), now = Date.parse('2026-12-22T09:00:00Z')
const deps = { now: () => now, calendarLinks: async () => [], claudeReady: async () => false, codexReady: async () => false, macCodexHome: () => '', findPlace: async n => ({ name: n, lat: 51, lon: 0 }), makeImage: async ({ out }) => fs.writeFileSync(out, shirt) }
let port; const app = createApp({ store, deps, backups: [bk], hosts: () => [`127.0.0.1:${port}`], publicKey: async () => 'k' }); await new Promise(r => app.listen(0, '127.0.0.1', r)); port = app.address().port; test.after(() => app.close())
const api = async (method, p, b) => (await fetch(`http://127.0.0.1:${port}/api/${p}`, { method, headers: { 'x-closet': '1' }, body: method === 'GET' ? undefined : Buffer.isBuffer(b) ? b : JSON.stringify(b || {}) })).json()
for (const name of ['One', 'Two', 'Three']) store.create({ name, wear: 'men', styles: [] })
const { db } = store.open(2)
test('page and offline helper use the same saved copy', () => { const [, a] = web('lib.js').match(/caches\.open\('(data-\d+)'\)/), [, b] = web('sw.js').match(/DATA = '(data-\d+)'/); assert.equal(a, b); for (const f of ['lib', 'app', 'today', 'closet', 'stylist', 'you', 'profiles', 'camera', 'tryon', 'connect']) assert.ok(web('sw.js').includes(`'/${f}.js'`), f) })
test('sizes that are not sent are kept, and can still be cleared', async () => { await api('POST', 'p/2/setup', { sizes: { shirt: '15.5', notes: 'Zara small' } }); assert.equal((await api('POST', 'p/2/setup', { sizes: { shoes: '9' } })).sizes.shirt, '15.5'); const s = (await api('POST', 'p/2/setup', { sizes: { shirt: '' } })).sizes; assert.deepEqual([s.shirt, s.shoes, s.notes], ['', '9', 'Zara small']) })
test('removing the photo also clears the backups', async () => {
  await api('POST', 'p/2/person?adult=yes', shirt); const it = await api('POST', 'p/2/items/photo', shirt), r = await api('POST', 'p/2/tryon', { itemIds: [it.id] }), to = await backup(path.join(dir, 'd'), bk, new Date(now)), at = path.join(to, 'profiles/2/images')
  assert.ok(fs.existsSync(path.join(at, r.image))); const before = fs.readdirSync(at).length; await api('DELETE', 'p/2/person'); const left = fs.readdirSync(at); assert.ok(!left.some(f => f.startsWith('try-'))); assert.ok(left.includes(it.photo)); assert.ok(before - left.length >= 3)
})
test('a picture never outlives the photo it was made from', async () => {
  const d = openDb(':memory:'), im = path.join(dir, 'im'); fs.mkdirSync(im); for (const f of ['me.png', 'a.png']) fs.writeFileSync(path.join(im, f), shirt); setKv(d, 'person', { photo: 'me.png' }); const i = createItem(d, { type: 'top', name: 'T', photo: 'a.png' }, { internal: true }).id
  const slow = { makeImage: async ({ out }) => { fs.writeFileSync(out, shirt); setTimeout(() => setKv(d, 'person', null), 1) } }; await assert.rejects(tryOn(d, im, [i], slow), /photo changed/); assert.deepEqual(getKv(d, 'tries', []), []); assert.deepEqual(fs.readdirSync(im).filter(f => /^try/.test(f)), [])
})
test('one damaged closet does not stop the other backups, and is reported', async () => {
  const bad = path.join(dir, 'd/profiles/7'), home = path.join(dir, 'd'); fs.mkdirSync(bad); fs.writeFileSync(path.join(bad, 'closet.db'), 'rubbish'.repeat(900))
  await backupTick(store, home, bk, now, null); assert.deepEqual(store.meta().backup.missed, [7]); assert.equal(store.meta().backup.day, '2026-12-22'); assert.ok(fs.existsSync(path.join(bk, 'closet-2026-12-22/profiles/3/closet.db'))); assert.equal((await api('GET', 'p/2/setup')).backupMissed, 'a profile')
  store.setMeta({ backup: {} }); const file = path.join(dir, 'file'); fs.writeFileSync(file, 'x'); await assert.rejects(backupTick(store, home, file, now, null)); assert.equal((await api('GET', 'p/2/setup')).backupMissed, 'everyone'); await backupTick(store, home, file, now + 6e4, null) // waits an hour before trying again
})
test('every file kept on the phone exists, characters included', () => {
  const web = new URL('../web/', import.meta.url), files = fs.readFileSync(new URL('sw.js', web), 'utf8').match(/FILES = \[(.*?)\]/)[1].match(/'\/[^']*'/g).map(f => f.slice(2, -1)).filter(Boolean)
  assert.ok(files.filter(f => f.startsWith('pal-')).length === 8); for (const f of files) assert.ok(fs.existsSync(new URL(f, web)), f)
})
