// Opens and resizes photos on Linux. A Mac uses its own tools instead.
import fs from 'node:fs/promises'; import sharp from 'sharp'
const HEIC = /^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/
/** Any photo, upright, with iPhone HEIC included. */
export async function open(file) {
  const b = await fs.readFile(file)
  if (b.toString('latin1', 4, 8) === 'ftyp' && HEIC.test(b.toString('latin1', 8, 12))) {
    try { const { width, height, data } = await (await import('heic-decode')).default({ buffer: b }); return sharp(Buffer.from(data), { raw: { width, height, channels: 4 } }) } catch { /* AVIF can carry the same mark, so let sharp try */ }
  }
  return sharp(b).autoOrient()
}
export const fit = (img, side) => img.resize(side, side, { fit: 'inside', withoutEnlargement: true })
export const jpeg = (img, quality) => img.flatten({ background: '#fff' }).jpeg({ quality })
const save = async (img, file) => fs.writeFile(file, await img.toBuffer(), { mode: 0o600 })
export const toJpeg = async (from, to) => save(jpeg(await open(from), 88), to)
export const shrink = async (from, to, side) => { const i = fit(await open(from), side); await save(/\.png$/i.test(to) ? i.png() : jpeg(i, 86), to) }
