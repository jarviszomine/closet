export function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(props || {})) { if (v == null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'class') e.className = v; else if (k in e && typeof v !== 'string') e[k] = v; else e.setAttribute(k, v === true ? '' : v) }
  e.append(...kids.flat(9).filter(x => x != null && x !== false)); return e
}
export const show = (root, ...kids) => root.replaceChildren(...kids.flat(9).filter(x => x != null && x !== false))
// Which person this window is dressing. It is chosen again each time the app is opened.
let pid = Number(sessionStorage.getItem('closet-profile')) || 0
export const me = () => pid
export function choose(id, name = '') { pid = id; sessionStorage.setItem('closet-profile', id || ''); sessionStorage.setItem('closet-name', name) }
export const myName = () => sessionStorage.getItem('closet-name') || ''
/** A path starting with / is shared by everyone; any other belongs to the chosen person. */
const urlOf = (path, who) => path.startsWith('/') ? '/api' + path : `/api/p/${who}/${path}`
export class Offline extends Error { constructor() { super('Your computer cannot be reached. Turn on Tailscale and check the computer is awake.') } }
export async function api(path, body, method, who = pid) {
  const signal = AbortSignal.timeout(path === 'today/wear' ? 8000 : 200000)
  const raw = body instanceof Blob; let r
  try { r = await fetch(urlOf(path, who), body === undefined && !method ? { signal } : { signal, method: method || 'POST', headers: { 'x-closet': '1' }, body: raw ? body : JSON.stringify(body || {}) }) } catch { throw new Offline() }
  const j = await r.json().catch(() => ({})); if (!r.ok) { if (r.status >= 502 && !j.error) throw new Offline(); throw Object.assign(new Error(j.error || 'Something went wrong. Try again.'), { status: r.status }) }
  if (method !== 'DELETE' && body !== undefined && j.date && 'worn' in j && j.look && 'caches' in window) try { await (await caches.open('data-2')).put(urlOf('today', who), new Response(JSON.stringify(j), { headers: { 'content-type': 'application/json', 'x-saved': '1' } })) } catch {}
  if (r.headers.get('x-saved')) j.saved = true; return j
}
let t; export function toast(m) { const e = document.getElementById('toast'); e.textContent = m; e.classList.add('on'); clearTimeout(t); t = setTimeout(() => e.classList.remove('on'), Math.max(3500, m.length * 60)) }
/** Runs an action from a button: blocks double taps and shows any error. */
export const act = fn => async ev => { ev?.preventDefault?.(); const b = ev?.submitter || ev?.currentTarget; if (b?.disabled) return; const old = b?.textContent; if (b && 'disabled' in b) b.disabled = true; if (b?.dataset.busy) b.textContent = b.dataset.busy; try { await fn(ev) } catch (e) { toast(e.message) } finally { if (b && 'disabled' in b) b.disabled = false; if (b?.dataset.busy && b.textContent === b.dataset.busy) b.textContent = old } }
/** Removes a deleted person's saved outfit, photos and waiting taps from this device. */
export async function forget(id) { localStorage.removeItem('closet-wears-' + id); if ('caches' in window) try { const c = await caches.open('data-2'); for (const r of await c.keys()) if (new RegExp(`^/(images|api/p)/${id}/`).test(new URL(r.url).pathname)) await c.delete(r) } catch {} }
/** Automatic, light or dark, for this device only. */
export const appearance = () => { const box = h('div', { class: 'chips' }, [['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(closetTheme.get() === v), onclick: e => { closetTheme.set(v); for (const b of box.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)) } }, l))); return box }
export const pound = () => localStorage.getItem('closet-tz') === 'Europe/London' ? '£' : ''
export const small = (n, who = pid) => `/images/${who}/` + n.replace(/\.(\w+)$/, '.t.$1')
export function pic(i, { big = false } = {}) { const n = i.cutout || i.photo; return n ? h('img', { class: 'pic' + (i.cutout ? '' : ' raw'), src: big ? `/images/${pid}/${n}` : small(n), alt: i.name, decoding: 'async' }) : h('span', { class: 'pic none' }, i.name) }
export const minis = items => h('div', { class: 'minis' }, items.map(i => h('a', { class: 'piece', href: '#item/' + i.id }, pic(i))))
export const TYPE = { top: 'Tops', layer: 'Layers', jacket: 'Jackets', trousers: 'Trousers and skirts', dress: 'Dresses', shoes: 'Shoes', accessory: 'Accessories' }
export const ONE = { top: 'Top', layer: 'Layer (hoodie, overshirt, jumper)', jacket: 'Jacket or coat', trousers: 'Trousers, shorts or skirt', dress: 'Dress, jumpsuit or saree', shoes: 'Shoes', accessory: 'Accessory' }
export const day = d => new Date(d + 'T12:00').toLocaleDateString('en-GB', { weekday: 'long' })
export const today = () => { const timeZone = localStorage.getItem('closet-tz') || undefined; try { return new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date()) } catch { return new Intl.DateTimeFormat('en-CA').format(new Date()) } } // the computer's day, wherever the phone is
export const uploadFile = accept => (label, onfiles, multiple, look = 'solid') => h('span', { class: 'file ' + look }, label, h('input', { type: 'file', accept, multiple, 'aria-label': label, onchange: e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) onfiles(f) } }))
export const photoButton = uploadFile('image/*')
