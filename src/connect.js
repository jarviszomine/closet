// Which AI each person has connected. Keys live in the Mac's Keychain and sign-ins in that profile's own folder; neither is ever sent to the browser or backed up.
import path from 'node:path'; import fs from 'node:fs/promises'
import { getKv, setKv } from './db.js'; import { Invalid } from './items.js'; import { NAMES, DRAWS, AiUnavailable } from './providers.js'
const KEYED = ['gemini', 'openrouter'], links = db => getKv(db, 'links', {})
export const stylist = db => { const a = getKv(db, 'ai'); return a && links(db)[a] ? a : null }
export const drawer = db => { const l = links(db), can = d => l[d] && (d === 'chatgpt' || l[d].image), a = stylist(db); return DRAWS.includes(a) && can(a) ? a : DRAWS.find(can) || null }
export async function connection({ id, db, dir }, provider, deps) {
  const l = provider && links(db)[provider]; if (!l) return null
  return { provider, lane: id, ...l, ...(provider === 'chatgpt' ? { home: l.how === 'mac' ? deps.macCodexHome() : path.join(dir, 'codex') } : {}), ...(KEYED.includes(provider) ? { key: await deps.readKey(id, provider) || '' } : {}) }
}
const PROBE = { instructions: 'This is a connection test.', messages: [{ role: 'user', text: 'Set ok to true.' }], schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'], additionalProperties: false } }
export function connections(p, deps, changed) {
  const { id, db, dir } = p, home = path.join(dir, 'codex'); let login
  const add = (who, l) => { setKv(db, 'links', { ...links(db), [who]: l }); if (!stylist(db)) setKv(db, 'ai', who); changed() }
  const known = b => { if (!Object.hasOwn(NAMES, b.provider ?? '')) throw new Invalid('That AI cannot be connected.'); return b.provider }, linked = b => { const w = known(b); if (!links(db)[w]) throw new Invalid(`${NAMES[w]} is not connected.`); return w }
  // The Mac's own accounts can be chosen only while sitting at the Mac, so nobody on the network can spend them.
  const atMac = c => { if (!c.local) throw new Invalid('To use the account signed in on the computer, open Closet on the computer itself.') }
  const view = async (_, c = {}) => { const [mac, claude] = c.local ? await Promise.all([deps.codexReady(deps.macCodexHome()), deps.claudeReady()]) : [false, false], l = links(db), d = drawer(db); return { ai: stylist(db), draws: d, drawsName: d && NAMES[d], links: Object.keys(l), how: l.chatgpt?.how, noPictures: KEYED.filter(k => l[k] && !l[k].image), local: !!c.local, mac, claude, login: login && { state: login.state === 'done' ? 'waiting' : login.state, url: login.url, code: login.code } } }
  return { stop: () => login?.stop(), routes: {
    'GET ai': view,
    'POST ai/key': async (b, c) => {
      const who = known(b), key = String(b.key || '').trim(); if (!KEYED.includes(who)) throw new Invalid('That AI does not use a key.'); if (!/^[\w.-]{20,300}$/.test(key)) throw new Invalid('That does not look like a key. Copy the whole key and paste it again.')
      const m = await deps.checkKey(who, key, id); if (!m.text) throw new Invalid(`That ${NAMES[who]} key cannot use a model I can work with.`); await deps.ask(PROBE, { provider: who, key, lane: id, ...m }); await deps.saveKey(id, who, key); add(who, m); return view(b, c)
    },
    'POST ai/chatgpt/start': async (b, c) => {
      login?.stop(); const l = login = deps.codexLogin({ home, lane: id })
      l.finished.then(async s => { if (s === 'done' && login === l) { if (await deps.codexReady(home)) { login = null; add('chatgpt', { how: 'own' }) } else l.state = 'failed' } }).catch(e => { l.state = 'failed'; console.error('ChatGPT sign-in:', e.message) })
      for (let n = 0; n < 60 && l.state === 'starting'; n++) await new Promise(r => setTimeout(r, 250)); if (!['waiting', 'done'].includes(l.state)) { l.stop(); throw new Invalid('ChatGPT sign-in could not start. Try again shortly.') } return view(b, c)
    },
    'POST ai/chatgpt/cancel': async (b, c) => { login?.stop(); login = null; return view(b, c) },
    'POST ai/chatgpt/mac': async (b, c) => { atMac(c); if (!await deps.codexReady(deps.macCodexHome())) throw new Invalid('This computer is not signed in to ChatGPT in Codex.'); login?.stop(); login = null; add('chatgpt', { how: 'mac' }); return view(b, c) },
    'POST ai/claude': async (b, c) => { atMac(c); if (!await deps.claudeReady()) throw new Invalid('Claude is not signed in on the computer yet.'); add('claude', {}); return view(b, c) },
    'POST ai/use': async (b, c) => { setKv(db, 'ai', linked(b)); changed(); return view(b, c) },
    'POST ai/test': async b => { const who = linked(b); await deps.ask(PROBE, await connection(p, who, deps)); return { ok: true } },
    'POST ai/remove': async (b, c) => { const who = linked(b), { [who]: old, ...rest } = links(db); if (KEYED.includes(who)) await deps.dropKey(id, who); if (old.how === 'own') { await deps.codexLogout(home); await fs.rm(home, { recursive: true, force: true }) } setKv(db, 'links', rest); if (getKv(db, 'ai') === who) setKv(db, 'ai', Object.keys(rest)[0] || null); return view(b, c) },
  } }
}
export const forgetKeys = async (id, deps) => { for (const k of KEYED) await deps.dropKey(id, k) }
export { AiUnavailable }
