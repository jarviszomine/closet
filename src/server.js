import http from 'node:http'; import os from 'node:os'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'
import { getKv, setKv, bump } from './db.js'
import * as I from './items.js'; import { savePhoto } from './images.js'; import { fetchLink, safeGet } from './fetchlink.js'
import { ask, tagItem, AiUnavailable } from './ai.js'; import * as P from './providers.js'; import { connection, connections, stylist, drawer, forgetKeys } from './connect.js'; import { openStore } from './profiles.js'; import { tryOn, clearTries } from './tryon.js'; import { localDate, learnOccasion, KINDS, addDays } from './calendar.js'
import { findPlace, forecast } from './weather.js'; import { readSecret, writeSecret, dropSecret } from './keychain.js'
import * as T from './today.js'; import * as L from './learn.js'; import { chat, history } from './stylist.js'
import { vapid, subscribe, notify } from './push.js'; import { runDue, backup, purge, purgeProfile } from './schedule.js'

const ROOT = fileURLToPath(new URL('..', import.meta.url)), WEB = path.join(ROOT, 'web')
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' }
const CSP = "default-src 'self'; img-src 'self' blob: data:; style-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
/** The same tools, tied to one person's calendar and the AI they connected. */
export const scoped = (deps, p) => { const { id, db } = p; return Object.assign(Object.create(deps), { ask: async r => deps.ask(r, await connection(p, stylist(db), deps)), tag: async f => deps.tag(f, await connection(p, stylist(db), deps)), makeImage: async r => deps.makeImage(r, await connection(p, drawer(db), deps)), calendarLinks: () => deps.calendarLinks(id), saveCalendarLinks: v => deps.saveCalendarLinks(v, id) }) }
export const liveDeps = (tag = '') => { const calendarKey = id => (id === 1 ? 'closet-calendar' : 'closet-calendar-' + id) + tag, aiKey = (id, w) => `closet-ai-${id}-${w}${tag}`; return { ask, tag: tagItem, makeImage: (r, c) => P.draw(c, r), claudeReady: P.claudeReady, codexReady: P.codexReady, codexLogin: P.codexLogin, codexLogout: P.codexLogout, macCodexHome: P.macCodexHome, checkKey: P.checkKey, stopAll: P.stopAll, openLane: P.openLane,
  readKey: (id, w) => readSecret(aiKey(id, w)), saveKey: (id, w, v) => writeSecret(aiKey(id, w), v), dropKey: (id, w) => dropSecret(aiKey(id, w)), dropCalendar: id => dropSecret(calendarKey(id)), forecast, findPlace, fetchLink, now: Date.now,
  calendarLinks: async (id = 1) => await readSecret(calendarKey(id)) || [], saveCalendarLinks: (v, id = 1) => writeSecret(calendarKey(id), v),
  fetchCalendar: async u => { const r = await safeGet(u, { max: 20e6 }), t = r.body.toString('utf8'); if (!/^\s*BEGIN:VCALENDAR/.test(t)) throw new I.Invalid('That link is not a calendar. Use the "Secret address in iCal format" link.'); return t } } }

const read = (req, max) => new Promise((res, rej) => { const c = []; let n = 0, over = false; req.on('data', d => { n += d.length; if (n > max) { if (!over) { over = true; c.length = 0; rej(Object.assign(new I.Invalid('That file is too large. The limit is 25 MB.'), { code: 413 })) } } else c.push(d) }); req.on('end', () => res(Buffer.concat(c))); req.on('error', rej) })
const json = async req => { const b = await read(req, 1e5); if (!b.length) return {}; let v; try { v = JSON.parse(b) } catch {} if (!v || typeof v !== 'object' || Array.isArray(v)) throw new I.Invalid('That request was not valid.'); return v }
function profileApi({ id: pid, db, dir, store, base, deps, notifyFn, publicKey, backups }) {
  const images = path.join(dir, 'images'), wipe = async (...names) => { for (const n of names) if (n) for (const f of [n, n.replace(/\.(\w+)$/, '.t.$1')]) await fs.promises.rm(path.join(images, path.basename(f)), { force: true }) }, today = () => localDate(new Date(deps.now()))
  const dropPerson = async o => { const old = await clearTries(db, images); if (o) { await wipe(o.photo, o.cutout); for (const n of [o.photo, o.cutout]) if (n) old.push(n, n.replace(/\.(\w+)$/, '.t.$1')) } await purge(backups, pid, old) }
  const id = s => { const n = Number(s); if (!Number.isInteger(n) || n < 1) throw new I.Invalid('That item does not exist.'); return n }
  const idList = v => { if (!Array.isArray(v) || !v.length || v.length > 12) throw new I.Invalid('Choose some clothes first.'); return v.map(id) }
  const item = r => { if (!r) throw Object.assign(new I.Invalid('That item is no longer in your closet.'), { code: 404 }); return r }
  const dateOf = s => { if (s === undefined) return today(); if (!/^\d{4}-\d\d-\d\d$/.test(s) || s > today() || s < addDays(today(), -30)) throw new I.Invalid('That date is not valid.'); return s }
  const view = async (day, date) => {
    const y = addDays(date, -1), yd = T.getDay(db, y), items = I.listItems(db), w = I.getWear(db, date), pick = ids => (ids || []).map(i => items.find(x => x.id === i)).filter(Boolean)
    return { ...day, alternatives: undefined, shown: undefined, tried: undefined, date, look: w ? { reason: day?.look?.reason || '', itemIds: w.itemIds, items: pick(w.itemIds) } : day?.look && { ...day.look, items: pick(day.look.itemIds) }, worn: !!w, wornAt: w?.at || 0, closet: undefined,
      yesterday: yd?.look && !yd.answered && I.getWear(db, y)?.source !== 'confirmed' ? { date: y, items: pick(yd.look.itemIds) } : null, washCount: items.filter(i => i.status === 'wash').length, closetCount: items.filter(i => i.status !== 'gone').length }
  }
  const reading = new Set() // each photo is read, and paid for, once
  const tagLater = i => (async () => {
    if (reading.has(i.id)) return; reading.add(i.id)
    try { const t = await deps.tag(path.join(images, i.photo)), cur = I.getItem(db, i.id); if (!cur || cur.tagged) return; const pre = i.preset || {}; I.updateItem(db, i.id, { ...t, ...pre, tagged: true, washLimit: undefined }, { internal: true }); setKv(db, 'tagfail:' + i.id, null) }
    catch (e) { setKv(db, 'tagfail:' + i.id, e.reason || 'I could not read this photo.') }
    finally { reading.delete(i.id) }
  })().catch(e => console.error('tag', e.message)) // the profile may have been deleted meanwhile
  // Photos added before an AI was connected are read once there is one.
  let pass = false; const readWaiting = async () => { if (pass) return; pass = true; try { for (const { id: n } of I.listItems(db).filter(i => i.photo && !i.tagged)) { const i = I.getItem(db, n); if (!i || i.tagged) continue; setKv(db, 'tagfail:' + i.id, null); await tagLater(i) } } finally { pass = false } }, conn = connections({ id: pid, db, dir }, base, () => { bump(db); readWaiting().catch(e => console.error('tag', e.message)) })
  const shape = i => ({ ...i, tagFail: i.tagged ? null : getKv(db, 'tagfail:' + i.id) })
  const addPhoto = async (buf, preset = {}) => {
    const p = await savePhoto(buf, images), i = I.createItem(db, { ...preset, name: preset.name || 'New item', photo: p.photo, cutout: p.cutout }, { internal: true })
    tagLater({ ...i, preset: preset.name ? { name: preset.name } : {} }); return { ...shape(i), cutoutFailed: !p.ok }
  }
  const setup = async () => ({ sizes: getKv(db, 'sizes', {}), shops: getKv(db, 'shops', ''), budgets: getKv(db, 'budgets', { shirts: 25 }), place: getKv(db, 'place')?.name || '', alertTime: getKv(db, 'alertTime', '07:30'), alertOn: getKv(db, 'alertOn', true), calendars: (await deps.calendarLinks()).length, alerts: getKv(db, 'subs', []).length, done: getKv(db, 'setupDone', false), profile: store.card(pid), backupMissed: (store.meta().backup?.missed || []).map(i => i === 0 ? 'everyone' : store.list().find(p => p.id === i)?.name || 'a profile').join(', '), kinds: Object.entries(KINDS).map(([k, v]) => ({ kind: k, label: k === 'ignore' ? 'Ignore it' : v.label })) })
  const routes = {
    'GET today': async () => { const d = today(); return view(await T.buildToday(db, d, deps), d) },
    'POST today/refresh': async () => { const d = today(); if (I.getWear(db, d)) throw new I.Invalid('Undo "Wear this" first, then change the outfit.'); const x = T.getDay(db, d); if (x) T.saveDay(db, d, { ...x, chosen: false }); return view(await T.buildToday(db, d, deps, { refresh: true }), d) },
    'POST today/swap': async b => view(await T.swap(db, today(), id(b.itemId), deps), today()),
    'POST today/another': async () => view(await T.another(db, today(), deps), today()),
    'POST today/use': async b => view(T.useLook(db, today(), idList(b.itemIds), b.reason, b.filming === true), today()),
    'POST today/wear': async b => { const d = dateOf(b.date), had = I.getWear(db, d); if (b.queued && had?.source === 'confirmed' && had.at !== b.wornAt) return view(T.getDay(db, today()), today()) /* this phone had not seen the newer choice */
      T.wear(db, d, b.itemIds ? idList(b.itemIds) : undefined); const x = T.getDay(db, d); if (x) T.saveDay(db, d, { ...x, answered: true }); return view(T.getDay(db, today()), today()) },
    'POST today/undo': async () => { const d = today(); T.undoDay(db, d); return view(await T.buildToday(db, d, deps), d) },
    'POST today/answer': async b => { if (!['yes', 'no', 'other'].includes(b.answer)) throw new I.Invalid('Choose yes, no or something else.'); T.answerDay(db, dateOf(b.date), b.answer, b.answer === 'other' ? idList(b.itemIds) : undefined); return view(await T.buildToday(db, today(), deps), today()) },
    'POST today/filming': async b => { const d = today(); T.setFilming(db, d, !!b.on); return view(I.getWear(db, d) ? T.getDay(db, d) : await T.buildToday(db, d, deps, { refresh: true }), d) },
    'POST events/answer': async b => { if (!(b.kind in KINDS) || typeof b.title !== 'string' || !b.title.trim() || b.title.length > 300) throw new I.Invalid('Choose what kind of plan it is.'); setKv(db, 'occasions', learnOccasion(getKv(db, 'occasions', {}), b.title, b.kind)); bump(db); const d = today(); return view(I.getWear(db, d) ? T.getDay(db, d) : await T.buildToday(db, d, deps, { refresh: true }), d) },
    'GET items': async () => ({ items: I.listItems(db).map(shape) }),
    'POST items': async b => shape(I.createItem(db, { ...b, name: b.name, tagged: true }, { internal: false })),
    'POST items/link': async b => { if (typeof b.link !== 'string' || b.link.length > 4000) throw new I.Invalid('Paste a link first.'); const r = await deps.fetchLink(b.link.trim()); return addPhoto(r.buffer, r.details) },
    'POST laundry': async () => ({ cleaned: I.laundryDone(db) }),
    'GET chat': async () => { const items = new Map(I.listItems(db).map(i => [i.id, i])); return { messages: history(db).map(m => ({ ...m, looks: m.looks.map(l => ({ ...l, items: l.itemIds.map(i => items.get(i)).filter(Boolean) })) })) } },
    'POST chat': async b => { const r = await chat(db, b.text, today(), deps); return { ...r, looks: r.looks.map(l => ({ ...l, items: l.itemIds.map(i => I.getItem(db, i)) })) } },
    'POST chat/clear': async () => { db.exec('DELETE FROM messages'); return {} },
    'POST feedback': async b => { if (!['like', 'dislike'].includes(b.kind)) throw new I.Invalid('Unknown feedback.'); L.recordSignal(db, { kind: b.kind, itemIds: idList(b.itemIds), reason: b.reason }); return {} },
    'GET facts': async () => { const t = L.taste(db), top = Object.entries(t.colours).filter(([, v]) => Math.abs(v) >= 0.3).sort((a, b) => b[1] - a[1]); return { facts: L.facts(db), likes: top.filter(x => x[1] > 0).slice(0, 5).map(x => x[0]), dislikes: top.filter(x => x[1] < 0).slice(-5).map(x => x[0]), signals: db.prepare('SELECT count(*) n FROM signals').get().n } },
    'POST facts': async b => L.addFact(db, b.text), 'POST facts/reset': async () => { db.exec('DELETE FROM signals'); return {} },
    'GET setup': setup,
    'POST setup': async b => {
      if (b.sizes) setKv(db, 'sizes', Object.fromEntries(['shirt', 'tshirt', 'trousers', 'dress', 'shoes', 'jacket', 'notes'].map(k => [k, String(b.sizes[k] ?? getKv(db, 'sizes', {})[k] ?? '').slice(0, 200)])))
      if (b.shops !== undefined) setKv(db, 'shops', String(b.shops).slice(0, 300))
      if (b.budgets) setKv(db, 'budgets', Object.fromEntries(Object.entries(b.budgets).slice(0, 8).map(([k, v]) => [String(k).slice(0, 20), Math.max(0, Number(v) || 0)])))
      if (b.alertTime !== undefined) { if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(b.alertTime)) throw new I.Invalid('Enter a valid time.'); setKv(db, 'alertTime', b.alertTime) }
      if (b.alertOn !== undefined) setKv(db, 'alertOn', !!b.alertOn)
      if (b.place !== undefined && b.place !== (getKv(db, 'place')?.name || '')) { if (!String(b.place).trim()) setKv(db, 'place', null); else { let p; try { p = await deps.findPlace(String(b.place).slice(0, 80)) } catch { throw new I.Invalid('I could not look up that area just now. Try again shortly.') } if (!p) throw new I.Invalid('I could not find that area. Try the nearest town.'); setKv(db, 'place', p) } bump(db) }
      if (b.done) setKv(db, 'setupDone', true)
      return setup()
    },
    'POST setup/calendar': async b => { const u = String(b.link || '').trim().replace(/^webcal:/, 'https:'), cur = await deps.calendarLinks(); if (!u.startsWith('https://') || u.length > 2000) throw new I.Invalid('Paste the full calendar link, starting with https.'); if (cur.length >= 6) throw new I.Invalid('You can add up to six calendars.'); await deps.fetchCalendar(u); await deps.saveCalendarLinks([...new Set([...cur, u])]); bump(db); return setup() },
    'POST setup/calendar/clear': async () => { await deps.saveCalendarLinks([]); db.exec("DELETE FROM kv WHERE key LIKE 'calendar%'"); bump(db); return setup() },
    ...conn.routes,
    'POST tryon': async b => tryOn(db, images, idList(b.itemIds), deps),
    'DELETE person': async () => { const o = getKv(db, 'person'); setKv(db, 'person', null); await dropPerson(o); return store.card(pid) },
    'GET push/key': async () => ({ key: await publicKey() }),
    'POST push/subscribe': async b => { if (!subscribe(db, b)) throw new I.Invalid('This device could not be registered for alerts.'); return {} },
    'POST push/test': async () => { const r = await notifyFn(db, { title: 'Closet', body: 'Alerts are working on this device.' }); if (!r.sent) throw new I.Invalid('No device received it. Turn alerts on from the iPhone app first.'); return r },
  }
  async function api(req, p, query, ctx) {
    const m = p.match(/^items\/(\d+)(?:\/(photo|retag|original))?$/), f = p.match(/^facts\/(\d+)$/)
    if (p === 'items/photo' && req.method === 'POST') return addPhoto(await read(req, 25e6))
    if (p === 'person' && req.method === 'POST') {
      if (query.get('adult') !== 'yes') throw new I.Invalid('Confirm that the photo is of you, or of an adult who has agreed.')
      const n = await savePhoto(await read(req, 25e6), images), o = getKv(db, 'person'); setKv(db, 'person', { photo: n.photo, cutout: n.cutout }); await dropPerson(o); return store.card(pid)
    }
    if (m && !m[2] && req.method === 'GET') return shape(item(I.getItem(db, id(m[1]))))
    if (m && !m[2] && req.method === 'PATCH') return shape(item(I.updateItem(db, id(m[1]), { ...await json(req), tagged: true }, { internal: false }) && I.updateItem(db, id(m[1]), { tagged: true }, { internal: true })))
    if (m && !m[2] && req.method === 'DELETE') { const i = item(I.getItem(db, id(m[1]))); db.prepare('DELETE FROM items WHERE id=?').run(i.id); await wipe(i.photo, i.cutout); return {} }
    if (m?.[2] === 'photo' && req.method === 'POST') { const i = item(I.getItem(db, id(m[1]))), n = await savePhoto(await read(req, 25e6), images); await wipe(i.photo, i.cutout); return { ...shape(I.updateItem(db, i.id, { photo: n.photo, cutout: n.cutout }, { internal: true })), cutoutFailed: !n.ok } }
    if (m?.[2] === 'original' && req.method === 'POST') return shape(item(I.updateItem(db, id(m[1]), { cutout: null }, { internal: true })))
    if (m?.[2] === 'retag' && req.method === 'POST') { const i = item(I.getItem(db, id(m[1]))); if (!i.photo) throw new I.Invalid('Add a photo first.'); setKv(db, 'tagfail:' + i.id, null); I.updateItem(db, i.id, { tagged: false }, { internal: true }); await tagLater(i); return shape(I.getItem(db, i.id)) }
    if (f && req.method === 'DELETE') { L.deleteFact(db, Number(f[1])); return {} }
    const r = routes[`${req.method} ${p}`]; if (!r) throw Object.assign(new I.Invalid('Not found.'), { code: 404 })
    return r(req.method === 'GET' ? {} : await json(req), ctx)
  }
  return { api, images, stop: conn.stop }
}
/** This computer's own addresses, for opening Closet by IP on the home network. Looked up each time, because a router can change them. */
export const lanHosts = port => [...Object.values(os.networkInterfaces()).flat().filter(a => a.family === 'IPv4' && !a.internal).map(a => a.address), os.hostname().toLowerCase(), os.hostname().toLowerCase() + '.local'].map(h => `${h}:${port}`)
export function createApp({ store, deps, hosts, notifyFn = notify, publicKey = async () => (await vapid()).publicKey, backups = [] }) {
  const apis = new Map(), leaving = new Set(), busy = new Map(), here = id => { if (leaving.has(id)) throw Object.assign(new I.Invalid('That profile is not on this computer.'), { code: 410 }) }
  const guarded = id => Object.assign(Object.create(deps), { saveKey: async (...a) => { here(id); return deps.saveKey(...a) }, saveCalendarLinks: async (...a) => { here(id); return deps.saveCalendarLinks(...a) } })
  const person = id => { here(Number(id)); const p = store.open(Number(id)); if (!p) throw Object.assign(new I.Invalid('That profile is not on this computer.'), { code: 410 }); if (!apis.has(p.id)) apis.set(p.id, profileApi({ ...p, store, base: guarded(p.id), deps: scoped(guarded(p.id), p), notifyFn, publicKey, backups })); return apis.get(p.id) }
  async function remove(id, name) {
    const a = person(id), p = store.list().find(x => x.id === id); if (String(name || '').trim().toLowerCase() !== p.name.toLowerCase()) throw new I.Invalid(`Type ${p.name} to delete this profile.`)
    leaving.add(id)
    try { a.stop(); await deps.stopAll(id); await Promise.race([Promise.allSettled(busy.get(id) || []), new Promise(r => setTimeout(r, 30000).unref())]); await deps.stopAll(id); await deps.dropCalendar(id); await forgetKeys(id, deps); store.remove(id); apis.delete(id) }
    catch (e) { if (store.list().some(p => p.id === id)) { leaving.delete(id); deps.openLane(id) } throw e } // nothing is half gone: it can be tried again
    return purgeProfile(backups, id)
  }
  async function api(req, url, local) {
    const p = url.pathname.slice(5), m = p.match(/^p\/(\d{1,6})\/(.+)$/), e = p.match(/^profiles\/(\d{1,6})$/)
    if (m) { const id = Number(m[1]), work = person(id).api(req, m[2], url.searchParams, { local }), set = busy.get(id) || busy.set(id, new Set()).get(id); set.add(work); try { return await work } finally { set.delete(work) } }
    if (p === 'ping' && req.method === 'GET') return { ok: true }
    if (p === 'profiles' && req.method === 'GET') return { profiles: store.cards(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone }
    if (p === 'profiles' && req.method === 'POST') return store.create(await json(req))
    if (e && req.method === 'PATCH') { person(e[1]); return store.update(Number(e[1]), await json(req)) }
    if (e && req.method === 'DELETE') return remove(Number(e[1]), (await json(req)).name)
    throw Object.assign(new I.Invalid('Not found.'), { code: 404 })
  }
  function file(res, base, name, cache) {
    const p = path.resolve(base, '.' + path.sep + name); if (!p.startsWith(path.resolve(base) + path.sep) || !fs.existsSync(p) || !fs.statSync(p).isFile()) { res.writeHead(404); return res.end('Not found') }
    res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream', 'cache-control': cache }); fs.createReadStream(p).pipe(res)
  }
  return http.createServer(async (req, res) => {
    for (const [k, v] of Object.entries({ 'content-security-policy': CSP, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY', 'cross-origin-resource-policy': 'same-origin' })) res.setHeader(k, v)
    const send = (c, b) => { if (!res.headersSent) { res.writeHead(c, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(b)) } }
    try {
      const host = (req.headers.host || '').toLowerCase(); if (!hosts().includes(host)) return send(403, { error: 'This address is not allowed.' })
      if (req.headers['tailscale-funnel-request']) return send(403, { error: 'This address is not allowed.' })
      const url = new URL(req.url, 'http://x')
      if (url.pathname.startsWith('/api/')) {
        if (req.method !== 'GET') { const o = req.headers.origin; if (req.headers['x-closet'] !== '1' || (o && !hosts().includes(o.replace(/^https?:\/\//, '')))) return send(403, { error: 'This request did not come from the closet app.' }) }
        return send(200, await api(req, url, /^(::1|(::ffff:)?127\..*)$/.test(req.socket.remoteAddress || '') && /^(localhost|127\.0\.0\.1):/.test(host) && !req.headers['x-forwarded-for'] && !req.headers['tailscale-user-login']))
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, { error: 'Not allowed.' })
      const p = decodeURIComponent(url.pathname)
      const pic = p.match(/^\/images\/(\d{1,6})\/(.+)$/); if (pic) return file(res, person(pic[1]).images, pic[2], 'private, max-age=31536000, immutable')
      return file(res, WEB, p === '/' ? 'index.html' : p.slice(1), 'no-cache')
    } catch (e) {
      if (e instanceof URIError) return send(400, { error: 'That address is not valid.' })
      if (e instanceof I.Invalid) return send(e.code || 400, { error: e.message })
      if (e instanceof AiUnavailable) return send(503, { error: e.reason })
      if (/database is not open/.test(e.message)) return send(410, { error: 'That profile is not on this computer.' })
      console.error(new Date().toISOString(), req.method, req.url.split('?')[0], e.stack?.split('\n').slice(0, 4).join(' | ')); send(500, { error: 'Something went wrong on the computer. Try again.' })
    }
  })
}
export async function tick(db, dataDir, deps, { send = notify, who = {} } = {}) {
  const now = new Date(deps.now()), d = localDate(now), st = getKv(db, 'jobs', {}), mark = k => setKv(db, 'jobs', { ...getKv(db, 'jobs', {}), [k]: d })
  for (const j of runDue(now, { ...st, alertTime: getKv(db, 'alertTime', '07:30'), alertOn: getKv(db, 'alertOn', true) })) {
    if (j === 'prepare') {
      const tried = getKv(db, 'preparedTry') === d
      const x = await T.buildToday(db, d, deps, { refresh: !tried }); setKv(db, 'preparedTry', d)
      if (!x.degraded || I.getWear(db, d) || now.getHours() >= 11) mark('prepared')
    }
    if (j === 'alert') {
      if (I.getWear(db, d)) { mark('alerted'); continue }
      let x = T.getDay(db, d); if (x?.degraded && deps.now() - x.builtAt > 25000) x = await T.buildToday(db, d, deps, { refresh: true })
      const items = I.listItems(db), w = x?.weather; if (!x?.look) continue
      const r = await send(db, { profile: who.id, title: who.name ? `${who.name}, your outfit is ready` : "Today's outfit is ready", body: w ? `${w.tempMax}° and ${w.rain ? 'wet' : 'dry'}.` : 'Open it to see.', day: { date: d, look: { ...x.look, items: x.look.itemIds.map(i => items.find(z => z.id === i)).filter(Boolean)
        .map(({ id, name, type, cutout, photo }) => ({ id, name, type, cutout, photo })) } } })
      if (r?.sent || !r?.failed) mark('alerted') // failed everywhere: try again until 11:00
    }
  }
}
/** One backup a day for everyone. After a failure it waits an hour. */
export async function backupTick(store, dataDir, backupDir, now, card) {
  const d = localDate(new Date(now)), b = store.meta().backup || {}; if (!runDue(new Date(now), { prepared: d, alerted: d, backedUp: b.day }).includes('backup') || now - (b.tried || 0) < 36e5) return
  store.setMeta({ backup: { ...b, tried: now } }); const missed = []; try { await backup(dataDir, backupDir, new Date(now), card, missed) } catch (e) { store.setMeta({ backup: { ...b, tried: now, missed: [0] } }); throw e }
  store.setMeta({ backup: { day: d, missed } })
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.umask(0o077)
  const dataDir = process.env.CLOSET_DATA || path.join(ROOT, 'data'), port = Number(process.env.PORT || 8841)
  const store = openStore(dataDir, process.env.CLOSET_DATA ? {} : { legacyTag: '' }), deps = liveDeps(store.meta().tag), line = f => { try { return fs.readFileSync(path.join(ROOT, 'deploy', f), 'utf8').trim() } catch { return '' } }, second = line('backup-copy.txt') // optional: a drive for a second copy
  const lan = process.env.CLOSET_LAN === '1', hosts = () => { const h = line('host.txt'); return [...(lan ? lanHosts(port) : []), `127.0.0.1:${port}`, `localhost:${port}`, ...(h ? [h] : [])] }
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { P.killEverything(); process.exit(0) })
  createApp({ store, deps, hosts, backups: [path.join(ROOT, 'backups'), ...(second ? [path.join(second, 'closet-backup')] : [])] }).listen(port, lan ? '0.0.0.0' : '127.0.0.1', () => console.log('Closet on http://127.0.0.1:' + port + (lan ? ', and open to this network' : '')))
  if (!process.env.CLOSET_NO_JOBS) { let busy = false; const run = async () => { if (busy) return; busy = true; try { const all = store.list(); for (const { id, name } of all) try { const p = store.open(id); await tick(p.db, p.dir, scoped(deps, p), { who: { id, name: all.length > 1 ? name : '' } }) } catch (e) { console.error(new Date().toISOString(), 'job', id, e.message) } if (store.meta().last) await backupTick(store, dataDir, path.join(ROOT, 'backups'), Date.now(), second || null).catch(e => console.error(new Date().toISOString(), 'backup', e.message)) } finally { busy = false } }; run(); setInterval(run, 30000) }
}
