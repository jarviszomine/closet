import * as webpush from 'web-push'
import { getKv, setKv } from './db.js'; import { readSecret, writeSecret } from './keychain.js'
let keys
export async function vapid() { keys ||= await readSecret('closet-push'); if (!keys) { const k = webpush.generateVAPIDKeys(); await writeSecret('closet-push', k); keys = k } return keys }
const HOSTS = /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/
export function subscribe(db, s) {
  let u; try { u = new URL(s?.endpoint) } catch {}
  if (u?.protocol !== 'https:' || !HOSTS.test(u.hostname) || typeof s.keys?.p256dh !== 'string' || typeof s.keys?.auth !== 'string') return false
  setKv(db, 'subs', [...getKv(db, 'subs', []).filter(x => x.endpoint !== s.endpoint), { endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } }].slice(-6)); return true
}
export async function notify(db, message, send) {
  const list = getKv(db, 'subs', []); if (!list.length) return { sent: 0, failed: 0 }
  if (!send) { const k = await vapid(); send = s => webpush.sendNotification(s, JSON.stringify(message), { vapidDetails: { subject: 'https://github.com/web-push-libs/web-push', ...k }, TTL: 3 * 3600, urgency: 'high', timeout: 15000 }) }
  const dead = []; let sent = 0, failed = 0
  await Promise.all(list.map(async s => { try { await send(s); sent++ } catch (e) { failed++; if (e.statusCode === 404 || e.statusCode === 410) dead.push(s.endpoint) } }))
  if (dead.length) setKv(db, 'subs', getKv(db, 'subs', []).filter(s => !dead.includes(s.endpoint)))
  return { sent, failed }
}
