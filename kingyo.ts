// 金魚 (kingyo): goldfish swimming in a pond, as smoothly as the terminal can show.
// Run it with `node kingyo.ts`, or build a native executable with scriptc. Click to feed them.
import { drawShader, type Frame, matchesShortcut, runApp, split, text } from "tui"
import { feed, setPixel, shade, step } from "./fish.ts"
import { drawQuadrants } from "./quadrants.ts"

let width = 1
let height = 1
let paused = false
/** Four pixels to a cell (quadrant blocks), or two (half blocks). */
let fine = true
let pending: { x: number; y: number }[] = []

// Screen pixels to picture units: `y` down, the screen -1 to 1 tall.
function pixel(x: number, y: number) {
  return shade((x + 0.5 - width / 2) / (height / 2), (y + 0.5 - height / 2) / (height / 2))
}

// The same with two pixels across each cell, each half as wide.
function finePixel(x: number, y: number) {
  return shade(((x + 0.5) / 2 - width / 2) / (height / 2), (y + 0.5 - height / 2) / (height / 2))
}

function view(frame: Frame) {
  const [stage, footer] = split(frame.rect, "rows", [-1, 1])
  // Two pixels to a cell, one above the other.
  width = stage.columns
  height = stage.rows * 2
  for (const p of pending) feed((p.x + 0.5 - width / 2) / (height / 2), (p.y * 2 + 1 - height / 2) / (height / 2))
  pending = []
  if (!paused) step(frame.delta / 1000, width / height)
  if (fine) {
    // Edges are smoothed over the narrower of a pixel's sides.
    setPixel(1 / height)
    drawQuadrants(frame, stage, finePixel)
  } else {
    setPixel(2 / height)
    drawShader(frame, stage, pixel)
  }
  const rate = frame.time > 1000 && !paused ? `${frame.fps} fps · ` : ""
  text(frame, 1, footer.y, "金魚", frame.theme.muted)
  const help = `${rate}クリックで餌 · f 餌 · d ${fine ? "粗く" : "細かく"} · space 一時停止 · q 終了`
  text(frame, Math.max(6, footer.columns - help.length - 8), footer.y, help, frame.theme.muted)
}

runApp({
  fps: 60,
  mouse: true,
  view,
  keys: (key) => {
    if (key.mouse && key.mouse.action === "press" && key.mouse.button === "left") {
      pending.push({ x: key.mouse.x, y: key.mouse.y })
      return true
    }
    if (matchesShortcut(key, "f")) {
      pending.push({ x: Math.random() * width, y: Math.random() * (height / 2) })
      return true
    }
    if (matchesShortcut(key, "d")) {
      fine = !fine
      return true
    }
    if (matchesShortcut(key, "space")) {
      paused = !paused
      return true
    }
    if (matchesShortcut(key, "q")) {
      process.exit(0)
    }
    return false
  },
})
