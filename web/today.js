import { h, show, api, act, pic, minis, toast, day, today, me, Offline } from './lib.js'
import { tryButton } from './tryon.js'; import { pal, pals, thinking, celebrate } from './pals.js'
const QUEUE = (who = me()) => 'closet-wears-' + who, queue = who => { try { return JSON.parse(localStorage.getItem(QUEUE(who))) || {} } catch { return {} } }
export async function flush() { const who = me(); if (!who) return; for (const [date, w] of Object.entries(queue(who))) { try { await api('today/wear', { date, itemIds: w.itemIds, wornAt: w.wornAt, queued: true }, undefined, who) } catch (e) { if (e instanceof Offline || !e.status || e.status >= 500) return } const q = queue(who); delete q[date]; localStorage.setItem(QUEUE(who), JSON.stringify(q)) } }
function spread(items, onswap) {
  const by = t => items.find(i => i.type === t), up = ['jacket', 'layer', 'top'].map(by).filter(Boolean), legs = by('dress') || by('trousers'), shoes = by('shoes'), extra = by('accessory'), n = up.length + !!legs + !!shoes + !!extra
  const cell = (i, c) => i && h('button', { class: 'piece ' + c, 'aria-label': onswap ? `Swap ${i.name}` : i.name, disabled: !onswap, onclick: onswap && act(() => onswap(i)) }, pic(i))
  return h('div', { class: `spread fresh ${n > 4 ? 'five' : n === 2 && by('dress') ? 'two' : n < 4 ? 'three' : ''} ${n > 5 ? 'six' : ''}` }, up.map((i, k) => cell(i, k === 0 ? 'main' : k === 1 && n <= 4 ? 'side' : 'up')), cell(legs, 'legs'), cell(shoes, 'shoes'), cell(extra, 'extra'))
}
const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1)
export async function screen(root, live) {
  show(root, h('h1', {}, day(today())), thinking('him', 'Choosing your outfit…')); await flush(); if (!live()) return
  let d; try { d = await api('today') } catch (e) { if (live()) show(root, h('h1', {}, 'Out of reach'), h('p', {}, e.message), h('button', { class: 'link', onclick: () => screen(root, live) }, 'Try again')); return }
  if (live()) draw(root, d, live)
}
function draw(root, d, live) {
  const set = x => { if (live()) draw(root, x, live) }, L = d.look, w = d.weather, q = queue()[d.date], worn = d.worn || !!q, old = d.date !== today(), name = day(d.date)
  if (!d.closetCount && !d.saved) return show(root, h('div', { class: 'stack' }, h('h1', {}, 'Let’s fill your closet'), h('p', {}, 'Add a few tops, some trousers and a pair of shoes. Then I can dress you every day.'), h('div', { class: 'row' }, h('a', { class: 'solid', href: '#add' }, 'Add clothes'), h('a', { class: 'link', href: '#you' }, 'Set sizes, area and calendar')), pals('wave', 'Let’s go!')))
  const facts = [d.plan && `${d.plan.title}${d.plan.time ? ' at ' + d.plan.time : ''}`, w && `${w.tempMin === w.tempMax ? w.tempMax : w.tempMin + ' to ' + w.tempMax}° and ${w.rain ? 'wet' : 'dry'}`, d.filming && 'filming today'].filter(Boolean)
  const title = !L ? `${name} needs clothes` : worn ? `${name}, sorted` : `${name}, dressed`
  const wearIt = async () => { const who = me(); try { set(await api('today/wear', { date: d.date, itemIds: L.itemIds }, undefined, who)) } catch (e) { if (!(e instanceof Offline)) throw e; localStorage.setItem(QUEUE(who), JSON.stringify({ ...queue(who), [d.date]: { itemIds: L.itemIds, wornAt: d.wornAt || 0 } })); toast('Saved on this phone. It will sync when your computer is in reach.'); set(d) } if (live()) celebrate('Looking sharp!') }
  const actions = L && (worn ? h('div', { class: 'row' }, h('span', {}, q ? 'Saved on this phone' : 'Wearing this today'), !q && h('button', { class: 'link', onclick: act(async () => set(await api('today/undo', {}))) }, 'Undo')) : h('div', { class: 'row' }, h('button', { class: 'solid', onclick: act(wearIt) }, 'Wear this'), !d.saved && h('button', { class: 'link', onclick: act(async () => set(await api('today/another', {}))) }, 'Another outfit')))
  const kinds = title => h('div', { class: 'chips' }, KINDS.map(([k, l]) => h('button', { class: 'chip', onclick: act(async () => set(await api('events/answer', { title, kind: k }))) }, l)))
  const y = d.yesterday, cards = h('div', { class: 'cards' },
    y && h('div', { class: 'card' }, h('h2', {}, `Did you wear this on ${day(y.date)}?`), minis(y.items), h('div', { class: 'row' }, h('button', { class: 'solid', onclick: act(async () => set(await api('today/answer', { date: y.date, answer: 'yes' }))) }, 'Yes'), h('button', { class: 'link', onclick: act(async () => set(await api('today/answer', { date: y.date, answer: 'no' }))) }, 'No'), h('a', { class: 'link', href: '#wore/' + y.date }, 'Something else'))),
    (d.unknown || []).slice(0, 1).map(e => h('div', { class: 'card' }, h('h2', {}, `What kind of plan is “${e.title}”?`), kinds(e.title))),
    !!d.washCount && h('div', { class: 'row card' }, h('span', {}, `${d.washCount} ${d.washCount === 1 ? 'piece' : 'pieces'} in the wash`), h('button', { class: 'link', onclick: act(async () => { const r = await api('laundry', {}); toast(`${r.cleaned} ready to wear`); set(await api('today')) }) }, 'Laundry done')))
  show(root, h('div', { class: 'today' }, h('div', {}, h('h1', {}, title), facts.length > 0 && h('p', {}, facts.join(', ') + '.'), d.plan && !d.saved && !worn && h('details', {}, h('summary', { class: 'soft' }, `Not right about “${d.plan.title}”?`), kinds(d.plan.title)), L && h('p', {}, L.reason), !!d.missing?.length && h('p', { class: L ? 'soft' : '' }, `${L ? 'Still missing' : 'Nothing ready to wear. You need'}: ${list(d.missing)}.`)),
    L && spread(L.items || [], !worn && !d.saved ? async i => set(await api('today/swap', { itemId: i.id })) : null),
    h('div', {}, actions, L && !d.saved && tryButton(() => L.itemIds), L && !worn && !d.saved && h('p', { class: 'soft' }, 'Tap a piece to swap it.'), !d.saved && h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!d.filming, disabled: worn, onchange: act(async e => set(await api('today/filming', { on: e.target.checked }))) }), 'Filming today'),
      d.saved ? h('p', { class: 'soft' }, `${old ? 'This is the last outfit saved on your phone. ' : ''}Turn on Tailscale to change it or chat.`) : [h('div', { class: 'peek' }, pal('him')), h('a', { class: 'ask', href: '#stylist' }, 'Ask for something different')],
      !!d.notes?.length && !d.saved && h('ul', { class: 'notes' }, d.notes.map(n => h('li', {}, n)))), !d.saved && cards))
}
const KINDS = [['casual', 'Something casual'], ['meal', 'A meal or drink'], ['work', 'Work'], ['smart', 'Evening out'], ['festive', 'Festival or temple'], ['formal', 'Formal'], ['sport', 'Sport'], ['filming', 'Filming'], ['ignore', 'Ignore it']]
export async function wore(root, live, date) {
  const { items } = await api('items'); if (!live()) return; const on = new Set()
  show(root, h('div', { class: 'stack' }, h('h1', {}, `What did you wear on ${day(date)}?`), h('ul', { class: 'grid' }, items.filter(i => i.status !== 'gone' && i.status !== 'stored').map(i => h('li', {}, h('button', { class: 'piece', 'aria-pressed': 'false', 'aria-label': i.name, onclick: e => { const b = e.currentTarget, s = !on.has(i.id); s ? on.add(i.id) : on.delete(i.id); b.setAttribute('aria-pressed', s); b.querySelector('span:last-child').textContent = s ? 'Chosen' : 'Tap to choose' } }, h('div', { class: 'shot' }, pic(i)), h('b', {}, i.name), h('span', {}, 'Tap to choose'))))),
    h('button', { class: 'solid', onclick: act(async () => { await api('today/answer', { date, answer: 'other', itemIds: [...on] }); location.hash = 'today' }) }, 'Save')))
}
