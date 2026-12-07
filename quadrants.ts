// Draws a picture at several pixels to a cell with block characters: quadrants (2 across, 2 down)
// or sextants (2 across, 3 down). Each cell shows two colors, so its pixels are split into the
// two groups that keep the colors truest, and the glyph puts one color where its group is.
import { type Frame, type Rect, setCell } from "tui"

// Quadrant glyphs for each set of lit pixels: top left 1, top right 2, bottom left 4, bottom right 8.
const QUADRANTS = [
  0x20, 0x2598, 0x259d, 0x2580, 0x2596, 0x258c, 0x259e, 0x259b,
  0x2597, 0x259a, 0x2590, 0x259c, 0x2584, 0x2599, 0x259f, 0x2588,
]

// Sextant glyphs: pixels numbered left to right, top to bottom, 1, 2, 4, 8, 16, 32. Unicode
// lists every pattern from U+1FB00 except the empty one, the full block and the two halves, which
// were already there.
const SEXTANTS = new Array<number>(64)
for (let m = 0; m < 64; m++) {
  if (m === 0) SEXTANTS[m] = 0x20
  else if (m === 63) SEXTANTS[m] = 0x2588
  else if (m === 21) SEXTANTS[m] = 0x258c // ▌
  else if (m === 42) SEXTANTS[m] = 0x2590 // ▐
  else SEXTANTS[m] = 0x1fb00 + m - 1 - (m > 21 ? 1 : 0) - (m > 42 ? 1 : 0)
}

const r = new Float64Array(6)
const g = new Float64Array(6)
const b = new Float64Array(6)

function distance(i: number, j: number): number {
  const dr = r[i]! - r[j]!
  const dg = g[i]! - g[j]!
  const db = b[i]! - b[j]!
  return dr * dr * 2 + dg * dg * 4 + db * db * 3
}

/**
 * Fills `rect` with `shade`, called for each pixel `x`, `y`: `rect.columns * 2` across and
 * `rect.rows * down` down, `down` being 2 for quadrants or 3 for sextants.
 */
function drawBlocks(frame: Frame, rect: Rect, down: number, shade: (x: number, y: number) => number) {
  const cells = frame.cells
  const styles = frame.styles
  const count = down * 2
  const glyphs = down === 3 ? SEXTANTS : QUADRANTS
  for (let row = 0; row < rect.rows; row++) {
    for (let column = 0; column < rect.columns; column++) {
      for (let q = 0; q < count; q++) {
        const c = shade(column * 2 + (q & 1), row * down + (q >> 1))
        r[q] = (c >> 16) & 255
        g[q] = (c >> 8) & 255
        b[q] = c & 255
      }
      // Two groups: seeded by the two pixels farthest apart, each pixel joining the nearer.
      let seedA = 0
      let seedB = 0
      let far = -1
      for (let i = 0; i < count; i++) {
        for (let j = i + 1; j < count; j++) {
          const d = distance(i, j)
          if (d > far) {
            far = d
            seedA = i
            seedB = j
          }
        }
      }
      let mask = 0
      if (far > 12) {
        for (let q = 0; q < count; q++) if (distance(q, seedA) <= distance(q, seedB)) mask |= 1 << q
      } else {
        mask = (1 << count) - 1
      }
      let ar = 0, ag = 0, ab = 0, an = 0
      let br = 0, bg = 0, bb = 0, bn = 0
      for (let q = 0; q < count; q++) {
        if (mask & (1 << q)) {
          ar += r[q]!; ag += g[q]!; ab += b[q]!; an++
        } else {
          br += r[q]!; bg += g[q]!; bb += b[q]!; bn++
        }
      }
      const fore = (Math.round(ar / an) << 16) | (Math.round(ag / an) << 8) | Math.round(ab / an)
      const back = bn > 0 ? (Math.round(br / bn) << 16) | (Math.round(bg / bn) << 8) | Math.round(bb / bn) : fore
      setCell(cells, rect.x + column, rect.y + row, glyphs[mask]!, styles.rgb(fore, back))
    }
  }
}

export { drawBlocks }
