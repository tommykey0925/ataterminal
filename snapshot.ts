// Renders frames with no terminal, as PPM images at the terminal's resolution or any other:
// `node snapshot.ts <out-dir> [width] [height] [seconds…]`.
import { writeFileSync } from "node:fs"
import { pose, setPixel, shade } from "./anime.ts"

const [out = ".", widthArg = "160", heightArg = "100", ...timeArgs] = process.argv.slice(2)
const width = Number(widthArg)
const height = Number(heightArg)
const times = timeArgs.length > 0 ? timeArgs.map(Number) : [0.5, 1.0, 2.6, 4.0]
const ZOOM = 0.9
const LIFT = -0.1

for (const at of times) {
  pose(at)
  setPixel((2 * ZOOM) / height)
  const started = performance.now()
  const bytes = new Uint8Array(width * height * 3)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const c = shade(((x + 0.5 - width / 2) / (height / 2)) * ZOOM, ((height / 2 - (y + 0.5)) / (height / 2)) * ZOOM + LIFT)
      const i = (y * width + x) * 3
      bytes[i] = (c >> 16) & 255
      bytes[i + 1] = (c >> 8) & 255
      bytes[i + 2] = c & 255
    }
  }
  const ms = performance.now() - started
  const header = new TextEncoder().encode(`P6 ${width} ${height} 255\n`)
  const file = new Uint8Array(header.length + bytes.length)
  file.set(header)
  file.set(bytes, header.length)
  writeFileSync(`${out}/frame-${at}.ppm`, file)
  console.log(`t=${at}s ${width}×${height} in ${ms.toFixed(0)} ms`)
}
