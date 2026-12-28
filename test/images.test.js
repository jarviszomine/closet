import test from 'node:test'; import assert from 'node:assert/strict'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import { execFileSync } from 'node:child_process'
import { savePhoto } from '../src/images.js'; import { safeGet, isPublic, productDetails, safeLookup } from '../src/fetchlink.js'
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'closet-t-'))
const dim = f => execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', '-g', 'hasAlpha', f]).toString()
test('a rotated HEIC comes out upright and cut out', async () => {
  execFileSync('swift', [new URL('./heic.swift', import.meta.url).pathname, path.join(dir, 'in.heic')])
  const r = await savePhoto(fs.readFileSync(path.join(dir, 'in.heic')), dir)
  assert.match(dim(path.join(dir, r.photo)), /pixelWidth: 600\n\s*pixelHeight: 800/)
  assert.ok(r.ok); assert.match(dim(path.join(dir, r.cutout)), /hasAlpha: yes/)
})
test('not an image is refused', () => assert.rejects(savePhoto(Buffer.from('hello'), dir), /not a photo/))
test('private addresses refused', async () => {
  for (const ip of ['127.0.0.1', '10.1.1.1', '192.168.1.1', '100.100.1.1', '169.254.169.254', '172.20.0.1', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '0.0.0.0']) assert.equal(isPublic(ip), false, ip)
  assert.ok(isPublic('8.8.8.8') && isPublic('2606:4700::1111'))
  for (const u of ['http://127.0.0.1/x', 'http://[::1]/', 'file:///etc/passwd', 'http://2130706433/', 'http://localhost:8787/', 'nonsense']) await assert.rejects(safeGet(u), u)
  safeLookup('localhost', {}, e => assert.match(e.message, /private/))
})
test('redirect to a private address and oversize refused', async () => {
  const s = http.createServer((q, r) => { if (q.url === '/r') { r.writeHead(302, { location: 'http://127.0.0.1/secret' }); r.end() } else { r.writeHead(200, { 'content-type': 'image/png' }); r.end(Buffer.alloc(5000)) } })
  await new Promise(f => s.listen(0, '127.0.0.1', f)); const p = s.address().port
  const lookup = (h, o, cb) => o.all ? cb(null, [{ address: '127.0.0.1', family: 4 }]) : cb(null, '127.0.0.1', 4)
  await assert.rejects(safeGet(`http://shop.test:${p}/r`, { lookup }), /cannot be used/)
  await assert.rejects(safeGet(`http://shop.test:${p}/big`, { lookup, max: 1000 }), /too large/); s.close()
})
test('product details', () => {
  const h = `<meta content="Shop &amp; Co" property="og:site_name"><script type="application/ld+json">{"@graph":[{"@type":"Product","name":"Oxford shirt","brand":{"name":"Acme"},"image":["/a.jpg"],"offers":{"price":"19.99","priceCurrency":"GBP"}}]}</script>`
  assert.deepEqual(productDetails(h, 'https://www.shop.co.uk/p/1'), { name: 'Oxford shirt', brand: 'Acme', shop: 'Shop & Co', price: 19.99, image: 'https://www.shop.co.uk/a.jpg' })
})
