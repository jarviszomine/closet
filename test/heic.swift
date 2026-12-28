import AppKit
import ImageIO
import UniformTypeIdentifiers
// Draws a shirt lying on its side (800x600) and marks it "rotate me", as an iPhone does.
let W = 800, H = 600
let c = CGContext(data: nil, width: W, height: H, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
c.setFillColor(CGColor(red: 0.9, green: 0.9, blue: 0.88, alpha: 1)); c.fill(CGRect(x: 0, y: 0, width: W, height: H))
c.translateBy(x: 400, y: 300); c.rotate(by: .pi / 2); c.scaleBy(x: 2.4, y: -2.4); c.translateBy(x: -100, y: -110)
let p: [(Int, Int)] = [(70,20),(30,38),(8,122),(35,130),(47,86),(46,206),(154,206),(153,86),(165,130),(192,122),(170,38),(130,20),(100,34)]
c.beginPath(); c.move(to: CGPoint(x: p[0].0, y: p[0].1)); p.dropFirst().forEach { c.addLine(to: CGPoint(x: $0.0, y: $0.1)) }; c.closePath()
c.setFillColor(CGColor(red: 0.2, green: 0.3, blue: 0.5, alpha: 1)); c.fillPath()
let d = CGImageDestinationCreateWithURL(URL(fileURLWithPath: CommandLine.arguments[1]) as CFURL, UTType.heic.identifier as CFString, 1, nil)!
CGImageDestinationAddImage(d, c.makeImage()!, [kCGImagePropertyOrientation: 6] as CFDictionary); CGImageDestinationFinalize(d)
