import './setup.js'
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'
import { openStore } from '../src/profiles.js'; import { openDb, setKv, getKv } from '../src/db.js'; import { createItem, getItem, getWear, listItems } from '../src/items.js'; import { createApp, tick, lanHosts } from '../src/server.js'; import { runDue, backup } from '../src/schedule.js'; import { subscribe, notify } from '../src/push.js'
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'closet-s-')); fs.mkdirSync(path.join(dir, 'images')); fs.writeFileSync(path.join(dir, 'secret.txt'), 'no')
const store = openStore(dir); store.create({ name: 'Robin', wear: 'men', styles: ['Streetwear'] }); const { db } = store.open(1); let links = [], clock = new Date('2026-12-22T09:00:00Z').getTime()
const deps = { now: () => clock, ask: async () => ({ picks: [{ look: 1, reason: 'Good.' }] }), tag: async () => ({ type: 'top', name: 'Blue tee', colours: ['blue'], pattern: 'plain', material: '', fit: '', warmth: 1, formality: 2, occasions: [] }), forecast: async () => ({ tempMin: 14, tempMax: 18, rain: false }), findPlace: async () => ({ name: 'Leeds', lat: 53.8, lon: -1.5 }), calendarLinks: async () => links, saveCalendarLinks: async v => { links = v }, fetchCalendar: async () => 'BEGIN:VCALENDAR\r\nEND:VCALENDAR', fetchLink: async () => { throw new Error('unused') } }
let port; const app = createApp({ store, deps, hosts: () => [`127.0.0.1:${port}`], publicKey: async () => 'k' }); await new Promise(r => app.listen(0, '127.0.0.1', r)); port = app.address().port; test.after(() => app.close())
const raw = (method, p, headers = {}, body) => new Promise((res, rej) => { const q = http.request({ host: '127.0.0.1', port, path: p, method, headers }, r => { let t = ''; r.on('data', d => t += d); r.on('end', () => res({ s: r.statusCode, t })) }); q.on('error', rej); q.end(body) })
const api = async (method, p, b) => { const r = await raw(method, p.startsWith('/') ? '/api' + p : '/api/p/1/' + p, { 'x-closet': '1' }, b && (Buffer.isBuffer(b) ? b : JSON.stringify(b))); return { s: r.s, b: JSON.parse(r.t) } }
test('foreign hosts, origins, missing header, traversal and Funnel refused', async () => {
  assert.equal((await raw('GET', '/api/p/1/items', { host: 'evil.com' })).s, 403); assert.equal((await raw('POST', '/api/p/1/laundry')).s, 403); assert.equal((await raw('POST', '/api/p/1/laundry', { 'x-closet': '1', origin: 'https://evil.com' })).s, 403)
  assert.equal((await raw('GET', '/api/p/1/items', { 'tailscale-funnel-request': '?1' })).s, 403)
  for (const p of ['/images/1/../secret.txt', '/images/1/%2e%2e/secret.txt', '/images/1/..%2fsecret.txt', '/images/1/..%2fcloset.db', '/images/1/..%2fprofiles.json', '/../package.json', '/images/1/', '/%2e%2e%2fpackage.json']) assert.equal((await raw('GET', p)).s, 404, p); assert.equal((await raw('GET', '/%')).s, 400)
})
test('by IP: refused unless turned on, only this computer\u2019s own addresses, and never treated as sitting at it', async () => {
  const own = lanHosts(8841); assert.ok(own.every(h => h.endsWith(':8841')) && !own.some(h => /^(127\.|localhost:)/.test(h))); assert.equal((await raw('GET', '/api/ping', { host: '11.0.1.138:8841' })).s, 403)
  const ip = own.find(h => /^\d+\./.test(h))?.split(':')[0]; if (!ip) return; let p; const seen = [], open = createApp({ store, deps: { ...deps, codexReady: async () => { seen.push(1); return true }, claudeReady: async () => true, macCodexHome: () => '' }, hosts: () => [`localhost:${p}`, ...lanHosts(p)], publicKey: async () => 'k' }); await new Promise(r => open.listen(0, '0.0.0.0', r)); p = open.address().port
  const go = (address, host) => new Promise((res, rej) => http.get({ host: address, port: p, path: '/api/p/1/ai', headers: { host } }, r => { let t = ''; r.on('data', d => t += d).on('end', () => res({ s: r.statusCode, t })) }).on('error', rej))
  try { const a = await go(ip, `${ip}:${p}`); assert.equal(a.s, 200); assert.equal(JSON.parse(a.t).local, false); assert.equal((await go(ip, 'evil.com')).s, 403); assert.equal(JSON.parse((await go(ip, `localhost:${p}`)).t).local, false); assert.equal(seen.length, 0); assert.equal(JSON.parse((await go('127.0.0.1', `localhost:${p}`)).t).local, true) } finally { open.close() }
})
test('oversize upload refused; bad json is a plain message', async () => { assert.equal((await api('POST', 'items/photo', Buffer.alloc(25e6 + 10))).s, 413); assert.equal((await raw('POST', '/api/p/1/items', { 'x-closet': '1' }, 'x')).s, 400) })
test('a day in the app: photo, edit, today, wear, undo, filming, setup, delete', async () => {
  const shirt = fs.readFileSync(new URL('./shirt.png', import.meta.url)), p = await api('POST', 'items/photo', shirt); assert.equal(p.s, 200, JSON.stringify(p.b)); await new Promise(r => setTimeout(r, 50))
  assert.equal(getItem(db, p.b.id).name, 'Blue tee'); assert.equal((await raw('GET', '/images/1/' + p.b.photo)).s, 200)
  assert.equal((await api('PATCH', 'items/' + p.b.id, { size: 'M', photo: '../x' })).b.size, 'M'); assert.equal(getItem(db, p.b.id).photo, p.b.photo); assert.equal((await api('PATCH', 'items/' + p.b.id, { type: 'cape' })).s, 400)
  createItem(db, { type: 'trousers', name: 'Jeans' }); createItem(db, { type: 'shoes', name: 'Trainers' })
  const t = (await api('GET', 'today')).b; assert.equal(t.look.items.length, 3); assert.equal((await api('POST', 'today/wear', {})).b.worn, true); assert.equal((await api('POST', 'today/wear', {})).b.worn, true); assert.equal(getItem(db, p.b.id).timesWorn, 1); assert.equal((await api('GET', 'today')).b.look.items.length, 3)
  assert.equal((await api('POST', 'today/undo', {})).b.worn, false); assert.equal(getItem(db, p.b.id).status, 'ready'); assert.equal((await api('POST', 'today/filming', { on: true })).b.filming, true); assert.equal((await api('GET', 'today')).b.filming, true)
  assert.equal((await api('POST', 'setup', { place: 'Leeds', alertTime: '06:45' })).b.place, 'Leeds'); assert.equal((await api('POST', 'setup', { alertTime: '99:00' })).s, 400)
  const c = await api('POST', 'setup/calendar', { link: 'https://calendar.google.com/secret-abc/basic.ics' }); assert.equal(c.b.calendars, 1); assert.ok(!JSON.stringify(c.b).includes('secret-abc'))
  assert.equal((await api('DELETE', 'items/' + p.b.id)).s, 200); assert.equal((await raw('GET', '/images/1/' + p.b.photo)).s, 404); assert.equal((await api('GET', 'today')).s, 200); assert.equal((await api('GET', 'items/9999')).s, 404)
})
test('a stale offline tap cannot replace a newer choice', async () => {
  const [a, b] = ['A', 'B'].map(name => createItem(db, { type: 'top', name }).id), d = '2026-12-20'
  await api('POST', 'today/wear', { date: d, itemIds: [a] }); const at = getWear(db, d).at; await api('POST', 'today/wear', { date: d, itemIds: [b], queued: true, wornAt: 0 }); assert.deepEqual(getWear(db, d).itemIds, [a])
  await api('POST', 'today/wear', { date: d, itemIds: [b], queued: true, wornAt: at }); assert.deepEqual(getWear(db, d).itemIds, [b])
})
test('jobs run once, late waking and summer time', () => {
  const at = s => new Date(s), s = { backedUp: '2026-12-22' }
  assert.deepEqual(runDue(at('2026-12-22T07:09:00Z'), s), []); assert.deepEqual(runDue(at('2026-12-22T07:10:00Z'), s), ['prepare']); assert.deepEqual(runDue(at('2026-12-22T09:00:00Z'), s), ['prepare', 'alert']); assert.deepEqual(runDue(at('2026-12-22T11:30:00Z'), s), ['prepare'])
  assert.deepEqual(runDue(at('2026-12-22T08:00:00Z'), { ...s, prepared: '2026-12-22', alerted: '2026-12-22' }), []); assert.deepEqual(runDue(at('2027-07-01T06:30:00Z'), { backedUp: '2027-07-01' }), ['prepare', 'alert'])
})
test('alert goes once, with no event name', async () => {
  const d = openDb(':memory:'), out = []; for (const [type, name] of [['top', 'Tee'], ['trousers', 'Jeans'], ['shoes', 'Trainers']]) createItem(d, { type, name })
  const o = { backupDir: path.join(dir, 'b0'), send: async (_, m) => out.push(m), card: null }, dp = { ...deps, calendarLinks: async () => ['x'], fetchCalendar: async () => ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:1', 'DTSTAMP:20261201T000000Z', 'DTSTART:20261222T130000Z', 'DTEND:20261222T140000Z', 'SUMMARY:Lunch Secret', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n') }
  await tick(d, path.join(dir, 'none'), dp, o); await tick(d, path.join(dir, 'none'), dp, o); assert.equal(out.length, 1); assert.ok(!/Secret/.test(JSON.stringify(out))); assert.ok(JSON.stringify(out[0]).length < 3000); assert.equal(out[0].day.look.items.length, 3)
})
test('backup restores the same data and keeps seven', async () => {
  const b = path.join(dir, 'b'), card = path.join(dir, 'card'); fs.mkdirSync(card); for (let n = 1; n <= 8; n++) await backup(dir, b, new Date(2026, 11, n, 4), card)
  assert.deepEqual(fs.readdirSync(b).length, 7); assert.ok(!fs.existsSync(path.join(b, 'closet-2026-12-01'))); assert.deepEqual(listItems(openDb(path.join(b, 'closet-2026-12-08/closet.db'))), listItems(db)); assert.ok(fs.existsSync(path.join(card, 'closet-backup/closet.db')))
})
test('only real push services accepted; dead devices dropped', async () => {
  const k = { p256dh: 'a', auth: 'b' }; for (const e of ['http://web.push.apple.com/x', 'https://127.0.0.1/x', 'https://evilpush.apple.com.evil.com/x', 'nope']) assert.equal(subscribe(db, { endpoint: e, keys: k }), false, e)
  assert.ok(subscribe(db, { endpoint: 'https://web.push.apple.com/x', keys: k })); assert.deepEqual(await notify(db, {}, async () => { throw { statusCode: 410 } }), { sent: 0, failed: 1 }); assert.deepEqual(getKv(db, 'subs'), [])
})
