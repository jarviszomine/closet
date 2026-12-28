import { h } from './lib.js'
// Two cartoon friends who greet, think and celebrate. Pictures: pal-<who>-<pose>.webp; the waving hand is its own layer.
const LINES = { him: ['Looking good today!', 'Trust the jacket.', 'Black tee. Never fails.', 'Shall we go out?'], her: ['Ooh, wear the bright one!', 'You’ve got this!', 'Trainers with everything.', 'Twirl, please!'] }
const img = n => h('img', { src: `/pal-${n}.webp`, alt: '', draggable: 'false', decoding: 'async' })
/** One friend. Tap for a hop and a few words. */
export function pal(who, pose = 'wave', line = '') {
  const says = h('span', { class: 'says', 'aria-live': 'polite', hidden: !line }, line), body = h('span', { class: 'body' }, img(`${who}-${pose}`), pose === 'wave' && h('span', { class: 'hand' }, img(who + '-hand'))); let n = 0, t
  return h('button', { type: 'button', class: `pal ${who} ${pose}`, 'aria-label': who === 'him' ? 'Say hello to him' : 'Say hello to her', onclick: e => {
    e.preventDefault(); says.textContent = LINES[who][n++ % LINES[who].length]; says.hidden = false; body.classList.remove('hop'); void body.offsetWidth; body.classList.add('hop'); clearTimeout(t); t = setTimeout(() => { says.hidden = !line; says.textContent = line }, 2600)
  } }, says, body)
}
export const pals = (pose, him = '', her = '') => h('div', { class: 'pals' }, pal('him', pose, him), pal('her', pose, her))
/** Shown while the app works something out. */
export const thinking = (who, text) => h('div', { class: 'thinking' }, h('span', { class: 'pal think ' + who, 'aria-hidden': 'true' }, h('span', { class: 'body' }, img(who + '-think'))), h('p', { class: 'soft' }, text))
/** Both jump for joy over the page for a moment. It never blocks a tap. */
export function celebrate(text) {
  document.querySelector('.party')?.remove(); const one = w => h('span', { class: 'pal jump ' + w }, h('span', { class: 'body' }, img(w + '-jump')))
  const p = h('div', { class: 'party', 'aria-hidden': 'true' }, h('div', { class: 'bits' }, Array.from({ length: 22 }, (_, i) => { const e = h('i'); for (const [k, v] of [['--x', (i * 37) % 100 + '%'], ['--d', (i % 7) * 0.09 + 's'], ['--r', (i * 83) % 360 + 'deg']]) e.style.setProperty(k, v); return e })), h('p', {}, text), h('div', { class: 'pals' }, one('him'), one('her'))); document.body.append(p); setTimeout(() => p.classList.add('bye'), 2500); setTimeout(() => p.remove(), 2900)
}
