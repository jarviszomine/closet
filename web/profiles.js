import { h, show, api, act, toast, choose, small, photoButton, forget, appearance } from './lib.js'; import { cameraButton } from './camera.js'; import { pals } from './pals.js'
const WEAR = [['men', 'Menswear'], ['women', 'Womenswear'], ['mix', 'Both']], STYLES = ['Smart casual', 'Streetwear', 'Classic', 'Minimal', 'Sporty', 'Bohemian', 'Glamorous', 'Traditional']
const enter = p => { choose(p.id, p.name); location.hash = 'today' }
/** Name, what they wear and their style. Used for a new profile and to edit one. */
export function details(p, label, save, ...more) {
  const name = h('input', { name: 'name', required: true, maxlength: '40', autocomplete: 'off', value: p.name || '' })
  const chips = (list, on, single) => h('div', { class: 'chips' }, list.map(([v, l]) => h('button', { type: 'button', class: 'chip', 'data-v': v, 'aria-pressed': String(on.includes(v)), onclick: e => { const b = e.currentTarget, was = b.getAttribute('aria-pressed') === 'true'; if (single) for (const x of b.parentNode.children) x.setAttribute('aria-pressed', 'false'); b.setAttribute('aria-pressed', String(single || !was)) } }, l)))
  const wear = chips(WEAR, [p.wear || ''], true), styles = chips(STYLES.map(s => [s, s]), p.styles || []), picked = c => [...c.querySelectorAll('[aria-pressed=true]')].map(b => b.dataset.v)
  return h('form', { onsubmit: act(async e => { if (!picked(wear)[0]) throw new Error('Choose what you wear.'); await save({ name: name.value, wear: picked(wear)[0], styles: picked(styles) }, new FormData(e.target)) }) }, h('label', {}, 'Name', name), h('fieldset', {}, h('legend', {}, 'What do you wear?'), wear), h('fieldset', {}, h('legend', {}, 'Your style, as many as you like'), styles), more, h('button', { class: 'solid' }, label))
}
/** The full-length photo used to show clothes on this person. */
export function personPhoto(p, done, maker) {
  const ok = h('input', { type: 'checkbox' }), ready = () => ok.checked || (toast('Tick the box first, so I know the photo can be used.'), false), send = async ([f]) => { try { toast('Saving your photo…'); await api('person?adult=yes', f); toast('Photo saved'); done() } catch (e) { toast(e.message) } }
  const file = photoButton('Choose a photo', send, false, 'link'); file.querySelector('input').addEventListener('click', e => { if (!ready()) e.preventDefault() })
  return h('div', { class: 'stack' }, p.photo ? h('img', { class: 'person', src: small(p.photo, p.id), alt: `${p.name}’s photo` }) : null, h('p', {}, p.photo ? 'Tap “See it on me” under an outfit to see yourself wearing it.' : 'Add one clear, full-length photo, facing the camera. Then “See it on me” shows any outfit on you.'), h('p', { class: 'soft' }, 'It stays on this computer. When you ask for a picture, your photo and those clothes are sent to ' + (maker || 'the AI you connect') + '.'),
    h('label', { class: 'check' }, ok, 'This is me, or an adult who has agreed'), h('div', { class: 'row' }, cameraButton(p.photo ? 'Take a new photo' : 'Take a photo', send, true, ready), file, p.photo && h('button', { class: 'link', type: 'button', onclick: act(async () => { if (confirm('Remove your photo and every picture made from it?')) { await api('person', undefined, 'DELETE'); done() } }) }, 'Remove')))
}
/** Asks for the name, so a slip of the thumb cannot delete someone. */
export function removeProfile(p) {
  const name = h('input', { autocomplete: 'off', autocapitalize: 'off', required: true }), d = h('dialog', { class: 'sheet', 'aria-label': 'Delete profile' }, h('form', { onsubmit: act(async () => {
    const r = await api('/profiles/' + p.id, { name: name.value }, 'DELETE'); await forget(p.id); choose(0); d.close(); location.hash = 'profiles'; toast(r.left ? `${p.name} is deleted, but a backup could not be cleaned. The reason is in data/closet.log on the computer.` : r.away ? `${p.name}’s profile is deleted. Connect your backup drive too: its copy goes at the next nightly backup.` : `${p.name}’s profile is deleted`)
  }) }, h('h2', {}, `Delete ${p.name}?`), h('p', {}, `${p.count === 1 ? 'The 1 piece' : `All ${p.count} pieces`} in this closet, the photos, chat, sizes, calendar link and AI connections will go, from the backups too. This cannot be undone.`), h('label', {}, `Type ${p.name} to confirm`, name), h('div', { class: 'row' }, h('button', { class: 'solid danger', 'data-busy': 'Deleting…' }, 'Delete profile'), h('button', { class: 'link', type: 'button', onclick: () => d.close() }, 'Keep it'))))
  const leave = () => d.close(); addEventListener('hashchange', leave, { once: true }); d.addEventListener('close', () => { removeEventListener('hashchange', leave); d.remove() }); document.body.append(d); d.showModal()
}
const look = () => h('fieldset', { class: 'look-pick' }, h('legend', {}, 'Appearance'), appearance())
export async function picker(root, live) {
  const { profiles, tz } = await api('/profiles'); if (!live()) return; if (tz) localStorage.setItem('closet-tz', tz)
  if (!profiles.length) return create(root, live)
  show(root, h('h1', {}, profiles.length > 1 ? 'Who’s getting dressed?' : `Hello, ${profiles[0].name}`), h('ul', { class: 'people' }, profiles.map(p => h('li', {}, h('button', { onclick: () => enter(p) }, h('div', { class: 'shot' }, p.photo ? h('img', { class: 'pic' + (/\.png$/.test(p.photo) ? '' : ' raw'), src: small(p.photo, p.id), alt: '' }) : h('span', { class: 'initial', 'aria-hidden': 'true' }, [...p.name][0].toUpperCase())), h('b', {}, p.name), h('span', {}, [p.count === 1 ? '1 piece' : `${p.count} pieces`, ...p.styles.slice(0, 2).map(s => s.toLowerCase())].join(', ')))))),
    h('a', { class: 'link', href: '#newprofile' }, 'Add another profile'), pals('wave', '', 'Who’s first?'), look())
}
export async function create(root, live) {
  const { profiles } = await api('/profiles'); if (!live()) return; const first = !profiles.length; let made
  const inp = (label, name, placeholder) => h('label', {}, label, h('input', { name, placeholder, autocomplete: 'off', maxlength: '80' }))
  show(root, h('div', { class: 'setup stack' }, h('h1', {}, first ? 'Let’s set up your profile' : 'Add a profile'), h('p', {}, first ? 'This takes a minute. You can change everything later.' : 'They get their own closet, sizes, calendar and stylist.'), first && pals('wave', 'Hey, welcome!'),
    details(first ? { wear: 'men', styles: ['Smart casual', 'Streetwear'] } : {}, 'Save and continue', async (v, f) => {
      made = made ? await api('/profiles/' + made.id, v, 'PATCH') : await api('/profiles', v); const g = k => String(f.get(k) || '').trim() // a second tap after an error updates, never duplicates
      await api('setup', { done: true, sizes: Object.fromEntries(['shirt', 'tshirt', 'trousers', 'dress', 'shoes', 'jacket'].filter(g).map(k => [k, g(k)])), ...(g('place') ? { place: g('place') } : {}) }, undefined, made.id); choose(made.id, made.name); location.hash = 'connect'
    }, inp('Nearest town, for the weather', 'place', 'Leeds, or Paris, Texas'), h('details', {}, h('summary', {}, 'Add sizes now'), h('div', { class: 'two' }, [['shirt', 'Shirt', '15.5 or M'], ['tshirt', 'T-shirt', 'M'], ['trousers', 'Trousers', '32 / 32'], ['dress', 'Dress', 'UK 12'], ['shoes', 'Shoes', 'UK 9'], ['jacket', 'Jacket', '40R']].map(([n, l, p]) => inp(l, n, p))))), !first && h('a', { class: 'link', href: '#profiles' }, 'Back to profiles'), first && look()))
}
