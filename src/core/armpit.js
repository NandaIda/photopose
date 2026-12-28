// The hollow under a raised arm. Skin that only follows the bones is drawn from the ribs to the arm like a sheet. Here it sinks in between the two folds, that of the chest in front and that of the back behind,
// the more the higher the arm goes. Skin only: it moves inwards, so no clothes are in its way. The places on the graphics card (`human.cur`) are changed, `rest` is not; posed() adds `by`.
import { sub, add as plus, scale, dot, norm, len, clamp, smooth, xform } from './math.js';
const FROM = .8, TO = 2.3, DEEP = .35, WIDE = 1.1, LONG = 1.7; // angles between which it grows (radians, arm against chest); depth, half the width from fold to fold and half the length from ribs to arm, all in radii of the arm
export class Armpit {
  constructor(H) { this.h = H; this.by = new Map(); this.sides = null; this.key = ''; }
  /** Which skin, worked out once on the template: along the skin from the deepest place, as arm and ribs lie side by side at rest. */
  _find() {
    const H = this.h, T = H.template, J = H.templateJoints, I = H.a.idx_skinBody, r = H.a.rGeo, near = new Map(), at = v => [T[v * 3], T[v * 3 + 1], T[v * 3 + 2]], joint = j => [J[j * 3], J[j * 3 + 1], J[j * 3 + 2]], link = (a, b) => { let l = near.get(a); if (!l) near.set(a, l = new Set()); l.add(b); };
    for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const a = r[I[i + k]], b = r[I[i + (k + 1) % 3]]; if (a !== b && T[a * 3 + 1] > 1.05) { link(a, b); link(b, a); } }
    return this.sides = [0, 1].map(e => {
      const j = 9 + e * 4, q = e ? -1 : 1, S = joint(j), u = norm(sub(joint(j + 1), S)), arm = v => { let w = 0, t = 0; for (let k = v * 4; k < v * 4 + 4; k++) { t += H.a.skinWgt[k]; if (H.a.skinIdx[k] === j) w += H.a.skinWgt[k]; } return w / (t || 1); }, R = []; for (const v of near.keys()) { const d = sub(at(v), S), t = dot(d, u); if (t > .085 && t < .115 && arm(v) > .6) R.push(len(sub(d, scale(u, t)))); } R.sort((a, b) => a - b); const rad = R[R.length >> 1] || .046;
      const want = plus(S, [-q * .55 * rad, -1.25 * rad, 0]); let c = -1, best = 9; for (const v of near.keys()) { const w = arm(v), d = len(sub(at(v), want)); if (w > .2 && w < .8 && Math.abs(T[v * 3 + 2] - S[2]) < .5 * rad && d < best) { best = d; c = v; } } if (c < 0) return null;
      const far = new Map([[c, 0]]), open = new Set([c]), end = rad * 2.2; while (open.size) { let v = -1, d = 9; for (const o of open) if (far.get(o) < d) { d = far.get(o); v = o; } open.delete(v); for (const n of near.get(v)) { const l = d + len(sub(at(n), at(v))); if (l < end && l < (far.get(n) ?? 9)) { far.set(n, l); open.add(n); } } }
      const list = []; for (const [v, g] of far) { const z = T[v * 3 + 2] - T[c * 3 + 2], w = 1 - smooth(0, 1, Math.hypot(z / (WIDE * rad), Math.sqrt(Math.max(0, g * g - z * z)) / (LONG * rad))); if (w > .003) list.push([v, w]); } return { j, q, rad, c, list };
    });
  }
  /** How far each hollow has come, 0..1. */
  _up() {
    const H = this.h, L = this.sides || this._find(), C = H.J[3]; return L.map(s => { if (!s) return 0; const p = j => Array.from(H.joints.subarray(j * 3, j * 3 + 3)), u = norm(sub(xform(H.J[s.j], p(s.j + 1)), xform(H.J[s.j], p(s.j)))), a = Math.acos(clamp(-(u[0] * C[4] + u[1] * C[5] + u[2] * C[6]), -1, 1)); return smooth(FROM, TO, a); });
  }
  /** What each vertex has to move at rest for that, as the skeleton stands now. */
  hollow(up = this._up()) { const by = new Map(), C = this.h.J[3]; this.sides.forEach((s, e) => { if (s && up[e] > .005) { const size = s.rad * DEEP * up[e], to = norm([-s.q * (.85 * C[0]) + .5 * C[4], -s.q * (.85 * C[1]) + .5 * C[5], -s.q * (.85 * C[2]) + .5 * C[6]]); for (const [v, w] of s.list) by.set(v, this._rest(v, scale(to, size * w))); } }); return by; }
  /** After the skeleton has been set. */
  update() {
    const H = this.h, up = this._up(), key = up.map(x => x.toFixed(2)).join() + H.shapeVersion; if (key === this.key) return; this.key = key;
    const old = this.by; this.by = this.hollow(up); let lo = 1e9, hi = -1;
    const R = H.rest, set = (v, d) => { for (let c = 0; c < 3; c++) H.cur[v * 4 + c] = R[v * 3 + c] + (d ? d[c] : 0); if (v < lo) lo = v; if (v > hi) hi = v; }; for (const v of old.keys()) if (!this.by.has(v)) set(v); for (const [v, d] of this.by) set(v, d); if (hi >= 0) H.uploadRest(lo, hi - lo + 1);
  }
  /** What a vertex has to move at rest for its bones to take it by d. */
  _rest(v, d) {
    const H = this.h, M = new Float64Array(9); let t = 0; for (let k = v * 4; k < v * 4 + 4; k++) { const w = H.boneWgt[k], m = H.J[H.boneIdx[k]]; if (!w) continue; t += w; for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) M[c * 3 + r] += w * m[c * 4 + r]; } for (let i = 0; i < 9; i++) M[i] /= t;
    /* least squares, damped: where bones pull apart the blend is nearly flat */ const A = [0, 1, 2].map(i => [0, 1, 2].map(k => M[i * 3] * M[k * 3] + M[i * 3 + 1] * M[k * 3 + 1] + M[i * 3 + 2] * M[k * 3 + 2] + (i === k ? .02 : 0))), b = [0, 1, 2].map(i => M[i * 3] * d[0] + M[i * 3 + 1] * d[1] + M[i * 3 + 2] * d[2]), det = (a, b, c) => a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]), D = det(...A);
    const x = [0, 1, 2].map(i => det(...A.map((row, r) => row.map((y, c) => c === i ? b[r] : y))) / D), l = len(x), most = .035; return l > most ? scale(x, most / l) : x;
  }
}
