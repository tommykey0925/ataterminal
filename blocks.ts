// Draws a picture at several pixels to a cell with block characters: quadrants (2 across, 2 down),
// sextants (2 across, 3 down) or octants (2 across, 4 down). Each cell shows two colors, so its pixels are split into the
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

// Octant glyphs: pixels numbered left to right, top to bottom, 1, 2, 4 … 128. Unicode 16 added
// the patterns from U+1CD00 that weren't already somewhere else: quadrants, halves, quarters.
const OCTANTS = [
  0x20, 0x1cea8, 0x1ceab, 0x1fb82, 0x1cd00, 0x2598, 0x1cd01, 0x1cd02,
  0x1cd03, 0x1cd04, 0x259d, 0x1cd05, 0x1cd06, 0x1cd07, 0x1cd08, 0x2580,
  0x1cd09, 0x1cd0a, 0x1cd0b, 0x1cd0c, 0x1fbe6, 0x1cd0d, 0x1cd0e, 0x1cd0f,
  0x1cd10, 0x1cd11, 0x1cd12, 0x1cd13, 0x1cd14, 0x1cd15, 0x1cd16, 0x1cd17,
  0x1cd18, 0x1cd19, 0x1cd1a, 0x1cd1b, 0x1cd1c, 0x1cd1d, 0x1cd1e, 0x1cd1f,
  0x1fbe7, 0x1cd20, 0x1cd21, 0x1cd22, 0x1cd23, 0x1cd24, 0x1cd25, 0x1cd26,
  0x1cd27, 0x1cd28, 0x1cd29, 0x1cd2a, 0x1cd2b, 0x1cd2c, 0x1cd2d, 0x1cd2e,
  0x1cd2f, 0x1cd30, 0x1cd31, 0x1cd32, 0x1cd33, 0x1cd34, 0x1cd35, 0x1fb85,
  0x1cea3, 0x1cd36, 0x1cd37, 0x1cd38, 0x1cd39, 0x1cd3a, 0x1cd3b, 0x1cd3c,
  0x1cd3d, 0x1cd3e, 0x1cd3f, 0x1cd40, 0x1cd41, 0x1cd42, 0x1cd43, 0x1cd44,
  0x2596, 0x1cd45, 0x1cd46, 0x1cd47, 0x1cd48, 0x258c, 0x1cd49, 0x1cd4a,
  0x1cd4b, 0x1cd4c, 0x259e, 0x1cd4d, 0x1cd4e, 0x1cd4f, 0x1cd50, 0x259b,
  0x1cd51, 0x1cd52, 0x1cd53, 0x1cd54, 0x1cd55, 0x1cd56, 0x1cd57, 0x1cd58,
  0x1cd59, 0x1cd5a, 0x1cd5b, 0x1cd5c, 0x1cd5d, 0x1cd5e, 0x1cd5f, 0x1cd60,
  0x1cd61, 0x1cd62, 0x1cd63, 0x1cd64, 0x1cd65, 0x1cd66, 0x1cd67, 0x1cd68,
  0x1cd69, 0x1cd6a, 0x1cd6b, 0x1cd6c, 0x1cd6d, 0x1cd6e, 0x1cd6f, 0x1cd70,
  0x1cea0, 0x1cd71, 0x1cd72, 0x1cd73, 0x1cd74, 0x1cd75, 0x1cd76, 0x1cd77,
  0x1cd78, 0x1cd79, 0x1cd7a, 0x1cd7b, 0x1cd7c, 0x1cd7d, 0x1cd7e, 0x1cd7f,
  0x1cd80, 0x1cd81, 0x1cd82, 0x1cd83, 0x1cd84, 0x1cd85, 0x1cd86, 0x1cd87,
  0x1cd88, 0x1cd89, 0x1cd8a, 0x1cd8b, 0x1cd8c, 0x1cd8d, 0x1cd8e, 0x1cd8f,
  0x2597, 0x1cd90, 0x1cd91, 0x1cd92, 0x1cd93, 0x259a, 0x1cd94, 0x1cd95,
  0x1cd96, 0x1cd97, 0x2590, 0x1cd98, 0x1cd99, 0x1cd9a, 0x1cd9b, 0x259c,
  0x1cd9c, 0x1cd9d, 0x1cd9e, 0x1cd9f, 0x1cda0, 0x1cda1, 0x1cda2, 0x1cda3,
  0x1cda4, 0x1cda5, 0x1cda6, 0x1cda7, 0x1cda8, 0x1cda9, 0x1cdaa, 0x1cdab,
  0x2582, 0x1cdac, 0x1cdad, 0x1cdae, 0x1cdaf, 0x1cdb0, 0x1cdb1, 0x1cdb2,
  0x1cdb3, 0x1cdb4, 0x1cdb5, 0x1cdb6, 0x1cdb7, 0x1cdb8, 0x1cdb9, 0x1cdba,
  0x1cdbb, 0x1cdbc, 0x1cdbd, 0x1cdbe, 0x1cdbf, 0x1cdc0, 0x1cdc1, 0x1cdc2,
  0x1cdc3, 0x1cdc4, 0x1cdc5, 0x1cdc6, 0x1cdc7, 0x1cdc8, 0x1cdc9, 0x1cdca,
  0x1cdcb, 0x1cdcc, 0x1cdcd, 0x1cdce, 0x1cdcf, 0x1cdd0, 0x1cdd1, 0x1cdd2,
  0x1cdd3, 0x1cdd4, 0x1cdd5, 0x1cdd6, 0x1cdd7, 0x1cdd8, 0x1cdd9, 0x1cdda,
  0x2584, 0x1cddb, 0x1cddc, 0x1cddd, 0x1cdde, 0x2599, 0x1cddf, 0x1cde0,
  0x1cde1, 0x1cde2, 0x259f, 0x1cde3, 0x2586, 0x1cde4, 0x1cde5, 0x2588,
]

const r = new Float64Array(8)
const g = new Float64Array(8)
const b = new Float64Array(8)

function distance(i: number, j: number): number {
  const dr = r[i]! - r[j]!
  const dg = g[i]! - g[j]!
  const db = b[i]! - b[j]!
  return dr * dr * 2 + dg * dg * 4 + db * db * 3
}

/**
 * Fills `rect` with `shade`, called for each pixel `x`, `y`: `rect.columns * 2` across and
 * `rect.rows * down` down, `down` being 2 for quadrants, 3 for sextants or 4 for octants.
 */
function drawBlocks(frame: Frame, rect: Rect, down: number, shade: (x: number, y: number) => number) {
  const cells = frame.cells
  const styles = frame.styles
  const count = down * 2
  const glyphs = down === 4 ? OCTANTS : down === 3 ? SEXTANTS : QUADRANTS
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
