// The same job as tools/cutout.swift, for Linux.
// cutout <in> <photo.jpg> <cutout.png>  (also writes a small .t. copy of each)   exit 0 ok, 2 not an image, 3 no subject found (photo still written)
import fs from 'node:fs'; import { fileURLToPath } from 'node:url'; import sharp from 'sharp'
import { open, fit, jpeg } from './photo.js'
const [from, photo, cutout] = process.argv.slice(2), MODEL = process.env.CLOSET_MODEL || fileURLToPath(new URL('./model.onnx', import.meta.url)), N = 320
if (!cutout) process.exit(64)
const small = p => p.replace(/\.(\w+)$/, '.t.$1'), save = async (img, p) => fs.writeFileSync(p, await img.toBuffer(), { mode: 0o600 })
let data, info
try { ({ data, info } = await fit(await open(from), 1400).flatten({ background: '#fff' }).toColourspace('srgb').raw().toBuffer({ resolveWithObject: true })) } catch { process.exit(2) }
const { width: w, height: h, channels } = info, img = () => sharp(data, { raw: { width: w, height: h, channels } })
await save(jpeg(img(), 86), photo); await save(jpeg(fit(img(), 600), 86), small(photo))
try {
  if (!fs.existsSync(MODEL)) { console.error('The background remover is missing. Run the installer again.'); process.exit(3) }
  const ort = (await import('onnxruntime-node')).default, net = await ort.InferenceSession.create(MODEL, { logSeverityLevel: 3 })
  const px = await img().resize(N, N, { fit: 'fill' }).raw().toBuffer(), x = new Float32Array(3 * N * N), mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225]
  let top = 1; for (const v of px) if (v > top) top = v
  for (let i = 0; i < N * N; i++) for (let c = 0; c < 3; c++) x[c * N * N + i] = (px[i * channels + c] / top - mean[c]) / std[c]
  const p = (await net.run({ [net.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, N, N]) }))[net.outputNames[0]].data
  let lo = Infinity, hi = -Infinity; for (let i = 0; i < N * N; i++) { if (p[i] < lo) lo = p[i]; if (p[i] > hi) hi = p[i] }
  if (hi < 0.5) process.exit(3)
  const m = Buffer.alloc(N * N); for (let i = 0; i < N * N; i++) m[i] = Math.round((p[i] - lo) / (hi - lo) * 255)
  const mask = await sharp(m, { raw: { width: N, height: N, channels: 1 } }).resize(w, h, { fit: 'fill' }).toColourspace('b-w').raw().toBuffer(), out = Buffer.alloc(w * h * 4)
  let l = w, t = h, r = -1, b = -1, n = 0
  for (let y = 0, i = 0; y < h; y++) for (let q = 0; q < w; q++, i++) {
    const a = Math.max(0, Math.min(255, Math.round((mask[i] - 25) * 255 / 205))) // faint haze goes, solid parts stay solid
    out[i * 4] = data[i * channels]; out[i * 4 + 1] = data[i * channels + 1]; out[i * 4 + 2] = data[i * channels + 2]; out[i * 4 + 3] = a
    if (a > 40) { n++; if (q < l) l = q; if (q > r) r = q; if (y < t) t = y; if (y > b) b = y }
  }
  if (n < w * h * 0.005) process.exit(3)
  const cut = await sharp(out, { raw: { width: w, height: h, channels: 4 } }).extract({ left: l, top: t, width: r - l + 1, height: b - t + 1 }).png().toBuffer()
  await save(fit(sharp(cut), 1100).png(), cutout); await save(fit(sharp(cut), 600).png(), small(cutout))
} catch (e) { console.error(e.message); process.exit(3) }
