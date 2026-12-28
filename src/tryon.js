// Shows an outfit on the person's own photo. Only that photo and the clothes photos go to the AI they connected.
import { execFile } from 'node:child_process'; import { promisify } from 'node:util'; import { createHash } from 'node:crypto'; import os from 'node:os'; import path from 'node:path'; import fs from 'node:fs/promises'
import { getKv, setKv } from './db.js'; import { getItem, Invalid } from './items.js'
const run = promisify(execFile)
const PROMPT = names => `Image 1 is a photo of a real adult. The other images are their own clothes, in this order: ${names.join('; ')}.
Show the same person wearing exactly those clothes, full length, standing naturally and facing the camera, against a plain pale grey background with soft daylight.
Keep their face, hair, skin tone, age, height and body shape exactly as in image 1. Do not slim, smooth or beautify them. Match each garment's colour, pattern, logo, length and fit to its photo. Anything they need that is not supplied stays as it is in image 1. Always fully clothed. No text, no extra people, no added accessories.`
const busy = new Map()
export async function tryOn(db, images, itemIds, deps) {
  const me = getKv(db, 'person'); if (!me) throw new Invalid('Add a photo of yourself first, in You.')
  const items = itemIds.map(i => getItem(db, i)).filter(Boolean), have = items.filter(i => i.photo); if (!have.length) throw new Invalid('These clothes have no photos yet, so I cannot show them on you.')
  const files = have.map(i => i.cutout || i.photo), key = createHash('sha256').update([me.photo, ...files.slice().sort()].join()).digest('hex').slice(0, 32), out = { missing: items.filter(i => !i.photo).map(i => i.name) }
  const old = getKv(db, 'tries', []).find(t => t.key === key); if (old) return { ...out, image: old.file }
  const lock = images + key; if (busy.has(lock)) return { ...out, image: await busy.get(lock) }
  const work = (async () => {
    const file = `try-${key}.jpg`, tmp = path.join(os.tmpdir(), `closet-${key}.png`)
    try {
      await deps.makeImage({ prompt: PROMPT(have.map(i => `${i.name} (${i.type})`)), images: [me.photo, ...files].map(f => path.join(images, f)), out: tmp })
      if (getKv(db, 'person')?.photo !== me.photo) throw new Invalid('Your photo changed while the picture was being made. Try again.')
      await run('/usr/bin/sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '88', tmp, '--out', path.join(images, file)])
      if (getKv(db, 'person')?.photo !== me.photo) { await fs.rm(path.join(images, file), { force: true }); throw new Invalid('Your photo changed while the picture was being made. Try again.') }
      setKv(db, 'tries', [{ key, file }, ...getKv(db, 'tries', []).filter(t => t.key !== key)]) // straight after the check, so a removal cannot slip between
    } finally { await fs.rm(tmp, { force: true }) }
    const extra = getKv(db, 'tries', []).slice(40); setKv(db, 'tries', getKv(db, 'tries', []).slice(0, 40)); for (const t of extra) await fs.rm(path.join(images, t.file), { force: true }); return file
  })().finally(() => busy.delete(lock))
  busy.set(lock, work); return { ...out, image: await work }
}
export async function clearTries(db, images) { const old = getKv(db, 'tries', []).map(t => t.file); setKv(db, 'tries', []); for (const f of old) await fs.rm(path.join(images, f), { force: true }); return old }
