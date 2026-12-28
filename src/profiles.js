// One closet per person: its own database and photos. Profile 1 lives in the data folder itself, the rest in data/profiles/<id>.
import fs from 'node:fs'; import path from 'node:path'; import { randomBytes } from 'node:crypto'
import { openDb, getKv, setKv, bump } from './db.js'; import { Invalid, listItems } from './items.js'
export const WEARS = ['men', 'women', 'mix'], STYLES = ['Smart casual', 'Streetwear', 'Classic', 'Minimal', 'Sporty', 'Bohemian', 'Glamorous', 'Traditional']
const nameOf = v => { const s = typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : ''; if (!s || s.length > 40) throw new Invalid('Enter a name of up to 40 letters.'); return s }
const styleOf = b => { if (!WEARS.includes(b.wear)) throw new Invalid('Choose what you wear.'); if (!Array.isArray(b.styles) || b.styles.some(s => !STYLES.includes(s))) throw new Invalid('Choose styles from the list.'); return { wear: b.wear, styles: [...new Set(b.styles)] } }
/** How the AI is told about this person. No name is ever included. */
export function persona(db) { const s = getKv(db, 'style', { wear: 'men', styles: ['Smart casual', 'Streetwear'] }); return `This person wears ${{ men: 'menswear', women: 'womenswear', mix: 'both menswear and womenswear' }[s.wear]}. Their style is ${s.styles.join(', ').toLowerCase() || 'not stated, so keep it simple'}.` }
export function openStore(dataDir, { legacyTag = '-' + randomBytes(4).toString('hex') } = {}) {
  const file = path.join(dataDir, 'profiles.json'), open = new Map(); fs.mkdirSync(dataDir, { recursive: true })
  // { profiles, last: highest number ever used, tag: marks this closet's Keychain entries, backup: how the last one went }
  const meta = () => { const v = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { profiles: [], last: 0, tag: '-' + randomBytes(4).toString('hex') }; return Array.isArray(v) ? { profiles: v, last: Math.max(0, ...v.map(p => p.id)), tag: legacyTag } : v }
  const list = () => meta().profiles, save = v => { fs.writeFileSync(file + '.part', JSON.stringify(v), { mode: 0o600 }); fs.renameSync(file + '.part', file) }, write = l => save({ ...meta(), profiles: l }), setMeta = o => save({ ...meta(), ...o })
  if (!fs.existsSync(file) || Array.isArray(JSON.parse(fs.readFileSync(file, 'utf8')))) save(meta())
  const load = (id, fresh) => { if (!open.has(id)) { const dir = id === 1 ? dataDir : path.join(dataDir, 'profiles', String(id)); fs.mkdirSync(path.join(dir, 'images'), { recursive: true, mode: 0o700 }); const db = openDb(path.join(dir, 'closet.db')); if (!fresh && getKv(db, 'links') === null) { const a = getKv(db, 'ai') === 'claude' ? 'claude' : 'chatgpt'; setKv(db, 'links', { chatgpt: { how: 'mac' }, ...(a === 'claude' ? { claude: {} } : {}) }); setKv(db, 'ai', a) } /* made before people connected their own */ open.set(id, { id, dir, db }) } return open.get(id) }
  const get = id => list().some(p => p.id === id) ? load(id) : null
  const free = (name, id) => { if (list().some(p => p.id !== id && p.name.toLowerCase() === name.toLowerCase())) throw new Invalid(`There is already a profile called ${name}.`); return name }
  const card = p => { const { db } = load(p.id), s = getKv(db, 'style', { wear: 'men', styles: [] }), me = getKv(db, 'person'); return { id: p.id, name: p.name, ...s, place: getKv(db, 'place')?.name || '', count: listItems(db).filter(i => i.status !== 'gone').length, photo: me && (me.cutout || me.photo) } }
  return { list, meta, setMeta, open: get, cards: () => list().map(card), card: id => card(list().find(p => p.id === id)),
    create(b) {
      const all = list(), name = free(nameOf(b.name)), style = styleOf(b); if (all.length >= 12) throw new Invalid('This closet holds up to 12 profiles.')
      const id = Math.max(meta().last, ...all.map(p => p.id)) + 1 /* never reused, so old copies cannot reach a new person */, { db } = load(id, true); setKv(db, 'links', {}); setKv(db, 'ai', null); setKv(db, 'style', style); if (id > 1) setKv(db, 'budgets', {})
      setMeta({ profiles: [...all, { id, name, createdAt: Date.now() }], last: id }); return card({ id, name })
    },
    update(id, b) { const all = list(), p = all.find(x => x.id === id), name = free(nameOf(b.name), id), style = styleOf(b); p.name = name; const { db } = load(id); setKv(db, 'style', style); bump(db); write(all); return card(p) },
    /** Off the list first, so nothing can open it while its files go. */
    remove(id) { const p = get(id); write(list().filter(x => x.id !== id)); open.delete(id); try { p.db.close() } catch {} for (const f of id === 1 ? ['closet.db', 'closet.db-wal', 'closet.db-shm', 'images', 'codex'].map(f => path.join(dataDir, f)) : [p.dir]) fs.rmSync(f, { recursive: true, force: true }) } }
}
