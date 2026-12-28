import fs from 'node:fs/promises'; import { existsSync } from 'node:fs'; import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { localDate } from './calendar.js'
const mins = d => d.getHours() * 60 + d.getMinutes(), clock = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m }
/** Which jobs are due. Pure, so waking late or summer time can be tested. */
export function runDue(now, { prepared, alerted, backedUp, alertTime = '07:30', alertOn = true }) {
  const d = localDate(now), m = mins(now), a = clock(alertTime), jobs = []
  if (prepared !== d && m >= a - 20) jobs.push('prepare')
  if (alertOn && alerted !== d && m >= a && m < Math.max(11 * 60, a + 60)) jobs.push('alert')
  if (backedUp !== d && m >= 3 * 60) jobs.push('backup')
  return jobs
}
let turn = Promise.resolve(); const alone = fn => (...a) => { const r = turn.then(() => fn(...a)); turn = r.catch(() => {}); return r } // a backup and a deletion never overlap
/** Everyone's closet, laid out as in the data folder. AI sign-ins and keys are left out. */
export const backup = alone(async (dataDir, backupDir, now = new Date(), card = null, missed = []) => {
  await fs.mkdir(backupDir, { recursive: true, mode: 0o700 })
  const name = 'closet-' + localDate(now), to = path.join(backupDir, name), tmp = to + '.part', more = path.join(dataDir, 'profiles')
  await fs.rm(tmp, { recursive: true, force: true }); await fs.mkdir(tmp, { mode: 0o700 })
  if (existsSync(path.join(dataDir, 'profiles.json'))) await fs.copyFile(path.join(dataDir, 'profiles.json'), path.join(tmp, 'profiles.json'))
  for (const [id, from, at] of [[1, dataDir, tmp], ...(existsSync(more) ? await fs.readdir(more) : []).filter(i => /^\d+$/.test(i)).map(i => [Number(i), path.join(more, i), path.join(tmp, 'profiles', i)])]) {
    if (!existsSync(path.join(from, 'closet.db'))) continue
    try {
      await fs.mkdir(at, { recursive: true, mode: 0o700 }); const d = new DatabaseSync(path.join(from, 'closet.db')); try { d.exec(`PRAGMA busy_timeout=4000; VACUUM INTO '${path.join(at, 'closet.db').replaceAll("'", "''")}'`) } finally { d.close() }
      if (existsSync(path.join(from, 'images'))) await fs.cp(path.join(from, 'images'), path.join(at, 'images'), { recursive: true, mode: 2 })
    } catch (e) { missed.push(id); console.error('Backup missed profile', id, e.message) } // the others still get theirs
  }
  await fs.rm(to, { recursive: true, force: true }); await fs.rename(tmp, to)
  const all = (await fs.readdir(backupDir)).filter(f => /^closet-\d{4}-\d\d-\d\d$/.test(f)).sort()
  for (const f of all.slice(0, -7)) await fs.rm(path.join(backupDir, f), { recursive: true, force: true })
  try { if (card && existsSync(card)) { const c = path.join(card, 'closet-backup'), n = c + '.part'; await fs.rm(n, { recursive: true, force: true }); await fs.cp(to, n, { recursive: true }); await fs.rm(c, { recursive: true, force: true }); await fs.rename(n, c) } } catch (e) { console.error('Second backup copy skipped:', e.code || e.message) }
  return to
})
const copies = async folders => (await Promise.all(folders.map(async f => [f, ...(await fs.readdir(f).catch(() => [])).filter(n => /^closet-\d{4}-\d\d-\d\d$/.test(n)).map(n => path.join(f, n))]))).flat()
/** Takes a removed photo out of the backups too. */
export const purge = alone(async (folders, id, names) => {
  for (const d of await copies(folders)) for (const n of names) await fs.rm(path.join(d, ...(id === 1 ? [] : ['profiles', String(id)]), 'images', path.basename(n)), { force: true }).catch(e => console.error('Backup photo not removed:', e.code))
})
/** Takes a deleted person out of every backup. `left` counts copies that could not be cleaned; `away` is a drive that is not connected, whose copy is replaced at the next backup made with it. */
export const purgeProfile = alone(async (folders, id) => {
  let left = 0; const away = folders.some(f => !existsSync(f) && !existsSync(path.dirname(f)))
  for (const d of await copies(folders)) try {
    for (const f of id === 1 ? ['closet.db', 'images'].map(x => path.join(d, x)) : [path.join(d, 'profiles', String(id))]) await fs.rm(f, { recursive: true, force: true })
    const l = path.join(d, 'profiles.json'); if (existsSync(l)) { const v = JSON.parse(await fs.readFile(l, 'utf8')); await fs.writeFile(l, JSON.stringify(Array.isArray(v) ? v.filter(p => p.id !== id) : { ...v, profiles: v.profiles.filter(p => p.id !== id) }), { mode: 0o600 }) }
  } catch (e) { left++; console.error('Backup profile not removed:', e.code || e.message) }
  return { left, away }
})
