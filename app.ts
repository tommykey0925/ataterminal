// 涙 (namida): a quiet cry in ASCII. Run it with `node app.ts`, or build it with scriptc.
import { type Frame, matchesShortcut, runApp, split, text } from "tui"
import { draw, options } from "./render.ts"

let paused = false
let clock = 0

function view(frame: Frame) {
  const [stage, footer] = split(frame.rect, "rows", [-1, 1])
  if (!paused) clock += Math.min(frame.delta, 100) / 1000
  draw(frame, stage.columns, stage.rows, clock)
  const rate = frame.time > 1000 && !paused ? `${frame.fps} fps · ` : ""
  text(frame, 1, footer.y, "涙", frame.theme.muted)
  const help = `${rate}space 一時停止 · c 色 · h 画質 · q 終了`
  text(frame, Math.max(4, footer.columns - help.length - 8), footer.y, help, frame.theme.muted)
}

runApp({
  fps: 30,
  view,
  keys: (key) => {
    if (matchesShortcut(key, "space")) {
      paused = !paused
      return true
    }
    if (matchesShortcut(key, "c")) {
      options.colorful = !options.colorful
      return true
    }
    if (matchesShortcut(key, "h")) {
      options.quality = !options.quality
      return true
    }
    if (matchesShortcut(key, "q")) {
      process.exit(0)
    }
    return false
  },
})
