// How tops and trousers lie. The skeleton alone takes them into folds of the body, through what is worn under them and into sails under a raised arm. So whenever somebody stands still they are worked out as cloth for just that
// pose (cloth/settle.js, in a worker), whatever brought it about: the settings, a gesture, a hand that found its place. What comes back is kept as a movement at rest, taken back through each vertex's own bones, and written to
// human.rest: drawing, shadows, touching, checks, photos and export all see the same clothes and need to know nothing of it. As the body leaves that pose, the movement fades with the way it has gone. Dresses: core/skirt.js.
import { startWorker } from '../photo/worker.js';
import { isArm } from './joints.js';
import { smooth, sub, dot, cross } from './math.js';
const TURNS = [1, 2, 3, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 20, 21, 22]; // the joints whose turn against the hips counts: not the head and the toes
const SAME = .05, FAR = [.09, .32], QUIET = .3, SLOW = .12, KEEP = 5, AHEAD = 2.5; // radians: as good as the same pose; from where to where it fades; seconds of stillness before it is worked out, and what counts as still, in radians a second; poses that are remembered; how much sooner cloth gives way than a hand comes down, and how much later it swings back

/** Triangles of the outer layer of a garment: those that look away from the skin it was fitted to. */
export function outer(H, g) {
  const T = H.template, L = [], out = i => [0, 1, 2].map(k => { let u = 0; for (let c = 0; c < 4; c++) u += g.bindWgt[i * 4 + c] * T[g.bindIdx[i * 4 + c] * 3 + k]; return g.base[i * 3 + k] - u; }), at = i => [g.base[i * 3], g.base[i * 3 + 1], g.base[i * 3 + 2]];
  for (let i = 0; i < g.idx.length; i += 3) { const t = [0, 1, 2].map(c => g.rGeo[g.idx[i + c]]); if (t[0] === t[1] || t[1] === t[2] || t[0] === t[2]) continue; const n = cross(sub(at(t[1]), at(t[0])), sub(at(t[2]), at(t[0]))); if (t.reduce((s, v) => s + dot(n, out(v)), 0) > 0) L.push(t); } return L;
}

export class Lay {
  constructor(H) { this.h = H; this.known = []; this.want = null; this.k = 0; this.quiet = 0; this.shown = new Map(); this.flat = new Map(); /* what hands press */ this.busy = null; }
  /** The clothes it works on, from the skin outwards. */
  get worn() { const L = this.h.extras.filter(g => g.on !== false && g.still && !g.def.dress); return L.sort((a, b) => (a.def.kind === 'top') - (b.def.kind === 'top')); }
  _same() { return `${this.h.shapeVersion}/${this.h.extras.map(q => q.id + (q.on !== false) + q.off).join()}`; }
  /** How each joint is turned against the hips. */
  _turns() { const J = this.h.J, o = new Float32Array(TURNS.length * 9), a = J[0]; TURNS.forEach((j, n) => { const b = J[j]; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[n * 9 + r * 3 + c] = a[r * 4] * b[c * 4] + a[r * 4 + 1] * b[c * 4 + 1] + a[r * 4 + 2] * b[c * 4 + 2]; }); return o; }
  /** The greatest angle between two of those. */
  _apart(a, b) { let far = 0; for (let n = 0; n < TURNS.length; n++) { let t = 0; for (let k = n * 9; k < n * 9 + 9; k++) t += a[k] * b[k]; const w = Math.acos(Math.max(-1, Math.min(1, (t - 1) / 2))) * (TURNS[n] === 11 || TURNS[n] === 15 ? .4 : 1); if (w > far) far = w; } return far; }
  /** Called once the skeleton stands. dt: seconds since the last picture. */
  update(dt) {
    const H = this.h, L = this.worn, key = this._same(); if (key !== this.key) { this.key = key; this.known = []; this.want = null; this.shown.clear(); this.how = null; this.last = null; this.k = 0; } if (!L.length) return;
    const now = this._turns(), v = this.last && dt > 1e-4 ? this._apart(now, this.last) / dt : 9; if (dt > 1e-4) { this.last = now; this.quiet = v < SLOW ? this.quiet + dt : 0; }
    let best = null, near = 9; this._press(); if (this.build) this._built(4); for (const q of this.known) { const d = this._apart(now, q.turns); if (d < near) { near = d; best = q; } } if (best && best !== this.want && near < FAR[1]) this.want = best;
    this.near = near; const k = this.want === best && best ? 1 - smooth(...FAR, near) : 0; if (near > SAME && this.quiet > QUIET && !this.busy && !this.off && this._landed()) this._ask(now); this._show(L, k, this.now ? 1 : 1 - Math.exp(-dt * 9)); this.now = false;
  }
  /** What hands press flat, for each garment; where two press the same cloth, what the one does that moves it further: they lie on cloth that has given way to them (acting/contact.js). A little ahead of the hand that comes down. */
  _press() {
    const C = this.h.hold?.contact, L = C ? Object.values(C.slots).filter(K => K.k > .01).map(K => [K, Math.min(1, K.k * AHEAD)]) : [], how = L.map(([K, k]) => K.press?.id + '/' + k.toFixed(2)).join() + this.key; if (how === this.how) return; this.how = how; this.gliding = true; this.flat = this._flat(L);
  }
  /** That for these places, [slot, how far it has come]. */
  _flat(L) {
    const F = new Map(); for (const [K, k] of L) if (K.press?.worn === this.key) for (const { g, d } of K.press.on) { let o = F.get(g); if (!o) F.set(g, o = new Float32Array(g.n * 3)); for (let i = 0; i < d.length; i += 3) { const x = d[i] * k, y = d[i + 1] * k, z = d[i + 2] * k; if (x * x + y * y + z * z > o[i] * o[i] + o[i + 1] * o[i + 1] + o[i + 2] * o[i + 2]) { o[i] = x; o[i + 1] = y; o[i + 2] = z; } } } return F;
  }
  /** The turn of a vertex, blended from its bones J: nine numbers in B. */
  turn(g, i, J, B) { let t = 0; for (let c = i * 4; c < i * 4 + 4; c++) t += g.boneWgt[c]; for (let c = i * 4; c < i * 4 + 4; c++) { const w = g.boneWgt[c] / t, m = J[g.boneIdx[c]]; if (w) for (let k = 0; k < 3; k++) for (let r = 0; r < 3; r++) B[i * 9 + k * 3 + r] += w * m[k * 4 + r]; } }
  /** No hand is still on its way to where it will lie. */
  _landed() { const C = this.h.hold?.contact; return !C || !C.going.some(x => x); }
  /** Moves what is shown towards k times the movement that belongs to this pose. */
  _show(L, k, rate) {
    const want = this.want; if (this.done === want && Math.abs(k - this.k) < .003 && !this.gliding) return; this.k = k; let far = 0; for (const g of L) {
      const to = want?.moves.get(g), low = this.flat.get(g); let S = this.shown.get(g); if (!S) { if (!to && !low) continue; this.shown.set(g, S = new Float32Array(g.n * 3)); } for (let i = 0; i < S.length; i++) { const d = (to ? to[i] * k : 0) + (low ? low[i] : 0) - S[i], f = Math.abs(d * (1 - rate)); S[i] += f < 5e-5 ? d : d * rate; if (f > far) far = f; } this._write(g, S);
    } this.gliding = far >= 5e-5; this.done = want; this.version = (this.version | 0) + 1;
  }
  _write(g, S) { const H = this.h, R = H.rest, Q = g.still; for (let i = 0, o = g.off * 3, c = g.off * 4; i < g.n * 3; i += 3, o += 3, c += 4) { H.cur[c] = R[o] = Q[i] + S[i]; H.cur[c + 1] = R[o + 1] = Q[i + 1] + S[i + 1]; H.cur[c + 2] = R[o + 2] = Q[i + 2] + S[i + 2]; } H.uploadRest(g.off, g.n); }
  /** Runs f with the clothes as they were made: a hand looks for its place in the pose that is to come, where the cloth of this one means nothing. */
  bare(f) { const L = [...this.shown.keys()].filter(g => g.on !== false && this.h.extras.includes(g)), R = this.h.rest, was = L.map(g => R.slice(g.off * 3, (g.off + g.n) * 3)); for (const g of L) R.set(g.still, g.off * 3); try { return f(); } finally { L.forEach((g, i) => R.set(was[i], g.off * 3)); } }
  /** The clothes lie as worked out for the pose of now. */
  get holds() { return !!this.want && this.k > .9; }
  /** Not as it will stay. */
  get moving() { return !!this.busy || !!this.gliding; }
  /** Resolves when the clothes have been worked out for the pose of this moment. The next picture then shows them at once. */
  async ready() { if (!this.worn.length || this.off) return; while (this.busy) { if (this.build) this._built(1e9); await this.busy; } const now = this._turns(); if (!this.known.some(q => this._apart(now, q.turns) <= SAME)) await this._ask(now); this.now = true; this.h.cloth?.rest(); }
  /** Room for a pose that is still to come. */
  get free() { return !this.busy && !this.off && this.key === this._same() && this.worn.length > 0; }
  /** Works the clothes out for the pose in which the skeleton stands at this moment only, so that they are there when the body is, or soon after. L: the places hands will lie on, as for _flat; palms: as _palms(); home: one that is never forgotten. The numbers are put together in the pictures that follow, from a copy. */
  ahead(L, palms, home) {
    const H = this.h, turns = this._turns(), same = this.known.find(q => this._apart(turns, q.turns) <= SAME); if (same) { same.home ||= home; return; } const S = Object.create(H, { J: { value: H.J.map(m => m.slice()) }, sway: { value: H.sway.slice() }, armpit: { value: { by: H.armpit.hollow() } }, floor: { value: H.legs.floor } });
    const run = this._job(this.worn, S, this._flat(L), palms), key = this.key; this.busy = new Promise(done => { this.build = { run, key, go: job => this._give(job, turns, key, done, true, home), drop: () => { this.build = this.busy = null; done(); } }; });
  }
  /** Goes on with that for some milliseconds. */
  _built(ms) { const t = performance.now(), b = this.build; if (b.key !== this._same()) return b.drop(); for (let r; ;) { r = b.run.next(); if (r.done) { this.build = null; return b.go(r.value); } if (performance.now() - t > ms) return; } }
  _ask(turns) { const run = this._job(this.worn, this.h, this.flat, this._palms(), this.h.legs.floor); let r; do r = run.next(); while (!r.done); return this.busy = new Promise(done => this._give(r.value, turns, this.key, done)); }
  _give(job, turns, key, done, ahead, home) {
    const L = job.worn; delete job.worn; this._send(job, out => { this.busy = null; if (out && key === this.key && key === this._same()) { const moves = new Map(); L.forEach((g, i) => moves.set(g, this._back(g, out[i], job.bones[i]))); this.known.unshift({ turns, moves, home }); if (this.known.length > KEEP) this.known.splice(this.known.findLastIndex(q => !q.home), 1); if (!ahead || this._apart(this._turns(), turns) < FAR[0]) { this.want = this.known[0]; this.h.cloth?.settle(); } } else if (!out) this.off = true; done(); });
  }
  _send({ bones, ...job }, done) {
    const here = async () => { const { settleAll } = await import('../cloth/settle.js'); let out = null; try { out = settleAll(job); } catch (e) { console.warn('clothes at rest: ' + e.message); } done(out); }; // workers blocked: on the page, which stands still for a moment
    if (this.local) return void here(); if (!this.worker) try { const w = this.worker = startWorker(new URL('../cloth/drape.worker.js', import.meta.url).href); w.onmessage = ({ data }) => { const f = this.then; this.then = null; if (data.error) console.warn('clothes at rest: ' + data.error); f?.done(data.out); }; w.onerror = e => { e.preventDefault?.(); const f = this.then; this.then = this.worker = null; this.local = true; w.terminate(); f?.here(); }; } catch { this.local = true; return void here(); }
    this.then = { done, here }; this.worker.postMessage({ id: 0, job });
  }
  /** What moved in the pose, taken back to rest: through the blended turn of each vertex (nine numbers in B). */
  _back(g, D, B) { const o = new Float32Array(g.n * 3); for (let i = 0; i < g.n; i++) { const q = i * 3, u = D[q], v = D[q + 1], t = D[q + 2]; if (!u && !v && !t) continue; const p = i * 9, a = B[p], e = B[p + 1], f = B[p + 2], b = B[p + 3], h = B[p + 4], k = B[p + 5], c = B[p + 6], l = B[p + 7], m = B[p + 8], d = a * (h * m - l * k) - b * (e * m - l * f) + c * (e * k - h * f), z = Math.abs(d) < .05 ? .05 : d; o[q] = (u * (h * m - l * k) - b * (v * m - l * t) + c * (v * k - h * t)) / z; o[q + 1] = (a * (v * m - l * t) - u * (e * m - l * f) + c * (e * t - v * f)) / z; o[q + 2] = (a * (h * t - v * k) - b * (e * t - v * f) + u * (e * k - h * f)) / z; } return o; }
  /** What the worker needs, in steps. H: the person, or a copy that stands elsewhere; flat, palms: what hands press there and where they lie. */
  *_job(L, H, flat, palms, floor = H.floor) {
    const M = this._body(), shoes = H.extras.find(q => q.on !== false && q.def?.kind === 'shoes'), n = shoes ? shoes.off + shoes.n : H.nBody, now = new Float32Array(n * 3), p = [0, 0, 0], body = M.map(([T, s]) => [T, s]); let c = 0; for (const v of this.used) { now.set(H.posed(v, p), v * 3); if (!(++c % 500)) yield; } if (shoes) { const F = [[], []]; for (const t of shoes.shell ||= outer(H, shoes)) F[shoes.base[t[0] * 3] > 0 ? 0 : 1].push(...t.map(v => v + shoes.off)); F.forEach((T, e) => { body.push([T, new Array(T.length / 3).fill(8 + e)]); for (const v of T) now.set(H.posed(v, p), v * 3); }); }
    const bones = [], layers = []; for (const g of L) { yield; const S = this._sheet(g), low = flat.get(g), Q = low ? g.still.map((x, i) => x + low[i]) : g.still, Y = new Float32Array(g.n * 3), B = new Float32Array(g.n * 9), stay = palms.length ? new Float32Array(g.n) : null; let top = -9; for (let i = 0; i < g.n; i++) { if (!(i % 500)) yield; H.posed(g.off + i, p, Q, i); Y.set(p, i * 3); top = Math.max(top, g.still[i * 3 + 1]); let t = 0, a = 0; for (let c = i * 4; c < i * 4 + 4; c++) { t += g.boneWgt[c]; if (isArm(g.boneIdx[c])) a += g.boneWgt[c]; } a /= t; this.turn(g, i, H.J, B); if (stay && low) stay[i] = smooth(.002, .008, Math.hypot(low[i * 3], low[i * 3 + 1], low[i * 3 + 2])); if (stay) for (const [c, k] of palms) stay[i] = Math.max(stay[i], k * (1 - Math.min(1, a * 2)) * (1 - smooth(.12, .20, Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2])))); } bones.push(B); layers.push({ id: g.id, Q: g.still, Y, tri: S.tri, loose: S.loose, apart: S.apart, low: .55, collar: g.def.kind === 'top' ? 1.36 + H.lift : 0, top, stay }); }
    return { body, rest: H.rest.slice(0, n * 3), now, layers, floor, same: this.key, bones, worn: L };
  }
  /** The middle of each hand that lies on something, and how much it does: the cloth stays there as it was when the hand was laid on it. */
  _palms() { const P = this.h.hold, o = []; for (const e of [0, 1]) { const k = P?.held[e] || 0; if (k > .01) o.push([P.palm(e), k]); } return o; }
  /** The sheet a garment is cut from. Collar, buttons, pocket and cords are pieces of their own and go along with it. */
  _sheet(g) {
    if (g.sheet) return g.sheet; const up = Int32Array.from({ length: g.n }, (_, i) => i), find = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }; for (let i = 0; i < g.idx.length; i += 3) for (const c of [1, 2]) up[find(g.rGeo[g.idx[i]])] = find(g.rGeo[g.idx[i + c]]); const size = new Map(); for (let i = 0; i < g.n; i++) { const r = find(i); size.set(r, (size.get(r) || 0) + 1); } const main = [...size].sort((a, b) => b[1] - a[1])[0][0], tri = Uint32Array.from(outer(this.h, g).filter(t => find(t[0]) === main).flat()), on = new Set(tri); return g.sheet = { tri, loose: on.size < g.n, apart: Uint8Array.from({ length: g.n }, (_, i) => find(i) !== main) };
  }
  /** Skin of trunk, legs and arms without the hands, each a part of its own. A sign is negative where a part is cut open. */
  _body() {
    if (this.parts) return this.parts; const H = this.h, a = H.a, T = H.template, P = Array.from({ length: 5 }, () => [[], []]), share = (v, ok) => { let w = 0, t = 0; for (let c = v * 4; c < v * 4 + 4; c++) { t += a.skinWgt[c]; if (ok(a.skinIdx[c])) w += a.skinWgt[c]; } return w / t; }, arm = v => share(v, j => j > 8 && j < 12 || j > 12), add = (k, t, s) => { P[k][0].push(...t); P[k][1].push(s); }, used = new Set();
    for (let i = 0, I = a.idx_skinBody; i < I.length; i += 3) { const t = [0, 1, 2].map(k => a.rGeo[I[i + k]]); if (t[0] === t[1] || t[1] === t[2] || t[0] === t[2] || t.some(v => share(v, j => j === 11 || j === 15) > .5)) continue; for (const v of t) used.add(v); const k = Math.max(...t.map(arm)), x = T[t[0] * 3], y = T[t[0] * 3 + 1]; if (k < .9 && y > .72) add(0, t, k > .67 || y < .76 ? -5 : 5); if (k > .15) add(x > 0 ? 3 : 4, t, k < .35 ? -6 : 6); if (y < .86) add(x > 0 ? 1 : 2, t, y > .82 ? -1 : 1); }
    this.used = [...used]; return this.parts = P.map(([t, s]) => [Uint32Array.from(t), s]);
  }
}
