import { h, api, act, me } from './lib.js'; import { thinking } from './pals.js'
export const tryButton = ids => h('button', { class: 'link', type: 'button', onclick: act(() => open(ids())) }, 'See it on me')
/** The picture takes a minute or so, so the window says what is happening and can be closed meanwhile. */
async function open(itemIds) {
  const who = me(), body = h('div', { class: 'stack' }), d = h('dialog', { class: 'sheet', 'aria-label': 'See it on me' }, body, h('button', { class: 'link', onclick: () => d.close() }, 'Close')), say = (...k) => body.replaceChildren(...k.filter(Boolean))
  const leave = () => d.close(); addEventListener('hashchange', leave, { once: true }); d.addEventListener('close', () => { removeEventListener('hashchange', leave); d.remove() }); document.body.append(d); d.showModal()
  const go = async () => {
    say(h('h2', {}, 'Dressing you…'), thinking('him', ''), h('p', {}, 'This usually takes about a minute. You can close this and come back: the picture is kept.'), h('div', { class: 'wait' }))
    try { const r = await api('tryon', { itemIds }); say(h('img', { class: 'worn', src: `/images/${who}/${r.image}`, alt: 'You wearing this outfit, made by AI' }), h('p', { class: 'soft' }, `Made by AI, so the fit and small details may differ.${r.missing.length ? ` Not shown, because there is no photo: ${r.missing.join(', ')}.` : ''}`)) }
    catch (e) { const needs = /photo of yourself/.test(e.message), none = /^Connect ChatGPT/.test(e.message); say(h('h2', {}, needs ? 'First, a photo of you' : none ? 'First, connect an AI' : 'No picture this time'), h('p', {}, e.message), needs ? h('a', { class: 'solid', href: '#you' }, 'Add your photo') : none ? h('a', { class: 'solid', href: '#you' }, 'Connect an AI') : h('button', { class: 'solid', onclick: go }, 'Try again')) }
  }
  go()
}
