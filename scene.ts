// 涙 — a ray-marched bust of an original character, a young man in a kimono crying quietly.
// Everything is a signed distance field: the face, hair, eyes, kimono and the tears. The renderer
// asks `shade` for a color per sample and turns it into an ASCII glyph.

// ── Distance helpers ───────────────────────────────────────────────────────────────────────

function ellipsoid(x: number, y: number, z: number, a: number, b: number, c: number): number {
  const k0 = Math.sqrt((x * x) / (a * a) + (y * y) / (b * b) + (z * z) / (c * c))
  const k1 = Math.sqrt((x * x) / (a * a * a * a) + (y * y) / (b * b * b * b) + (z * z) / (c * c * c * c))
  if (k1 < 1e-9) return -Math.min(a, b, c)
  return (k0 * (k0 - 1)) / k1
}

function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * k * 0.25
}

function smax(a: number, b: number, k: number): number {
  return -smin(-a, -b, k)
}

function capsule(
  px: number, py: number, pz: number,
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  r: number,
): number {
  const pax = px - ax
  const pay = py - ay
  const paz = pz - az
  const bax = bx - ax
  const bay = by - ay
  const baz = bz - az
  let h = (pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz)
  h = h < 0 ? 0 : h > 1 ? 1 : h
  const dx = pax - bax * h
  const dy = pay - bay * h
  const dz = paz - baz * h
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - r
}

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

// ── Materials ──────────────────────────────────────────────────────────────────────────────

const SKIN = 1
const HAIR = 2
const EYE = 3
const TEAR = 4
const KIMONO = 5

// ── Animated pose, set once per frame by `pose` ────────────────────────────────────────────

// World to head-local rotation (the transpose of the head's rotation), the pivot at the neck.
let r00 = 1, r01 = 0, r02 = 0, r10 = 0, r11 = 1, r12 = 0, r20 = 0, r21 = 0, r22 = 1
const PIVOT_Y = -0.62
const PIVOT_Z = -0.1
let headLift = 0
let bodyLift = 0
let upperLid = 0.02
let lowerLid = -0.06
let mouthOpen = 0
let lipTremble = 0
let browRaise = 0.03

// Tears: the path each one follows down the cheek, in head-local space.
const PATH_STEPS = 28
const pathX = [new Float64Array(PATH_STEPS), new Float64Array(PATH_STEPS)]
const pathY = [new Float64Array(PATH_STEPS), new Float64Array(PATH_STEPS)]
const pathZ = [new Float64Array(PATH_STEPS), new Float64Array(PATH_STEPS)]
const MAX_DROPS = 8
const dropX = new Float64Array(MAX_DROPS)
const dropY = new Float64Array(MAX_DROPS)
const dropZ = new Float64Array(MAX_DROPS)
const dropR = new Float64Array(MAX_DROPS)
let dropCount = 0
const trailLength = [0, 0]

// ── The face ───────────────────────────────────────────────────────────────────────────────

function face(hx: number, hy: number, hz: number): number {
  const ax = Math.abs(hx)
  let d = ellipsoid(hx, hy - 0.1, hz + 0.02, 0.7, 0.86, 0.8)
  d = smin(d, ellipsoid(hx, hy + 0.42, hz - 0.1, 0.5, 0.55, 0.62), 0.25)
  // Far from the skull, the features can't be nearer than this.
  if (d > 0.28) return d - 0.2
  d = smin(d, ellipsoid(hx, hy + 0.86, hz - 0.36, 0.19, 0.15, 0.2), 0.2)
  // Cheekbones and the brow ridge.
  d = smin(d, ellipsoid(ax - 0.33, hy + 0.1, hz - 0.46, 0.2, 0.15, 0.18), 0.15)
  d = smin(d, ellipsoid(hx, hy - 0.28, hz - 0.56, 0.46, 0.1, 0.16), 0.12)
  // The eye sockets.
  d = smax(d, -ellipsoid(ax - 0.26, hy - 0.13, hz - 0.68, 0.15, 0.09, 0.11), 0.06)
  // The nose: a bridge, a tip and the wings.
  let nose = capsule(hx, hy, hz, 0, 0.12, 0.68, 0, -0.2, 0.86, 0.05)
  nose = smin(nose, ellipsoid(hx, hy + 0.24, hz - 0.84, 0.075, 0.07, 0.07), 0.05)
  nose = smin(nose, ellipsoid(ax - 0.075, hy + 0.27, hz - 0.76, 0.065, 0.05, 0.06), 0.04)
  d = smin(d, nose, 0.06)
  // Nostrils.
  d = smax(d, -ellipsoid(ax - 0.045, hy + 0.315, hz - 0.8, 0.022, 0.012, 0.03), 0.01)
  // The mouth: corners turned down, the lower lip trembling.
  const mouthY = -0.5 - 0.9 * hx * hx
  const upper = ellipsoid(hx, hy - (mouthY + 0.032), hz - 0.715, 0.16, 0.034, 0.06)
  const lower = ellipsoid(hx, hy - (mouthY - 0.045 - lipTremble), hz - 0.7, 0.14, 0.046, 0.07)
  d = smin(d, smin(upper, lower, 0.02), 0.05)
  d = smax(d, -ellipsoid(hx, hy - (mouthY - 0.005), hz - 0.77, 0.15, 0.006 + mouthOpen, 0.08), 0.01)
  // Ears.
  d = smin(d, ellipsoid(ax - 0.69, hy - 0.02, hz + 0.05, 0.07, 0.19, 0.12), 0.06)
  return d
}

// ── The scene ──────────────────────────────────────────────────────────────────────────────

let material = 0
/** What the last `shade` hit: 0 for nothing, for tests. */
let hitMaterial = 0

function map(px: number, py: number, pz: number): number {
  // The body: torso and shoulders under the kimono, the neck above them.
  const by = py - bodyLift
  const torso = smin(
    ellipsoid(px, by + 2.25, pz + 0.22, 1.5, 0.82, 0.62),
    capsule(px, by, pz, -1.02, -1.64, -0.22, 1.02, -1.64, -0.22, 0.33),
    0.35,
  )
  const neck = capsule(px, by, pz, 0, -0.5, -0.12, 0, -1.75, -0.2, 0.26)
  let d = smin(torso, neck, 0.18)
  material = neck < torso - 0.02 ? SKIN : KIMONO

  // Head-local coordinates.
  const qx = px
  const qy = py - PIVOT_Y - headLift
  const qz = pz - PIVOT_Z
  const hx = r00 * qx + r01 * qy + r02 * qz
  const hy = r10 * qx + r11 * qy + r12 * qz + PIVOT_Y
  const hz = r20 * qx + r21 * qy + r22 * qz + PIVOT_Z

  // Far from the head: its bounding sphere is close enough.
  const bound = Math.sqrt(hx * hx + (hy - 0.05) * (hy - 0.05) + hz * hz) - 1.25
  if (bound > d) return d
  if (bound > 0.3) return Math.min(d, bound)

  const ax = Math.abs(hx)
  let f = face(hx, hy, hz)
  // Eyelids, heavy from crying.
  const ey = hy - 0.12
  const lid = ellipsoid(ax - 0.26, ey, hz - 0.54, 0.14, 0.12, 0.125)
  const upperLine = upperLid - 2.2 * (ax - 0.26) * (ax - 0.26)
  const lowerLine = lowerLid + 1.4 * (ax - 0.26) * (ax - 0.26)
  f = smin(f, Math.max(lid, upperLine - ey), 0.04)
  f = smin(f, Math.max(lid, ey - lowerLine), 0.04)
  if (f < d) {
    d = smin(d, f, 0.12)
    material = SKIN
  } else {
    d = smin(d, f, 0.12)
  }

  // Eyeballs.
  const eye = Math.sqrt((ax - 0.26) * (ax - 0.26) + ey * ey + (hz - 0.535) * (hz - 0.535)) - 0.11
  if (eye < d) {
    d = eye
    material = EYE
  }

  // Brows, their inner ends raised.
  const brow = capsule(ax, hy, hz, 0.09, 0.34 + browRaise, 0.745, 0.4, 0.3, 0.625, 0.022)
  if (brow < d) {
    d = brow
    material = HAIR
  }

  // Hair: a cap cut away over the face, ragged bangs, sides down past the ears, loose strands.
  const cap = ellipsoid(hx, hy - 0.14, hz + 0.02, 0.8, 0.98, 0.9)
  if (cap < d + 0.12) {
    const angle = Math.atan2(hx, hz)
    const fringe = 0.27 + 0.1 * Math.abs(Math.sin(hx * 8.5 + 0.6)) + 0.05 * Math.sin(hx * 23) + 0.22 * hx * hx
    const bottom = -0.5 + 0.07 * Math.sin(angle * 9) + 0.05 * Math.sin(angle * 23)
    const sides = Math.max(hz - 0.3 + 0.35 * Math.max(0, 0.2 - hy), bottom - hy)
    const region = Math.min(fringe - hy, sides)
    let hair = smax(cap, region, 0.035)
    hair += 0.006 * Math.sin(angle * 40 + hy * 6)
    if (hair < d) {
      d = hair
      material = HAIR
    }
  }
  // Tears.
  if (ax < 0.5 && hy < 0.15 && hz > 0.2) {
    const t = tears(hx, hy, hz)
    if (t < d) {
      d = t
      material = TEAR
    }
  }
  return d
}

function tears(hx: number, hy: number, hz: number): number {
  let d = 1e9
  for (let i = 0; i < dropCount; i++) {
    const e = ellipsoid(hx - dropX[i]!, hy - dropY[i]!, hz - dropZ[i]!, dropR[i]!, dropR[i]! * 1.5, dropR[i]! * 0.8)
    if (e < d) d = e
  }
  // The wet trails on the cheeks: only the segments near this height.
  const side = hx < 0 ? 0 : 1
  const len = trailLength[side]!
  if (len > 0) {
    const along = ((0.04 - hy) / 0.85) * (PATH_STEPS - 1)
    const last = Math.floor(len * (PATH_STEPS - 1))
    const from = Math.max(0, Math.floor(along) - 1)
    const to = Math.min(last, Math.floor(along) + 1)
    const xs = pathX[side]!
    const ys = pathY[side]!
    const zs = pathZ[side]!
    for (let i = from; i < to; i++) {
      const c = capsule(hx, hy, hz, xs[i]!, ys[i]!, zs[i]!, xs[i + 1]!, ys[i + 1]!, zs[i + 1]!, 0.008)
      if (c < d) d = c
    }
  }
  return d
}

// ── Setting the pose for a moment ──────────────────────────────────────────────────────────

function preparePaths() {
  // Trace each tear's path over the face at rest.
  const saved = [lipTremble, mouthOpen]
  lipTremble = 0
  mouthOpen = 0
  for (let side = 0; side < 2; side++) {
    const s = side === 0 ? -1 : 1
    for (let i = 0; i < PATH_STEPS; i++) {
      const t = i / (PATH_STEPS - 1)
      const x = s * (0.2 + 0.07 * t + 0.03 * Math.sin(t * 3.5))
      const y = 0.03 - 0.85 * t
      let z = 1.3
      for (let k = 0; k < 60; k++) {
        const dist = face(x, y, z)
        if (dist < 0.0005) break
        z -= Math.max(dist, 0.002)
      }
      pathX[side]![i] = x
      pathY[side]![i] = y
      pathZ[side]![i] = z + 0.004
    }
  }
  lipTremble = saved[0]!
  mouthOpen = saved[1]!
}
preparePaths()

function pointOnPath(side: number, at: number, out: Float64Array, index: number) {
  const xs = pathX[side]!
  const ys = pathY[side]!
  const zs = pathZ[side]!
  const u = Math.min(at, 1) * (PATH_STEPS - 1)
  const i = Math.min(PATH_STEPS - 2, Math.floor(u))
  const f = u - i
  out[index] = xs[i]! + (xs[i + 1]! - xs[i]!) * f
  out[index + 1] = ys[i]! + (ys[i + 1]! - ys[i]!) * f
  out[index + 2] = zs[i]! + (zs[i + 1]! - zs[i]!) * f
}

const scratch = new Float64Array(3)

/** Sets every moving part for `time` in seconds. */
function pose(time: number) {
  // Sobs: a few catches of breath, then quiet, irregular from one cycle to the next.
  const cycle = 5.2
  const n = Math.floor(time / cycle)
  const at = time - n * cycle
  const j = hash(n) * 0.3
  const sob =
    pulse(at, 0.4 + j, 0.11) +
    0.8 * pulse(at, 0.82 + j, 0.11) +
    0.55 * pulse(at, 1.2 + j * 1.5, 0.13) +
    0.3 * hash(n + 7) * pulse(at, 3.2, 0.18)
  const breath = Math.sin(time * 1.3) * 0.5 + 0.5

  const pitch = 0.2 + 0.05 * sob + 0.015 * Math.sin(time * 0.7)
  const yaw = 0.1 * Math.sin(time * 0.23) + 0.05
  const roll = 0.06 + 0.02 * Math.sin(time * 0.31)
  headLift = -0.03 * sob + 0.008 * breath
  bodyLift = 0.045 * sob + 0.012 * breath

  // Rotation = Ry(yaw) · Rx(pitch) · Rz(roll); store its transpose for world → head.
  const cp = Math.cos(pitch), sp = Math.sin(pitch)
  const cy = Math.cos(yaw), sy = Math.sin(yaw)
  const cr = Math.cos(roll), sr = Math.sin(roll)
  // Rx(pitch) tips the face down (toward -y): positive pitch rotates +z toward -y.
  const m00 = cy * cr + sy * sp * sr
  const m01 = -cy * sr + sy * sp * cr
  const m02 = sy * cp
  const m10 = cp * sr
  const m11 = cp * cr
  const m12 = -sp
  const m20 = -sy * cr + cy * sp * sr
  const m21 = sy * sr + cy * sp * cr
  const m22 = cy * cp
  r00 = m00; r01 = m10; r02 = m20
  r10 = m01; r11 = m11; r12 = m21
  r20 = m02; r21 = m12; r22 = m22

  // Blinks, and the eyes squeezing on each sob.
  const blinkEvery = 3.6
  const b = Math.floor(time / blinkEvery)
  const blinkAt = b * blinkEvery + hash(b + 31) * 1.8
  const blink = pulse(time, blinkAt, 0.09)
  const squeeze = Math.min(1, blink + sob * 0.45)
  upperLid = 0.005 - squeeze * 0.11
  lowerLid = -0.065 + squeeze * 0.025
  browRaise = 0.03 + 0.025 * sob
  mouthOpen = 0.012 * sob
  lipTremble = (0.004 + 0.006 * sob) * Math.sin(time * 33) + 0.006 * sob

  // Tears: drops leave each eye now and then and run down, faster as they go.
  dropCount = 0
  for (let side = 0; side < 2; side++) {
    const period = side === 0 ? 2.9 : 2.3
    const offset = side === 0 ? 0.9 : 0
    const latest = Math.floor((time - offset) / period)
    let longest = 0
    for (let k = latest - 3; k <= latest; k++) {
      if (k < 0) continue
      const spawn = offset + k * period + hash(k * 3 + side) * 0.8
      const age = time - spawn
      if (age < 0) continue
      const progress = 0.06 * age + 0.045 * age * age
      if (progress > longest) longest = progress
      if (progress > 1.6 || dropCount >= MAX_DROPS) continue
      pointOnPath(side, progress, scratch, 0)
      let x = scratch[0]!
      let y = scratch[1]!
      let z = scratch[2]!
      if (progress > 1) {
        // Off the jaw: it falls.
        const fall = progress - 1
        y -= 2.2 * fall * fall + 0.3 * fall
        z += 0.12 * fall
        x += (side === 0 ? -0.02 : 0.02) * fall
      }
      dropX[dropCount] = x
      dropY[dropCount] = y
      dropZ[dropCount] = z + 0.012
      dropR[dropCount] = 0.016 + 0.011 * Math.min(1, age * 1.5)
      dropCount++
    }
    trailLength[side] = Math.min(1, longest)
  }
}

// ── Shading ────────────────────────────────────────────────────────────────────────────────

const KEY_X = -0.78, KEY_Y = 0.55, KEY_Z = 0.42
const KEY_LEN = Math.hypot(KEY_X, KEY_Y, KEY_Z)
const kx = KEY_X / KEY_LEN, ky = KEY_Y / KEY_LEN, kz = KEY_Z / KEY_LEN
const FILL_LEN = Math.hypot(0.7, 0.05, 0.5)
const fx = 0.7 / FILL_LEN, fy = 0.05 / FILL_LEN, fz = 0.5 / FILL_LEN
const RIM_LEN = Math.hypot(0.65, 0.35, -0.7)
const rx = 0.65 / RIM_LEN, ry = 0.35 / RIM_LEN, rz = -0.7 / RIM_LEN

const CAMERA_Y = -0.2
const CAMERA_Z = 3.05
const FOCAL = 2.05

/** The result of `shade`: red, green, blue, 0 to 1 after tone mapping. */
const color = new Float64Array(3)

function softShadow(ox: number, oy: number, oz: number): number {
  let result = 1
  let t = 0.02
  for (let i = 0; i < 14 && t < 2.5; i++) {
    const h = map(ox + kx * t, oy + ky * t, oz + kz * t)
    if (h < 0.001) return 0
    result = Math.min(result, (10 * h) / t)
    t += Math.max(0.04, h)
  }
  return clamp01(result)
}

function occlusion(px: number, py: number, pz: number, nx: number, ny: number, nz: number): number {
  let occ = 0
  let weight = 1
  for (let i = 1; i <= 3; i++) {
    const h = 0.04 * i * i
    occ += (h - map(px + nx * h, py + ny * h, pz + nz * h)) * weight
    weight *= 0.6
  }
  return clamp01(1 - occ * 2.2)
}

/**
 * Shades the point of the picture at `u`, `v`: `v` from -1 at the bottom to 1 at the top, `u`
 * in the same units. Writes the color into `color` and returns its luminance.
 */
function shade(u: number, v: number, time: number): number {
  const len = Math.sqrt(u * u + v * v + FOCAL * FOCAL)
  const dx = u / len
  const dy = v / len
  const dz = -FOCAL / len

  // March, skipping what misses the bust's bounds.
  let t = 0
  let hit = false
  const ox = 0
  const oy = CAMERA_Y
  const oz = CAMERA_Z
  // The bounding sphere of everything: center (0, -0.8, 0), radius 2.5.
  const bcx = ox, bcy = oy + 0.8, bcz = oz
  const b = bcx * dx + bcy * dy + bcz * dz
  const c = bcx * bcx + bcy * bcy + bcz * bcz - 2.5 * 2.5
  const disc = b * b - c
  if (disc > 0) {
    t = Math.max(0, -b - Math.sqrt(disc))
    const far = -b + Math.sqrt(disc)
    for (let i = 0; i < 70; i++) {
      const h = map(ox + dx * t, oy + dy * t, oz + dz * t)
      if (h < 0.0009 * t) {
        hit = true
        break
      }
      t += h * 0.9
      if (t > far) break
    }
  }

  hitMaterial = hit ? -1 : 0
  if (!hit) {
    background(u, v, time)
    return luminance()
  }

  const px = ox + dx * t
  const py = oy + dy * t
  const pz = oz + dz * t
  map(px, py, pz)
  const mat = material
  hitMaterial = mat
  // The normal, from four samples on a tetrahedron.
  const e = 0.0015
  const a1 = map(px + e, py - e, pz - e)
  const a2 = map(px - e, py - e, pz + e)
  const a3 = map(px - e, py + e, pz - e)
  const a4 = map(px + e, py + e, pz + e)
  let nx = a1 - a2 - a3 + a4
  let ny = -a1 - a2 + a3 + a4
  let nz = -a1 + a2 - a3 + a4
  const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1
  nx /= nl
  ny /= nl
  nz /= nl

  // Head-local position, for the colors that depend on where on the face a point is.
  const qy0 = py - PIVOT_Y - headLift
  const qz0 = pz - PIVOT_Z
  const hx = r00 * px + r01 * qy0 + r02 * qz0
  const hy = r10 * px + r11 * qy0 + r12 * qz0 + PIVOT_Y
  const hz = r20 * px + r21 * qy0 + r22 * qz0 + PIVOT_Z

  let ar = 0, ag = 0, ab = 0
  let wrap = 0
  let specPower = 16
  let specStrength = 0.05
  let sheen = 0
  if (mat === SKIN) {
    ar = 0.82; ag = 0.6; ab = 0.49
    // Red around the eyes and the nose from crying, and the lips.
    const ax = Math.abs(hx)
    const eyes = Math.exp(-(((ax - 0.26) / 0.17) ** 2) - (((hy - 0.07) / 0.1) ** 2))
    const nose = Math.exp(-((hx / 0.09) ** 2) - (((hy + 0.24) / 0.08) ** 2))
    const lips = Math.exp(-((hx / 0.14) ** 2) - (((hy + 0.5 + 0.9 * hx * hx) / 0.05) ** 2)) * (hz > 0.6 ? 1 : 0)
    const red = Math.min(1, eyes * 0.75 + nose * 0.6)
    ar = ar + (0.86 - ar) * red; ag = ag + (0.42 - ag) * red; ab = ab + (0.4 - ab) * red
    ar = ar + (0.7 - ar) * lips; ag = ag + (0.33 - ag) * lips; ab = ab + (0.32 - ab) * lips
    wrap = 0.45
    specPower = 22
    specStrength = 0.09 + 0.25 * eyes
  } else if (mat === HAIR) {
    ar = 0.028; ag = 0.026; ab = 0.03
    specPower = 30
    specStrength = 0.45
    sheen = 0.6
  } else if (mat === EYE) {
    // Looking down: the iris and pupil face this way.
    const ax = Math.abs(hx) - 0.26
    const ey = hy - 0.12
    const ez = hz - 0.535
    const el = Math.sqrt(ax * ax + ey * ey + ez * ez) || 1
    const look = ((hx < 0 ? 0.08 : -0.08) * ax + -0.5 * ey + 0.86 * ez) / el
    if (look > 0.975) {
      ar = 0.01; ag = 0.008; ab = 0.008
    } else if (look > 0.9) {
      const ring = (look - 0.9) / 0.075
      ar = 0.16 - ring * 0.09; ag = 0.09 - ring * 0.05; ab = 0.05 - ring * 0.03
    } else {
      ar = 0.78; ag = 0.68; ab = 0.65 // bloodshot, wet
    }
    specPower = 90
    specStrength = 1.6
  } else if (mat === TEAR) {
    ar = 0.55; ag = 0.48; ab = 0.48
    specPower = 70
    specStrength = 2.2
    wrap = 0.2
  } else {
    // The kimono: deep indigo, a white under-collar and a dark edge crossing in a V.
    const by = py - bodyLift
    // The collars rise from behind the neck and cross at the chest, left over right.
    const edge = 0.27 * clamp01((by + 2.1) / 0.6)
    const vee = Math.abs(px + 0.03 * (by + 1.4)) - edge
    if (vee < 0 && pz > -0.25) {
      ar = 0.78; ag = 0.56; ab = 0.46 // the chest, skin
      wrap = 0.4
    } else if (vee < 0.06) {
      ar = 0.72; ag = 0.71; ab = 0.68 // under-collar
      specStrength = 0.03
    } else if (vee < 0.15) {
      ar = 0.05; ag = 0.05; ab = 0.07 // collar
      specStrength = 0.12
    } else {
      ar = 0.07; ag = 0.09; ab = 0.19
      specStrength = 0.06
    }
  }

  // Lights: a warm key from the upper left, a cool fill, a cold rim from behind.
  const ndk = nx * kx + ny * ky + nz * kz
  const key = Math.max(0, (ndk + wrap) / (1 + wrap))
  const shadow = key > 0 ? softShadow(px + nx * 0.01, py + ny * 0.01, pz + nz * 0.01) : 0
  const ao = occlusion(px, py, pz, nx, ny, nz)
  const fill = Math.max(0, nx * fx + ny * fy + nz * fz)
  const facing = Math.max(0, -(nx * dx + ny * dy + nz * dz))
  const rim = Math.pow(1 - facing, 3) * Math.max(0, nx * rx + ny * ry + nz * rz + 0.3)

  // Specular from the key, Blinn-Phong.
  let hxv = kx - dx, hyv = ky - dy, hzv = kz - dz
  const hl = Math.sqrt(hxv * hxv + hyv * hyv + hzv * hzv) || 1
  hxv /= hl; hyv /= hl; hzv /= hl
  const fresnel = 0.04 + 0.96 * Math.pow(1 - facing, 5)
  const spec = Math.pow(Math.max(0, nx * hxv + ny * hyv + nz * hzv), specPower) * specStrength * (0.6 + fresnel) * shadow
  const sheenTerm = sheen * Math.pow(Math.max(0, ny * 0.5 + nz * 0.5 + nx * -0.3), 6) * 0.06 * shadow

  const kr = 1.35 * key * shadow, kg = 1.2 * key * shadow, kb = 1.02 * key * shadow
  const fr = 0.1 * fill, fg = 0.13 * fill, fb = 0.2 * fill
  const amb = 0.05 * ao
  // The rim catches the edge: strong on skin, a thin cold line on hair and cloth.
  const rimAmount = rim * (0.08 + 0.5 * (ar + ag + ab) / 3)
  let cr = ar * (kr + fr + amb) + rimAmount * 0.62 + spec * 1.1 + sheenTerm
  let cg = ag * (kg + fg + amb) + rimAmount * 0.74 + spec * 1.05 + sheenTerm
  let cb = ab * (kb + fb + amb * 1.3) + rimAmount * 1.0 + spec * 1.0 + sheenTerm
  // Subsurface: skin lets a little red through where the light grazes it.
  if (mat === SKIN) {
    const sss = Math.max(0, 1 - Math.abs(ndk + 0.1) * 3) * 0.12 * shadow
    cr += sss
    cg += sss * 0.35
    cb += sss * 0.25
  }
  cr *= 0.5 + 0.5 * ao
  cg *= 0.5 + 0.5 * ao
  cb *= 0.5 + 0.5 * ao

  // Fog toward the dark room.
  const fog = Math.exp(-Math.max(0, t - 3.4) * 0.35)
  color[0] = tone(cr * fog)
  color[1] = tone(cg * fog)
  color[2] = tone(cb * fog)
  return luminance()
}

function background(u: number, v: number, time: number) {
  // A dark room, a faint warm glow behind the head, dust in the light.
  const gx = u + 0.25
  const gy = v - 0.35
  const glow = Math.exp(-(gx * gx + gy * gy) * 1.6)
  let r = 0.001 + glow * 0.014
  let g = 0.001 + glow * 0.011
  let b = 0.002 + glow * 0.009
  const beam = Math.max(0, 1 - Math.abs(u * 0.8 + v * 0.55 + 0.35) * 2.2)
  r += beam * 0.004
  g += beam * 0.0035
  b += beam * 0.003
  color[0] = tone(r)
  color[1] = tone(g)
  color[2] = tone(b)
}

/** Exposure: linear light in, linear 0 to 1 out. */
function tone(x: number): number {
  return clamp01(1 - Math.exp(-x * 1.15))
}

/**
 * The linear luminance of `color`, which glyphs are picked by, then `color` itself turned to
 * display values for the terminal.
 */
function luminance(): number {
  const lum = color[0]! * 0.2126 + color[1]! * 0.7152 + color[2]! * 0.0722
  color[0] = Math.pow(color[0]!, 1 / 2.2)
  color[1] = Math.pow(color[1]!, 1 / 2.2)
  color[2] = Math.pow(color[2]!, 1 / 2.2)
  return lum
}

/** Floating dust in the key light, in picture units: positions for `time`. */
function dust(time: number, out: { u: number; v: number; bright: number }[], count: number, aspect: number) {
  out.length = 0
  for (let i = 0; i < count; i++) {
    const speed = 0.02 + hash(i + 1) * 0.04
    const u = ((hash(i + 11) * 2.4 + Math.sin(time * 0.2 + i) * 0.08) % 2.4) - 1.2
    let v = 1.1 - ((hash(i + 23) * 2.2 + time * speed) % 2.2)
    v += Math.sin(time * 0.5 + i * 1.7) * 0.03
    out.push({ u: u * aspect, v, bright: 0.3 + 0.7 * hash(i + 41) * (0.6 + 0.4 * Math.sin(time * 1.5 + i)) })
  }
}

export { color, dust, hitMaterial, pose, shade }
