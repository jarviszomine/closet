// Where AI keys and calendar links are kept. On a Mac, its Keychain. On Linux, files only this user can read.
import { spawn } from 'node:child_process'; import fs from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url'
// Values go in over stdin, so they never show in the process list.
function sec(args, input) {
  return new Promise((res, rej) => {
    const p = spawn('/usr/bin/security', args); let o = ''
    p.stdout.on('data', d => o += d); p.on('error', rej); p.on('close', c => c ? rej(new Error('Keychain refused.')) : res(o.trim())); p.stdin.end(input || '')
  })
}
const pack = v => Buffer.from(JSON.stringify(v)).toString('base64'), unpack = s => JSON.parse(Buffer.from(s, 'base64').toString())
const mac = {
  read: async s => { try { return unpack(await sec(['find-generic-password', '-s', s, '-a', 'closet', '-w'])) } catch { return null } },
  drop: s => sec(['delete-generic-password', '-s', s, '-a', 'closet']).catch(async e => { if (await mac.read(s) != null) throw e }),
  write: async (s, v) => { await sec(['-i'], `add-generic-password -U -s ${s} -a closet -w ${pack(v)}\n`); if (JSON.stringify(await mac.read(s)) !== JSON.stringify(v)) throw new Error('The Keychain did not save that.') }
}
const DIR = path.join(process.env.CLOSET_DATA || fileURLToPath(new URL('../data', import.meta.url)), 'secrets')
const fileOf = s => { if (!/^[\w-]+$/.test(s)) throw new Error('Bad secret name.'); return path.join(DIR, s) }
const files = {
  read: async s => { try { const t = (await fs.readFile(fileOf(s), 'utf8')).trim(); return unpack(t) } catch (e) { if (e.code !== 'ENOENT') console.error('Secret not read:', s, e.code || e.message); return null } },
  drop: async s => { await fs.rm(fileOf(s), { force: true }) },
  write: async (s, v) => { const f = fileOf(s), t = pack(v); await fs.mkdir(DIR, { recursive: true, mode: 0o700 }); await fs.writeFile(f + '.part', t, { mode: 0o600 }); await fs.rename(f + '.part', f); if (JSON.stringify(await files.read(s)) !== JSON.stringify(v)) throw new Error('That could not be saved.') }
}
export const { read: readSecret, drop: dropSecret, write: writeSecret } = process.platform === 'darwin' ? mac : files
