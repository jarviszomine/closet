// Gets the background remover for Linux: "silueta", a smaller U-2-Net, from the rembg project. The file is checked before it is used.
import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto'; import { fileURLToPath } from 'node:url'
const URL_ = 'https://github.com/danielgatis/rembg/releases/download/v0.0.0/silueta.onnx', SHA = '75da6c8d2f8096ec743d071951be73b4a8bc7b3e51d9a6625d63644f90ffeedb'
const root = fileURLToPath(new URL('../portable/', import.meta.url)), to = path.join(root, 'model.onnx'), good = b => createHash('sha256').update(b).digest('hex') === SHA
// The package brings files for every kind of computer. Only this one's are kept, which saves about 200 MB.
const bin = path.join(root, 'node_modules/onnxruntime-node/bin')
for (const v of fs.existsSync(bin) ? fs.readdirSync(bin) : []) for (const os of fs.readdirSync(path.join(bin, v))) {
  const d = path.join(bin, v, os); if (os !== process.platform) { fs.rmSync(d, { recursive: true, force: true }); continue }
  for (const a of fs.readdirSync(d)) if (a !== process.arch) fs.rmSync(path.join(d, a), { recursive: true, force: true })
}
if (!fs.existsSync(to) || !good(fs.readFileSync(to))) {
  const r = await fetch(URL_, { signal: AbortSignal.timeout(600000) }).catch(e => { console.error('The background remover could not be downloaded:', e.cause?.code || e.message); process.exit(1) })
  const b = r.ok ? Buffer.from(await r.arrayBuffer()) : null
  if (!b || !good(b)) { console.error('The background remover did not download correctly. Run this again.'); process.exit(1) }
  fs.writeFileSync(to + '.part', b); fs.renameSync(to + '.part', to)
}
