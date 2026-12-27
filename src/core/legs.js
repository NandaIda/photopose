// Legs. The model's own skeleton ends at the hips, so thighs, knees, ankles and toes are added when it is loaded (joints.js); here they get their places in the body and their pose.
// The feet are put on the floor first; the hips then stand as high as the legs reach, and the knees follow.
import { ident, mul, rotAbout, xform, sub, add, scale, dot, cross, norm, len, smooth } from './math.js';
import { FIRST, LEGS, AT, along, settle } from './joints.js';
import { halfKnee } from './between.js';
/** How near to a joint skin has to lie to say where it is. */
const REACH = [.05, .035, .025, .03];
/** Everything a stance is made of; metres and radians. Hips: aside, down, ahead, tilt (their left side up), turn (to their left), bend (forwards). Each foot: out, ahead, lift, turn (toes outwards), heel (up), knee (outwards). */
export const REST = () => ({ aside: 0, down: 0, ahead: 0, tilt: 0, turn: 0, bend: 0, feet: [0, 1].map(() => ({ out: 0, ahead: 0, lift: 0, turn: 0, heel: 0, knee: 0 })) });
const turnOf = (r, v) => xform(r, v, 0), about = (axis, a) => rotAbout(scale(axis, a), [0, 0, 0]), move = (m, from, to) => { const p = turnOf(m, from), o = Float32Array.from(m); o[12] = to[0] - p[0]; o[13] = to[1] - p[1]; o[14] = to[2] - p[2]; return o; };
/** The rotation that takes three directions at right angles to three others. */
const frames = (a, b) => { const o = ident(); for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) o[c * 4 + r] = a.reduce((s, v, k) => s + b[k][r] * v[c], 0); return o; };

export class Legs {
  constructor(H) { this.h = H; this.stance = REST(); this.base = ident(); this.J = [...LEGS, 0, 0].map(ident); /* the last two: half a bend for each knee */ this.floor = 0; this.tip = 0; this.rise = 0; this.version = 0; this.at = AT; this.key = null; }
  /** The skin that says where each joint is, once. */
  _rings() { const { template: T, nHead, nBody } = this.h; return this.rings ||= [1, -1].map(s => AT.map((p, k) => { const L = []; for (let i = nHead; i < nBody; i++) { const x = T[i * 3] * s, y = T[i * 3 + 1], z = T[i * 3 + 2]; if (x < 0 || x > .2 || k === 0 && (x < .03 || this.h.a.skinIdx[i * 4] > 8)) continue; const d = k < 3 ? Math.abs(y - p[1]) : y < .06 ? Math.abs(along(x, z)) : 9; if (d < REACH[k] && (k !== 2 || z < .0)) L.push(i); } return L; })); }
  /** The lowest places of a sole from heel to toe, at rest: [x, y, z, share of the toes]. The shoe if one is worn. */
  _sole(s) {
    const H = this.h, T = H.template, g = H.extras.find(q => q.on !== false && q.def?.kind === 'shoes'), key = g || H; const M = this.soles ||= new Map(), L = M.get(key)?.[s > 0 ? 0 : 1] || (() => {
      if (!M.has(key)) { M.clear(); M.set(key, []); } const b = new Map(), P = g ? g.base : T, off = g ? g.off : 0; for (let i = g ? 0 : H.nHead, n = g ? g.n : H.nBody; i < n; i++) { const x = P[i * 3] * s, y = P[i * 3 + 1], z = P[i * 3 + 2]; if (x < 0 || y > .06) continue; const k = Math.floor(along(x, z) / .01), o = b.get(k); if (o == null || y < P[o * 3 + 1]) b.set(k, i); } return M.get(key)[s > 0 ? 0 : 1] = [...b.values()].map(i => ({ i, off, toes: smooth(-.02, .02, along(P[i * 3] * s, P[i * 3 + 2])), front: along(P[i * 3] * s, P[i * 3 + 2]) > -.03 }));
    })(); return L.map(({ i, off, toes, front }) => { const o = (i + off) * 3; return { p: [H.rest[o], H.rest[o + 1], H.rest[o + 2]], toes, front }; });
  }
  /** Lowest point of a sole when the foot is pitched by a (heel up) and the toes are bent back by b, both about the ball. */
  _low(F, a, b, part) { const A = about(F.axis, a), B = about(F.axis, a - b), [, y] = F.at[3]; let m = 9; for (const { p, toes, front } of F.sole) { if (part != null && part !== front) continue; const v = sub(p, F.at[3]); m = Math.min(m, y + turnOf(A, v)[1] * (1 - toes) + turnOf(B, v)[1] * toes); } return m; }
  /** After every change of shape or shoes: where the joints are now, and how the shoes make the feet stand. */
  measure() {
    const H = this.h, T = H.template, R = H.rest, shoe = H.extras.find(q => q.on !== false && q.def?.kind === 'shoes'), rings = this._rings(); this.feet = [1, -1].map((s, e) => {
      const at = AT.map((p, k) => { const o = [p[0] * s, p[1], p[2]], L = rings[e][k]; for (const i of L) for (let c = 0; c < 3; c++) o[c] += (R[i * 3 + c] - T[i * 3 + c]) / L.length; return o; }), dir = norm([at[3][0] - at[2][0], 0, at[3][2] - at[2][2]]), F = { s, at, dir, axis: [dir[2], 0, -dir[0]] }; F.sole = this._sole(s);
      F.tip = 0; if (shoe?.def.heel) { let a = 0, b = 1.1; for (let k = 0; k < 24; k++) { const m = (a + b) / 2; this._low(F, m, m, false) < this._low(F, m, m, true) ? a = m : b = m; } F.tip = a; } // a high heel: the foot tilts until heel and ball both touch
      F.low = this._low(F, F.tip, F.tip); const ax = sub(at[2], at[0]); F.reach = len(ax); F.l1 = len(sub(at[1], at[0])); F.l2 = len(sub(at[2], at[1])); F.a = norm(ax); const k = sub(at[1], at[0]); F.p = norm(sub(k, scale(F.a, dot(k, F.a)))); F.n = cross(F.a, F.p); return F;
    });
    this.floor = Math.min(...this.feet.map(F => F.low)); this.tip = this.feet[0].tip; for (const [e, F] of this.feet.entries()) F.at.forEach((p, k) => H.joints.set(p, (FIRST + e * 4 + k) * 3)); settle(H.joints); this.key = null; this.first = true;
  }
  /** Where the ankle of a foot is (0 left, 1 right). */
  foot(e) { return xform(this.J[e * 4 + 2], this.feet[e].at[2]); }
  /** Puts the feet where the stance wants them, then hips, then knees. */
  solve() {
    if (!this.feet) return; const S = this.stance, key = JSON.stringify(S); if (key === this.key) return; this.key = key; this.version++;
    const hips = Array.from(this.h.joints.subarray(0, 3)), Rp = mul(about([0, 1, 0], S.turn), mul(about([0, 0, 1], S.tilt), about([1, 0, 0], S.bend))), want = add(hips, [S.aside, 0, S.ahead]); let high = 9;
    const legs = this.feet.map((F, e) => {
      const f = S.feet[e], air = smooth(.01, .06, f.lift), pitch = F.tip + f.heel, toes = F.tip + Math.max(0, f.heel) * (1 - air), up = F.low + f.lift - this._low(F, pitch, toes), ball = add(F.at[3], [F.s * f.out, up, f.ahead]), yaw = about([0, 1, 0], F.s * f.turn);
      const foot = move(mul(yaw, about(F.axis, pitch)), F.at[3], ball), toe = move(mul(yaw, about(F.axis, pitch - toes)), F.at[3], ball), ankle = xform(foot, F.at[2]), hip = add(want, turnOf(Rp, sub(F.at[0], hips))), away = Math.hypot(hip[0] - ankle[0], hip[2] - ankle[2]); high = Math.min(high, ankle[1] + Math.sqrt(Math.max(0, F.reach ** 2 - away ** 2)) - hip[1]); return { F, f, foot, toe, ankle, hip };
    });
    this.rise = high - S.down; want[1] += this.rise; this.base.set(move(Rp, hips, want));
    legs.forEach(({ F, f, foot, toe, ankle, hip }, e) => {
      hip[1] += this.rise; let to = sub(ankle, hip), d = len(to); const a = scale(to, 1 / d), far = Math.min(d, F.reach); if (d > F.reach + 1e-6) { const back = scale(a, F.reach - d); for (const m of [foot, toe]) for (let c = 0; c < 3; c++) m[12 + c] += back[c]; } d = Math.max(far, .3 * F.reach); // out of reach: the foot comes along
      const bent = smooth(0, .08, 1 - d / F.reach), ahead = norm(sub(F.dir, scale(F.a, dot(F.dir, F.a)))), p0 = norm(add(scale(F.p, 1 - bent), scale(ahead, bent))), n0 = cross(F.a, p0); /* at rest a heavy leg bows sideways; once it bends, the knee goes where the foot points */
      const a0 = turnOf(Rp, F.a), v = cross(a0, a), c = dot(a0, a), q = len(v) > 1e-7 ? rotAbout(scale(norm(v), Math.atan2(len(v), c)), [0, 0, 0]) : ident(), p = turnOf(about(a, -F.s * (f.knee + .5 * (f.turn - F.s * S.turn))), turnOf(q, turnOf(Rp, p0))), n = cross(a, p);
      const x = (F.l1 ** 2 - F.l2 ** 2 + d * d) / (2 * d), y = Math.sqrt(Math.max(0, F.l1 ** 2 - x * x)), knee = add(hip, add(scale(a, x), scale(p, y))), end = add(hip, scale(a, d)), bone = (A0, B0, A, B) => { const u0 = norm(sub(B0, A0)), u = norm(sub(B, A)); return move(frames([u0, norm(cross(n0, u0)), cross(u0, norm(cross(n0, u0)))], [u, norm(cross(n, u)), cross(u, norm(cross(n, u)))]), A0, A); };
      this.J[e * 4].set(bone(F.at[0], F.at[1], hip, knee)); this.J[e * 4 + 1].set(bone(F.at[1], F.at[2], knee, end)); this.J[e * 4 + 2].set(foot); this.J[e * 4 + 3].set(toe); halfKnee(this.J[8 + e], this.J[e * 4], this.J[e * 4 + 1], F.at[1]);
    });
  }
}
