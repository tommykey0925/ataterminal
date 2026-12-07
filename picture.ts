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
  0x232a42, 0x141828, 0x5f73a8, 0x0a0b14, // hair
  0x3a1a08, 0x8a4a1c, 0xf0a848, 0x1c0d0d, // eyes, lashes
  0xffffff, 0xc8d0ec, 0xc8ecff, 0x7fb0d8, // whites, tears
  0xff8c96, 0xf7b3b0, // blush
  0x1e2235, 0x121522, 0xf4f1ea, 0xc9c4d6, // kimono
  0xffc4d4, 0x6a1f2a, // petals, the mouth
  0x1c1e42, 0x2a2348, 0x3e2a52, 0x56315a, 0x6e3a5e, // dusk, top to bottom
  0x6a5a78, 0x9a7a80, // lights out of focus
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
