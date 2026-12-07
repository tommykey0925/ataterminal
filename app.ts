// 涙 (namida): an original anime-style young man in a kimono, crying, drawn in the terminal.
// Run it with `node app.ts`, or build a native executable with scriptc.
import { drawShader, type Frame, matchesShortcut, runApp, split, text } from "tui"
import { pose, setPixel, shade } from "./anime.ts"

// How much of the picture's height the screen shows, and how far down it's centered.
const ZOOM = 0.9
const LIFT = -0.1

let paused = false
let clock = 0
let width = 1
let height = 1

function pixel(x: number, y: number) {
  const u = ((x + 0.5 - width / 2) / (height / 2)) * ZOOM
  const v = ((height / 2 - (y + 0.5)) / (height / 2)) * ZOOM + LIFT
  return shade(u, v)
}

function view(frame: Frame) {
  const [stage, footer] = split(frame.rect, "rows", [-1, 1])
  if (!paused) clock += Math.min(frame.delta, 100) / 1000
  // Two pixels to a cell, one above the other.
  width = stage.columns
  height = stage.rows * 2
  setPixel((2 * ZOOM) / height)
  pose(clock)
  drawShader(frame, stage, pixel)
  const rate = frame.time > 1000 && !paused ? `${frame.fps} fps · ` : ""
  text(frame, 1, footer.y, "涙", frame.theme.muted)
  const help = `${rate}space 一時停止 · q 終了`
  text(frame, Math.max(4, footer.columns - help.length - 6), footer.y, help, frame.theme.muted)
}

runApp({
  fps: 30,
  view,
  keys: (key) => {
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
