import { h, show } from './lib.js'
import * as Today from './today.js'; import * as Closet from './closet.js'; import * as Stylist from './stylist.js'; import * as You from './you.js'; import * as Profiles from './profiles.js'; import * as Connect from './connect.js'; import { me, choose, myName, api } from './lib.js'
const screens = { today: [Today.screen, 'today'], wore: [Today.wore, 'today'], closet: [Closet.screen, 'closet'], add: [Closet.add, 'closet'], item: [Closet.item, 'closet'], stylist: [Stylist.screen, 'stylist'], you: [You.screen, 'you'], profiles: [Profiles.picker, ''], newprofile: [Profiles.create, ''], connect: [Connect.screen, ''] }, gate = ['profiles', 'newprofile'], who = document.getElementById('who')
let turn = 0; const root = document.getElementById('screen')
async function go() {
  let [name, arg] = (location.hash.slice(1) || 'today').split('/')
  if (name === 'p') { const id = Number(arg), all = await api('/profiles').catch(() => ({ profiles: [] })); choose(id, all.profiles.find(p => p.id === id)?.name); return location.replace('#today') } // opened from that person's alert
  if (!me() && !gate.includes(name)) name = 'profiles'
  document.body.classList.toggle('gate', gate.includes(name)); who.hidden = gate.includes(name); who.textContent = myName() || 'Switch profile'; who.setAttribute('aria-label', `${myName()} Switch profile`.trim())
  const [fn, tab] = screens[name] || screens.today, mine = ++turn, live = () => mine === turn
  for (const a of document.querySelectorAll('nav a')) a.hash === '#' + tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')
  root.replaceChildren(); scrollTo(0, 0)
  try { await fn(root, live, arg && decodeURIComponent(arg)) } catch (e) { if (e.status === 410) { choose(0); location.hash = 'profiles'; return } if (live()) show(root, h('h1', {}, 'Out of reach'), h('p', {}, e.message), h('button', { class: 'link', onclick: go }, 'Try again')) }
}
addEventListener('hashchange', () => { go(); root.focus({ preventScroll: true }) }); go()
let left = 0; addEventListener('visibilitychange', () => { if (document.hidden) left = Date.now(); else if (left && Date.now() - left > 6e5 && /^(#today)?$/.test(location.hash)) go() })
addEventListener('online', Today.flush)
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js')
