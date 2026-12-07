// Draws a picture at four pixels to a cell, two across and two down, with the quadrant block
// characters: each cell shows two colors, so its four pixels are split into the two groups that
// keep the colors truest, and the glyph puts one color where its group is.
import { type Frame, type Rect, setCell } from "tui"

// The glyph for each set of lit quadrants: top left 1, top right 2, bottom left 4, bottom right 8.
const GLYPHS = [
  0x20, 0x2598, 0x259d, 0x2580, 0x2596, 0x258c, 0x259e, 0x259b,
  0x2597, 0x259a, 0x2590, 0x259c, 0x2584, 0x2599, 0x259f, 0x2588,
]
// The ways to split four pixels into two groups: the group holding the top left is lit.
const SPLITS = [15, 1 | 2, 1 | 4, 1 | 8, 1, 1 | 2 | 4, 1 | 2 | 8, 1 | 4 | 8]

const r = new Float64Array(4)
const g = new Float64Array(4)
const b = new Float64Array(4)

/**
 * Fills `rect` with `shade`, called for each pixel `x`, `y`: `rect.columns * 2` across and
 * `rect.rows * 2` down. Each pixel is half as wide as it is tall, as a cell's quarter is.
 */
function drawQuadrants(frame: Frame, rect: Rect, shade: (x: number, y: number) => number) {
  const cells = frame.cells
  const styles = frame.styles
  for (let row = 0; row < rect.rows; row++) {
    for (let column = 0; column < rect.columns; column++) {
      for (let q = 0; q < 4; q++) {
        const c = shade(column * 2 + (q & 1), row * 2 + (q >> 1))
        r[q] = (c >> 16) & 255
        g[q] = (c >> 8) & 255
        b[q] = c & 255
      }
      // Try each split; keep the one whose two average colors stray least from the pixels.
      let bestMask = 15
      let bestError = Infinity
      let fore = 0
      let back = 0
      for (const mask of SPLITS) {
        let ar = 0, ag = 0, ab = 0, an = 0
        let br = 0, bg = 0, bb = 0, bn = 0
        for (let q = 0; q < 4; q++) {
          if (mask & (1 << q)) {
            ar += r[q]!; ag += g[q]!; ab += b[q]!; an++
          } else {
            br += r[q]!; bg += g[q]!; bb += b[q]!; bn++
          }
        }
        ar /= an; ag /= an; ab /= an
        if (bn > 0) {
          br /= bn; bg /= bn; bb /= bn
        }
        let error = 0
        for (let q = 0; q < 4; q++) {
          const lit = (mask & (1 << q)) !== 0
          const dr = r[q]! - (lit ? ar : br)
          const dg = g[q]! - (lit ? ag : bg)
          const db = b[q]! - (lit ? ab : bb)
          error += dr * dr * 2 + dg * dg * 4 + db * db * 3
        }
        if (error < bestError) {
          bestError = error
          bestMask = mask
          fore = (Math.round(ar) << 16) | (Math.round(ag) << 8) | Math.round(ab)
          back = bn > 0 ? (Math.round(br) << 16) | (Math.round(bg) << 8) | Math.round(bb) : fore
        }
        // A flat cell can't be bettered.
        if (error < 1) break
      }
      setCell(cells, rect.x + column, rect.y + row, GLYPHS[bestMask]!, styles.rgb(fore, back))
    }
  }
}

export { drawQuadrants }
