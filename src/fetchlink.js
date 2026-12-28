import dns from 'node:dns'; import http from 'node:http'; import https from 'node:https'; import net from 'node:net'
import { Invalid } from './items.js'
const blocked = new net.BlockList()
for (const [a, p] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) blocked.addSubnet(a, p)
const global6 = new net.BlockList(); global6.addSubnet('2000::', 3, 'ipv6')
const bad6 = new net.BlockList(); for (const [a, p] of [['2001::', 32], ['2002::', 16], ['2001:db8::', 32]]) bad6.addSubnet(a, p, 'ipv6')
export const isPublic = ip => net.isIPv4(ip) ? !blocked.check(ip) : net.isIPv6(ip) ? global6.check(ip, 'ipv6') && !bad6.check(ip, 'ipv6') : false
// The address checked is the address connected to, so a changing DNS answer cannot slip past.
export function safeLookup(host, opts, cb) {
  dns.lookup(host, { all: true }, (e, list) => {
    if (e) return cb(e)
    if (!list.length || !list.every(x => isPublic(x.address))) return cb(new Invalid('That link points to a private address.'))
    opts.all ? cb(null, list) : cb(null, list[0].address, list[0].family)
  })
}
export function safeGet(link, { max = 15e6, hops = 4, lookup = safeLookup } = {}) {
  return new Promise((res, rej) => {
    let u; try { u = new URL(link) } catch { return rej(new Invalid('That is not a valid link.')) }
    const host = u.hostname.replace(/^\[|\]$/g, '')
    if (!['http:', 'https:'].includes(u.protocol) || u.username || (net.isIP(host) && !isPublic(host))) return rej(new Invalid('That link cannot be used.'))
    const req = (u.protocol === 'https:' ? https : http).get(u, { lookup, signal: AbortSignal.timeout(20000), headers: { 'user-agent': 'Mozilla/5.0 (compatible; ClosetApp/1.0)', accept: 'text/html,image/*;q=0.9,*/*;q=0.5', 'accept-language': 'en-GB', 'accept-encoding': 'identity' } }, r => {
      if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location) {
        r.destroy(); if (!hops) return rej(new Invalid('That link redirects too many times.'))
        let next; try { next = new URL(r.headers.location, u).href } catch { return rej(new Invalid('That link cannot be used.')) }
        return safeGet(next, { max, hops: hops - 1, lookup }).then(res, rej)
      }
      if (r.statusCode !== 200) { r.destroy(); return rej(new Invalid(`The site refused this link (${r.statusCode}). Add a screenshot or photo instead.`)) }
      const parts = []; let n = 0
      r.on('data', c => { n += c.length; if (n > max) { r.destroy(); rej(new Invalid('That file is too large.')) } else parts.push(c) })
      r.on('end', () => res({ url: u.href, type: (r.headers['content-type'] || '').split(';')[0].trim().toLowerCase(), body: Buffer.concat(parts) }))
      r.on('error', () => rej(new Invalid('The download was cut off.')))
    })
    req.on('error', e => rej(e instanceof Invalid ? e : new Invalid('I could not open that link. Add a screenshot or photo instead.')))
  })
}
const decode = s => s.replace(/&#(\d+);/g, (_, n) => { try { return String.fromCodePoint(+n) } catch { return '' } }).replace(/&quot;/g, '"').replace(/&#x27;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
// Finds tags with indexOf, so a broken or hostile page cannot make this slow.
function* tags(html, low, name) { let i = 0; while ((i = low.indexOf('<' + name, i)) >= 0) { const e = low.indexOf('>', i); if (e < 0) return; yield [html.slice(i, Math.min(e + 1, i + 5000)), e + 1]; i = e + 1 } }
export function productDetails(html, base) {
  html = html.slice(0, 2e6)
  const nodes = [], low = html.toLowerCase(), metas = [...tags(html, low, 'meta')].slice(0, 400).map(t => t[0])
  const walk = v => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') { nodes.push(v); if (v['@graph']) walk(v['@graph']); if (v.mainEntity) walk(v.mainEntity) } }
  for (const [t, at] of tags(html, low, 'script')) if (/application\/ld\+json/i.test(t)) { const e = low.indexOf('</script', at); if (e < 0) break; try { walk(JSON.parse(html.slice(at, e))) } catch {} }
  const p = nodes.find(n => [].concat(n['@type']).some(t => t === 'Product' || t === 'ProductGroup')) || {}
  const meta = k => { for (const t of metas) { if (new RegExp(`(?:property|name)=["']${k}["']`, 'i').test(t)) { const c = t.match(/content="([^"]*)"|content='([^']*)'/i); if (c) return decode(c[1] ?? c[2]) } } return '' }
  const offer = [].concat(p.offers || p.hasVariant?.[0]?.offers || [])[0] || {}
  const pic = [].concat(p.image || [])[0], price = Number(offer.price ?? offer.lowPrice ?? (meta('product:price:amount') || NaN))
  let image = (typeof pic === 'string' ? pic : pic?.url || pic?.contentUrl) || meta('og:image')
  try { image = image ? new URL(image, base).href : null } catch { image = null }
  const text = (v, n) => typeof v === 'string' ? decode(v).trim().slice(0, n) : ''
  return { name: text(p.name, 120) || text(meta('og:title'), 120), brand: text(typeof p.brand === 'string' ? p.brand : p.brand?.name, 60), shop: text(meta('og:site_name'), 60) || new URL(base).hostname.replace(/^www\./, ''),
    price: price > 0 && (offer.priceCurrency || meta('product:price:currency')) === 'GBP' ? price : null, image }
}
export async function fetchLink(link, opts) {
  const r = await safeGet(link, opts)
  if (r.type.startsWith('image/') && r.type !== 'image/svg+xml') return { kind: 'image', buffer: r.body, details: {} }
  if (!/html/.test(r.type)) throw new Invalid('That link is not a picture or a shop page.')
  const { image, ...details } = productDetails(r.body.toString('utf8'), r.url)
  if (!image) throw new Invalid('I could not find a product picture on that page. Add a screenshot or photo instead.')
  const pic = await safeGet(image, opts)
  if (!pic.type.startsWith('image/')) throw new Invalid('The product picture could not be opened. Add a screenshot or photo instead.')
  return { kind: 'page', buffer: pic.body, details }
}
