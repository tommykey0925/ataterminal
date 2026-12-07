// 金魚 (kingyo): goldfish swimming in a pond, as smoothly as the terminal can show.
// Run it with `node kingyo.ts`, or build a native executable with scriptc. Click to feed them.
import { type Frame, runApp } from "tui"
import { drawBlocks } from "./blocks.ts"
import { feed, setPixel, shade, step } from "./fish.ts"

// Pixels down each cell, two across: 4 draws octants (8 to a cell). Terminals or fonts without
// them can set KINGYO_DOTS=6 for sextants or 4 for quadrants.
const DOTS = Number(process.env.KINGYO_DOTS ?? 8)
const down = DOTS === 4 ? 2 : DOTS === 6 ? 3 : 4

let columns = 1
let rows = 1
let paused = false
let pending: { x: number; y: number }[] = []

// A pixel to picture units: `y` down, the screen -1 to 1 tall. A cell is twice as tall as wide.
function pixel(x: number, y: number) {
  return shade(((x + 0.5) / 2 - columns / 2) / rows, ((y + 0.5) / down - rows / 2) / (rows / 2))
}

function view(frame: Frame) {
  columns = frame.rect.columns
  rows = frame.rect.rows
  for (const p of pending) feed((p.x + 0.5 - columns / 2) / rows, (p.y + 0.5 - rows / 2) / (rows / 2))
  pending = []
  if (!paused) step(frame.delta / 1000, columns / rows / 2)
  // Edges are smoothed over a pixel's narrower side.
  setPixel(Math.min(1, 2 / down) / rows)
  drawBlocks(frame, frame.rect, down, pixel)
}

runApp({
  fps: 60,
  mouse: true,
  view,
  keys: (key) => {
    if (key.mouse) {
      if (key.mouse.action === "press" && key.mouse.button === "left") pending.push({ x: key.mouse.x, y: key.mouse.y })
      return true
    }
    // Only the press: some terminals send the key's release too, which would undo it.
    if (key.event !== "press") return true
    if (key.base === "space" || key.text === " ") {
      paused = !paused
      return true
    }
    if (key.base === "q" || (key.ctrl && key.base === "c")) {
      process.exit(0)
    }
    return false
  },
})
