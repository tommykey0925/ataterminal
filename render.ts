// Turns the scene into ASCII cells. Each cell is shaded twice, once in its upper half and once in
// its lower. The luminance is sharpened so small features hold, glyphs are picked by how much ink
// they put down, and strong edges get a glyph that runs along them.
import { type Frame, setCell } from "tui"
import { color, dust, hitMaterial, pose, shade } from "./scene.ts"

const HAIR = 2
const TEAR = 4

// ASCII glyphs from empty to full, and how much ink each puts down, measured in a monospace font.
const GLYPHS = " `.-',:~;!+=><cvizxsCuoeaO0#8QB@"
const DENSITY = [0.000, 0.077, 0.095, 0.098, 0.120, 0.165, 0.189, 0.201, 0.260, 0.308, 0.387, 0.396, 0.432, 0.432, 0.461, 0.497, 0.501, 0.515, 0.528, 0.543, 0.572, 0.579, 0.634, 0.682, 0.771, 0.825, 0.849, 0.876, 0.883, 0.893, 0.958, 1.000]
const CODES = Array.from(GLYPHS, (ch) => ch.codePointAt(0) ?? 32)
// For each of 256 levels, the glyph whose ink is nearest.
const BY_LEVEL = new Uint16Array(256)
for (let i = 0; i < 256; i++) {
  const want = i / 255
  let best = 0
  for (let g = 1; g < DENSITY.length; g++) {
    if (Math.abs(DENSITY[g]! - want) < Math.abs(DENSITY[best]! - want)) best = g
  }
  BY_LEVEL[i] = CODES[best]!
}

const options = { colorful: true, quality: true, edges: true }

let lumTop = new Float32Array(0)
let lumBottom = new Float32Array(0)
let lum = new Float32Array(0)
let material = new Uint8Array(0)
let red = new Float32Array(0)
let green = new Float32Array(0)
let blue = new Float32Array(0)
let size = 0

const particles: { u: number; v: number; bright: number }[] = []

function pack(r: number, g: number, b: number): number {
  const cr = Math.round(Math.max(0, Math.min(1, r)) * 255)
  const cg = Math.round(Math.max(0, Math.min(1, g)) * 255)
  const cb = Math.round(Math.max(0, Math.min(1, b)) * 255)
  return (cr << 16) | (cg << 8) | cb
}

/** The ink a luminance wants, 0 to 1: dark grays stay empty. */
function inkOf(l: number): number {
  return Math.pow(Math.max(0, (l - 0.014) / 0.986), 0.68)
}

function draw(frame: Frame, columns: number, rows: number, time: number) {
  pose(time)
  const count = columns * rows
  if (count !== size) {
    size = count
    lumTop = new Float32Array(count)
    lumBottom = new Float32Array(count)
    lum = new Float32Array(count)
    material = new Uint8Array(count)
    red = new Float32Array(count)
    green = new Float32Array(count)
    blue = new Float32Array(count)
  }

  // Shade every cell: two samples, or one in the faster mode.
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const i = row * columns + column
      const u = (column + 0.5 - columns / 2) / rows
      if (options.quality) {
        const top = shade(u, (rows / 2 - (row + 0.25)) * (2 / rows), time)
        const tr = color[0]!, tg = color[1]!, tb = color[2]!
        const topMaterial = hitMaterial
        const bottom = shade(u, (rows / 2 - (row + 0.75)) * (2 / rows), time)
        material[i] = topMaterial === TEAR || hitMaterial === TEAR ? TEAR : topMaterial === hitMaterial ? hitMaterial : 0
        lumTop[i] = top
        lumBottom[i] = bottom
        lum[i] = (top + bottom) / 2
        red[i] = (tr + color[0]!) / 2
        green[i] = (tg + color[1]!) / 2
        blue[i] = (tb + color[2]!) / 2
      } else {
        const l = shade(u, (rows / 2 - (row + 0.5)) * (2 / rows), time)
        material[i] = hitMaterial
        lumTop[i] = l
        lumBottom[i] = l
        lum[i] = l
        red[i] = color[0]!
        green[i] = color[1]!
        blue[i] = color[2]!
      }
    }
  }

  // The crown: where the hair starts, which strands fall away from.
  let crownRow = -1
  let crownSum = 0
  let crownCount = 0
  for (let row = 0; row < rows && crownRow < 0; row++) {
    for (let column = 0; column < columns; column++) {
      if (material[row * columns + column] === HAIR) {
        crownSum += column
        crownCount++
      }
    }
    if (crownCount > 0) crownRow = row
  }
  const crownColumn = crownCount > 0 ? crownSum / crownCount : columns / 2
  // The crown sits a little behind the hairline as seen: strands start a few rows below it.
  const crownY = crownRow + rows * 0.06

  const cells = frame.cells
  const styles = frame.styles
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const i = row * columns + column
      const l = lum[i]!
      // The neighbors, clamped at the screen's edge.
      const left = column > 0 ? lum[i - 1]! : l
      const right = column < columns - 1 ? lum[i + 1]! : l
      const up = row > 0 ? lum[i - columns]! : l
      const down = row < rows - 1 ? lum[i + columns]! : l
      // Unsharp mask: features a cell wide stand out from what's around them.
      const blur = (left + right + up + down) * 0.25
      const sharp = Math.max(0, l + (l - blur) * 0.9)
      const ink = inkOf(sharp)
      let code = BY_LEVEL[Math.min(255, Math.round(ink * 255))]!

      const what = material[i]!
      if (what === HAIR && ink > 0.06) {
        // Hair: strands, drawn along the way they fall from the crown.
        const dx = column - crownColumn
        const dy = (row - crownY) * 2
        const a = Math.atan2(dy, dx)
        const along = ((a % Math.PI) + Math.PI) % Math.PI
        if (along < Math.PI / 8 || along > (7 * Math.PI) / 8) code = ink > 0.3 ? 0x7e : 0x2d // ~ -
        else if (along < (3 * Math.PI) / 8) code = ink > 0.3 ? 0x5c : 0x60 // \ `
        else if (along < (5 * Math.PI) / 8) code = ink > 0.3 ? 0x7c : 0x27 // | '
        else code = ink > 0.3 ? 0x2f : 0x2c // / ,
        if (ink > 0.55) code = along > Math.PI / 2 ? 0x28 : 0x29 // ( )
      } else if (what === TEAR) {
        // Tears: a bead of light.
        code = ink > 0.45 ? 0x4f : 0x6f // O o
      } else if (ink > 0.04) {
        const top = lumTop[i]!
        const bottom = lumBottom[i]!
        const split = inkOf(top) - inkOf(bottom)
        // Gradients in ink: a cell is twice as tall as wide, so a row step counts double.
        const gx = inkOf(right) - inkOf(left)
        const gy = (inkOf(down) - inkOf(up)) * 0.5 - split * 0.5
        const strength = Math.sqrt(gx * gx + gy * gy)
        if (options.edges && strength > 0.32 && ink < 0.75) {
          // The edge runs across the gradient.
          const angle = Math.atan2(gy, gx)
          const a = ((angle % Math.PI) + Math.PI) % Math.PI
          if (a < Math.PI / 8 || a > (7 * Math.PI) / 8) code = 0x7c // |
          else if (a < (3 * Math.PI) / 8) code = 0x5c // \  (light to the lower right)
          else if (a < (5 * Math.PI) / 8) code = split > 0 ? 0x2d : 0x5f // - or _
          else code = 0x2f // /
        } else if (Math.abs(split) > 0.3 && ink < 0.5) {
          // A sharp change inside the cell: a glyph that sits where the light is.
          code = split > 0 ? (ink < 0.25 ? 0x60 : 0x22) : ink < 0.25 ? 0x2e : 0x5f
        }
      }

      // The glyph carries the brightness; the color carries the hue, lifted so dim glyphs show it.
      let fg: number
      if (what === TEAR) {
        fg = pack(0.55 + l, 0.7 + l, 0.85 + l)
      } else if (options.colorful) {
        const lift = 1.1 / Math.max(0.32, Math.pow(Math.max(l, 0.0001), 0.28))
        fg = pack(red[i]! * lift, green[i]! * lift, blue[i]! * lift)
      } else {
        const g = 0.35 + 0.65 * ink
        fg = pack(g, g, g)
      }
      setCell(cells, column, row, code, styles.rgb(fg, 0))
    }
  }

  // Dust drifting through the light, only over the dark.
  dust(time, particles, 26, columns / rows / 2)
  for (const p of particles) {
    const column = Math.round(p.u * rows + columns / 2)
    const row = Math.round(rows / 2 - (p.v * rows) / 2)
    if (column < 0 || row < 0 || column >= columns || row >= rows) continue
    if (lum[row * columns + column]! > 0.03) continue
    const level = 0.25 + 0.45 * p.bright
    setCell(cells, column, row, p.bright > 0.75 ? 0x2a : 0x2e, styles.rgb(pack(level, level * 0.9, level * 0.75), 0))
  }
}

export { draw, options }
