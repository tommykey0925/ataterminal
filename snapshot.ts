// Renders frames with no terminal, to HTML: `node snapshot.ts <out-dir> [columns] [rows] [times…]`.
import { createTestApp, type Frame } from "tui"
import { writeFileSync } from "node:fs"
import { draw } from "./render.ts"

const [out = ".", columnsArg = "160", rowsArg = "60", ...timeArgs] = process.argv.slice(2)
const columns = Number(columnsArg)
const rows = Number(rowsArg)
const times = timeArgs.length > 0 ? timeArgs.map(Number) : [0.5, 1.0, 2.6, 4.0]

let time = 0
const app = createTestApp({ columns, rows, fps: 30, view: (frame: Frame) => draw(frame, columns, rows, time) })

for (const at of times) {
  time = at
  const started = performance.now()
  app.advance(16)
  const ms = performance.now() - started
  let html = `<html><body style="background:#000;margin:0"><pre style="font:12px/14px monospace;margin:8px">`
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const cell = app.cell(x, y)
      const ch = cell.text === "<" ? "&lt;" : cell.text === ">" ? "&gt;" : cell.text === "&" ? "&amp;" : cell.text || " "
      html += `<span style="color:${typeof cell.fg === "string" && cell.fg.startsWith("#") ? cell.fg : "#888"}">${ch}</span>`
    }
    html += "\n"
  }
  html += "</pre></body></html>"
  writeFileSync(`${out}/frame-${at}.html`, html)
  console.log(`t=${at}s ${columns}×${rows} in ${ms.toFixed(0)} ms`)
}
