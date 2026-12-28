import AppKit
import CoreImage
import ImageIO
import UniformTypeIdentifiers
import Vision
// cutout <in> <photo.jpg> <cutout.png>  (also writes a small .t. copy of each)   exit 0 ok, 2 not an image, 3 no subject found (photo still written)
let a = CommandLine.arguments
guard a.count == 4 else { exit(64) }
let opts: [CFString: Any] = [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: 1400]
guard let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: a[1]) as CFURL, nil),
      let img = CGImageSourceCreateThumbnailAtIndex(src, 0, opts as CFDictionary) else { exit(2) }
func write(_ i: CGImage, _ path: String, _ type: UTType) {
  guard let d = CGImageDestinationCreateWithURL(URL(fileURLWithPath: path) as CFURL, type.identifier as CFString, 1, nil) else { exit(5) }
  CGImageDestinationAddImage(d, i, [kCGImageDestinationLossyCompressionQuality: 0.86] as CFDictionary)
  if !CGImageDestinationFinalize(d) { exit(5) }
}
func shrink(_ i: CGImage, _ side: Int) -> CGImage {
  let k = min(1, Double(side) / Double(max(i.width, i.height))), w = max(1, Int(Double(i.width) * k)), h = max(1, Int(Double(i.height) * k))
  guard let c = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return i }
  c.interpolationQuality = .high; c.draw(i, in: CGRect(x: 0, y: 0, width: w, height: h)); return c.makeImage() ?? i
}
func small(_ p: String) -> String { let u = URL(fileURLWithPath: p); return u.deletingPathExtension().path + ".t." + u.pathExtension }
write(img, a[2], .jpeg)
write(shrink(img, 600), small(a[2]), .jpeg)
let h = VNImageRequestHandler(cgImage: img)
let r = VNGenerateForegroundInstanceMaskRequest()
do {
  try h.perform([r])
  guard let o = r.results?.first, !o.allInstances.isEmpty else { exit(3) }
  let buf = try o.generateMaskedImage(ofInstances: o.allInstances, from: h, croppedToInstancesExtent: true)
  let ci = CIImage(cvPixelBuffer: buf)
  guard let out = CIContext().createCGImage(ci, from: ci.extent) else { exit(3) }
  write(shrink(out, 1100), a[3], .png)
  write(shrink(out, 600), small(a[3]), .png)
} catch { exit(3) }
