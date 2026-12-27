// The pose of the joints between the joints (joints.js): half the bend of knee, elbow and shoulder, and the turn of an arm about its own length shared out along the bone. Nobody poses them; they follow from the
// real ones after those are set.
import { xform } from './math.js';
import { ARM, EACH } from './joints.js';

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
