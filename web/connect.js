import { h, show, api, act, toast, me } from './lib.js'
const NAME = { chatgpt: 'ChatGPT', gemini: 'Gemini', openrouter: 'OpenRouter', claude: 'Claude' }
const KEY = { gemini: ['https://aistudio.google.com/apikey', 'Get a key from Google AI Studio', 'AIza…'], openrouter: ['https://openrouter.ai/settings/keys', 'Get a key from OpenRouter', 'sk-or-…'] }
const NOTE = {
  chatgpt: 'Sign in with your own ChatGPT account. It styles you and makes the try-on pictures, within your plan’s limits.',
  gemini: 'Uses your own Gemini API key. A Google AI Pro or Ultra plan cannot be used here, because Google does not open those plans to other apps. Turn on billing for the key: pictures need it, and with a free key Google may use your photos and messages to improve its products.',
  openrouter: 'Uses your own OpenRouter key and credit. It styles you and makes the try-on pictures, using Google’s models. You pay OpenRouter for what you use.',
  claude: 'Uses the Claude plan signed in on this computer, so keep it for the plan owner’s own profile. It does not make pictures.'
}
/** Every AI this person can connect. Used in You and as the last step of setup. */
export async function connectPanel(live = () => true, changed = () => {}) {
  const who = me(), root = h('div', { class: 'stack' }), call = (p, b = {}) => api(p, b, undefined, who); let s = await api('ai', undefined, undefined, who), open = '', beat = 0
  const go = (p, b, said) => act(async () => { const had = s.links.length; s = await call(p, b); if (said) toast(said); if (s.links.length !== had) { open = ''; changed(s) } draw() })
  const wait = async () => { const mine = ++beat; while (mine === beat && ['starting', 'waiting'].includes(s.login?.state)) { await new Promise(r => setTimeout(r, 3000)); if (mine !== beat || !live() || !root.isConnected) return; try { const n = await api('ai', undefined, undefined, who); if (mine !== beat) return; const was = s; s = n; if (n.login?.state !== was.login?.state || n.login?.code !== was.login?.code) { if (n.links.includes('chatgpt')) { toast('ChatGPT is connected'); open = ''; changed(s) } draw() } } catch {} } }
  const link = (href, t, c = 'link') => h('a', { class: c, href, target: '_blank', rel: 'noopener noreferrer' }, t)
  const setup = {
    chatgpt: () => s.login?.state === 'waiting' ? h('div', { class: 'stack' }, h('ol', { class: 'steps' }, h('li', {}, 'Copy this code.', h('div', { class: 'row' }, h('output', { class: 'code' }, s.login.code), h('button', { class: 'link', onclick: act(async () => { await navigator.clipboard.writeText(s.login.code); toast('Code copied') }) }, 'Copy'))), h('li', {}, link(s.login.url, 'Open the ChatGPT sign-in page', 'solid')), h('li', {}, 'Sign in there and paste the code. This page updates by itself.')),
      h('p', { class: 'soft' }, 'If ChatGPT says device codes are off, turn on device code sign-in in ChatGPT under Settings, Security, then start again. Only use a code you asked for here.'), h('button', { class: 'link', onclick: go('ai/chatgpt/cancel') }, 'Cancel'))
      : s.login?.state === 'starting' ? h('p', {}, 'Getting a code…') : h('div', { class: 'stack' }, s.login && h('p', { class: 'bad' }, s.login.state === 'expired' ? 'That code ran out. Start again.' : 'The sign-in did not finish. Start again.'), h('div', { class: 'row' }, h('button', { class: 'solid', 'data-busy': 'Getting a code…', onclick: act(async () => { s = await call('ai/chatgpt/start'); draw() }) }, 'Sign in with ChatGPT'), s.mac && h('button', { class: 'link', onclick: go('ai/chatgpt/mac', {}, 'ChatGPT is connected') }, 'Use the account already signed in on this computer')), s.mac && h('p', { class: 'soft' }, 'You see this because you are at the computer. Choose it only for the account owner’s own profile.')),
    claude: () => s.claude ? h('button', { class: 'solid', onclick: go('ai/claude', {}, 'Claude is connected') }, 'Use Claude') : h('p', {}, !s.local ? 'Connect Claude at the computer itself: open Closet there, choose this profile, then You.' : 'Not signed in on this computer yet. Install Claude Code, run “claude auth login” in Terminal, then come back.')
  }
  for (const k of ['gemini', 'openrouter']) setup[k] = () => { const i = h('input', { type: 'password', required: true, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: KEY[k][2] }); return h('form', { onsubmit: act(async () => { s = await call('ai/key', { provider: k, key: i.value }); open = ''; toast(`${NAME[k]} is connected`); changed(s); draw() }) }, link(KEY[k][0], KEY[k][1]), h('label', {}, `Paste your ${NAME[k]} key`, i), h('p', { class: 'soft' }, 'It is kept on this computer and never shown again.'), h('button', { class: 'solid', 'data-busy': 'Checking the key…' }, `Connect ${NAME[k]}`)) }
  const draw = () => {
    if (['starting', 'waiting'].includes(s.login?.state)) open = 'chatgpt'
    show(root, h('ul', { class: 'ais' }, Object.keys(NAME).map(k => { const on = s.links.includes(k); return h('li', {}, h('div', { class: 'ai' }, h('b', {}, NAME[k]), on ? h('span', { class: 'on' }, 'Connected') : open !== k && h('button', { class: 'link', 'aria-label': 'Connect ' + NAME[k], onclick: () => { open = k; draw() } }, 'Connect')),
      on ? h('div', {}, h('p', { class: 'soft' }, k === 'chatgpt' && s.how === 'mac' ? 'Using the ChatGPT account signed in on this computer.' : s.noPictures.includes(k) ? 'This key can style you but cannot make pictures.' : k === 'claude' ? 'Using the Claude plan signed in on this computer.' : 'Using your own account.'), h('div', { class: 'row' }, h('button', { class: 'link', 'data-busy': 'Testing…', onclick: act(async () => { await call('ai/test', { provider: k }); toast(`${NAME[k]} is working`) }) }, 'Test'), h('button', { class: 'link', onclick: act(async () => { if (!confirm(`Disconnect ${NAME[k]}? You can connect it again later.`)) return; s = await call('ai/remove', { provider: k }); toast(`${NAME[k]} is disconnected`); changed(s); draw() }) }, 'Disconnect')))
        : open === k && h('div', { class: 'stack' }, h('p', {}, NOTE[k]), setup[k]())) })),
      s.links.length > 1 && h('label', {}, 'Your stylist', h('select', { onchange: act(async e => { try { s = await call('ai/use', { provider: e.target.value }); toast(`${NAME[s.ai]} is your stylist now`) } finally { draw() } }) }, s.links.map(k => h('option', { value: k, selected: s.ai === k }, NAME[k])))),
      !!s.links.length && h('p', { class: 'soft' }, s.drawsName ? `${s.drawsName} makes your try-on pictures.` : 'For try-on pictures, also connect ChatGPT, Gemini or OpenRouter.')); wait()
  }
  draw(); return { root, state: () => s }
}
/** The last step of setup. */
export async function screen(root, live) {
  const next = h('a', { class: 'link', href: '#today' }, 'Skip for now'), label = s => { next.textContent = s.links.length ? 'Open the closet' : 'Skip for now'; next.className = s.links.length ? 'solid' : 'link'; rules.hidden = !!s.links.length }, rules = h('p', { class: 'soft' }, 'Without one, you still get a daily outfit from the built-in rules.')
  const p = await connectPanel(live, label); if (!live()) return; label(p.state())
  show(root, h('div', { class: 'setup stack' }, h('h1', {}, 'Connect your AI'), h('p', {}, 'It reads your clothes photos, styles you and shows outfits on you. Use your own account or key. Other profiles cannot use it.'), p.root, rules, next))
}
