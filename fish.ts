// 金魚: goldfish in a pond, seen from above. Each fish is a spine of joints that follow the head,
// so a sway at the head runs down the body to the tail as a wave. The picture is smooth distance
// fields, shaded per pixel with soft edges; `shade` returns 0xrrggbb.

// ── Helpers ────────────────────────────────────────────────────────────────────────────────

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2
  while (a < -Math.PI) a += Math.PI * 2
  return a
}

// ── The fish ───────────────────────────────────────────────────────────────────────────────

const JOINTS = 18
/** Where along the spine, 0 at the nose to 1 at the tail's tip, the body ends and the tail starts. */
const TAIL_START = 0.56

interface Fish {
  x: Float64Array
  y: Float64Array
  /** The head's place before its sway. */
  baseX: number
  baseY: number
  heading: number
  turn: number
  speed: number
  phase: number
  size: number
  seed: number
  /** Body, belly, fins and patches: 0xrrggbb each. */
  body: [number, number, number]
  fin: [number, number, number]
  patch: [number, number, number]
  patchAmount: number
  // Bounds of the drawn fish, for skipping pixels far from it.
  minX: number
  maxX: number
  minY: number
  maxY: number
}

function rgb(n: number): [number, number, number] {
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

const VARIETIES: [number, number, number, number][] = [
  // body, fin, patch, how much patch
  [0xff5a1f, 0xff9a5a, 0xfff4ea, 0.25],
  [0xf23a1a, 0xff7a55, 0xfff6f0, 0.55],
  [0xffb02e, 0xffd27a, 0xfff2d0, 0.15],
  [0xe8301c, 0xff8064, 0x231a1a, 0.3],
  [0xfff1e6, 0xffd9c9, 0xff4a1a, 0.5],
  [0xff6a28, 0xffb07a, 0xfff4ea, 0.0],
]

const fishes: Fish[] = []
let aspect = 1.6

function makeFish(i: number): Fish {
  const v = VARIETIES[i % VARIETIES.length]!
  const size = 0.42 + hash(i * 7 + 1) * 0.22
  const fish: Fish = {
    x: new Float64Array(JOINTS),
    y: new Float64Array(JOINTS),
    baseX: (hash(i + 3) * 2 - 1) * 0.9,
    baseY: (hash(i + 5) * 2 - 1) * 0.6,
    heading: hash(i + 9) * Math.PI * 2,
    turn: 0,
    speed: 0.12,
    phase: hash(i + 11) * 10,
    size,
    seed: i * 13.7 + 2,
    body: rgb(v[0]),
    fin: rgb(v[1]),
    patch: rgb(v[2]),
    patchAmount: v[3],
    minX: 0,
    maxX: 0,
    minY: 0,
    maxY: 0,
  }
  // Lay the spine out straight behind the head.
  const seg = segmentLength(fish)
  for (let j = 0; j < JOINTS; j++) {
    fish.x[j] = fish.baseX - Math.cos(fish.heading) * seg * j
    fish.y[j] = fish.baseY - Math.sin(fish.heading) * seg * j
  }
  return fish
}

function segmentLength(fish: Fish): number {
  return (fish.size * 0.78) / (JOINTS - 1)
}

for (let i = 0; i < 6; i++) fishes.push(makeFish(i))

// ── Food and ripples ───────────────────────────────────────────────────────────────────────

interface Pellet {
  x: number
  y: number
  age: number
}
interface Ripple {
  x: number
  y: number
  age: number
}
const pellets: Pellet[] = []
const ripples: Ripple[] = []

/** Drops a few pellets at a point in picture units. */
function feed(x: number, y: number) {
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.random() * 1.2
    const r = 0.03 + Math.random() * 0.06
    pellets.push({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, age: 0 })
  }
  ripples.push({ x, y, age: 0 })
}

// ── Motion ─────────────────────────────────────────────────────────────────────────────────

let time = 0

function steer(fish: Fish, index: number, dt: number) {
  // Where it wants to go: a slow wander of its own, or the nearest food.
  let tx = Math.sin(time * (0.11 + 0.03 * hash(index)) + fish.seed) * aspect * 0.75
  let ty = Math.sin(time * (0.13 + 0.04 * hash(index + 1)) + fish.seed * 1.7) * 0.62
  let hungry = false
  let best = 0.9
  for (const p of pellets) {
    const d = Math.hypot(p.x - fish.x[0]!, p.y - fish.y[0]!)
    if (d < best) {
      best = d
      tx = p.x
      ty = p.y
      hungry = true
    }
  }
  let dx = tx - fish.baseX
  let dy = ty - fish.baseY
  // Keep apart from the others' heads.
  for (const other of fishes) {
    if (other === fish) continue
    const ox = fish.baseX - other.x[2]!
    const oy = fish.baseY - other.y[2]!
    const d = Math.hypot(ox, oy)
    const reach = (fish.size + other.size) * 0.38
    if (d < reach && d > 1e-6) {
      const push = ((reach - d) / reach) * 1.6
      dx += (ox / d) * push
      dy += (oy / d) * push
    }
  }
  // Turn back from the pond's edges.
  const edgeX = aspect - 0.15
  const edgeY = 0.85
  if (fish.baseX > edgeX) dx -= (fish.baseX - edgeX) * 12
  if (fish.baseX < -edgeX) dx -= (fish.baseX + edgeX) * 12
  if (fish.baseY > edgeY) dy -= (fish.baseY - edgeY) * 12
  if (fish.baseY < -edgeY) dy -= (fish.baseY + edgeY) * 12

  // Turn like a body in water: toward the wanted heading, with momentum and drag.
  const want = Math.atan2(dy, dx)
  const off = wrapAngle(want - fish.heading)
  const pull = hungry ? 9 : 4
  fish.turn += (off * pull - fish.turn * 3.2) * dt
  // A fish can't turn tighter than its body allows: slower, the wider the arc must be... but a
  // slow fish can still pivot a little.
  const most = 0.5 + fish.speed / (fish.size * 0.35)
  fish.turn = Math.max(-most, Math.min(most, fish.turn))
  fish.heading = wrapAngle(fish.heading + fish.turn * dt)

  // Speed: a lazy cruise, now and then a few quick strokes, a dash toward food.
  const burst = Math.max(0, Math.sin(time * 0.37 + fish.seed * 3)) ** 12
  const cruise = 0.09 + 0.05 * hash(index + 21) + burst * 0.22
  const target = hungry ? 0.42 : cruise
  fish.speed += (target - fish.speed) * Math.min(1, dt * (hungry ? 2.5 : 1.2))
  // The tail beats faster the faster it swims.
  fish.phase += dt * (3.2 + fish.speed * 16)

  fish.baseX += Math.cos(fish.heading) * fish.speed * dt
  fish.baseY += Math.sin(fish.heading) * fish.speed * dt
}

function follow(fish: Fish) {
  // The head sways side to side; every joint follows the one before it at a fixed distance, and
  // bends only so far: the sway becomes a wave down the body.
  const sway = fish.size * (0.012 + 0.03 * Math.min(1, fish.speed * 3)) * Math.sin(fish.phase)
  const nx = -Math.sin(fish.heading)
  const ny = Math.cos(fish.heading)
  fish.x[0] = fish.baseX + nx * sway
  fish.y[0] = fish.baseY + ny * sway
  const seg = segmentLength(fish)
  let px = Math.cos(fish.heading)
  let py = Math.sin(fish.heading)
  for (let j = 1; j < JOINTS; j++) {
    let dx = fish.x[j - 1]! - fish.x[j]!
    let dy = fish.y[j - 1]! - fish.y[j]!
    let d = Math.hypot(dx, dy) || 1
    dx /= d
    dy /= d
    // Limit the bend between this link and the one before it.
    const along = j / (JOINTS - 1)
    const most = along < TAIL_START ? 0.1 : 0.16
    let bend = Math.atan2(px * dy - py * dx, px * dx + py * dy)
    // Some stiffness: each link eases back toward the line of the one before it.
    bend *= 0.85
    if (Math.abs(bend) > most) bend = Math.sign(bend) * most
    const a = Math.atan2(py, px) + bend
    dx = Math.cos(a)
    dy = Math.sin(a)
    fish.x[j] = fish.x[j - 1]! - dx * seg
    fish.y[j] = fish.y[j - 1]! - dy * seg
    px = dx
    py = dy
    d = 0
  }
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9
  for (let j = 0; j < JOINTS; j++) {
    minX = Math.min(minX, fish.x[j]!)
    maxX = Math.max(maxX, fish.x[j]!)
    minY = Math.min(minY, fish.y[j]!)
    maxY = Math.max(maxY, fish.y[j]!)
  }
  const pad = fish.size * 0.3
  fish.minX = minX - pad
  fish.maxX = maxX + pad
  fish.minY = minY - pad
  fish.maxY = maxY + pad
}

/** Moves everything on by `dt` seconds, in small steps so fast frames and slow ones agree. */
function step(dt: number, ratio: number) {
  aspect = ratio
  let left = Math.min(dt, 0.25)
  while (left > 0) {
    const h = Math.min(left, 1 / 240)
    left -= h
    time += h
    for (let i = 0; i < fishes.length; i++) steer(fishes[i]!, i, h)
    for (const p of pellets) p.age += h
    for (const r of ripples) r.age += h
  }
  for (const f of fishes) follow(f)
  placePads()
  // Food is eaten when a mouth reaches it, or dissolves.
  for (let i = pellets.length - 1; i >= 0; i--) {
    const p = pellets[i]!
    let eaten = p.age > 14
    for (const f of fishes) {
      if (Math.hypot(p.x - f.x[0]!, p.y - f.y[0]!) < f.size * 0.08) {
        eaten = true
        ripples.push({ x: p.x, y: p.y, age: 0.4 })
      }
    }
    if (eaten) pellets.splice(i, 1)
  }
  for (let i = ripples.length - 1; i >= 0; i--) if (ripples[i]!.age > 2.5) ripples.splice(i, 1)
}

// ── Drawing ────────────────────────────────────────────────────────────────────────────────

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

function cover(d: number): number {
  return clamp01(0.5 - d / px)
}

// The nearest point on a fish's spine, found by `nearest`.
let along = 0
let side = 0
let lateral = 0
/** Whether the point lies past the tail's tip. */
let beyond = false

/** Radius of the body at `s` along the spine. */
function radius(fish: Fish, s: number): number {
  if (s > TAIL_START + 0.06) return 0
  // A plump goldfish: round at the head, fullest a third of the way down, a narrow tail stalk.
  const u = s / (TAIL_START + 0.06)
  const shape = Math.sin(Math.PI * Math.min(1, 0.18 + u * 0.82)) ** 0.75
  return fish.size * (0.012 + 0.1 * shape) * (u < 0.08 ? 0.75 + u * 3 : 1)
}

function nearest(fish: Fish, x: number, y: number) {
  let best = 1e9
  for (let j = 0; j < JOINTS - 1; j++) {
    const ax = fish.x[j]!
    const ay = fish.y[j]!
    const ex = fish.x[j + 1]! - ax
    const ey = fish.y[j + 1]! - ay
    const wx = x - ax
    const wy = y - ay
    const raw = (wx * ex + wy * ey) / (ex * ex + ey * ey)
    const h = clamp01(raw)
    const dx = wx - ex * h
    const dy = wy - ey * h
    const d = dx * dx + dy * dy
    if (d < best) {
      best = d
      beyond = j === JOINTS - 2 && raw > 1
      along = (j + h) / (JOINTS - 1)
      side = ex * wy - ey * wx > 0 ? 1 : -1
    }
  }
  lateral = Math.sqrt(best)
}

/** Sets the size of a pixel in picture units. */
function setPixel(size: number) {
  px = size
}

function water(x: number, y: number) {
  // Deep green-blue, lighter in the middle, with light rippling over the bottom.
  const vignette = 1 - 0.35 * (x * x * 0.25 + y * y * 0.5)
  cr = 0.05 * vignette
  cg = 0.2 * vignette
  cb = 0.22 * vignette
  const t = time
  const w1 = Math.sin(x * 9 + Math.sin(y * 7 + t * 0.9) * 1.6 + t * 0.7)
  const w2 = Math.sin(y * 10 + Math.sin(x * 8 - t * 0.8) * 1.5 - t * 0.55)
  const caustic = clamp01((w1 + w2 - 1.1) / 0.9)
  const light = caustic * caustic * 0.22
  cr += light * 0.55
  cg += light * 0.95
  cb += light * 0.85
  // Pebbles on the bottom, faint.
  const gx = x * 11
  const gy = y * 11
  const cx = Math.floor(gx)
  const cy = Math.floor(gy)
  const h = hash(cx * 57 + cy * 131)
  const ox = gx - cx - 0.5 - (hash(cx * 17 + cy * 29) - 0.5) * 0.4
  const oy = gy - cy - 0.5 - (h - 0.5) * 0.4
  const pebble = Math.sqrt(ox * ox + oy * oy) - (0.18 + 0.15 * h)
  over(0.12 + h * 0.08, 0.22 + h * 0.06, 0.2, clamp01(-pebble * 6) * 0.35)
}

function shadows(x: number, y: number) {
  // Each fish casts a soft shadow on the bottom, below and to the right.
  for (const f of fishes) {
    const sx = x - 0.05
    const sy = y - 0.08
    if (sx < f.minX || sx > f.maxX || sy < f.minY || sy > f.maxY) continue
    nearest(f, sx, sy)
    const r = Math.max(radius(f, along), along > TAIL_START && !beyond ? tailWidth(f, along) * 0.6 : 0)
    const d = lateral - r
    const a = clamp01(0.5 - d / 0.045) * 0.4
    cr *= 1 - a
    cg *= 1 - a
    cb *= 1 - a
  }
}

function tailWidth(fish: Fish, s: number): number {
  if (s < TAIL_START - 0.02) return 0
  const u = clamp01((s - TAIL_START + 0.02) / (1 - TAIL_START + 0.02))
  // The fan spreads wide, and its edge ripples as it trails.
  const ripple = 1 + 0.13 * Math.sin(s * 22 - fish.phase * 1.3 + fish.seed)
  return fish.size * (0.02 + 0.2 * u ** 0.85) * ripple
}

function drawFish(fish: Fish, x: number, y: number) {
  if (x < fish.minX || x > fish.maxX || y < fish.minY || y > fish.maxY) return
  nearest(fish, x, y)
  const s = along
  const [br, bg, bb] = fish.body
  const [fr, fg, fb] = fish.fin

  // The tail: a double fan of thin fins, light shining through, with rays.
  if (s > TAIL_START - 0.04 && !beyond) {
    const w = tailWidth(fish, s)
    // Forked: the two lobes part toward the tip.
    const fork = s > 0.82 ? (s - 0.82) * fish.size * 0.9 : 0
    const d = Math.max(lateral - w, fork - lateral)
    if (d < px) {
      // From the body's color at the root to the fin's pale glow at the edge, fine rays in it.
      const u = clamp01((s - TAIL_START) / (1 - TAIL_START))
      const rays = 1 + 0.07 * Math.sin((lateral / fish.size) * 110 + s * 8)
      const tr = (br + (fr - br) * u) * 1.12 * rays
      const tg = (bg + (fg - bg) * u) * 1.12 * rays
      const tb = (bb + (fb - bb) * u) * 1.12 * rays
      const fade = 0.92 - 0.35 * u
      over(tr, tg, tb, cover(d) * fade)
      // A thin bright edge.
      over(1, 0.85, 0.7, clamp01(0.5 - (Math.abs(lateral - w) - px * 0.3) / px) * 0.25 * (lateral > fork ? 1 : 0))
    }
  }

  // Pectoral fins: two small paddles behind the head, rowing.
  for (let k = -1; k <= 1; k += 2) {
    const j = 4
    const hx = fish.x[j]!
    const hy = fish.y[j]!
    const dir = Math.atan2(fish.y[j - 1]! - hy, fish.x[j - 1]! - hx)
    const row = 0.5 * Math.sin(fish.phase * 0.5 + (k > 0 ? 0 : 1.3))
    const a = dir + Math.PI + k * (1.9 + row * 0.6)
    const r0 = radius(fish, j / (JOINTS - 1))
    const cx = hx + Math.cos(dir + (k * Math.PI) / 2) * r0 * 0.9 + Math.cos(a) * fish.size * 0.06
    const cy = hy + Math.sin(dir + (k * Math.PI) / 2) * r0 * 0.9 + Math.sin(a) * fish.size * 0.06
    const lx = (x - cx) * Math.cos(a) + (y - cy) * Math.sin(a)
    const ly = -(x - cx) * Math.sin(a) + (y - cy) * Math.cos(a)
    const e = Math.sqrt((lx / (fish.size * 0.075)) ** 2 + (ly / (fish.size * 0.035)) ** 2) - 1
    over(fr, fg, fb, cover(e * fish.size * 0.035) * 0.55)
  }

  // The body: brightest along the back, darker toward the sides, with patches and a sheen.
  const r = radius(fish, s)
  if (r > 0) {
    const d = lateral - r
    if (d < px) {
      const across = clamp01(lateral / r)
      const round = Math.sqrt(1 - across * across)
      let pr = br
      let pg = bg
      let pb = bb
      if (fish.patchAmount > 0) {
        const pa =
          Math.sin(s * 17 + fish.seed) * 0.6 + Math.sin(side * across * 3.1 + s * 9 + fish.seed * 2) * 0.6 - (1 - fish.patchAmount) * 1.1
        const patch = clamp01(pa * 4)
        pr += (fish.patch[0] - pr) * patch
        pg += (fish.patch[1] - pg) * patch
        pb += (fish.patch[2] - pb) * patch
      }
      const light = 0.62 + 0.48 * round
      // Scales: a fine glitter that moves as the body bends.
      const scales = 0.04 * Math.sin(s * 160 + across * 20 * side) * Math.sin(across * 40 - s * 60) * round
      const sheen = Math.max(0, round - 0.75) * 1.4 * (0.6 + 0.4 * Math.sin(s * 12 - time * 2 + fish.seed))
      over(pr * light + scales + sheen * 0.5, pg * light + scales + sheen * 0.45, pb * light + scales + sheen * 0.4, cover(d))
      // The dorsal fin: a translucent ridge down the middle of the back.
      if (s > 0.18 && s < 0.48) {
        const ridge = lateral - fish.size * 0.012 * (1 + 0.5 * Math.sin(s * 30 - fish.phase))
        over(fr * 1.1, fg * 1.05, fb, cover(ridge) * 0.45)
      }
      // Eyes, bulging at each side of the head.
      if (s < 0.14) {
        const ex = fish.x[1]!
        const ey = fish.y[1]!
        const dir = Math.atan2(fish.y[0]! - ey, fish.x[0]! - ex)
        for (let k = -1; k <= 1; k += 2) {
          const off = radius(fish, 0.055) * 0.82
          const cx = ex + Math.cos(dir + (k * Math.PI) / 2) * off
          const cy = ey + Math.sin(dir + (k * Math.PI) / 2) * off
          const er = fish.size * 0.026
          const ed = Math.hypot(x - cx, y - cy) - er
          over(0.06, 0.05, 0.06, cover(ed))
          const glint = Math.hypot(x - cx + er * 0.3, y - cy + er * 0.3) - er * 0.35
          over(1, 1, 1, cover(glint) * 0.9)
          over(0.9, 0.7, 0.3, clamp01(0.5 - (Math.abs(ed) - px * 0.25) / px) * 0.5)
        }
      }
    }
  }
}

function ripplesAt(x: number, y: number) {
  // Soft rings spreading where food lands: wide and faint, so they shade the water gently.
  for (const r of ripples) {
    const radius = r.age * 0.3
    const ring = (Math.hypot(x - r.x, y - r.y) - radius) / 0.035
    const a = Math.exp(-ring * ring) * clamp01(1 - r.age / 2.5) * 0.18
    over(0.7, 0.9, 0.95, a)
  }
}

function food(x: number, y: number) {
  // Pellets float on the surface, bobbing, and soften as they soak.
  for (const p of pellets) {
    const soak = clamp01(p.age / 14)
    const bob = 0.004 * Math.sin(p.age * 3 + p.x * 20)
    const d = Math.hypot(x - p.x, y - p.y - bob) - 0.025 * (1 - soak * 0.3)
    if (d > px) continue
    over(0.86, 0.6, 0.32, cover(d) * (1 - soak * 0.5))
  }
}

// Lily pads floating on the surface, turning slowly, over everything: x, y, radius, turn.
const PADS = [-1.15, -0.55, 0.22, 0.3, 1.2, 0.6, 0.27, 2.1, 0.95, -0.72, 0.15, 4.0]
const padX = new Float64Array(3)
const padY = new Float64Array(3)

function placePads() {
  for (let i = 0; i < 3; i++) {
    padX[i] = PADS[i * 4]! + 0.03 * Math.sin(time * 0.1 + PADS[i * 4 + 3]!)
    padY[i] = PADS[i * 4 + 1]! + 0.02 * Math.cos(time * 0.13 + PADS[i * 4 + 3]!)
  }
}

function pads(x: number, y: number) {
  for (let i = 0; i < 3; i++) {
    const r = PADS[i * 4 + 2]!
    const turn = PADS[i * 4 + 3]!
    const dx = x - padX[i]!
    const dy = y - padY[i]!
    // Far from the pad and its shadow: nothing to draw.
    if (dx < -r - 0.05 || dx > r + 0.15 || dy < -r - 0.05 || dy > r + 0.18) continue
    // Its shadow, then the pad.
    const shadow = Math.sqrt((dx - 0.05) * (dx - 0.05) + (dy - 0.08) * (dy - 0.08)) - r
    const sa = clamp01(0.5 - shadow / 0.05) * 0.35
    cr *= 1 - sa
    cg *= 1 - sa
    cb *= 1 - sa
    const dist = Math.sqrt(dx * dx + dy * dy)
    let d = dist - r
    if (d > px) continue
    // The notch: a narrow wedge cut to the center.
    const a = Math.atan2(dy, dx) - turn - time * 0.05
    const wedge = Math.abs(wrapAngle(a))
    if (wedge < 0.22) d = Math.max(d, (0.22 - wedge) * dist * 0.9)
    if (d < px) {
      const veins = 0.92 + 0.08 * Math.sin(a * 14)
      const edge = clamp01(dist / r)
      over((0.16 + 0.08 * edge) * veins, (0.42 + 0.12 * edge) * veins, 0.18 * veins, cover(d))
      over(0.55, 0.75, 0.4, clamp01(0.5 - (Math.abs(d) - px * 0.3) / px) * 0.4)
    }
  }
}

/** The color at `x`, `y` in picture units, `y` down, -1 to 1 tall: 0xrrggbb. */
function shade(x: number, y: number): number {
  water(x, y)
  shadows(x, y)
  ripplesAt(x, y)
  // Bigger fish swim deeper, under the smaller ones.
  for (const f of fishes) drawFish(f, x, y)
  food(x, y)
  pads(x, y)
  const r = Math.round(clamp01(cr) * 255)
  const g = Math.round(clamp01(cg) * 255)
  const b = Math.round(clamp01(cb) * 255)
  return (r << 16) | (g << 8) | b
}

fishes.sort((a, b) => b.size - a.size)

export { feed, setPixel, shade, step }
