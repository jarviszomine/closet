import { execFile } from 'node:child_process'; import { promisify } from 'node:util'
import { randomUUID } from 'node:crypto'; import fs from 'node:fs/promises'; import path from 'node:path'; import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { Invalid } from './items.js'
const run = promisify(execFile), BIN = fileURLToPath(new URL('../bin/cutout', import.meta.url))
export async function savePhoto(buffer, dir) {
  const id = randomUUID(), tmp = path.join(os.tmpdir(), 'closet-' + id), photo = id + '.jpg', cutout = id + '.png'
  await fs.writeFile(tmp, buffer, { mode: 0o600 })
  try { await run(BIN, [tmp, path.join(dir, photo), path.join(dir, cutout)], { timeout: 60000 }); return { photo, cutout, ok: true } }
  catch (e) { if (e.code === 3) return { photo, cutout: null, ok: false }; throw new Invalid('That file is not a photo I can open.') }
  finally { await fs.rm(tmp, { force: true }) }
}
