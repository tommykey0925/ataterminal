// 涙 (namida): an original anime-style young man in a kimono, crying, drawn in the terminal.
// Run it with `node app.ts`, or build a native executable with scriptc.
import { drawShader, type Frame, matchesShortcut, runApp, split, text } from "tui"
import { pixelAt, render } from "./picture.ts"

let paused = false
let clock = 0
let width = 1
let height = 1

function view(frame: Frame) {
  const [stage, footer] = split(frame.rect, "rows", [-1, 1])
  if (!paused) clock += Math.min(frame.delta, 100) / 1000
  // Two pixels to a cell, one above the other.
  width = stage.columns
  height = stage.rows * 2
  render(width, height, clock)
  drawShader(frame, stage, pixelAt)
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
