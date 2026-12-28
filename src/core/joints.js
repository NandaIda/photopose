// All joints and all weights. The model brings 16 joints and ends at the hips and hands. Added when it is loaded: four for each leg, placed by the skin round them (legs.js), and joints between the joints, which nobody poses
// (between.js). Where two bones meet at a sharp angle, or one is turned against the other, skin that follows half of each caves in: a notch at the elbow, a fold like paper behind the knee. So the bend is taken in two
// steps, and what the arm turns about its own length is shared out along the bone instead of sitting in one line.
// `split()` works the weights out from where a vertex lies at rest. Skin, clothes, moving cloth and the export all ask it, so they bend alike, and nothing about it is stored: people, files and garments know only the 16.
import { norm, smooth, clamp } from './math.js';
export const FIRST = 16, KNEE = 24, ARM = 26, EACH = 6, COUNT = ARM + 2 * EACH, LEGS = ['left_thigh', 'left_knee', 'left_ankle', 'left_toes', 'right_thigh', 'right_knee', 'right_ankle', 'right_toes'];
/** The added joints, from FIRST on: the legs, half the bend of each knee, and for each arm half the bend of the shoulder; upper arm without and with half its turn; half the bend of the elbow; forearm without and with half its turn. */
export const NAMES = [...LEGS, 'left_knee_half', 'right_knee_half', ...['left', 'right'].flatMap(s => ['shoulder_half', 'arm_still', 'arm_half', 'elbow_half', 'elbow_still', 'elbow_turn'].map(n => `${s}_${n}`))];
export const PARENTS = [0, 16, 17, 18, 0, 20, 21, 22, 16, 20, 8, 8, 8, 9, 9, 9, 12, 12, 12, 13, 13, 13];
export const isLeg = j => j >= FIRST && j < ARM, isArm = j => j > 8 && j < 12 || j > 12 && j < 16 || j >= ARM;
/** Places in the left leg of the template. The knee stands a little before the line from hip to ankle: that is the way it bends. */
export const AT = [[.090, .875, .010], [.108, .475, -.001], [.126, .078, -.050], [.150, .018, .075]], DIR = norm([AT[3][0] - AT[2][0], 0, AT[3][2] - AT[2][2]]);
/** How far forward along the foot a point lies, from the ball of the toes. x is counted outwards. */
export const along = (x, z) => (x - AT[3][0]) * DIR[0] + (z - AT[3][2]) * DIR[2];
let at = null; /** The joints of the template, by which the weights of the arms are worked out. */ export const place = joints => { at = joints; };
/** Where the joints in between are at rest: with the joint they belong to. */
export const settle = joints => [17, 21, ...[9, 13].flatMap(a => [a, a, a, a + 1, a + 1, a + 1])].forEach((j, k) => { for (let c = 0; c < 3; c++) joints[(KNEE + k) * 3 + c] = joints[j * 3 + c]; });

/** Writes the four largest of the shares s as joints and weights that add up to `full`, and empties them from s. */
function four(s, J, W, o, full) {
  let t = 0; const L = []; for (let c = 0; c < 4; c++) { let b = 0; for (let j = 1; j < COUNT; j++) if (s[j] > s[b]) b = j; L.push([b, s[b]]); t += s[b]; s[b] = 0; }
  let left = full; for (let c = 3; c >= 0; c--) { const v = c ? (full === 255 ? Math.round(L[c][1] / t * full) : L[c][1] / t * full) : left; J[o + c] = v ? L[c][0] : 0; W[o + c] = v; left -= v; }
}
/** Shares of [left, right] and [thigh, shin, foot, toes] at a place of the template: what the hips give away there. what: 'skin', 'top', 'bottom', 'shoes'; dress: one cloth round both legs. */
function shares(x, y, z, what, dress) {
  const a = Math.abs(x), g = .765 + .75 * Math.min(a, .2) - .03 * smooth(-.02, -.08, z), leg = 1 - smooth(g - .10, g + .115, y), w = dress ? .07 : .003 + .03 * smooth(.735, .80, y), left = smooth(-w, w, x);
  const shin = 1 - smooth(AT[1][1] - .06, AT[1][1] + .06, y); let foot = 0, toes = 0; if (what === 'skin' || what === 'shoes') { foot = 1 - smooth(-.032, .04, y - AT[2][1] - .8 * Math.max(0, z - AT[2][2])); toes = smooth(-.02, .02, along(a, z)) * smooth(.12, .09, y); if (y < .03) foot = 1; }
  return [leg, left, 1 - shin, shin * (1 - foot), shin * foot * (1 - toes), shin * foot * toes];
}
/** How far from the joint the skin still bends, in metres: far on the outside, which is drawn round it, hardly in the crook, where both sides meet in one fold. q: how far a place lies towards the crook, -1 to 1. */
/* A knee is thicker than an elbow: with a crook as narrow, a dark notch shows at its side, where the fold begins. */
const band = (q, wide, crook, end) => wide + (crook - wide) * smooth(-.35, end, q), ELBOW = .06, KNEECAP = .085;
/** Changes joints J and weights W (four each, adding up to `full`) of n vertices at rest in pos. */
function spread(n, pos, J, W, full, dress) {
  const s = new Float32Array(COUNT), D = [9, 13].map(a => [a, a + 1].map(j => { const d = [0, 1, 2].map(c => at[(j + 1) * 3 + c] - at[j * 3 + c]), l = Math.hypot(...d); return { j: j * 3, d: d.map(x => x / l), l }; })), along = (B, o) => (pos[o] - at[B.j]) * B.d[0] + (pos[o + 1] - at[B.j + 1]) * B.d[1] + (pos[o + 2] - at[B.j + 2]) * B.d[2];
  for (let i = 0; i < n; i++) {
    const o = i * 4; let knee = 0, arm = 0, sum = 0; for (let k = o; k < o + 4; k++) if (W[k]) { sum += W[k]; const j = J[k]; if (j >= FIRST && j < KNEE) knee = 1; if (j === 9 || j === 10 || j === 13 || j === 14) arm = 1; } if (!sum || !(knee && !dress || arm)) continue;
    s.fill(0); for (let k = o; k < o + 4; k++) s[J[k]] += W[k] / sum;
    if (knee && !dress) for (const e of [0, 1]) {
      const a = FIRST + e * 4, m = s[a] + s[a + 1], y = pos[i * 3 + 1] - AT[1][1]; if (!m || Math.abs(y) > KNEECAP) continue; const x = Math.abs(pos[i * 3]) - AT[1][0], z = pos[i * 3 + 2] - AT[1][2], b = 1 - smooth(0, band(-z / (Math.hypot(x, z) || 1), KNEECAP, .06, .9), Math.abs(y));
      s[a] = y > 0 ? m * (1 - b) : 0; s[a + 1] = y > 0 ? 0 : m * (1 - b); s[KNEE + e] = m * b;
    }
    if (arm) for (const e of [0, 1]) {
      const a = 9 + e * 4, h = ARM + e * EACH, m = s[a] + s[a + 1]; if (!m) continue; const [U, F] = D[e], t = along(F, i * 3), p = [0, 1, 2].map(c => pos[i * 3 + c] - at[F.j + c] - t * F.d[c]), B = band(p[2] / (Math.hypot(...p) || 1), ELBOW, .016, .75); s[a] = s[a + 1] = 0;
      if (t < 0) { // upper arm: its turn grows from the shoulder to just above the elbow, where the bend begins
        const b = smooth(-B, 0, t), x = clamp((along(U, i * 3) - .03) / (U.l * .75 - .03)) * 2; s[h + 3] = m * b; const r = m * (1 - b); if (x < 1) { s[h + 1] = r * (1 - x); s[h + 2] = r * x; } else { s[h + 2] = r * (2 - x); s[a] = r * (x - 1); }
      } else { const b = smooth(0, B, t), x = clamp((t - ELBOW * .6) / (F.l * .92 - ELBOW * .6)) * 2, r = m * b; s[h + 3] = m - r; if (x < 1) { s[h + 4] = r * (1 - x); s[h + 5] = r * x; } else { s[h + 5] = r * (2 - x); s[a + 1] = r * (x - 1); } }
      const c = s[a - 1], u = s[h + 1]; if (c && u) { const x = Math.min(c, u, 1.2 * c * u / (c + u)); s[a - 1] -= x; s[h + 1] -= x; s[h] = 2 * x; }
    }
    four(s, J, W, o, full);
  }
}
/** The weights of n vertices on all joints: the hips' share goes on to the legs, then bends and turns are spread over the joints in between. pos: places at rest, I, V: joints and weights, four each; full: what the weights of one vertex add up to in the result. Returns new arrays. */
export function split(n, pos, I, V, what, dress, full = 255) {
  const J = Uint8Array.from(I), W = V.slice(), s = new Float32Array(COUNT); for (let i = 0; i < n; i++) {
    const o = i * 4; let hip = 0, sum = 0; for (let k = o; k < o + 4; k++) { sum += V[k]; if (I[k] === 0) hip += V[k]; } if (!(hip > 0) || pos[i * 3 + 1] > 1.05) continue; const h = shares(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], what, dress); if (h[0] <= 0) continue;
    s.fill(0); for (let k = o; k < o + 4; k++) s[I[k]] += V[k] / sum; const w = s[0] * h[0]; s[0] -= w; for (let k = 0; k < 4; k++) { s[FIRST + k] = w * h[1] * h[2 + k]; s[FIRST + 4 + k] = w * (1 - h[1]) * h[2 + k]; }
    four(s, J, W, o, full);
  } spread(n, pos, J, W, full, dress); return { idx: J, wgt: W };
}
