// Keeps the app and the latest outfit on the phone, so Today opens without Tailscale.
const SHELL = 'shell-6', DATA = 'data-2', FILES = ['/', '/app.css', '/app.js', '/theme.js', '/lib.js', '/today.js', '/closet.js', '/stylist.js', '/you.js', '/profiles.js', '/camera.js', '/tryon.js', '/connect.js', '/pals.js', '/pal-him-wave.webp', '/pal-him-hand.webp', '/pal-him-think.webp', '/pal-him-jump.webp', '/pal-her-wave.webp', '/pal-her-hand.webp', '/pal-her-think.webp', '/pal-her-jump.webp', '/app.webmanifest', '/icon-192.png']
const small = (i, who) => { const n = i.cutout || i.photo; return n && `/images/${who}/` + n.replace(/\.(\w+)$/, '.t.$1') }
addEventListener('install', e => e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => skipWaiting())))
addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== SHELL && x !== DATA).map(x => caches.delete(x)))).then(() => clients.claim())))
const timed = (r, ms) => { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); return fetch(r, { signal: c.signal }).finally(() => clearTimeout(t)) }
const store = async (key, body) => (await caches.open(DATA)).put(key, new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json', 'x-saved': '1' } }))
async function keepPhotos(who) {
  try { const { items } = await (await fetch(`/api/p/${who}/items`)).json(), c = await caches.open(DATA), want = new Set(items.filter(i => i.status !== 'gone').map(i => small(i, who)).filter(Boolean)), mine = ((await (await c.match('/api/profiles'))?.json())?.profiles || []).filter(p => p.photo).map(p => small(p, p.id)), have = new Set((await c.keys()).map(r => new URL(r.url).pathname))
    for (const p of want) if (!have.has(p)) await c.add(p).catch(() => {}); for (const p of have) if (p.startsWith(`/images/${who}/`) && !want.has(p) && !mine.includes(p)) await c.delete(p) } catch {}
}
async function today(req, key, who) {
  try { if (!(await timed('/api/ping', 5000)).ok) throw 0; const r = await timed(req, 60000); if (r.status >= 502) throw 0; if (r.ok) { const d = await r.clone().json(); if (d.look) await store(key, d); keepPhotos(who) } return r } catch { return (await (await caches.open(DATA)).match(key)) || Response.error() }
}
async function profiles(req) { try { const r = await timed(req, 6000); if (r.status >= 502) throw 0; if (r.ok) { const d = await r.clone().json(), c = await caches.open(DATA); await store('/api/profiles', d); for (const r of await c.keys()) { const m = new URL(r.url).pathname.match(/^\/(?:images|api\/p)\/(\d+)\//); if (m && !d.profiles.some(p => p.id === Number(m[1]))) await c.delete(r) } /* someone deleted elsewhere */ for (const p of d.profiles) if (p.photo) { const u = small(p, p.id); if (!await c.match(u)) await c.add(u).catch(() => {}) } } return r } catch { return (await (await caches.open(DATA)).match('/api/profiles')) || Response.error() } }
addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return
  const t = u.pathname.match(/^\/api\/p\/(\d+)\/today$/); if (t) return e.respondWith(today(e.request, u.pathname, t[1]))
  if (u.pathname === '/api/profiles') return e.respondWith(profiles(e.request))
  if (u.pathname.startsWith('/api/')) return
  if (u.pathname.startsWith('/images/')) return e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)))
  e.respondWith(timed(e.request, 4000).then(async r => { if (r.ok) (await caches.open(SHELL)).put(u.pathname, r.clone()); else if (r.status >= 502) throw 0; return r }).catch(async () => (await caches.match(u.pathname)) || Response.error()))
})
addEventListener('push', e => { let m = {}; try { m = e.data.json() } catch {} e.waitUntil(Promise.all([m.day && m.profile && store(`/api/p/${m.profile}/today`, { ...m.day, notes: [], missing: [], unknown: [], closetCount: 1 }), registration.showNotification(m.title || "Today's outfit is ready", { body: m.body || '', icon: '/icon-192.png', tag: 'closet-day-' + (m.profile || 0), data: m.profile ? '/#p/' + m.profile : '/' })])) })
addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(clients.matchAll({ type: 'window' }).then(l => l[0] ? l[0].navigate(e.notification.data || '/').then(c => c?.focus()).catch(() => l[0].focus()) : clients.openWindow(e.notification.data || '/'))) })
