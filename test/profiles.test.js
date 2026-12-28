import './setup.js'
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url'
import { openStore, persona } from '../src/profiles.js'; import { createApp, scoped, tick } from '../src/server.js'; import { createItem, listItems } from '../src/items.js'; import { getKv, setKv, openDb } from '../src/db.js'; import { buildToday, swap } from '../src/today.js'; import { suggest } from '../src/outfits.js'; import { backup, purgeProfile } from '../src/schedule.js'; import { AiUnavailable } from '../src/providers.js'; import { stylist, drawer } from '../src/connect.js'
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'closet-p-')), store = openStore(dir), shirt = fs.readFileSync(new URL('./shirt.png', import.meta.url)), used = [], links = {}, keys = {}, stopped = [], logins = [], bk = path.join(dir, 'bk')
let drawn = 0, ready = false, drewWith
const deps = { now: () => new Date('2026-12-22T09:00:00Z').getTime(), ask: async (r, o) => { used.push([o?.provider, o?.key, o?.home]); return { picks: [{ look: 1, reason: 'Good.' }] } }, tag: async () => ({ type: 'top', name: 'Blue tee', colours: ['blue'], pattern: 'plain', material: '', fit: '', warmth: 1, formality: 2, occasions: [] }), forecast: async () => ({ tempMin: 14, tempMax: 18, rain: false }), calendarLinks: async id => links[id] || [], saveCalendarLinks: async (v, id) => { links[id] = v }, fetchCalendar: async () => 'BEGIN:VCALENDAR\r\nEND:VCALENDAR', claudeReady: async () => ready, codexReady: async () => true, macCodexHome: () => '/mac', codexLogout: async () => {}, stopAll: async id => { stopped.push(id) }, openLane: () => {}, checkKey: async (w, k) => { if (/bad/.test(k)) throw new AiUnavailable('did not accept that key'); return { text: 't', image: 'i' } }, readKey: async (id, w) => keys[id + w], saveKey: async (id, w, v) => { keys[id + w] = v }, dropKey: async (id, w) => { delete keys[id + w] }, dropCalendar: async id => { delete links[id] }, codexLogin: ({ home }) => { fs.mkdirSync(home, { recursive: true }); fs.writeFileSync(path.join(home, 'auth.json'), 'secret'); const s = { state: 'waiting', url: 'https://auth.openai.com/codex/device', code: 'ABCD-12345', stop() { s.state = 'stopped' } }; s.finished = new Promise(r => { s.finish = () => { s.state = 'done'; r('done') } }); logins.push(s); return s }, makeImage: async ({ images, out }, c) => { drawn++; drewWith = c?.provider; for (const i of images) assert.ok(fs.existsSync(i), i); await new Promise(r => setTimeout(r, 30)); fs.writeFileSync(out, shirt) } }
let port; const app = createApp({ store, deps, backups: [bk], hosts: () => [`127.0.0.1:${port}`], publicKey: async () => 'k', notifyFn: async () => ({ sent: 0 }) }); await new Promise(r => app.listen(0, '127.0.0.1', r)); port = app.address().port; test.after(() => app.close())
const api = async (method, p, b, more) => { const r = await fetch(`http://127.0.0.1:${port}/api/${p}`, { method, headers: { 'x-closet': '1', ...more }, body: method === 'GET' ? undefined : Buffer.isBuffer(b) ? b : JSON.stringify(b || {}) }); return { s: r.status, b: await r.json() } }
const outfit = db => ['top', 'trousers', 'shoes'].map(type => createItem(db, { type, name: 'My ' + type }).id)
test('first open has no profile; setup makes one; names are checked and never doubled', async () => {
  assert.deepEqual((await api('GET', 'profiles')).b.profiles, []); assert.equal((await api('GET', 'p/1/today')).s, 410)
  const a = await api('POST', 'profiles', { name: ' Robin ', wear: 'men', styles: ['Streetwear'] }); assert.deepEqual([a.s, a.b.id, a.b.name], [200, 1, 'Robin'])
  for (const b of [{ name: 'robin', wear: 'men', styles: [] }, { name: '', wear: 'men', styles: [] }, { name: 'x'.repeat(41), wear: 'men', styles: [] }, { name: 'B', wear: 'cape', styles: [] }, { name: 'B', wear: 'men', styles: ['x'] }]) assert.equal((await api('POST', 'profiles', b)).s, 400)
  assert.equal((await api('POST', 'profiles', { name: 'Asha', wear: 'women', styles: ['Classic'] })).b.id, 2); assert.equal((await api('PATCH', 'profiles/2', { name: 'Robin', wear: 'women', styles: [] })).s, 400); assert.equal((await api('PATCH', 'profiles/2', { name: 'Asha K', wear: 'women', styles: [] })).b.name, 'Asha K')
})
test('closets, photos, calendars and choices never mix', async () => {
  const p = await api('POST', 'p/2/items/photo', shirt); assert.equal(p.s, 200); await new Promise(r => setTimeout(r, 60))
  assert.equal((await api('GET', 'p/2/items')).b.items.length, 1); assert.equal((await api('GET', 'p/1/items')).b.items.length, 0); assert.equal((await api('GET', 'p/1/items/' + p.b.id)).s, 404)
  const pic = id => fetch(`http://127.0.0.1:${port}/images/${id}/${p.b.photo}`).then(r => r.status); assert.equal(await pic(2), 200); assert.equal(await pic(1), 404); assert.equal(await pic(9), 410)
  await api('POST', 'p/2/setup/calendar', { link: 'https://calendar.google.com/a.ics' }); assert.equal((await api('GET', 'p/1/setup')).b.calendars, 0); assert.equal((await api('GET', 'p/2/setup')).b.calendars, 1)
  const cards = (await api('GET', 'profiles')).b.profiles; assert.deepEqual(cards.map(c => c.count), [0, 1]); assert.equal(persona(store.open(2).db).includes('womenswear'), true); assert.ok(!persona(store.open(2).db).includes('Asha'))
})
test('two people opening Today together each get their own clothes', async () => {
  const [a, b] = [1, 2].map(id => store.open(id)); outfit(a.db); createItem(b.db, { type: 'dress', name: 'Red dress' }); createItem(b.db, { type: 'shoes', name: 'Heels' })
  const [x, y] = await Promise.all([a, b].map(p => buildToday(p.db, '2026-12-22', scoped(deps, p)))), names = (p, d) => d.look.itemIds.map(i => listItems(p.db).find(z => z.id === i).name)
  assert.deepEqual(names(a, x).sort(), ['My shoes', 'My top', 'My trousers']); assert.deepEqual(names(b, y).sort(), ['Heels', 'Red dress'])
})
test('a dress makes a whole outfit, can be swapped, and never sits over trousers', async () => {
  let n = 0; const it = (type, o = {}) => ({ id: ++n, type, name: type + n, colours: ['navy'], pattern: 'plain', material: '', fit: '', warmth: 2, formality: 2, occasions: [], status: 'ready', lastWorn: null, ...o })
  const all = [it('dress'), it('dress'), it('top'), it('trousers'), it('shoes'), it('jacket', { warmth: 5 })], r = suggest(all, { date: '2026-12-22', tempMin: 3, tempMax: 6 }); assert.ok(r.looks.length > 1)
  for (const l of r.looks) { const t = l.itemIds.map(i => all.find(x => x.id === i).type); assert.ok(t.includes('shoes') && t.includes('jacket')); assert.notEqual(t.includes('dress'), t.includes('trousers')); assert.equal(t.includes('top'), t.includes('trousers')) }
  assert.deepEqual(suggest(all.slice(0, 2), { date: '2026-12-22' }).missing, ['shoes']); assert.ok(suggest(all.slice(0, 3), { date: '2026-12-22', require: [3] }).looks[0].itemIds.includes(3))
  const db = openDb(':memory:'), [d1, d2] = ['One', 'Two'].map(name => createItem(db, { type: 'dress', name }).id); createItem(db, { type: 'shoes', name: 'S' }); const t = await buildToday(db, '2026-12-22', deps), cur = t.look.itemIds.find(i => i === d1 || i === d2); assert.ok((await swap(db, '2026-12-22', cur, deps)).look.itemIds.includes(cur === d1 ? d2 : d1))
})
test('a new profile has no AI; it still gets an outfit and is told how to connect', async () => {
  const v = (await api('GET', 'p/2/ai')).b; assert.deepEqual([v.ai, v.links, v.draws], [null, [], null]); used.length = 0; await scoped(deps, store.open(2)).ask({}); assert.deepEqual(used, [[undefined, undefined, undefined]])
})
test('each profile uses only its own key and sign-in, and nothing secret comes back', async () => {
  const K = 'key-for-two-0123456789abcdef'; for (const b of [{ provider: 'x', key: K }, { provider: 'constructor', key: K }, { provider: 'gemini', key: 'short' }, { provider: 'gemini', key: 'has space 0123456789abcdef' }, { provider: 'chatgpt', key: K }]) assert.equal((await api('POST', 'p/2/ai/key', b)).s, 400)
  assert.equal((await api('POST', 'p/2/ai/key', { provider: 'gemini', key: 'bad-example-not-a-real-key' })).s, 503); assert.deepEqual((await api('GET', 'p/2/ai')).b.links, [])
  const r = await api('POST', 'p/2/ai/key', { provider: 'gemini', key: ` ${K} ` }); assert.deepEqual([r.b.ai, r.b.drawsName], ['gemini', 'Gemini']); assert.ok(!JSON.stringify([r, await api('GET', 'p/2/ai'), await api('GET', 'p/2/setup')]).includes(K)); assert.ok(!fs.readFileSync(path.join(dir, 'profiles/2/closet.db')).includes(K))
  used.length = 0; for (const id of [1, 2]) await scoped(deps, store.open(id)).ask({}); assert.deepEqual(used, [[undefined, undefined, undefined], ['gemini', K, undefined]])
})
test('ChatGPT sign-in: a code, then each profile has its own login', async () => {
  const a = (await api('POST', 'p/2/ai/chatgpt/start')).b; assert.deepEqual(a.login, { state: 'waiting', url: 'https://auth.openai.com/codex/device', code: 'ABCD-12345' }); assert.ok(!a.links.includes('chatgpt')); logins.at(-1).finish(); await new Promise(r => setTimeout(r, 30))
  const v = (await api('GET', 'p/2/ai')).b; assert.deepEqual([v.links, v.how, v.login, v.ai], [['gemini', 'chatgpt'], 'own', null, 'gemini']); await api('POST', 'p/2/ai/use', { provider: 'chatgpt' }); await api('POST', 'p/1/ai/chatgpt/mac'); used.length = 0; for (const id of [1, 2]) await scoped(deps, store.open(id)).ask({}); assert.deepEqual(used.map(u => u[2]), ['/mac', path.join(dir, 'profiles/2/codex')])
  const old = (await api('POST', 'p/1/ai/chatgpt/start'), logins.at(-1)); await api('POST', 'p/1/ai/chatgpt/cancel'); assert.equal(old.state, 'stopped')
})
test('Claude styles but does not draw; disconnecting forgets the secret', async () => {
  assert.equal((await api('POST', 'p/2/ai/claude')).s, 400); ready = true; await api('POST', 'p/2/ai/claude'); assert.equal((await api('POST', 'p/2/ai/use', { provider: 'claude' })).b.draws, 'chatgpt')
  assert.equal((await api('POST', 'p/2/ai/remove', { provider: 'claude' })).b.ai, 'gemini'); await api('POST', 'p/2/ai/remove', { provider: 'gemini' }); assert.equal(keys['2gemini'], undefined); assert.equal((await api('POST', 'p/2/ai/use', { provider: 'gemini' })).s, 400); assert.equal((await api('GET', 'p/2/ai')).b.ai, 'chatgpt')
})
test('photos added before connecting are read afterwards', async () => {
  const { b: p } = await api('POST', 'profiles', { name: 'Late', wear: 'mix', styles: [] }), tag = deps.tag; deps.tag = async () => { throw new AiUnavailable('No AI is connected yet.') }; const { b: i } = await api('POST', `p/${p.id}/items/photo`, shirt); await new Promise(r => setTimeout(r, 30)); assert.match((await api('GET', `p/${p.id}/items/${i.id}`)).b.tagFail, /No AI/); deps.tag = tag
  await api('POST', `p/${p.id}/ai/chatgpt/mac`); await new Promise(r => setTimeout(r, 30)); assert.equal((await api('GET', `p/${p.id}/items/${i.id}`)).b.name, 'Blue tee')
})
test('try-on: agreement, own photo, one picture per outfit, cleared with the photo', async () => {
  const { db, dir: home } = store.open(2), it = listItems(db).find(i => i.photo).id; assert.match((await api('POST', 'p/2/tryon', { itemIds: [it] })).b.error, /photo of yourself/); assert.equal((await api('POST', 'p/2/person', shirt)).s, 400)
  assert.ok((await api('POST', 'p/2/person?adult=yes', shirt)).b.photo); const two = await Promise.all([1, 2].map(() => api('POST', 'p/2/tryon', { itemIds: [it] }))); assert.equal(drawn, 1); assert.equal(two[0].b.image, two[1].b.image); await api('POST', 'p/2/tryon', { itemIds: [it] }); assert.equal(drawn, 1)
  const f = path.join(home, 'images', two[0].b.image); assert.ok(fs.existsSync(f)); assert.equal((await api('DELETE', 'p/2/person')).b.photo, null); assert.ok(!fs.existsSync(f)); assert.equal(getKv(db, 'person'), null)
})
test('alerts name the person; the backup holds everyone', async () => {
  const { db, dir: home } = store.open(1), out = []; setKv(db, 'jobs', { backedUp: '2026-12-22' }); await tick(db, home, scoped(deps, store.open(1)), { who: { id: 1, name: 'Robin' }, send: async (_, m) => { out.push(m); return { sent: 1 } } }); assert.equal(out[0].title, 'Robin, your outfit is ready'); assert.equal(out[0].profile, 1)
  const to = await backup(dir, bk, new Date(2026, 11, 22)), back = openStore(to); assert.deepEqual(back.cards(), store.cards()); assert.ok(fs.readdirSync(path.join(to, 'profiles/2/images')).length)
})
test('the Mac\u2019s own accounts can only be chosen at the Mac', async () => {
  const far = { 'x-forwarded-for': '100.64.0.9' }; for (const p of ['ai/chatgpt/mac', 'ai/claude']) assert.equal((await api('POST', 'p/1/' + p, {}, far)).s, 400); const v = (await api('GET', 'p/1/ai', undefined, far)).b; assert.deepEqual([v.local, v.mac, v.claude], [false, false, false]); assert.equal((await api('GET', 'p/1/ai')).b.mac, true)
})
test('each photo is read once however often connections change; a key without pictures never draws', async () => {
  const { b: p } = await api('POST', 'profiles', { name: 'Many', wear: 'mix', styles: [] }), tag = deps.tag, check = deps.checkKey; let n = 0; deps.tag = async () => { throw new AiUnavailable('No AI') }; for (let i = 0; i < 3; i++) await api('POST', `p/${p.id}/items/photo`, shirt); await new Promise(r => setTimeout(r, 30))
  deps.tag = async () => { n++; await new Promise(r => setTimeout(r, 25)); return tag() }; deps.checkKey = async w => ({ text: 't', image: w === 'gemini' ? null : 'i' }); for (const provider of ['gemini', 'openrouter']) await api('POST', `p/${p.id}/ai/key`, { provider, key: 'k'.repeat(30) }); await api('POST', `p/${p.id}/ai/use`, { provider: 'openrouter' }); await api('POST', `p/${p.id}/ai/use`, { provider: 'gemini' }); await new Promise(r => setTimeout(r, 200)); assert.equal(n, 3); assert.equal((await api('GET', `p/${p.id}/ai`)).b.draws, 'openrouter'); deps.tag = tag; deps.checkKey = check
  // Deleted while a key and a calendar link are still being checked: neither is saved afterwards.
  let go; const gate = new Promise(r => { go = r }), fc = deps.fetchCalendar; deps.checkKey = async () => { await gate; return { text: 't', image: 'i' } }; deps.fetchCalendar = async () => { await gate; return 'BEGIN:VCALENDAR' }; const late = [api('POST', `p/${p.id}/ai/key`, { provider: 'gemini', key: 'z'.repeat(30) }), api('POST', `p/${p.id}/setup/calendar`, { link: 'https://calendar.google.com/z.ics' })]; await new Promise(r => setTimeout(r, 30))
  const del = api('DELETE', 'profiles/' + p.id, { name: 'Many' }); await new Promise(r => setTimeout(r, 30)); assert.equal((await api('GET', `p/${p.id}/ai`)).s, 410); go(); assert.equal((await del).s, 200); assert.deepEqual((await Promise.all(late)).map(r => r.s), [410, 410]); assert.deepEqual([keys[p.id + 'gemini'], links[p.id]], [undefined, undefined]); deps.checkKey = check; deps.fetchCalendar = fc
})
test('deleted during a backup, or with the second drive unplugged: gone, or said plainly', async () => {
  const { b: p } = await api('POST', 'profiles', { name: 'Brief', wear: 'mix', styles: [] }); await api('POST', `p/${p.id}/items/photo`, shirt); const card = path.join(dir, 'card'); fs.mkdirSync(card); const saving = backup(dir, bk, new Date(2026, 11, 24), card), r = await api('DELETE', 'profiles/' + p.id, { name: 'Brief' }), to = await saving; assert.deepEqual(r.b, { left: 0, away: false }); assert.ok(!fs.existsSync(path.join(to, 'profiles', String(p.id)))); assert.ok(!fs.readFileSync(path.join(to, 'profiles.json'), 'utf8').includes('Brief'))
  assert.deepEqual(await purgeProfile([path.join(card, 'closet-backup')], p.id), { left: 0, away: false }); assert.ok(!fs.existsSync(path.join(card, 'closet-backup/profiles', String(p.id)))); assert.deepEqual(await purgeProfile(['/Volumes/NotThere/closet-backup'], p.id), { left: 0, away: true })
})
test('deleting a profile needs its name, and takes everything: photos, sign-in, keys, calendar, backups', async () => {
  await api('POST', 'p/2/ai/key', { provider: 'openrouter', key: 'sk-or-example-not-a-real-key' }); links[2] = ['x']; assert.ok(fs.existsSync(path.join(dir, 'profiles/2/codex/auth.json')))
  const to = await backup(dir, bk, new Date(2026, 11, 23)); assert.ok(!fs.existsSync(path.join(to, 'profiles/2/codex'))); assert.ok(fs.existsSync(path.join(to, 'profiles/2/closet.db')))
  for (const name of ['', 'Robin', undefined]) assert.equal((await api('DELETE', 'profiles/2', { name })).s, 400); assert.ok(store.open(2))
  const r = await api('DELETE', 'profiles/2', { name: 'asha k' }); assert.deepEqual([r.s, r.b.left], [200, 0]); assert.ok(stopped.includes(2)); assert.ok(!fs.existsSync(path.join(dir, 'profiles/2'))); assert.deepEqual([links[2], keys['2openrouter']], [undefined, undefined])
  for (const f of fs.readdirSync(bk)) { assert.ok(!fs.existsSync(path.join(bk, f, 'profiles/2')), f); assert.ok(!fs.readFileSync(path.join(bk, f, 'profiles.json'), 'utf8').includes('Asha')) } assert.equal((await api('GET', 'p/2/today')).s, 410); assert.ok((await api('GET', 'p/1/items')).b.items.length)
})
test('the first profile can go too; the rest stay, and numbers are never reused', async () => {
  const slow = deps.tag; let let1; deps.tag = () => new Promise(r => { let1 = r }); await api('POST', 'p/1/items/photo', shirt); assert.equal((await api('DELETE', 'profiles/1', { name: 'Robin' })).s, 200); let1({ name: 'x' }); await new Promise(r => setTimeout(r, 30)); deps.tag = slow // still being read when deleted
  assert.ok(!fs.existsSync(path.join(dir, 'closet.db'))); const l = (await api('GET', 'profiles')).b.profiles; assert.deepEqual(l.map(p => p.name), ['Late']); assert.equal((await api('GET', `p/${l[0].id}/items`)).b.items.length, 1)
  const last = store.meta().last; await api('DELETE', 'profiles/' + l[0].id, { name: 'Late' }); assert.equal((await api('POST', 'profiles', { name: 'Robin', wear: 'men', styles: [] })).b.id, last + 1)
})
test('a closet from before keeps working on this Mac\u2019s ChatGPT', () => {
  const d = path.join(dir, 'old'); fs.mkdirSync(d); fs.writeFileSync(path.join(d, 'profiles.json'), JSON.stringify([{ id: 1, name: 'Old' }])); const s = openStore(d, { legacyTag: '' }), { db } = s.open(1); assert.deepEqual([getKv(db, 'links'), getKv(db, 'ai'), s.meta().tag, s.meta().last], [{ chatgpt: { how: 'mac' } }, 'chatgpt', '', 1]); const e = path.join(d, 'c'); fs.mkdirSync(e); fs.writeFileSync(path.join(e, 'profiles.json'), '[{"id":1,"name":"C"}]'); setKv(openDb(path.join(e, 'closet.db')), 'ai', 'claude'); const c = openStore(e).open(1).db; assert.deepEqual([stylist(c), drawer(c)], ['claude', 'chatgpt']); assert.match(openStore(path.join(dir, 'new')).meta().tag, /^-\w{8}$/)
})
