async function get(u) { const r = await fetch(u, { signal: AbortSignal.timeout(10000) }); if (!r.ok) throw new Error('weather'); return r.json() }
const round = n => Math.round(n * 10) / 10
const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone
/** "Leeds" or "Paris, Texas". Without a country, the nearest match is the one in this Mac's time zone. */
export async function findPlace(q) {
  const [town, more = ''] = q.split(',').map(s => s.trim())
  const r = await get('https://geocoding-api.open-meteo.com/v1/search?count=20&name=' + encodeURIComponent(town)), all = r.results || [], hit = x => [x.country, x.country_code, x.admin1, x.admin2].some(v => v?.toLowerCase() === more.toLowerCase()), p = more ? all.find(hit) : all.find(x => x.timezone === tz()) || all[0]
  return p ? { name: p.name, lat: round(p.latitude), lon: round(p.longitude) } : null
}
export function summarise(h, date) {
  const rows = h.time.map((t, i) => ({ t, c: h.temperature_2m[i], p: h.precipitation_probability[i], mm: h.precipitation[i] })).filter(r => r.t.startsWith(date) && +r.t.slice(11, 13) >= 7 && +r.t.slice(11, 13) <= 22 && r.c != null)
  if (!rows.length) return null
  return { tempMin: Math.round(Math.min(...rows.map(r => r.c))), tempMax: Math.round(Math.max(...rows.map(r => r.c))), rain: rows.some(r => r.p >= 50 && r.mm >= 0.2) }
}
export async function forecast({ lat, lon }, date) {
  const r = await get(`https://api.open-meteo.com/v1/forecast?latitude=${round(lat)}&longitude=${round(lon)}&hourly=temperature_2m,precipitation_probability,precipitation&timezone=${encodeURIComponent(tz())}&start_date=${date}&end_date=${date}`)
  return summarise(r.hourly, date)
}
