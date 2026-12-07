// 涙 — an original anime-style young man, silver-haired, crying in the rain under the moon. Drawn flat, cel style: outlines,
// one base color and one shadow tone per part, highlights in the eyes and tears that catch the light.
// Everything is a 2D signed distance field evaluated per pixel; `shade` returns 0xrrggbb.

// ── Helpers ────────────────────────────────────────────────────────────────────────────────

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

function pulse(t: number, center: number, width: number): number {
  const d = (t - center) / width
  return Math.exp(-d * d)
}

function ellipse(x: number, y: number, cx: number, cy: number, a: number, b: number): number {
  const dx = (x - cx) / a
  const dy = (y - cy) / b
  return (Math.sqrt(dx * dx + dy * dy) - 1) * Math.min(a, b)
}

function segment(x: number, y: number, ax: number, ay: number, bx: number, by: number): number {
  const px = x - ax
  const py = y - ay
  const ex = bx - ax
  const ey = by - ay
  const h = clamp01((px * ex + py * ey) / (ex * ex + ey * ey))
  const dx = px - ex * h
  const dy = py - ey * h
  return Math.sqrt(dx * dx + dy * dy)
}

/** A polygon's signed distance, its corners in `xs`, `ys`. */
function polygon(x: number, y: number, xs: number[], ys: number[]): number {
  const n = xs.length
  let d = (x - xs[0]!) * (x - xs[0]!) + (y - ys[0]!) * (y - ys[0]!)
  let s = 1
  for (let i = 0, j = n - 1; i < n; j = i, i++) {
    const ex = xs[j]! - xs[i]!
    const ey = ys[j]! - ys[i]!
    const wx = x - xs[i]!
    const wy = y - ys[i]!
    const h = clamp01((wx * ex + wy * ey) / (ex * ex + ey * ey))
    const bx = wx - ex * h
    const by = wy - ey * h
    d = Math.min(d, bx * bx + by * by)
    const c1 = y >= ys[i]!
    const c2 = y < ys[j]!
    const c3 = ex * wy > ey * wx
    if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s
  }
  return s * Math.sqrt(d)
}

/** A stroke along a quadratic curve, `w0` wide at its start and `w1` at its end. */
interface Stroke {
  xs: Float64Array
  ys: Float64Array
  ws: Float64Array
  minX: number
  maxX: number
  minY: number
  maxY: number
}

const STROKE_STEPS = 10

function makeStroke(): Stroke {
  return {
    xs: new Float64Array(STROKE_STEPS + 1),
    ys: new Float64Array(STROKE_STEPS + 1),
    ws: new Float64Array(STROKE_STEPS + 1),
    minX: 0,
    maxX: 0,
    minY: 0,
    maxY: 0,
  }
}

function setStroke(
  s: Stroke,
  x0: number, y0: number, x1: number, y1: number, x2: number, y2: number,
  w0: number, w1: number,
) {
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9
  for (let i = 0; i <= STROKE_STEPS; i++) {
    const t = i / STROKE_STEPS
    const a = (1 - t) * (1 - t)
    const b = 2 * (1 - t) * t
    const c = t * t
    const x = a * x0 + b * x1 + c * x2
    const y = a * y0 + b * y1 + c * y2
    const w = w0 + (w1 - w0) * t
    s.xs[i] = x
    s.ys[i] = y
    s.ws[i] = w
    minX = Math.min(minX, x - w)
    maxX = Math.max(maxX, x + w)
    minY = Math.min(minY, y - w)
    maxY = Math.max(maxY, y + w)
  }
  s.minX = minX
  s.maxX = maxX
  s.minY = minY
  s.maxY = maxY
}

function stroke(x: number, y: number, s: Stroke): number {
  // Outside its bounds, the distance to them is close enough.
  const ox = Math.max(s.minX - x, x - s.maxX, 0)
  const oy = Math.max(s.minY - y, y - s.maxY, 0)
  if (ox > 0.02 || oy > 0.02) return Math.max(ox, oy)
  let d = 1e9
  for (let i = 0; i < STROKE_STEPS; i++) {
    const ax = s.xs[i]!
    const ay = s.ys[i]!
    const ex = s.xs[i + 1]! - ax
    const ey = s.ys[i + 1]! - ay
    const px = x - ax
    const py = y - ay
    const h = clamp01((px * ex + py * ey) / (ex * ex + ey * ey))
    const dx = px - ex * h
    const dy = py - ey * h
    const w = s.ws[i]! + (s.ws[i + 1]! - s.ws[i]!) * h
    const dist = Math.sqrt(dx * dx + dy * dy) - w
    if (dist < d) d = dist
  }
  return d
}

// ── Color, composited layer by layer ───────────────────────────────────────────────────────

let cr = 0
let cg = 0
let cb = 0
/** One pixel in picture units: what edges are smoothed over. */
let px = 0.02

function over(r: number, g: number, b: number, a: number) {
  if (a <= 0) return
  cr += (r - cr) * a
  cg += (g - cg) * a
  cb += (b - cb) * a
}

/** How much of a pixel a shape with distance `d` covers. */
function cover(d: number): number {
  return clamp01(0.5 - d / px)
}

/** How much of a pixel a line `w` wide along the edge at distance `d` covers. */
function line(d: number, w: number): number {
  return clamp01(0.5 - (Math.abs(d) - w) / px)
}

function hex(n: number): [number, number, number] {
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

const SKIN = hex(0xffe6d8)
const SKIN_SHADOW = hex(0xf1b8a5)
const SKIN_LINE = hex(0x6b3a36)
const HAIR = hex(0xdfe3f2)
const HAIR_SHADOW = hex(0x9ea4cc)
const HAIR_LIGHT = hex(0xffffff)
const HAIR_LINE = hex(0x3c3f6a)
const IRIS_TOP = hex(0x4a0616)
const IRIS_BOTTOM = hex(0xff4d5e)
const LASH = hex(0x1c0d0d)
const TEAR = hex(0xc8ecff)
const BLUSH = hex(0xff8c96)
const HAORI = hex(0x7a1a2a)
const HAORI_SHADOW = hex(0x4a0e1a)
const COLLAR = hex(0x1c1b24)
const COLLAR_SHADOW = hex(0x0f0e15)
const RAIN = hex(0xa9c4ff)
const GOLD = hex(0xd8b05a)
const MOON = hex(0xf6f1dc)
const OUTLINE = hex(0x140a14)

// ── Pose, set once per frame ───────────────────────────────────────────────────────────────

let headX = 0
let headY = 0
let headCos = 1
let headSin = 0
let bodyY = 0
let close = 0
let sob = 0
let time = 0
let tremble = 0

const FACE_R_X = [0.0, 0.3, 0.43, 0.46, 0.452, 0.415, 0.34, 0.225, 0.1, 0.0]
const FACE_R_Y = [0.66, 0.6, 0.42, 0.16, -0.04, -0.2, -0.34, -0.45, -0.515, -0.53]
const FACE_X: number[] = []
const FACE_Y: number[] = []
for (let i = 0; i < FACE_R_X.length; i++) {
  FACE_X.push(FACE_R_X[i]!)
  FACE_Y.push(FACE_R_Y[i]!)
}
for (let i = FACE_R_X.length - 2; i > 0; i--) {
  FACE_X.push(-FACE_R_X[i]!)
  FACE_Y.push(FACE_R_Y[i]!)
}

const NECK_X = [-0.13, 0.13, 0.15, 0.3, 0, -0.3, -0.15]
const NECK_Y = [-0.4, -0.4, -0.72, -0.78, -1.2, -0.78, -0.72]
const BODY_X = [-1.6, -1.25, -0.75, -0.2, 0.2, 0.75, 1.25, 1.6, 1.6, -1.6]
const BODY_Y = [-0.95, -0.86, -0.74, -0.7, -0.7, -0.74, -0.86, -0.95, -1.4, -1.4]

// Hair: the locks of the bangs and the sides, and the hair behind the head.
const BANGS = 9
const bangs: Stroke[] = []
for (let i = 0; i < BANGS; i++) bangs.push(makeStroke())
const sideLocks = [makeStroke(), makeStroke(), makeStroke(), makeStroke()]
const backLocks = [makeStroke(), makeStroke(), makeStroke(), makeStroke()]
const tuft = makeStroke()
const ponytail = [makeStroke(), makeStroke()]
const tassel = makeStroke()
const brows = [makeStroke(), makeStroke()]
const collars = [makeStroke(), makeStroke(), makeStroke(), makeStroke()]
// Tears: a stream down each cheek.
const streams = [makeStroke(), makeStroke()]
const streamLength = [0, 0]

/** Root x, root y, tip x, tip y, width, bend: the bangs from the left. */
const BANG_SHAPES = [
  [-0.3, 0.66, -0.48, 0.04, 0.1, -0.05],
  [-0.2, 0.7, -0.36, 0.16, 0.1, -0.05],
  [-0.16, 0.72, -0.17, 0.2, 0.085, -0.02],
  [-0.12, 0.72, 0.04, 0.16, 0.1, 0.08],
  [-0.08, 0.72, 0.18, 0.09, 0.11, 0.1],
  [-0.02, 0.71, 0.3, 0.05, 0.11, 0.12],
  [0.05, 0.7, 0.41, 0.0, 0.11, 0.14],
  [0.14, 0.68, 0.5, -0.07, 0.1, 0.14],
  [0.28, 0.64, 0.52, 0.12, 0.09, 0.1],
]

function pose(t: number) {
  time = t
  // Sobs: a few catches of breath, then quiet, irregular from cycle to cycle.
  const cycle = 5.6
  const n = Math.floor(t / cycle)
  const at = t - n * cycle
  const j = hash(n) * 0.3
  sob =
    pulse(at, 0.5 + j, 0.12) +
    0.8 * pulse(at, 0.95 + j, 0.12) +
    0.5 * pulse(at, 1.35 + j * 1.4, 0.14) +
    0.3 * hash(n + 7) * pulse(at, 3.4, 0.2)
  const breath = Math.sin(t * 1.25)
  const angle = -0.035 + 0.012 * Math.sin(t * 0.45) + 0.01 * sob
  headCos = Math.cos(angle)
  headSin = Math.sin(angle)
  headX = 0.01 * Math.sin(t * 0.3)
  headY = -0.018 * sob + 0.006 * breath
  bodyY = 0.02 * sob + 0.008 * breath
  tremble = Math.sin(t * 31) * (0.002 + 0.004 * sob)

  // Blinks, and the eyes squeezing shut on the hardest sobs.
  const every = 3.9
  const b = Math.floor(t / every)
  const blinkAt = b * every + 1 + hash(b + 31) * 1.6
  close = Math.min(1, pulse(t, blinkAt, 0.08) * 1.15 + Math.max(0, sob - 0.6) * 0.9)

  // The hair sways, the tips most.
  for (let i = 0; i < BANGS; i++) {
    const [rx, ry, tx, ty, w, bend] = BANG_SHAPES[i]!
    const sway = 0.008 * Math.sin(t * 1.1 + i * 0.7) + 0.006 * sob * Math.sin(t * 9 + i)
    setStroke(bangs[i]!, rx!, ry!, (rx! + tx!) / 2 + bend!, (ry! + ty!) / 2 + 0.04, tx! + sway, ty!, w!, 0.002)
  }
  for (let k = 0; k < 2; k++) {
    const s = k === 0 ? -1 : 1
    const sway = 0.01 * Math.sin(t * 0.9 + k * 2)
    setStroke(sideLocks[k * 2]!, s * 0.44, 0.45, s * 0.53, 0.0, s * 0.47 + sway, -0.42, 0.08, 0.003)
    setStroke(sideLocks[k * 2 + 1]!, s * 0.38, 0.4, s * 0.43, -0.05, s * 0.36 + sway * 0.7, -0.3, 0.06, 0.002)
    setStroke(backLocks[k * 2]!, s * 0.45, 0.3, s * 0.6, -0.05, s * 0.54 + sway, -0.4, 0.15, 0.004)
    setStroke(backLocks[k * 2 + 1]!, s * 0.3, 0.1, s * 0.42, -0.25, s * 0.36 + sway, -0.52, 0.13, 0.003)
    // Sad brows: the inner ends raised.
    setStroke(brows[k]!, s * 0.08, 0.12 + 0.015 * sob, s * 0.2, 0.15 + 0.008 * sob, s * 0.33, 0.1, 0.011, 0.003)
    // Tears run down the cheek from the eye's outer corner, longer as the cry goes on.
    const reach = clamp01(0.35 + t * 0.08) * (0.9 + 0.1 * Math.sin(t * 0.7 + k))
    streamLength[k] = reach
    setStroke(streams[k]!, s * 0.26, -0.1, s * 0.31, -0.27, s * 0.26, -0.11 - 0.36 * reach, 0.011, 0.007)
  }
  setStroke(tuft, -0.14, 0.76, -0.1, 0.84, -0.02, 0.86, 0.02, 0.002)
  // A long tail, tied low and laid forward over the left shoulder, swaying.
  const swing = 0.03 * Math.sin(t * 0.8) + 0.01 * sob
  setStroke(ponytail[0]!, -0.3, -0.36, -0.6, -0.72, -0.44 + swing, -1.25, 0.11, 0.03)
  setStroke(ponytail[1]!, -0.32, -0.4, -0.5, -0.8, -0.3 + swing * 1.3, -1.15, 0.06, 0.01)
  // A red tassel hanging from the right ear.
  const sway = 0.015 * Math.sin(t * 1.7) + 0.01 * sob * Math.sin(t * 8)
  setStroke(tassel, 0.47, -0.15, 0.48 + sway * 0.5, -0.24, 0.47 + sway, -0.33, 0.018, 0.026)
  // The kimono's collars, left over right: the under-collar white, the haori's edge dark.
  setStroke(collars[0]!, 0.24, -0.66, 0.15, -0.85, 0.0, -1.05, 0.045, 0.045)
  setStroke(collars[1]!, -0.24, -0.66, -0.15, -0.85, 0.02, -1.1, 0.045, 0.045)
  setStroke(collars[2]!, 0.34, -0.68, 0.24, -0.9, 0.1, -1.15, 0.06, 0.07)
  setStroke(collars[3]!, -0.34, -0.68, -0.24, -0.9, -0.08, -1.2, 0.06, 0.07)
}

// ── Drawing ────────────────────────────────────────────────────────────────────────────────

function background(x: number, y: number) {
  // Night: deep blue above, lighter at the horizon.
  const t = clamp01((1 - y) / 2)
  cr = 0.04 + 0.1 * t
  cg = 0.05 + 0.13 * t
  cb = 0.16 + 0.22 * t
  // The full moon, with its glow and a few dark seas.
  const md = Math.sqrt((x - 0.78) * (x - 0.78) + (y - 0.5) * (y - 0.5))
  over(0.55, 0.6, 0.8, clamp01((0.62 - md) / 0.62) * 0.35)
  const moon = md - 0.3
  if (moon < px) {
    over(MOON[0], MOON[1], MOON[2], cover(moon))
    const seas = Math.min(ellipse(x, y, 0.7, 0.58, 0.08, 0.06), ellipse(x, y, 0.88, 0.42, 0.1, 0.07), ellipse(x, y, 0.84, 0.62, 0.05, 0.04))
    over(0.86, 0.84, 0.76, cover(seas) * cover(moon))
  }
  // Clouds drifting across, flat bands.
  for (let i = 0; i < 3; i++) {
    const cx = ((hash(i + 40) * 4 + time * 0.03 * (i + 1)) % 4) - 2
    const cy = 0.2 + i * 0.28
    const cloud = Math.min(ellipse(x, y, cx, cy, 0.5, 0.05), ellipse(x, y, cx + 0.2, cy + 0.04, 0.3, 0.05))
    over(0.2, 0.24, 0.4, cover(cloud) * 0.85)
  }
}

/** Rain: streaks falling at a slant, a few heavy ones in front. */
function rain(x: number, y: number, front: boolean) {
  const count = front ? 10 : 46
  for (let i = 0; i < count; i++) {
    const seed = i + (front ? 200 : 0)
    const speed = front ? 3.2 : 2 + hash(seed) * 0.8
    const fall = (hash(seed + 1) * 2.8 + time * speed) % 2.8
    const ty = 1.4 - fall
    const tx = hash(seed + 2) * 3.6 - 1.8 + fall * 0.18
    const len = front ? 0.22 : 0.12
    if (y < ty - 0.01 || y > ty + len + 0.01 || Math.abs(x - tx) > 0.1) continue
    const d = segment(x, y, tx, ty, tx - len * 0.18, ty + len)
    over(RAIN[0], RAIN[1], RAIN[2], clamp01(0.5 - (d - px * 0.3) / px) * (front ? 0.75 : 0.45))
  }
}

function body(x: number, y: number) {
  const by = y - bodyY
  const b = polygon(x, by, BODY_X, BODY_Y)
  if (b < px) {
    over(HAORI[0], HAORI[1], HAORI[2], cover(b))
    // Folds: a shadow under each shoulder.
    const fold = Math.min(ellipse(x, by, -0.95, -1.25, 0.32, 0.3), ellipse(x, by, 0.95, -1.25, 0.32, 0.3))
    over(HAORI_SHADOW[0], HAORI_SHADOW[1], HAORI_SHADOW[2], cover(fold) * 0.8 * cover(b))
    over(HAIR_LINE[0], HAIR_LINE[1], HAIR_LINE[2], line(b, px * 0.5))
  }
  // The neck and the chest the collars open on.
  const n = polygon(x, by, NECK_X, NECK_Y)
  if (n < px * 2) {
    over(SKIN[0], SKIN[1], SKIN[2], cover(n))
    // The chin's shadow on the neck.
    const chin = polygon(x - headX, y + 0.09 - headY, FACE_X, FACE_Y)
    over(SKIN_SHADOW[0], SKIN_SHADOW[1], SKIN_SHADOW[2], cover(chin) * cover(n))
    over(SKIN_LINE[0], SKIN_LINE[1], SKIN_LINE[2], line(n, px * 0.5) * 0.8)
  }
  // Collars: right first, the left crossing over it.
  for (const k of [0, 2, 1, 3]) {
    const c = stroke(x, by, collars[k]!)
    if (c > px * 2) continue
    const dark = k >= 2
    const [r, g, bl] = dark ? GOLD : COLLAR
    over(r, g, bl, cover(c))
    if (!dark) {
      const inner = stroke(x + (k === 0 ? 0.02 : -0.02), by + 0.01, collars[k]!)
      over(COLLAR_SHADOW[0], COLLAR_SHADOW[1], COLLAR_SHADOW[2], cover(-inner - 0.02) * 0.6 * cover(c))
    }
    over(HAIR_LINE[0], HAIR_LINE[1], HAIR_LINE[2], line(c, px * 0.5) * 0.9)
  }
}

function tail(x: number, y: number) {
  let d = 1e9
  for (const s of ponytail) d = Math.min(d, stroke(x, y, s))
  if (d > px * 2) return
  over(HAIR[0], HAIR[1], HAIR[2], cover(d))
  // Shadow along its right side, and a red tie at the top.
  const inner = stroke(x - 0.04, y, ponytail[0]!)
  over(HAIR_SHADOW[0], HAIR_SHADOW[1], HAIR_SHADOW[2], cover(d) * cover(-inner))
  over(HAIR_LINE[0], HAIR_LINE[1], HAIR_LINE[2], line(d, px * 0.5))
  const tie = ellipse(x, y, -0.31, -0.42, 0.07, 0.035)
  over(0.85, 0.15, 0.25, cover(tie))
  over(OUTLINE[0], OUTLINE[1], OUTLINE[2], line(tie, px * 0.5))
}

function hairBack(x: number, y: number) {
  let d = ellipse(x, y, 0, 0.22, 0.6, 0.62)
  for (const s of backLocks) d = Math.min(d, stroke(x, y, s))
  if (d > px * 2) return
  over(HAIR_SHADOW[0], HAIR_SHADOW[1], HAIR_SHADOW[2], cover(d))
  over(HAIR_LINE[0], HAIR_LINE[1], HAIR_LINE[2], line(d, px * 0.5))
}

function face(x: number, y: number) {
  // Ears, behind the face's edge.
  const ear = Math.min(ellipse(x, y, -0.45, -0.02, 0.06, 0.11), ellipse(x, y, 0.45, -0.02, 0.06, 0.11))
  if (ear < px * 2) {
    over(SKIN_SHADOW[0], SKIN_SHADOW[1], SKIN_SHADOW[2], cover(ear))
    over(SKIN_LINE[0], SKIN_LINE[1], SKIN_LINE[2], line(ear, px * 0.5))
  }
  const f = polygon(x, y, FACE_X, FACE_Y)
  if (f > px * 2) return
  const inside = cover(f)
  over(SKIN[0], SKIN[1], SKIN[2], inside)
  // Cel shadow: light from the upper left, so the right edge and under the bangs.
  const shifted = polygon(x + 0.07, y + 0.015, FACE_X, FACE_Y)
  let shadow = cover(-shifted)
  let bangShadow = 1e9
  for (const s of bangs) bangShadow = Math.min(bangShadow, stroke(x - 0.015, y + 0.055, s))
  bangShadow = Math.min(bangShadow, ellipse(x, y, 0, 0.62, 0.52, 0.2))
  shadow = Math.max(shadow, cover(bangShadow))
  over(SKIN_SHADOW[0], SKIN_SHADOW[1], SKIN_SHADOW[2], shadow * inside)

  // Blush, flushed from crying, with a few strokes across it.
  for (let k = 0; k < 2; k++) {
    const s = k === 0 ? -1 : 1
    const e = ellipse(x, y, s * 0.25, -0.17, 0.11, 0.04)
    if (e < 0.03) {
      over(BLUSH[0], BLUSH[1], BLUSH[2], clamp01(-e / 0.04) * (0.3 + 0.15 * sob) * inside)
      for (let i = 0; i < 3; i++) {
        const lx = s * (0.18 + i * 0.045)
        const hatch = segment(x, y, lx + 0.012, -0.15, lx - 0.012, -0.19)
        over(0.88, 0.42, 0.48, clamp01(0.5 - (hatch - px * 0.5) / px) * 0.55 * inside)
      }
    }
  }

  // Nose: a short line and a touch of shadow.
  const nose = segment(x, y, 0.006, -0.15, 0.018, -0.2)
  over(SKIN_LINE[0], SKIN_LINE[1], SKIN_LINE[2], clamp01(0.5 - (nose - px * 0.5) / px) * 0.45)
  const tip = ellipse(x, y, 0.022, -0.205, 0.018, 0.008)
  over(SKIN_SHADOW[0] * 0.95, SKIN_SHADOW[1] * 0.9, SKIN_SHADOW[2] * 0.9, cover(tip) * 0.8)

  mouth(x, y)
  for (let k = 0; k < 2; k++) eye(x, y, k === 0 ? -1 : 1)

  over(SKIN_LINE[0], SKIN_LINE[1], SKIN_LINE[2], line(f, px * 0.5))
}

function mouth(x: number, y: number) {
  if (Math.abs(x) > 0.1 || y > -0.26 || y < -0.42) return
  const u = x / 0.055
  if (Math.abs(u) > 1.15) return
  // Corners turned down, trembling.
  const top = -0.315 - 0.012 * u * u + tremble * Math.sin(u * 5 + time * 20)
  const open = 0.006 + 0.024 * sob
  const bottom = top - open * (1 - u * u)
  if (Math.abs(u) < 1 && y < top && y > bottom) {
    const a = clamp01((top - y) / px) * clamp01((y - bottom) / px)
    over(0.42, 0.13, 0.17, a)
    // A hint of the teeth along the top.
    if (sob > 0.3 && y > top - 0.01) over(0.97, 0.94, 0.94, a * 0.8)
  }
  const lipLine = Math.abs(y - top)
  over(SKIN_LINE[0], SKIN_LINE[1], SKIN_LINE[2], clamp01(0.5 - (lipLine - px * 0.5) / px) * clamp01(1.1 - Math.abs(u)) * 0.9)
  // The lower lip's shine.
  const lip = ellipse(x, y, 0, top - open - 0.025, 0.035, 0.006)
  over(SKIN_SHADOW[0], SKIN_SHADOW[1], SKIN_SHADOW[2], cover(lip) * 0.6)
}

function eye(x: number, y: number, s: number) {
  const ex = s * 0.205
  const ey = -0.05
  const dx = (x - ex) * s // positive toward the outer corner
  const dy = y - ey
  if (Math.abs(dx) > 0.17 || dy > 0.14 || dy < -0.12) return
  const n = dx / 0.135
  const n2 = Math.min(1, n * n)
  // The lids: the upper droops at the outer corner, the lower rises a little, from crying.
  const openUpper = ey + 0.072 * Math.pow(1 - n2, 0.5) + 0.008 * n + 0.008
  const lower = ey - 0.058 * Math.pow(1 - n2, 0.9) + 0.01 * n
  const upper = openUpper + (lower + 0.004 - openUpper) * close
  const inEye = Math.abs(n) < 1 ? clamp01((upper - y) / px) * clamp01((y - lower) / px) : 0

  if (inEye > 0) {
    // The white, in the lid's shadow along the top.
    over(1, 1, 1, inEye)
    if (y > upper - 0.03) over(0.78, 0.8, 0.94, inEye)
    // The iris: dark above, warm amber below, looking a little down.
    const ix = ex - s * 0.01
    const iy = ey - 0.008
    const iris = ellipse(x, y, ix, iy, 0.057, 0.076)
    if (iris < px) {
      const g = clamp01((iy + 0.076 - y) / 0.152)
      const r = IRIS_TOP[0] + (IRIS_BOTTOM[0] - IRIS_TOP[0]) * g
      const gg = IRIS_TOP[1] + (IRIS_BOTTOM[1] - IRIS_TOP[1]) * g
      const b = IRIS_TOP[2] + (IRIS_BOTTOM[2] - IRIS_TOP[2]) * g
      const a = cover(iris) * inEye
      over(r, gg, b, a)
      // Under the lid, darker.
      if (y > upper - 0.035) over(IRIS_TOP[0] * 0.6, IRIS_TOP[1] * 0.6, IRIS_TOP[2] * 0.6, a * 0.7)
      const pupil = ellipse(x, y, ix, iy + 0.004, 0.022, 0.034)
      over(0.12, 0.05, 0.03, cover(pupil) * inEye)
      over(0.25, 0.1, 0.04, line(iris, px * 0.5) * inEye)
    }
    // Tears welling along the lower lid, shimmering.
    const well = 0.022 * (1 - n2) * (0.75 + 0.25 * Math.sin(time * 2.3 + s))
    if (y < lower + well) {
      over(TEAR[0], TEAR[1], TEAR[2], inEye * 0.55)
      const glint = Math.sin(dx * 90 - time * 5) * 0.5 + 0.5
      if (y > lower + well - 0.008) over(1, 1, 1, inEye * glint * 0.8)
    }
    // Highlights: they wobble with the tears.
    const wob = 0.004 * Math.sin(time * 6.5 + s)
    const h1 = ellipse(x, y, ix - s * 0.018 + wob, iy + 0.03, 0.019, 0.022)
    const h2 = ellipse(x, y, ix + s * 0.02, iy - 0.035 + wob, 0.009, 0.008)
    over(1, 1, 1, Math.max(cover(h1), cover(h2) * 0.9) * inEye)
  }

  // The upper lash line: thick, thicker and flicked out at the outer corner.
  const flick = n > 0.8 ? (n - 0.8) * 0.1 : 0
  const lashY = upper + flick
  const thickness = (0.008 + 0.012 * clamp01(n + 0.2)) * (n < 1.35 ? 1 : 0)
  if (n > -1.05 && n < 1.35 && y > lashY - 0.004 && y < lashY + thickness) {
    const a = clamp01((y - (lashY - 0.004)) / px) * clamp01((lashY + thickness - y) / px)
    over(LASH[0], LASH[1], LASH[2], a)
  }
  // The crease above, and the lower lashes at the outer corner.
  if (close < 0.5) {
    const crease = Math.abs(y - (openUpper + 0.03 - 0.008 * n))
    if (n > -0.5 && n < 0.95) over(SKIN_LINE[0], SKIN_LINE[1], SKIN_LINE[2], clamp01(0.5 - (crease - px * 0.5) / px) * 0.55)
  }
  if (n > 0.15 && n < 1) {
    const lowerLine = Math.abs(y - lower)
    over(0.45, 0.22, 0.22, clamp01(0.5 - (lowerLine - px * 0.5) / px) * 0.7)
  }
}

function hairFront(x: number, y: number) {
  // The crown, the bangs and the locks beside the face.
  let d = ellipse(x, y, 0, 0.27, 0.57, 0.56)
  d = Math.max(d, 0.4 - y) // the crown only above the hairline
  for (const s of bangs) d = Math.min(d, stroke(x, y, s))
  for (const s of sideLocks) d = Math.min(d, stroke(x, y, s))
  d = Math.min(d, stroke(x, y, tuft))
  if (d > px * 2) return
  const a = cover(d)
  // Base, darker toward the tips, and the ring of light across the crown.
  const shade = clamp01((0.45 - y) / 0.5)
  over(HAIR[0], HAIR[1], HAIR[2], a)
  over(HAIR_SHADOW[0], HAIR_SHADOW[1], HAIR_SHADOW[2], a * shade * 0.75)
  // The ring of light across the crown, broken between the locks.
  const ring = Math.abs(ellipse(x, y, -0.03, 0.2, 0.5, 0.42) + 0.012 * Math.abs(Math.sin(x * 26)))
  if (ring < 0.03 && y > 0.32 && Math.sin(x * 34 + 1) > -0.4) {
    over(HAIR_LIGHT[0], HAIR_LIGHT[1], HAIR_LIGHT[2], a * clamp01((0.016 - ring) / px) * (0.6 + 0.4 * clamp01((x + 0.5) / 0.6)))
  }
  // Fine lines between the locks.
  over(HAIR_LINE[0], HAIR_LINE[1], HAIR_LINE[2], line(d, px * 0.5))
  for (const s of bangs) {
    const lock = stroke(x, y, s)
    if (y < 0.52 && lock < 0.01 && lock > -0.03) over(HAIR_LINE[0], HAIR_LINE[1], HAIR_LINE[2], line(lock, px * 0.5) * 0.7 * a)
  }
}

function browsAndTears(x: number, y: number) {
  // Brows show through the bangs, as drawn.
  for (const s of brows) {
    const b = stroke(x, y, s)
    if (b < px * 2) over(0.42, 0.44, 0.6, cover(b) * 0.9)
  }
  for (let k = 0; k < 2; k++) {
    const st = streams[k]!
    const d = stroke(x, y, st)
    if (d > px * 2) continue
    // The stream: pale and clear, a bright edge toward the light.
    over(TEAR[0], TEAR[1], TEAR[2], cover(d) * 0.55)
    const edge = stroke(x + 0.006, y, st)
    over(1, 1, 1, cover(edge + 0.008) * 0.6)
  }
  // Beads running down each stream, and drops falling from the chin.
  for (let k = 0; k < 2; k++) {
    const st = streams[k]!
    for (let j = 0; j < 3; j++) {
      const period = 2.4
      const phase = (time + j * 0.8 + k * 1.1) / period
      const p = phase - Math.floor(phase)
      const along = p * p * 1.3
      if (along <= 1) {
        const f = along * STROKE_STEPS
        const i = Math.min(STROKE_STEPS - 1, Math.floor(f))
        const h = f - i
        const bx = st.xs[i]! + (st.xs[i + 1]! - st.xs[i]!) * h
        const by = st.ys[i]! + (st.ys[i + 1]! - st.ys[i]!) * h
        drop(x, y, bx, by, 0.016)
      } else {
        // Off the chin: falling.
        const fall = along - 1
        const bx = st.xs[STROKE_STEPS]!
        const by = st.ys[STROKE_STEPS]! - 2.2 * fall * fall - 0.15 * fall
        drop(x, y, bx, by, 0.013)
      }
    }
  }
}

function accents(x: number, y: number) {
  // A beauty mark under the left eye.
  over(0.3, 0.15, 0.15, cover(ellipse(x, y, -0.29, -0.15, 0.011, 0.011)))
  // The tassel: a gold bead and red threads.
  const t = stroke(x, y, tassel)
  if (t < px * 2) {
    over(0.8, 0.12, 0.2, cover(t))
    over(OUTLINE[0], OUTLINE[1], OUTLINE[2], line(t, px * 0.5))
  }
  const bead = ellipse(x, y, 0.47, -0.14, 0.022, 0.022)
  over(GOLD[0], GOLD[1], GOLD[2], cover(bead))
  over(OUTLINE[0], OUTLINE[1], OUTLINE[2], line(bead, px * 0.5))
}

function drop(x: number, y: number, bx: number, by: number, r: number) {
  const d = ellipse(x, y, bx, by, r, r * 1.25)
  if (d > px * 2) return
  over(TEAR[0], TEAR[1], TEAR[2], cover(d) * 0.85)
  over(0.35, 0.55, 0.75, line(d, px * 0.5) * 0.7)
  const glint = ellipse(x, y, bx - r * 0.35, by + r * 0.4, r * 0.35, r * 0.35)
  over(1, 1, 1, cover(glint))
}

/** The color at `x`, `y` in picture units (`y` up, -1 to 1 tall), as 0xrrggbb. */
function shade(x: number, y: number): number {
  background(x, y)
  rain(x, y, false)
  // Head-local coordinates: the head tilts and bobs about the neck.
  const qx = x - headX
  const qy = y - headY + 0.6
  const hx = qx * headCos + qy * headSin
  const hy = -qx * headSin + qy * headCos - 0.6
  hairBack(hx, hy)
  body(x, y)
  tail(hx, hy)
  face(hx, hy)
  hairFront(hx, hy)
  browsAndTears(hx, hy)
  accents(hx, hy)
  rain(x, y, true)
  const r = Math.round(clamp01(cr) * 255)
  const g = Math.round(clamp01(cg) * 255)
  const b = Math.round(clamp01(cb) * 255)
  return (r << 16) | (g << 8) | b
}

/** Sets the size of a pixel in picture units, for the smoothing of edges. */
function setPixel(size: number) {
  px = size
}

export { pose, setPixel, shade }
