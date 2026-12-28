// Pure rules: no database, no network, no AI.
const NEUTRAL = /black|white|grey|gray|cream|beige|navy|denim|charcoal|stone|tan|brown|khaki|ecru|off-white|sand|camel/
const HUES = [[/red|burgundy|maroon|wine/, 0], [/orange|rust|terracotta/, 30], [/yellow|mustard|gold/, 55], [/olive/, 80], [/green|sage|mint|teal/, 140], [/blue|turquoise/, 220], [/purple|lilac|lavender/, 275], [/pink|rose/, 335]]
const hue = c => HUES.find(([r]) => r.test(c))?.[1]
export function colourMatch(a, b) {
  const x = a.colours[0] || '', y = b.colours[0] || ''
  if (!x || !y) return 0
  if (x === y) return /denim|blue/.test(x) ? -1 : NEUTRAL.test(x) ? 1 : -2
  if (NEUTRAL.test(x) && NEUTRAL.test(y)) return /black/.test(x + y) && /navy|brown/.test(x + y) ? 0 : 2
  if (NEUTRAL.test(x) || NEUTRAL.test(y) || /olive/.test(x + y)) return 3
  const h = hue(x), k = hue(y); if (h == null || k == null) return 0
  const d = Math.min(Math.abs(h - k), 360 - Math.abs(h - k))
  return d < 40 ? 1 : d > 150 ? 0 : -3
}
const text = i => `${i.name} ${i.fit} ${i.material}`.toLowerCase()
const word = (hay, w) => { const e = w.toLowerCase().trim().replace(/[^\p{L}\p{N} -]/gu, ''); return !!e && new RegExp(`(^|[^\\p{L}])${e.replace(/s$/, '')}(e?s)?($|[^\\p{L}])`, 'u').test(hay) }
/** A rule matches an item when every part it names matches. */
export function matches(rule, i) {
  const { types = [], colours = [], patterns = [], words = [] } = rule || {}
  if (!types.length && !colours.length && !patterns.length && !words.length) return false
  return (!types.length || types.includes(i.type)) && (!patterns.length || patterns.includes(i.pattern)) &&
    (!colours.length || colours.some(c => i.colours.some(k => word(k, c)))) && (!words.length || words.every(w => word(text(i), w)))
}
const SPECIAL = ['festive', 'sport', 'filming']
const pairKey = (a, b) => a < b ? `${a}-${b}` : `${b}-${a}`
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5)

export function suggest(items, ctx) {
  const { date, tempMin = 14, tempMax = 18, rain = false, occasion = 'everyday', formality = 2, filming = false, rules = [], taste = {}, recentFilming = [], require = [], exclude = [], blockedPairs = [] } = ctx
  const need = new Set(require), out = new Set(exclude), avoid = rules.filter(r => r.avoid).map(r => r.avoid), prefer = rules.filter(r => r.prefer).map(r => r.prefer)
  const cold = tempMin < 12, hot = tempMax > 23 && !cold, film = new Set(recentFilming), bad = new Set(blockedPairs.map(p => pairKey(...p))), notes = []
  const allowed = i => {
    if (i.status !== 'ready' || out.has(i.id)) return false
    if (need.has(i.id)) return true
    if (avoid.some(r => matches(r, i))) return false
    if (i.occasions.length && i.occasions.every(o => SPECIAL.includes(o)) && !i.occasions.includes(occasion) && !(filming && i.occasions.includes('filming'))) return false
    if (cold && i.type === 'trousers' && /\bshorts?\b/i.test(i.name)) return false
    if (hot && (i.type === 'layer' || i.type === 'jacket')) return false
    if (rain && i.type === 'shoes' && /suede|canvas/i.test(i.material + ' ' + i.name)) return false
    return true
  }
  const solo = i => {
    let s = -3 * Math.abs(i.formality - formality)
    if (i.occasions.includes(occasion)) s += SPECIAL.includes(occasion) ? 10 : 3
    const d = i.lastWorn ? days(i.lastWorn, date) : 30
    s += d < 3 ? -8 : d < 7 ? -4 : Math.min(3, d / 10)
    s += Math.max(-6, Math.min(6, taste.items?.[i.id] || 0)) + Math.max(-3, Math.min(3, i.colours.reduce((t, c) => t + (taste.colours?.[c] || 0), 0)))
    if (prefer.some(r => matches(r, i))) s += 5
    if (filming) { s += i.pattern === 'plain' ? 3 : i.pattern === 'stripe' || i.pattern === 'check' ? -8 : 0; if (film.has(i.id)) s -= ['top', 'layer', 'dress'].includes(i.type) ? 25 : 6 }
    return s + (need.has(i.id) ? 1000 : 0)
  }
  const pick = (type, n) => items.filter(i => i.type === type && allowed(i)).map(i => ({ i, s: solo(i) })).sort((a, b) => b.s - a.s).slice(0, n)
  const T = pick('top', 14), L = pick('layer', 6), J = pick('jacket', 4), B = pick('trousers', 10), D = pick('dress', 8), S = pick('shoes', 8), A = items.filter(i => i.type === 'accessory' && need.has(i.id) && allowed(i))
  const missing = []
  if (!T.length && !D.length) missing.push('top'); if (!B.length && !D.length) missing.push('trousers'); if (!S.length) missing.push(rain ? 'rain-proof shoes' : 'shoes')
  if (cold && !L.length && !J.length) missing.push('warm layer')
  const or = x => x.length ? x : [null], opt = x => x.some(e => need.has(e.i.id)) ? x.filter(e => need.has(e.i.id)) : [null, ...x]
  const mean = (tempMin + tempMax) / 2, target = mean < 4 ? 11 : mean < 9 ? 9 : mean < 14 ? 7 : mean < 19 ? 5.5 : 4
  const cache = new Map(), pair = (a, b) => { const k = pairKey(a.id, b.id); let v = cache.get(k); if (v === undefined) { v = bad.has(k) ? null : colourMatch(a, b) + (a.pattern !== 'plain' && a.pattern !== 'texture' && b.pattern !== 'plain' && b.pattern !== 'texture' ? -5 : 0) + Math.max(-5, Math.min(5, taste.pairs?.[k] || 0)); cache.set(k, v) } return v }
  // A dress stands in for a top and trousers, so half an outfit is only offered when there is no dress or a piece was asked for.
  const whole = !D.length || (T.length && B.length) || [...T, ...B].some(x => need.has(x.i.id)), bases = [...(whole ? or(T).flatMap(t => or(B).map(b => [t, b])) : []), ...D.map(d => [d, null])]
  const all = []
  for (const [t, b] of bases) for (const s of or(S)) for (const l of opt(L)) for (const j of opt(J)) {
    if (cold && !l && !j && (L.length || J.length)) continue
    const e = [j, l, t, b, s].filter(Boolean); if (!e.length) continue
    let score = 0, ok = true, warm = 0
    for (let x = 0; x < e.length && ok; x++) { score += e[x].s; warm += e[x].i.warmth + (e[x].i.type === 'dress' ? 1 : 0); for (let y = x + 1; y < e.length; y++) { const p = pair(e[x].i, e[y].i); if (p === null) { ok = false; break } score += p } }
    if (!ok) continue
    score = score / Math.sqrt(e.length) - Math.abs(warm - (e[e.length - 1] === s ? 0 : 2) - target) * 1.5
    all.push({ itemIds: [...e.map(z => z.i.id), ...A.map(a => a.id)], score, top: t?.i.id, bottom: b?.i.id })
  }
  if (need.size) { const have = new Set(items.filter(i => need.has(i.id) && allowed(i)).map(i => i.id)); for (const id of need) if (!have.has(id)) notes.push(id) }
  const met = all.filter(o => [...need].every(id => notes.includes(id) || o.itemIds.includes(id))).sort((a, b) => b.score - a.score)
  const looks = [], perTop = new Map(), perPair = new Map(), many = T.length > 5 ? 4 : 20
  for (const o of met) {
    const k = `${o.top}/${o.bottom}`; if ((perTop.get(o.top) || 0) >= many || (perPair.get(k) || 0) >= 2) continue
    perTop.set(o.top, (perTop.get(o.top) || 0) + 1); perPair.set(k, (perPair.get(k) || 0) + 1)
    looks.push({ itemIds: o.itemIds, score: Math.round(o.score * 10) / 10 }); if (looks.length === 20) break
  }
  return { looks, missing, unavailable: notes }
}
export function plainReason(look, items, ctx) {
  const n = look.itemIds.map(id => items.find(i => i.id === id)).filter(Boolean), l = n.find(i => i.type === 'jacket') || n.find(i => i.type === 'layer')
  if (l && ctx.tempMin < 12) return `The ${l.name.toLowerCase()} keeps you warm enough for ${ctx.tempMin}°.`
  if (ctx.rain) return 'Chosen to cope with the rain.'
  if (ctx.filming) return 'Plain colours that sit well on camera.'
  return 'These go together, and you have not worn them lately.'
}
