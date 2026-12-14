/**
 * DNA stage 1: a double strand bent into a ring (circular DNA such as a plasmid).
 *
 * Geometry only, from measured B-DNA numbers (literature values, rounded):
 *   - helical repeat in solution  h  ≈ 10.5 base pairs per turn
 *   - rise per base pair              0.34 nm
 *   - radius of the phosphate backbone ≈ 1.0 nm (double-helix diameter ≈ 2 nm)
 *   - the two backbones are ≈ 140° apart around the axis on the minor-groove side
 *     (≈ 220° on the major-groove side) — an approximate value used for the picture.
 *
 * The axis of the duplex is a planar circle of length L = N × 0.34 nm, so its writhe is 0 and
 * the linking number of the two strands equals their twist (Lk = Tw). A relaxed duplex wants
 * Tw₀ = N / h turns. A closed ring needs an integer Lk: either the strands end where they did
 * not begin (a gap at the seam, "as it wants to be"), or the whole ring is twisted uniformly to
 * the nearest integer Lk, which stores twist energy (2π²·C/L)·ΔLk² with C the torsional
 * stiffness (torsional persistence length ≈ 75 nm, i.e. C ≈ 75 nm · kT; literature range
 * ≈ 60–100 nm).
 */
export const HELICAL_REPEAT = 10.5 // bp per turn
export const RISE_NM = 0.34 // nm per bp
export const HELIX_RADIUS_NM = 1.0 // nm
export const MINOR_GROOVE_DEG = 140 // angular separation of the backbones (minor-groove side)
export const TWIST_PERSISTENCE_NM = 75 // C / kT

export type DnaClosure = 'relaxed' | 'closed'

export interface DnaRing {
  bp: number
  lengthNm: number
  ringRadiusNm: number
  /** Turns a relaxed duplex of this length wants. */
  tw0: number
  /** Linking number when closed: the integer nearest Tw₀. */
  lk: number
  /** Lk − Tw₀ (turns). */
  deltaLk: number
  /** Superhelical density σ = ΔLk / Tw₀. */
  sigma: number
  /** Twist energy of closing to Lk, in kT. */
  twistEnergyKT: number
  /** Angle by which a relaxed strand misses its own start at the seam (degrees, −180…180). */
  seamGapDeg: number
  /** Helical repeat after closing (bp per turn). */
  closedRepeat: number
}

export function dnaRing(bp: number): DnaRing {
  if (!(bp > 0)) throw new RangeError('bp must be positive')
  const lengthNm = bp * RISE_NM
  const tw0 = bp / HELICAL_REPEAT
  const lk = Math.max(1, Math.round(tw0))
  const deltaLk = lk - tw0
  const frac = tw0 - Math.round(tw0)
  return {
    bp,
    lengthNm,
    ringRadiusNm: lengthNm / (2 * Math.PI),
    tw0,
    lk,
    deltaLk,
    sigma: deltaLk / tw0,
    twistEnergyKT: ((2 * Math.PI ** 2 * TWIST_PERSISTENCE_NM) / lengthNm) * deltaLk ** 2,
    seamGapDeg: frac * 360,
    closedRepeat: bp / lk,
  }
}

export interface DnaGeometry {
  /** Strand 1 and 2 as xyz triples (nm), from the seam around the ring. */
  strands: [Float32Array, Float32Array]
  /** Base-pair rungs: pairs of xyz points (nm), one per base pair. */
  rungs: Float32Array
  /** The duplex axis (nm). */
  axis: Float32Array
}

/**
 * Points of the two backbones. `tubeScale` multiplies only the helix radius (for visibility,
 * 1 = real proportions). In "relaxed" mode each strand turns Tw₀ times and misses its start by
 * the seam gap; in "closed" mode it turns Lk times and closes.
 */
export function dnaGeometry(
  bp: number,
  closure: DnaClosure,
  tubeScale = 1,
  samplesPerTurn = 24,
): DnaGeometry {
  const ring = dnaRing(bp)
  const R = ring.ringRadiusNm
  const a = HELIX_RADIUS_NM * tubeScale
  const turns = closure === 'closed' ? ring.lk : ring.tw0
  const offset = (MINOR_GROOVE_DEG * Math.PI) / 180
  const n = Math.max(240, Math.ceil(Math.max(turns, 1) * samplesPerTurn))
  const point = (u: number, phase: number, out: Float32Array, k: number) => {
    // u: angle around the ring; phase: angle around the duplex axis (radial/vertical frame)
    const phi = turns * u + phase
    const rho = R + a * Math.cos(phi)
    out[3 * k] = rho * Math.cos(u)
    out[3 * k + 1] = rho * Math.sin(u)
    out[3 * k + 2] = -a * Math.sin(phi) // right-handed about the direction of travel
  }
  const s1 = new Float32Array(3 * (n + 1))
  const s2 = new Float32Array(3 * (n + 1))
  for (let k = 0; k <= n; k++) {
    const u = (2 * Math.PI * k) / n
    point(u, 0, s1, k)
    point(u, offset, s2, k)
  }
  const rungs = new Float32Array(6 * bp)
  const tmp = new Float32Array(3)
  for (let i = 0; i < bp; i++) {
    const u = (2 * Math.PI * (i + 0.5)) / bp
    point(u, 0, tmp, 0)
    rungs.set(tmp, 6 * i)
    point(u, offset, tmp, 0)
    rungs.set(tmp, 6 * i + 3)
  }
  const axis = new Float32Array(3 * 241)
  for (let k = 0; k <= 240; k++) {
    const u = (2 * Math.PI * k) / 240
    axis[3 * k] = R * Math.cos(u)
    axis[3 * k + 1] = R * Math.sin(u)
  }
  return { strands: [s1, s2], rungs, axis }
}

/**
 * Linking number of two closed polylines by the Gauss double integral, evaluated exactly for
 * polygons (sum of signed solid angles of segment pairs, Klenin & Langowski 2000). Used in tests
 * to check that the closed ring's strands really link Lk times.
 */
export function linkingNumber(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const na = a.length / 3 - 1,
    nb = b.length / 3 - 1
  let total = 0
  for (let i = 0; i < na; i++)
    for (let j = 0; j < nb; j++)
      total += segmentSolidAngle(
        a[3 * i]!,
        a[3 * i + 1]!,
        a[3 * i + 2]!,
        a[3 * i + 3]!,
        a[3 * i + 4]!,
        a[3 * i + 5]!,
        b[3 * j]!,
        b[3 * j + 1]!,
        b[3 * j + 2]!,
        b[3 * j + 3]!,
        b[3 * j + 4]!,
        b[3 * j + 5]!,
      )
  return total / (4 * Math.PI)
}

/**
 * Signed solid angle Ω for segments p1→p2 and p3→p4 (Klenin & Langowski 2000): the Gauss
 * integral over the two segments equals Ω / 4π. Zero for degenerate (touching) pairs.
 */
export function segmentSolidAngle(
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
  x3: number,
  y3: number,
  z3: number,
  x4: number,
  y4: number,
  z4: number,
): number {
  const r13 = [x3 - x1, y3 - y1, z3 - z1] as const
  const r14 = [x4 - x1, y4 - y1, z4 - z1] as const
  const r23 = [x3 - x2, y3 - y2, z3 - z2] as const
  const r24 = [x4 - x2, y4 - y2, z4 - z2] as const
  const n1 = unitCross(r13, r14)
  const n2 = unitCross(r14, r24)
  const n3 = unitCross(r24, r23)
  const n4 = unitCross(r23, r13)
  if (!n1 || !n2 || !n3 || !n4) return 0
  const omega =
    Math.asin(clamp(dot(n1, n2))) +
    Math.asin(clamp(dot(n2, n3))) +
    Math.asin(clamp(dot(n3, n4))) +
    Math.asin(clamp(dot(n4, n1)))
  const r34 = [x4 - x3, y4 - y3, z4 - z3] as const
  const r12 = [x2 - x1, y2 - y1, z2 - z1] as const
  const c = cross(r34, r12)
  const s = dot(c, r13)
  return s > 0 ? omega : s < 0 ? -omega : 0
}

type V = readonly [number, number, number]
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
const clamp = (x: number) => (x > 1 ? 1 : x < -1 ? -1 : x)
function unitCross(a: V, b: V): V | null {
  const c = cross(a, b)
  const m = Math.hypot(c[0], c[1], c[2])
  return m < 1e-14 ? null : [c[0] / m, c[1] / m, c[2] / m]
}
