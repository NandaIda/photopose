// Joints between the joints. Where two bones meet at a sharp angle, or one is turned against the other, skin that follows half of each caves in: a notch at the elbow, a fold like paper behind the knee.
// So the bend is taken in two steps, and what the arm turns about its own length is shared out along the bone instead of sitting in one line. Nobody poses these joints: they follow from the
// real ones after those are set. Skin, clothes, moving cloth and the export get their weights from the same function, as with the legs (legs.js).
import { smooth, clamp, xform } from './math.js';
export const KNEE = 24, ARM = 26, EACH = 6, COUNT = ARM + 2 * EACH;
/** For each arm: half the bend of the shoulder; upper arm without and with half its turn; half the bend of the elbow; forearm without and with half its turn. */
export const NAMES = ['left_knee_half', 'right_knee_half', ...['left', 'right'].flatMap(s => ['shoulder_half', 'arm_still', 'arm_half', 'elbow_half', 'elbow_still', 'elbow_turn'].map(n => `${s}_${n}`))], PARENTS = [16, 20, 8, 8, 8, 9, 9, 9, 12, 12, 12, 13, 13, 13];
export const isLeg = j => j > 15 && j < ARM, isArm = j => j > 8 && j < 12 || j > 12 && j < 16 || j >= ARM;
let at = null; /** The joints of the template, by which weights are worked out. */ export const place = joints => { at = joints; };
/** How far from the joint the skin still bends, in metres: far on the outside, which is drawn round it, hardly in the crook, where both sides meet in one fold. q: how far a place lies towards the crook, -1 to 1. */
const band = (q, wide) => wide + (.016 - wide) * smooth(-.35, .75, q), ELBOW = .06, KNEECAP = .085, KNEES = [.108, .475, -.001];

/** Changes joints J and weights W (four each, adding up to `full`) of n vertices at rest in pos. */
export function spread(n, pos, J, W, full, dress) {
  const s = new Float32Array(COUNT), D = [9, 13].map(a => [a, a + 1].map(j => { const d = [0, 1, 2].map(c => at[(j + 1) * 3 + c] - at[j * 3 + c]), l = Math.hypot(...d); return { j: j * 3, d: d.map(x => x / l), l }; })), along = (B, o) => (pos[o] - at[B.j]) * B.d[0] + (pos[o + 1] - at[B.j + 1]) * B.d[1] + (pos[o + 2] - at[B.j + 2]) * B.d[2];
  for (let i = 0; i < n; i++) {
    const o = i * 4; let knee = 0, arm = 0, sum = 0; for (let k = o; k < o + 4; k++) if (W[k]) { sum += W[k]; const j = J[k]; if (j > 15 && j < 24) knee = 1; if (j === 9 || j === 10 || j === 13 || j === 14) arm = 1; } if (!sum || !(knee && !dress || arm)) continue;
    s.fill(0); for (let k = o; k < o + 4; k++) s[J[k]] += W[k] / sum;
    if (knee && !dress) for (const e of [0, 1]) {
      const a = 16 + e * 4, m = s[a] + s[a + 1], y = pos[i * 3 + 1] - KNEES[1]; if (!m || Math.abs(y) > KNEECAP) continue; const x = Math.abs(pos[i * 3]) - KNEES[0], z = pos[i * 3 + 2] - KNEES[2], b = 1 - smooth(0, band(-z / (Math.hypot(x, z) || 1), KNEECAP), Math.abs(y));
      s[a] = y > 0 ? m * (1 - b) : 0; s[a + 1] = y > 0 ? 0 : m * (1 - b); s[KNEE + e] = m * b;
    }
    if (arm) for (const e of [0, 1]) {
      const a = 9 + e * 4, h = ARM + e * EACH, m = s[a] + s[a + 1]; if (!m) continue; const [U, F] = D[e], t = along(F, i * 3), p = [0, 1, 2].map(c => pos[i * 3 + c] - at[F.j + c] - t * F.d[c]), B = band(p[2] / (Math.hypot(...p) || 1), ELBOW); s[a] = s[a + 1] = 0;
      if (t < 0) { // upper arm: its turn grows from the shoulder to just above the elbow, where the bend begins
        const b = smooth(-B, 0, t), x = clamp((along(U, i * 3) - .03) / (U.l * .75 - .03)) * 2; s[h + 3] = m * b; const r = m * (1 - b); if (x < 1) { s[h + 1] = r * (1 - x); s[h + 2] = r * x; } else { s[h + 2] = r * (2 - x); s[a] = r * (x - 1); }
      } else { const b = smooth(0, B, t), x = clamp((t - ELBOW * .6) / (F.l * .92 - ELBOW * .6)) * 2, r = m * b; s[h + 3] = m - r; if (x < 1) { s[h + 4] = r * (1 - x); s[h + 5] = r * x; } else { s[h + 5] = r * (2 - x); s[a + 1] = r * (x - 1); } }
      const c = s[a - 1], u = s[h + 1]; if (c && u) { const x = Math.min(c, u, 1.2 * c * u / (c + u)); s[a - 1] -= x; s[h + 1] -= x; s[h] = 2 * x; }
    }
    let t = 0; const L = []; for (let c = 0; c < 4; c++) { let b = 0; for (let j = 1; j < COUNT; j++) if (s[j] > s[b]) b = j; L.push([b, s[b]]); t += s[b]; s[b] = 0; } let left = full; for (let c = 3; c >= 0; c--) { const v = c ? (full === 255 ? Math.round(L[c][1] / t * full) : L[c][1] / t * full) : left; J[o + c] = v ? L[c][0] : 0; W[o + c] = v; left -= v; }
  }
}

// Turns as quaternions [x, y, z, w]
const quat = (A, B) => { /* of B seen from A: the inverse of A, then B */ const r = (i, j) => A[i * 4] * B[j * 4] + A[i * 4 + 1] * B[j * 4 + 1] + A[i * 4 + 2] * B[j * 4 + 2], a = r(0, 0), b = r(1, 1), c = r(2, 2), t = a + b + c; let q;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(r(2, 1) - r(1, 2)) / s, (r(0, 2) - r(2, 0)) / s, (r(1, 0) - r(0, 1)) / s, s / 4]; } else if (a > b && a > c) { const s = Math.sqrt(1 + a - b - c) * 2; q = [s / 4, (r(0, 1) + r(1, 0)) / s, (r(0, 2) + r(2, 0)) / s, (r(2, 1) - r(1, 2)) / s]; }
  else if (b > c) { const s = Math.sqrt(1 + b - a - c) * 2; q = [(r(0, 1) + r(1, 0)) / s, s / 4, (r(1, 2) + r(2, 1)) / s, (r(0, 2) - r(2, 0)) / s]; } else { const s = Math.sqrt(1 + c - a - b) * 2; q = [(r(0, 2) + r(2, 0)) / s, (r(1, 2) + r(2, 1)) / s, s / 4, (r(1, 0) - r(0, 1)) / s]; } return q[3] < 0 ? q.map(x => -x) : q; };
const half = q => { const w = q[3] + 1, l = Math.hypot(q[0], q[1], q[2], w); return [q[0] / l, q[1] / l, q[2] / l, w / l]; }, times = ([a, b, c, d], [x, y, z, w]) => [d * x + a * w + b * z - c * y, d * y - a * z + b * w + c * x, d * z + a * y - b * x + c * w, d * w - a * x - b * y - c * z];
/** The turn about the axis d that is in q, which comes before the rest. */
const about = (q, d) => { const p = q[0] * d[0] + q[1] * d[1] + q[2] * d[2], l = Math.hypot(p, q[3]); return l < 1e-6 ? [0, 0, 0, 1] : q[3] < 0 ? [-p * d[0] / l, -p * d[1] / l, -p * d[2] / l, -q[3] / l] : [p * d[0] / l, p * d[1] / l, p * d[2] / l, q[3] / l]; };
/** Writes to M: turned as A and then q, with the point p at rest where the matrix `to` takes it. */
const put = (M, A, [x, y, z, w], p, to) => { const R = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)], g = xform(to, p);
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) M[c * 4 + r] = A[r] * R[c * 3] + A[4 + r] * R[c * 3 + 1] + A[8 + r] * R[c * 3 + 2]; for (let r = 0; r < 3; r++) M[12 + r] = g[r] - M[r] * p[0] - M[4 + r] * p[1] - M[8 + r] * p[2]; M[3] = M[7] = M[11] = 0; M[15] = 1; return M; };
/** Half the bend of a knee at p. */
export const halfKnee = (M, thigh, shin, p) => put(M, thigh, half(quat(thigh, shin)), p, thigh);
/** The joints in between of both arms, from the matrices J of the real ones; joints: where they are at rest. */
export function follow(J, joints) {
  for (const e of [0, 1]) {
    const a = 9 + e * 4, h = ARM + e * EACH, P = j => [joints[j * 3], joints[j * 3 + 1], joints[j * 3 + 2]], dir = j => { const p = P(j), q = P(j + 1), l = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); return [(q[0] - p[0]) / l, (q[1] - p[1]) / l, (q[2] - p[2]) / l]; };
    for (const [j, first] of [[a, h], [a + 1, h + 3]]) { const A = J[j - 1], q = quat(A, J[j]), t = about(q, dir(j)), s = times(q, [-t[0], -t[1], -t[2], t[3]]), p = P(j); put(J[first], A, half(s[3] < 0 ? s.map(x => -x) : s), p, J[j]); put(J[first + 1], A, s, p, J[j]); put(J[first + 2], A, times(s, half(t)), p, J[j]); }
  }
}
/** Where they are at rest: with the joint they belong to. */
export const settle = joints => [17, 21, ...[9, 13].flatMap(a => [a, a, a, a + 1, a + 1, a + 1])].forEach((j, k) => { for (let c = 0; c < 3; c++) joints[(KNEE + k) * 3 + c] = joints[j * 3 + c]; });
