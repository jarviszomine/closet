import ical from 'node-ical'
export const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const addDays = (date, n) => { const [y, m, d] = date.split('-').map(Number); return localDate(new Date(y, m - 1, d + n)) }
const val = v => String(v?.val ?? v ?? '').trim()
export function eventsFor(texts, date) {
  const [y, m, d] = date.split('-').map(Number), from = new Date(y, m - 1, d), to = new Date(y, m - 1, d + 1), seen = new Map()
  for (const t of texts) for (const e of Object.values(ical.sync.parseICS(t))) {
    if (e?.type !== 'VEVENT' || val(e.status).toUpperCase() === 'CANCELLED') continue
    let list
    try { list = e.rrule || e.recurrences ? ical.expandRecurringEvent(e, { from: new Date(y, m - 1, d - 1), to: new Date(y, m - 1, d + 2), expandOngoing: true }) : [{ summary: e.summary, start: e.start, end: e.end, isFullDay: e.datetype === 'date', event: e }] } catch { continue }
    for (const i of list) {
      if (val(i.event?.status).toUpperCase() === 'CANCELLED' || !i.start) continue
      const start = new Date(i.start), allDay = !!i.isFullDay, end = i.end ? new Date(i.end) : new Date(+start + (allDay ? 864e5 : 0))
      if (start >= to || (end <= from && !(+start >= +from))) continue
      const title = val(i.summary) || 'Busy', time = allDay ? null : start < from ? '00:00' : `${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}`
      seen.set(`${title}|${time}`, { title, time, allDay })
    }
  }
  return [...seen.values()].sort((a, b) => (a.time || '').localeCompare(b.time || ''))
}
// Labels are fixed words from this table. They are the only calendar detail that may reach AI.
export const KINDS = {
  festive: { label: 'a festival, temple visit or wedding', occasion: 'festive', formality: 4 },
  smart: { label: 'an evening out or celebration', occasion: 'smart', formality: 3 },
  formal: { label: 'a formal occasion', occasion: 'smart', formality: 5 },
  work: { label: 'work', occasion: 'work', formality: 3 },
  filming: { label: 'filming', occasion: 'everyday', formality: 2, filming: true },
  casual: { label: 'something casual', occasion: 'everyday', formality: 2 },
  meal: { label: 'a casual meal or drink', occasion: 'everyday', formality: 2 },
  sport: { label: 'sport', occasion: 'sport', formality: 1 },
  ignore: { label: '', ignore: true },
}
const WORDS = [
  ['formal', /\b(interview|funeral|gala|black tie|awards?|graduation)\b/i], ['festive', /\b(wedding|poo?ja|temple|kovil|diwali|deepavali|pongal|navratri|onam|eid|festival|engagement (party|ceremony))\b/i],
  ['filming', /\b(filming|(film|video|photo|reel) ?shoot|shoot(ing)? (a |the )?(reel|video)|record(ing)? (a |the )?(reel|video)|reel)\b/i], ['sport', /\b(gym|football|cricket|badminton|tennis|swim(ming)?|yoga|park ?run|running|workout|(morning|evening|long|trail|5k|10k) run)\b|^run$/i],
  ['smart', /\b(dinner|date night|party|birthday|anniversary|theatre|concert)\b/i], ['work', /\b(meeting|client|office|presentation|conference|workshop|stand-?up|1:1|review|demo)\b/i],
  ['meal', /\b(lunch|brunch|coffee|breakfast|pub|drinks)\b/i], ['casual', /\b(shopping|cinema|movie|school|dentist|doctor|gp|haircut|barber|call|flight|train|mot|pick ?up|drop ?off)\b/i],
]
const norm = t => t.toLowerCase().replace(/\s+/g, ' ').trim()
export function occasionOf(title, learned = {}) {
  const k = learned[norm(title)] || WORDS.find(([, r]) => r.test(title))?.[0]
  return k && KINDS[k] ? { kind: k, ...KINDS[k] } : null
}
export const learnOccasion = (learned, title, kind) => ({ ...learned, [norm(title)]: kind })
export function planFor(events, learned) {
  const known = [], unknown = []
  for (const e of events) { const o = occasionOf(e.title, learned); if (o?.ignore) continue; if (!o) { if (!e.allDay) unknown.push(e); continue } if (e.allDay && /birthday/i.test(e.title)) continue; known.push({ ...e, ...o }) }
  const main = known.filter(e => !e.filming).sort((a, b) => b.formality - a.formality)[0] || known[0] || null
  return { main, count: known.length, filming: known.some(e => e.filming), unknown }
}
