import { spawn } from 'node:child_process'
// Values go in over stdin, so they never show in the process list.
function sec(args, input) {
  return new Promise((res, rej) => {
    const p = spawn('/usr/bin/security', args); let o = ''
    p.stdout.on('data', d => o += d); p.on('error', rej); p.on('close', c => c ? rej(new Error('Keychain refused.')) : res(o.trim())); p.stdin.end(input || '')
  })
}
export const readSecret = async s => { try { return JSON.parse(Buffer.from(await sec(['find-generic-password', '-s', s, '-a', 'closet', '-w']), 'base64').toString()) } catch { return null } }
export const dropSecret = s => sec(['delete-generic-password', '-s', s, '-a', 'closet']).catch(async e => { if (await readSecret(s) != null) throw e })
export const writeSecret = async (s, v) => { await sec(['-i'], `add-generic-password -U -s ${s} -a closet -w ${Buffer.from(JSON.stringify(v)).toString('base64')}\n`); if (JSON.stringify(await readSecret(s)) !== JSON.stringify(v)) throw new Error('The Keychain did not save that.') }
