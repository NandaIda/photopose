// Skirts. By weights alone the left half of a skirt goes with the left leg and the right half with the right one: when the legs cross, the halves change places and a leg comes through the cloth.
// So below the hips a dress is laid round both legs together. Everything is done with outlines: one for every height, given by how far it reaches in each direction (its support; the mean of that times a
// whole turn is the way round it). The outline of the dress as it was made is moved along with the legs, shrunk until it and the legs in their pose have
// one common outline as long as the cloth is, and that is where the cloth goes. A vertex keeps its share
// of the way round and its small distance from the outline (folds, the thickness of a hem).
// That is quick and looks right while somebody moves. For the pose they come to rest in, the skirt is worked out as cloth (cloth/drape.js, in a worker), beginning with what the outlines give; it glides there once
// the legs stand still. Both are places in the pose. What is shown is taken back through each vertex's own bones and written to human.rest, so that drawing, touching, checking and export all see the same skirt and need to know nothing of it.
import { isLeg } from './joints.js';
import { startWorker } from '../photo/worker.js';
import { smooth, clamp, sub, dot, cross, scale, xform, rotAbout } from './math.js';
const STEP = .015, SLOPE = .35, STEEP = 1.3, PAD = .006, ROWS = 84, RAYS = 96, TAU = Math.PI * 2, C = Float64Array.from({ length: RAYS }, (_, k) => Math.cos(k / RAYS * TAU)), S = Float64Array.from({ length: RAYS }, (_, k) => Math.sin(k / RAYS * TAU)), SD = Math.sin(TAU / RAYS), wrap = k => (k + RAYS * 2) % RAYS;
const middle = (A, o = 0) => [(A[o] - A[o + RAYS / 2]) / 2, (A[o + RAYS / 4] - A[o + RAYS * 3 / 4]) / 2];
/** One row lower: towards the middle, which keeps an outline convex (taking something off all round does not). */
const shrink = (h, k, by = SLOPE) => { const x = (h[0] - h[RAYS / 2]) / 2, z = (h[RAYS / 4] - h[RAYS * 3 / 4]) / 2, c = x * C[k] + z * S[k]; return c + (h[k] - c) * (1 - STEP * by / .15); };
/** How far points [x, y, z] reach at each height in each direction. hang: below something that sticks out, cloth comes in again no faster than SLOPE. Rows without points take the nearest one's. */
function reach(P, hang) {
  const own = Array.from({ length: ROWS }, () => null), rows = []; for (let i = 0; i < P.length; i += 3) { const r = Math.floor(P[i + 1] / STEP); if (!(r >= 0 && r < ROWS)) continue; const h = own[r] ||= new Float64Array(RAYS).fill(-9), x = P[i], z = P[i + 2]; for (let k = 0; k < RAYS; k++) { const d = x * C[k] + z * S[k]; if (d > h[k]) h[k] = d; } }
  let last = null; for (let r = ROWS - 1; r >= 0; r--) { const near = [own[r - 1], own[r], own[r + 1]].filter(Boolean); if (near.length || last && !hang) { if (near.length) { const h = new Float64Array(RAYS).fill(-9); for (const q of near) for (let k = 0; k < RAYS; k++) if (q[k] > h[k]) h[k] = q[k]; if (hang && last) for (let k = 0; k < RAYS; k++) h[k] = Math.max(h[k], shrink(last, k)); last = h; } } else if (last) { const q = last; last = q.map((_, k) => shrink(q, k)); } rows[r] = last; }
  if (!last) return null; for (let r = 1; r < ROWS; r++) { const h = rows[r], q = rows[r - 1]; rows[r] = !h ? q : hang ? h.map((x, k) => Math.max(x, shrink(q, k, STEEP))) : h; } // above it, too, cloth goes out to it in a slope and not in a step
  let A = new Float64Array(ROWS * RAYS); rows.forEach((h, r) => A.set(h, r * RAYS)); for (let t = 0; t < 3; t++) { const B = A.slice(); for (let r = 1; r < ROWS - 1; r++) for (let k = 0, o = r * RAYS; k < RAYS; k++, o++) B[o] = (A[o - RAYS] + 2 * A[o] + A[o + RAYS]) / 4; A = B; } for (let r = 0; r < ROWS; r++) for (const h of [own[r - 1], own[r], own[r + 1]]) if (h) for (let k = 0, o = r * RAYS; k < RAYS; k++, o++) if (h[k] - .003 > A[o]) A[o] = h[k] - .003; /* evening out must not cut off what sticks out */ return A;
}
const between = (A, y, o) => { const f = clamp(y / STEP - .5, 0, ROWS - 1.001), r = f | 0; return A[(r * RAYS + o)] * (1 - f + r) + A[((r + 1) * RAYS + o)] * (f - r); };
/** The outlines themselves: per row RAYS places at equal distances along it, counted from the front of its middle (turned by `turn`) on. */
function trace(H, turn) {
  const A = new Float64Array(ROWS * RAYS * 2), qx = new Float64Array(RAYS), qz = new Float64Array(RAYS), px = new Float64Array(RAYS + 2), pz = new Float64Array(RAYS + 2), way = new Float64Array(RAYS + 2), fx = Math.sin(turn), fz = Math.cos(turn), cd = Math.cos(TAU / RAYS), sd = Math.sin(TAU / RAYS);
  for (let r = 0; r < ROWS; r++) {
    const o = r * RAYS, [mx, mz] = middle(H, o); for (let k = 0; k < RAYS; k++) { const h = H[o + k], d = (H[o + wrap(k + 1)] - h * cd) / sd; qx[k] = h * C[k] - d * S[k]; qz[k] = h * S[k] + d * C[k]; } // corners between neighbouring directions
    let at = 0, t = 0, most = 0; const side = k => (qx[k] - mx) * fz - (qz[k] - mz) * fx; for (let k = 0; k < RAYS; k++) { const n = wrap(k + 1), a = side(k), b = side(n); if (a > 0 === b > 0) continue; const f = a / (a - b), ahead = (qx[k] + f * (qx[n] - qx[k]) - mx) * fx + (qz[k] + f * (qz[n] - qz[k]) - mz) * fz; if (ahead > most) { most = ahead; at = k; t = f; } } // where a line straight ahead leaves it
    px[0] = qx[at] + t * (qx[wrap(at + 1)] - qx[at]); pz[0] = qz[at] + t * (qz[wrap(at + 1)] - qz[at]); for (let k = 1; k <= RAYS; k++) { px[k] = qx[wrap(at + k)]; pz[k] = qz[wrap(at + k)]; } px[RAYS + 1] = px[0]; pz[RAYS + 1] = pz[0]; for (let k = 1; k < RAYS + 2; k++) way[k] = way[k - 1] + Math.hypot(px[k] - px[k - 1], pz[k] - pz[k - 1]);
    for (let k = 0, j = 0; k < RAYS; k++) { const w = k / RAYS * way[RAYS + 1]; while (j < RAYS && way[j + 1] < w) j++; const f = (w - way[j]) / (way[j + 1] - way[j] || 1), q = (o + k) * 2; A[q] = px[j] + f * (px[j + 1] - px[j]); A[q + 1] = pz[j] + f * (pz[j + 1] - pz[j]); }
  } return A;
}
const place = (A, y, k, c) => { const f = clamp(y / STEP - .5, 0, ROWS - 1.001), r = f | 0; return A[(r * RAYS + k) * 2 + c] * (1 - f + r) + A[((r + 1) * RAYS + k) * 2 + c] * (f - r); };
/** Place and outward direction [x, z, nx, nz] at a height and a share of the way round. */
function frame(A, y, u) { const f = u * RAYS, k = Math.floor(f), t = f - k, g = (q, c) => place(A, y, wrap(k + q), c), way = c => (1 - t) * (g(1, c) - g(-1, c)) + t * (g(2, c) - g(0, c)), x = way(0), z = way(1), l = Math.hypot(x, z) || 1; return [g(0, 0) * (1 - t) + g(1, 0) * t, g(0, 1) * (1 - t) + g(1, 1) * t, z / l, -x / l]; }
/** The share of the way round that is nearest to a point. */
function share(A, y, x, z) { let best = 9, u = 0; for (let k = 0; k < RAYS; k++) { const ax = place(A, y, k, 0), az = place(A, y, k, 1), bx = place(A, y, wrap(k + 1), 0) - ax, bz = place(A, y, wrap(k + 1), 1) - az, t = clamp(((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1)), d = Math.hypot(ax + t * bx - x, az + t * bz - z); if (d < best) { best = d; u = (k + t) / RAYS; } } return u % 1; }

/** How far a point stands outside an outline (negative: inside), and the direction in which that is. */
function outside(A, x, y, z, from) { const f = clamp(y / STEP - .5, 0, ROWS - 1.001), r = f | 0, t = f - r, o = r * RAYS; let best = -9; for (let k = 0; k < RAYS; k++) { const d = x * C[k] + z * S[k] - A[o + k] * (1 - t) - A[o + RAYS + k] * t; if (d > best) { best = d; from.k = k; } } return best; }

export class Skirt {
  constructor(H) { this.h = H; this.key = this.goal = this.off = this.job = null; this.laid = new Map(); this.sewn = new Map(); /* per pose: places by the outlines, and how far the cloth moves them (null: not at all) */ }
  /** Vertices of the legs and feet. */
  _legs() { const H = this.h; if (this.legs) return this.legs; const L = []; for (let i = H.nHead; i < H.nBody; i++) { let w = 0, t = 0; for (let c = i * 4; c < i * 4 + 4; c++) { t += H.boneWgt[c]; if (isLeg(H.boneIdx[c])) w += H.boneWgt[c]; } if (w > .6 * t) L.push(i); } return this.legs = L; }
  /** Lays the dress for the present stance; called when the legs have been solved. dt: seconds since the last picture, 0 on a trial; ahead: the skeleton stands for a moment where it will come to rest (acting/pose.js), and the skirt is at once as it will be there. True if something moved. */
  fit(dt = 0, ahead) {
    const H = this.h, g = this.dress; if (!g) { this.key = this.goal = this.off = this.mark = this.next = null; this.own = this.due = false; return false; } const key = this._key(g), L = this._laid(g, key);
    const to = this.sewn.get(key) || null; if (!ahead && this.off !== to && (dt || this.now) && !(this.wait && this.at === H.legs.key)) this._glide(to, g.n * 3, this.now ? 1 : 1 - Math.exp(-dt * 9)); /* while only the body or the shoes change, the cloth stays as it is until the new one is ready */ if (to && this.off === to) this.at = H.legs.key;
    const off = ahead ? to : this.off, state = key + (!off ? '' : off === to ? '+' : '+' + this.turn); if (state === this.key) return false; this.key = state; this._write(g, L, off); return true;
  }
  /** From what is shown now to the cloth of this pose, or back to the outlines when the legs move again. */
  _glide(to, n, k) { const O = this.own && this.off ? this.off : this.off ? this.off.slice() : new Float32Array(n); let far = 0; for (let i = 0; i < n; i++) { const d = (to ? to[i] : 0) - O[i], f = Math.abs(d * (1 - k)); O[i] += d * k; if (f > far) far = f; } this.own = far > 2e-4; this.off = this.own ? O : to; this.now = false; this.turn = (this.turn || 0) + 1; }
  /** The dress that is worn, if any. */
  get dress() { return this.h.legs.feet && this.h.extras.find(q => q.on !== false && q.def?.dress && q.still) || null; }
  _key(g) { return `${this.h.shapeVersion}/${this.h.nGeo}/${this.h.extras.map(q => q.id + (q.on !== false)).join()}/${g.off}/${this.h.legs.key}`; }
  _laid(g, key) { if (this.of !== g || this.shape !== this.h.shapeVersion) { if (this.of !== g) { this.off = null; this.own = false; } this.laid.clear(); this.sewn.clear(); } let L = !this.probe && this.laid.get(key); if (!L) { L = this._lay(g); if (this.laid.size > 3) this.laid.delete(this.laid.keys().next().value); this.laid.set(key, L); } return L; }
  /** The cloth of the pose that is asked for is still being worked out: hands have to wait for it. */
  get wait() { return !!this.due /* or not even begun, because the settings go on changing */ || !!this.goal && !this.sewn.has(this.goal); }
  /** That, or it is not reached yet. */
  get moving() { return !!this.dress && (this.wait || this.own || !!this.goal && this.off !== this.sewn.get(this.goal)); }
  /** Resolves when it has been worked out. The next picture then shows it at once. */
  async ready() { while (this.dress && this.wait) await new Promise(r => setTimeout(r, 30)); this.now = true; }
  /** The skeleton stands where it will come to rest: this is the skirt to work out. One at a time, and of those that wait only the last one asked for. */
  sew() { const g = this.dress, key = this.goal = g && this._key(g); this.next = null; if (!g || this.sewn.has(key) || this.job === key) return; this.fit(0, true); const job = this._job(g); if (this.job) this.next = [key, job]; else this._sew(key, job); }
  _sew(key, job) {
    this.job = key; this._send(job, out => { this.job = null; const g = this.dress; if (g && this.of === g && key.startsWith(this.h.shapeVersion + '/')) { if (this.sewn.size > 5) this.sewn.delete([...this.sewn.keys()].find(k => k !== this.goal)); this.sewn.set(key, out); /* nothing came: the outlines stay */ } const q = this.next; this.next = null; if (q) this._sew(...q); });
  }
  _send(job, done) {
    const here = async () => { const { work } = await import('../cloth/drape.js'); let out = null; try { out = work(job); } catch (e) { console.warn('skirt: ' + e.message); } done(out); }; // workers blocked: on the page, which stands still for a moment
    if (this.local) return void here(); if (!this.worker) try { const w = this.worker = startWorker(new URL('../cloth/drape.worker.js', import.meta.url).href); w.onmessage = ({ data }) => { const f = this.then; this.then = null; if (data.error) console.warn('skirt: ' + data.error); f?.done(data.out); }; w.onerror = e => { e.preventDefault?.(); const f = this.then; this.then = this.worker = null; this.local = true; w.terminate(); f?.here(); }; } catch { this.local = true; return void here(); }
    this.then = { done, here }; this.worker.postMessage({ id: 0, job });
  }
  /** Everything cloth/drape.js wants to know, as it is now. */
  _job(g) {
    const H = this.h, G = H.legs, R = H.rest, hip = H.joints[1], M = this._mesh(g), J = H.J[0], h = H.joints, at = J[1] * h[0] + J[5] * h[1] + J[9] * h[2] + J[13], Y = new Float32Array(g.n * 3), o = [0, 0, 0]; for (let i = 0; i < g.n; i++) Y.set(H.posed(g.off + i, o), i * 3); /* the trunk may be bent */
    const body = (place, top) => { const T = new Float32Array(M.body.length * 3), part = [], P = new Map(); let n = 0; for (let t = 0; t < M.body.length; t += 3) { const q = [0, 1, 2].map(c => { const v = M.body[t + c]; let p = P.get(v); if (!p) P.set(v, p = place(v)); return p; }); if (q[0][1] > top) continue; for (const p of q) { T[n++] = p[0]; T[n++] = p[1]; T[n++] = p[2]; } part.push(M.part[t / 3]); } return [T.slice(0, n), part]; };
    return { Q: g.still, Y, tri: M.dress, made: body(v => [R[v * 3], R[v * 3 + 1], R[v * 3 + 2]], hip + .12), posed: body(v => H.posed(v, [0, 0, 0]), at + .12), hip, at, hem: this.made.hem, floor: G.floor, same: `${H.shapeVersion}/${H.extras.map(q => q.id + (q.on !== false)).join()}/${g.off}` };
  }
  /** Triangles of trunk and legs (once as a whole, once each leg, which may touch the other one), of the shoes and of the outer layer of the dress. A part is negative where it is cut open. */
  _mesh(g) {
    const H = this.h, a = H.a, T = H.template, shoe = H.extras.find(q => q.on !== false && q.def?.kind === 'shoes'); if (this.mesh?.g === g && this.mesh.shoe === shoe) return this.mesh; const body = [], part = [], add = (t, p) => { body.push(...t); part.push(p); }, arm = v => { let w = 0; for (let c = v * 4; c < v * 4 + 4; c++) if (a.skinIdx[c] >= 8 && a.skinIdx[c] <= 15) w += a.skinWgt[c]; return w > 20; };
    const outer = x => { const L = [], out = i => [0, 1, 2].map(k => { let u = 0; for (let c = 0; c < 4; c++) u += x.bindWgt[i * 4 + c] * T[x.bindIdx[i * 4 + c] * 3 + k]; return x.base[i * 3 + k] - u; }), at = i => [x.base[i * 3], x.base[i * 3 + 1], x.base[i * 3 + 2]]; for (let i = 0; i < x.idx.length; i += 3) { const t = [0, 1, 2].map(c => x.rGeo[x.idx[i + c]]); if (t[0] === t[1] || t[1] === t[2] || t[0] === t[2]) continue; const n = cross(sub(at(t[1]), at(t[0])), sub(at(t[2]), at(t[0]))); if (t.reduce((s, v) => s + dot(n, out(v)), 0) > 0) L.push(t); } return L; };
    for (let i = 0, I = a.idx_skinBody; i < I.length; i += 3) { const t = [a.rGeo[I[i]], a.rGeo[I[i + 1]], a.rGeo[I[i + 2]]], [x, y] = [T[t[0] * 3], T[t[0] * 3 + 1]]; if (y > 1.4 || t[0] === t[1] || t[1] === t[2] || t[0] === t[2] || t.some(arm)) continue; add(t, 5); if (y < .8) add(t, (y > .76 ? -1 : 1) * (x > 0 ? 1 : 2)); } if (shoe) for (const t of outer(shoe)) add(t.map(v => v + shoe.off), shoe.base[t[0] * 3] > 0 ? 8 : 9 /* wrapped (cloth/drape.js) */);
    return this.mesh = { g, shoe, body, part, dress: Uint32Array.from(outer(g).flat()) };
  }
  /** Puts the dress where the outlines want it, moved by `off`: every place is taken back through the blended bones of its vertex. */
  _write(g, { Y, w, B }, off) {
    const H = this.h, R = H.rest, Q = g.still, n = g.n; for (let i = 0; i < n; i++) {
      const q = i * 3, o = (g.off + i) * 3, s = (g.off + i) * 4; let X = Q[q], Z = Q[q + 2], V = Q[q + 1]; const dx = off ? off[q] : 0, dy = off ? off[q + 1] : 0, dz = off ? off[q + 2] : 0;
      if (w[i] || dx || dy || dz) { const b0 = i * 12, a = B[b0], e = B[b0 + 1], f = B[b0 + 2], b = B[b0 + 3], h = B[b0 + 4], k = B[b0 + 5], c = B[b0 + 6], l = B[b0 + 7], m = B[b0 + 8], u = Y[q] + dx - (a * X + b * V + c * Z + B[b0 + 9]), v = Y[q + 1] + dy - (e * X + h * V + l * Z + B[b0 + 10]), t = Y[q + 2] + dz - (f * X + k * V + m * Z + B[b0 + 11]);
        const det = a * (h * m - l * k) - b * (e * m - l * f) + c * (e * k - h * f), D3 = Math.abs(det) < .05 ? .05 : det;
        X += (u * (h * m - l * k) - b * (v * m - l * t) + c * (v * k - h * t)) / D3; V += (a * (v * m - l * t) - u * (e * m - l * f) + c * (e * t - v * f)) / D3; Z += (a * (h * t - v * k) - b * (e * t - v * f) + u * (e * k - h * f)) / D3; }
      R[o] = H.cur[s] = X; R[o + 1] = H.cur[s + 1] = V; R[o + 2] = H.cur[s + 2] = Z;
    } H.uploadRest(g.off, n);
  }
  /** Where the outlines put the dress in the present stance: places Y, how much each vertex follows them (w), and its blended bones (B, twelve numbers). */
  _lay(g) {
    const H = this.h, G = H.legs; if (this.probe) this.probe.Y = null; // nothing laid yet: a hem lower than the legs ends below without a result
    const L = this._legs(), shoes = H.extras.find(q => q.on !== false && q.def?.kind === 'shoes'), R = H.rest, Q = g.still, n = g.n, T = new Float64Array(12), hip = H.joints[1];
    /* the blended matrix of a vertex, in T */ const blend = (I, V, o) => { T.fill(0); let t = 0; for (let c = o; c < o + 4; c++) t += V[c]; for (let c = o; c < o + 4; c++) if (V[c]) { const j = I[c], m = !isLeg(j) ? G.base : G.J[j - 16], w = V[c] / t; for (let k = 0; k < 4; k++) for (let r = 0; r < 3; r++) T[k * 3 + r] += w * m[k * 4 + r]; } };
    const legs = (posed, low) => { const P = new Float64Array((L.length + (shoes ? shoes.n : 0)) * 3); let o = 0; const one = (v, I, V, c) => { let x = R[v * 3], y = R[v * 3 + 1], z = R[v * 3 + 2]; if (posed) { blend(I, V, c * 4); [x, y, z] = [T[0] * x + T[3] * y + T[6] * z + T[9], T[1] * x + T[4] * y + T[7] * z + T[10], T[2] * x + T[5] * y + T[8] * z + T[11]]; } if (y < low - .012) return; P[o++] = x; P[o++] = y; P[o++] = z; }; for (const v of L) one(v, H.boneIdx, H.boneWgt, v); if (shoes) for (let i = 0; i < shoes.n; i++) one(shoes.off + i, shoes.boneIdx, shoes.boneWgt, i); return reach(P.subarray(0, o), true); };
    if (this.shape !== H.shapeVersion || this.of !== g) { // how the dress was made
      this.shape = H.shapeVersion; this.of = g; let hem = 9; const P = []; for (let i = 0; i < n; i++) if (Q[i * 3 + 1] < hip + .1) { P.push(Q[i * 3], Q[i * 3 + 1], Q[i * 3 + 2]); hem = Math.min(hem, Q[i * 3 + 1]); } const D = reach(P, false), E = new Float32Array(n * 3), ahead = new Float32Array(n), A = trace(D, 0);
      for (let i = 0; i < n; i++) { const q = i * 3, y = Q[q + 1]; if (y > hip) continue; const u = share(A, y, Q[q], Q[q + 2]), [X, Z, nx, nz] = frame(A, y, u), a = Q[q] - X, b = Q[q + 2] - Z; E[q] = u; ahead[i] = smooth(-.5, .5, nz); E[q + 1] = a * nx + b * nz; E[q + 2] = b * nx - a * nz; } const L0 = legs(false, hem), near = new Float32Array(n), to = {}; if (L0) for (let i = 0; i < n; i++) if (Q[i * 3 + 1] < hip) near[i] = clamp(outside(L0, Q[i * 3], Q[i * 3 + 1], Q[i * 3 + 2], to), -.012, PAD); this.made = { hem, D, E, L0, near, ahead };
    }
    const { hem, D, E, L0, near, ahead } = this.made, F = G.feet[0], ankle = sub(F.at[2], F.at[3]), heel = xform(rotAbout(scale(F.axis, F.tip), [0, 0, 0]), ankle, 0)[1] - ankle[1], low = hem + heel, tall = (xform(G.base, H.joints)[1] - low) / (hip - hem), L1 = legs(true, low), out = { Y: new Float32Array(n * 3), w: new Float32Array(n), B: new Float32Array(n * 12) }, bones = i => { blend(g.boneIdx, g.boneWgt, i * 4); out.B.set(T, i * 12); const q = i * 3; for (let k = 0; k < 3; k++) out.Y[q + k] = T[k] * Q[q] + T[3 + k] * Q[q + 1] + T[6 + k] * Q[q + 2] + T[9 + k]; }; if (!L0 || !L1) { for (let i = 0; i < n; i++) bones(i); return out; } // the legs are all above the hem: as the bones have it, for the cloth to begin with
    const K = this.probe; if (K) Object.assign(K, { need: new Float64Array(ROWS), share: new Float64Array(ROWS), at: new Float64Array(ROWS) }); // only for tools/strips.mjs: where the cloth is meant to go, before that is taken back through the bones; changes nothing
    const sit = smooth(.62, .85, Math.max(...[0, 4].map(j => 1 - G.J[j][5])) + .35); // cloth hangs from the hips, the hem level; in front of somebody who crouches it lies on the thighs and hangs from the knees
    const knee = F.at[1][1], kneeAt = (x, z) => { const l = smooth(-.12, .12, x), h = m => m[1] * x + m[5] * knee + m[9] * z + m[13]; return l * h(G.J[0]) + (1 - l) * h(G.J[4]); };
    const hangs = smooth(0, .35, tall); // a short skirt has no room to hang when the hips are as low as its hem: it stays on the thighs
    const W = new Float64Array(ROWS * RAYS), own = new Float64Array(RAYS), moved = new Float64Array(ROWS + 1), room = r => PAD + .012 * smooth(.1, .25, moved[r]), /* more round a foot that is lifted: the mesh is too coarse to go round its corners */ back = G.stance.turn / TAU * RAYS, cs = Math.cos(G.stance.turn), sn = Math.sin(G.stance.turn), to = {}; for (let r = 0; r < ROWS; r++) {
      const o = r * RAYS, y = Math.max(0, hem + ((r + .5) * STEP - low) / Math.max(tall, .1)), row = (A, k) => between(A, y, wrap(k)), mid = A => [(row(A, 0) - row(A, RAYS / 2)) / 2, (row(A, RAYS / 4) - row(A, RAYS * 3 / 4)) / 2], d = mid(D), l = mid(L0), m = middle(L1, o), a = d[0] - l[0], b = d[1] - l[1], x = m[0] + a * cs + b * sn, z = m[1] + b * cs - a * sn; let round = 0;
      for (let k = 0; k < RAYS; k++) { const f = k + back, i = Math.floor(f), t = f - i, w = q => row(D, q) - d[0] * C[wrap(q)] - d[1] * S[wrap(q)]; const a1 = Math.sin((1 - t) * TAU / RAYS) / SD, a2 = Math.sin(t * TAU / RAYS) / SD, was = q => row(L0, q) - l[0] * C[wrap(q)] - l[1] * S[wrap(q)]; own[k] = a1 * w(i) + a2 * w(i + 1); /* a corner stays a corner between two directions */ round += row(D, k); moved[r] = Math.max(moved[r], Math.abs(L1[o + k] - m[0] * C[k] - m[1] * S[k] - a1 * was(i) - a2 * was(i + 1))); }
      const pad = room(r), at = (k, f) => Math.max(L1[o + k] + pad, x * C[k] + z * S[k] + f * own[k]); let lo = 0, hi = 1; for (let t = 0; t < 12; t++) { const f = (lo + hi) / 2; let s = 0; for (let k = 0; k < RAYS; k++) s += at(k, f); s > round + 1e-6 ? hi = f : lo = f; } if (K) { let s = 0; for (let k = 0; k < RAYS; k++) s += at(k, 0); K.need[r] = s / round; /* above 1 the legs alone are wider than the cloth is long */ K.share[r] = (lo + hi) / 2; K.at[r] = y; } for (let k = 0; k < RAYS; k++) W[o + k] = at(k, (lo + hi) / 2);
    }
    const B = trace(W, G.stance.turn); for (let i = 0; i < n; i++) {
      const q = i * 3, x = Q[q], y = Q[q + 1], z = Q[q + 2], lap = sit * ahead[i], w = hangs * ((1 - lap) * (1 - smooth(hip - .32, hip - .06, y)) + lap * (1 - smooth(knee - .1, knee + .02, y)));
      bones(i); out.w[i] = w;
      if (w) { const [a, e, f, b, h, k, c, l, m] = T, p0 = a * x + b * y + c * z + T[9], p1 = e * x + h * y + l * z + T[10], p2 = f * x + k * y + m * z + T[11], up = w * ((1 - lap) * (low + (y - hem) * tall) + (lap && lap * (low + (y - hem) * (kneeAt(x, z) - low) / (knee - hem)))) + (1 - w) * p1, [bx, bz, nx, nz] = frame(B, up, E[q]); let u = w * (bx + E[q + 1] * nx - E[q + 2] * nz - p0), t = w * (bz + E[q + 1] * nz + E[q + 2] * nx - p2); const v = up - p1, r = clamp(Math.round(up / STEP - .5), 0, ROWS - 1), least = near[i] + (room(r) - near[i]) * smooth(.002, .02, moved[r]); let gap = outside(L1, p0 + u, up, p2 + t, to);
        if (gap < least && E[q + 1] < 0) { let lo = 0, hi = -E[q + 1] * w; for (let c = 0; c < 6; c++) { const d = (lo + hi) / 2; outside(L1, p0 + u + d * nx, up, p2 + t + d * nz, to) < least ? lo = d : hi = d; } u += hi * nx; t += hi * nz; gap = outside(L1, p0 + u, up, p2 + t, to); } // a fold that would go into the legs is flattened, at most to the outline; by the shortest way neighbours would end up in one place
        if (gap < least) { const d = (least - gap) * w ** .3; u += d * C[to.k]; t += d * S[to.k]; } // made between the legs, it may lie within their outline; not once they move
        out.Y[q] = p0 + u; out.Y[q + 1] = up; out.Y[q + 2] = p2 + t; }
    } if (K) Object.assign(K, { Y: out.Y, w: out.w }); return out;
  }
}
