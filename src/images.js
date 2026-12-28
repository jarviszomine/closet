import { execFile } from 'node:child_process'; import { promisify } from 'node:util'
import { randomUUID } from 'node:crypto'; import fs from 'node:fs/promises'; import { existsSync } from 'node:fs'; import path from 'node:path'; import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { Invalid } from './items.js'
const run = promisify(execFile), at = f => fileURLToPath(new URL(f, import.meta.url)), MAC = process.platform === 'darwin'
// A Mac uses Apple's own photo tools. Linux uses the ones in portable/, one photo at a time, so a small Raspberry Pi does not run out of memory.
const ready = () => { if (!existsSync(at('../portable/node_modules'))) throw new Invalid('The photo tools are not installed. Run the Closet installer again.') }
let turn = Promise.resolve(); const alone = fn => { const r = turn.then(fn); turn = r.catch(() => {}); return r }
const cut = files => MAC ? run(at('../bin/cutout'), files, { timeout: 60000 }) : alone(() => run(process.execPath, [at('../portable/cutout.js'), ...files], { timeout: 120000 }))
const tools = () => { ready(); return import('../portable/photo.js') }
export const toJpeg = async (from, to) => MAC ? run('/usr/bin/sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '88', from, '--out', to]) : (await tools()).toJpeg(from, to)
export const shrink = async (from, to, side) => MAC ? run('/usr/bin/sips', ['-Z', String(side), from, '--out', to]) : (await tools()).shrink(from, to, side)
export async function savePhoto(buffer, dir) {
  if (!MAC) ready()
  const id = randomUUID(), tmp = path.join(os.tmpdir(), 'closet-' + id), photo = id + '.jpg', cutout = id + '.png'
  await fs.writeFile(tmp, buffer, { mode: 0o600 })
  try { await cut([tmp, path.join(dir, photo), path.join(dir, cutout)]); return { photo, cutout, ok: true } }
  catch (e) { if (e.code === 3 || (e.code !== 2 && existsSync(path.join(dir, photo.replace('.jpg', '.t.jpg'))))) /* no subject, or the remover itself failed: the photo is still good */ return { photo, cutout: null, ok: false }; throw new Invalid('That file is not a photo I can open.') }
  finally { await fs.rm(tmp, { force: true }) }
}
