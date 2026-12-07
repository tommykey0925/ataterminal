// Pixel art from the picture: it's drawn on a coarse grid, each pixel one color from a small
// palette, then each grid pixel is blown up to a block of the terminal's half-cell pixels.
import { pose, setPixel, shade } from "./anime.ts"

/** How many pixels tall the picture is drawn, at most: smaller is coarser. */
const GRID_ROWS = 56
// How much of the picture's height shows, and how far down it's centered.
const ZOOM = 0.76
const LIFT = -0.06

// Every color the picture may use: the parts' colors, their shadows, and the sky's bands.
const PALETTE = [
  0xffe6d8, 0xf1b8a5, 0x6b3a36, // skin, shadow, line
  0xdfe3f2, 0x9ea4cc, 0xffffff, 0x3c3f6a, // silver hair
  0x4a0616, 0xa01e34, 0xff4d5e, 0x1c0d0d, // red eyes, lashes
  0xc8d0ec, 0xc8ecff, 0x7fb0d8, // whites in shadow, tears
  0xff8c96, 0xf7b3b0, // blush
  0x7a1a2a, 0x4a0e1a, 0x1c1b24, 0xd8b05a, 0xd9263f, 0x140a14, // haori, collar, gold, ties
  0x0a0d29, 0x10183a, 0x172349, 0x1f2d58, 0x283766, // night, top to bottom
  0x33406e, 0x5f6c9c, 0xa9c4ff, // clouds, glow, rain
  0xf6f1dc, 0xdcd6c0, 0x6a1f2a, // moon, its seas, the mouth
]
const PR = PALETTE.map((c) => (c >> 16) & 255)
const PG = PALETTE.map((c) => (c >> 8) & 255)
const PB = PALETTE.map((c) => c & 255)

function nearest(color: number): number {
  const r = (color >> 16) & 255
  const g = (color >> 8) & 255
  const b = color & 255
  let best = 0
  let bestDistance = 1e9
  for (let i = 0; i < PALETTE.length; i++) {
    const dr = r - PR[i]!
    const dg = g - PG[i]!
    const db = b - PB[i]!
    // Weighted toward green, as the eye sees it.
    const d = dr * dr * 2 + dg * dg * 4 + db * db * 3
    if (d < bestDistance) {
      bestDistance = d
      best = i
    }
  }
  return PALETTE[best]!
}

let grid = new Uint32Array(0)
let gridColumns = 0
let gridRows = 0
let scale = 1
let offsetX = 0
let offsetY = 0

/** Draws the picture for `time` onto a grid that fills `width` by `height` pixels when scaled. */
function render(width: number, height: number, time: number) {
  scale = Math.max(1, Math.floor(height / GRID_ROWS))
  gridRows = Math.ceil(height / scale)
  gridColumns = Math.ceil(width / scale)
  // Center the grid: what's left over splits evenly on both sides.
  offsetX = Math.floor((gridColumns * scale - width) / 2)
  offsetY = Math.floor((gridRows * scale - height) / 2)
  if (grid.length !== gridColumns * gridRows) grid = new Uint32Array(gridColumns * gridRows)
  pose(time)
  setPixel((2 * ZOOM) / gridRows)
  for (let y = 0; y < gridRows; y++) {
    for (let x = 0; x < gridColumns; x++) {
      const u = ((x + 0.5 - gridColumns / 2) / (gridRows / 2)) * ZOOM
      const v = ((gridRows / 2 - (y + 0.5)) / (gridRows / 2)) * ZOOM + LIFT
      grid[y * gridColumns + x] = nearest(shade(u, v))
    }
  }
}

/** The color of one of the screen's pixels, after `render`. */
function pixelAt(x: number, y: number): number {
  const gx = Math.min(gridColumns - 1, Math.floor((x + offsetX) / scale))
  const gy = Math.min(gridRows - 1, Math.floor((y + offsetY) / scale))
  return grid[gy * gridColumns + gx]!
}

export { pixelAt, render }
