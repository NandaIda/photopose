// Where cloth is inside the body: the rule by which tools/check_poses.mjs tells skin that comes through a skirt from a thigh that is simply bare. A bare thigh has no cloth in it; where skin comes through, the cloth lies under the skin.
// Pure numbers, no browser: runs in the page and in node.
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const LINE = .01, CELL = .02;
/** Nearest point of a triangle: [shares of a, b, c]. */
export function nearest(p, a, b, c) {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), d1 = dot(ab, ap), d2 = dot(ac, ap); if (d1 <= 0 && d2 <= 0) return [1, 0, 0]; const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp); if (d3 >= 0 && d4 <= d3) return [0, 1, 0];
  const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return [1 - v, v, 0]; } const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp); if (d6 >= 0 && d5 <= d6) return [0, 0, 1];
  const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return [1 - w, 0, w]; } const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + d5 - d6); return [0, 1 - w, w]; } const k = 1 / (va + vb + vc); return [1 - (vb + vc) * k, vb * k, vc * k];
}
/** A closed surface: tri = corners [x, y, z], three a triangle, wound so that they look outwards. Parts may overlap (thigh on calf) and it may be open far from where it is asked. */
export function solid(tri) {
  const n = tri.length / 3, lines = new Map(), cells = new Map(), put = (M, k, t) => { const L = M.get(k); L ? L.push(t) : M.set(k, [t]); }, f = Math.floor, K = (x, y, z) => ((x + 512) * 1024 + y + 512) * 1024 + z + 512;
  for (let t = 0; t < n; t++) { const p = [tri[t * 3], tri[t * 3 + 1], tri[t * 3 + 2]], lo = [0, 1, 2].map(c => Math.min(p[0][c], p[1][c], p[2][c])), hi = [0, 1, 2].map(c => Math.max(p[0][c], p[1][c], p[2][c]));
    for (let y = f(lo[1] / LINE); y <= f(hi[1] / LINE); y++) for (let z = f(lo[2] / LINE); z <= f(hi[2] / LINE); z++) put(lines, y * 4096 + z, t); for (let x = f(lo[0] / CELL); x <= f(hi[0] / CELL); x++) for (let y = f(lo[1] / CELL); y <= f(hi[1] / CELL); y++) for (let z = f(lo[2] / CELL); z <= f(hi[2] / CELL); z++) put(cells, K(x, y, z), t); }
  return {
    /** Is p inside? Counted along a line to the left and to the right: how often it goes in and out. */
    has(p) { let l = 0, r = 0; const y = p[1] + 1.3e-7, z = p[2] + 1.7e-7; for (const t of lines.get(f(y / LINE) * 4096 + f(z / LINE)) || []) { const a = tri[t * 3], b = tri[t * 3 + 1], c = tri[t * 3 + 2], s = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]); if (!s) continue; const v = ((y - a[1]) * (c[2] - a[2]) - (z - a[2]) * (c[1] - a[1])) / s, w = ((b[1] - a[1]) * (z - a[2]) - (b[2] - a[2]) * (y - a[1])) / s; if (v < 0 || w < 0 || v + w > 1) continue; const x = a[0] + v * (b[0] - a[0]) + w * (c[0] - a[0]); if (x > p[0]) r += Math.sign(s); else l -= Math.sign(s); } return l > 0 && r > 0; },
    /** [distance to the surface, triangle, nearest point], looked for up to `far`. */
    near(p, far = .1) { let best = far, hit = -1, at = null; const c = p.map(x => f(x / CELL)), seen = new Set(); for (let ring = 0; ring * CELL - CELL < best; ring++) for (let x = -ring; x <= ring; x++) for (let y = -ring; y <= ring; y++) for (let z = -ring; z <= ring; z += Math.abs(x) === ring || Math.abs(y) === ring ? 1 : 2 * ring || 1) for (const t of cells.get(K(c[0] + x, c[1] + y, c[2] + z)) || []) { if (seen.has(t)) continue; seen.add(t); const a = tri[t * 3], b = tri[t * 3 + 1], d = tri[t * 3 + 2], w = nearest(p, a, b, d), q = [0, 1, 2].map(i => a[i] * w[0] + b[i] * w[1] + d[i] * w[2]), e = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); if (e < best) { best = e; hit = t; at = q; } } return hit < 0 ? null : [best, hit, at]; }
  };
}
/** Points spread over triangles, no further apart than `gap`: [x, y, z, triangle]. */
export function* spread(tri, gap = .005) { for (let t = 0; t * 3 < tri.length; t++) { const [a, b, c] = [tri[t * 3], tri[t * 3 + 1], tri[t * 3 + 2]], n = Math.max(1, Math.ceil(Math.max(Math.hypot(...sub(b, a)), Math.hypot(...sub(c, b)), Math.hypot(...sub(a, c))) / gap)); for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) { const v = i / n, w = j / n, u = 1 - v - w; yield [a[0] * u + b[0] * v + c[0] * w, a[1] * u + b[1] * v + c[1] * w, a[2] * u + b[2] * v + c[2] * w, t]; } } }
/** An arm cut out of the body and closed again, for solid(): every opening gets a lid. T: triangles of vertex numbers, at(i): where one stands. */
export function lidded(T, at) {
  const E = new Map(), up = new Map(), find = i => { while (up.get(i) !== i) i = up.get(i); return i; }, tri = T.flatMap(t => t.map(at)); for (const t of T) for (let c = 0; c < 3; c++) { const a = t[c], b = t[(c + 1) % 3], q = b + '/' + a; if (E.has(q)) E.delete(q); else E.set(a + '/' + b, [a, b]); } for (const [a, b] of E.values()) { for (const i of [a, b]) if (!up.has(i)) up.set(i, i); up.set(find(a), find(b)); }
  const M = new Map(); for (const i of up.keys()) { const r = find(i), p = at(i), m = M.get(r) || [0, 0, 0, 0]; M.set(r, [m[0] + p[0], m[1] + p[1], m[2] + p[2], m[3] + 1]); } for (const [a, b] of E.values()) { const m = M.get(find(a)); tri.push(at(b), at(a), [m[0] / m[3], m[1] / m[3], m[2] / m[3]]); } return tri;
}
/** Cloth that runs through an arm: looked for in the cloth, not in the arm, so that neither a hem nor another fold nearby can be taken for it. limb: from lidded(), its first triangles as in T; part(k): which part of the arm triangle k belongs to. Returns { part: [depth, triangles of the cloth, where] }. */
export function cut(limb, cloth, part) {
  const lo = [0, 1, 2].map(c => limb.reduce((m, p) => Math.min(m, p[c]), 9)), hi = [0, 1, 2].map(c => limb.reduce((m, p) => Math.max(m, p[c]), -9)), near = []; for (let t = 0; t < cloth.length; t += 3) if ([0, 1, 2].every(c => Math.max(cloth[t][c], cloth[t + 1][c], cloth[t + 2][c]) > lo[c] && Math.min(cloth[t][c], cloth[t + 1][c], cloth[t + 2][c]) < hi[c])) near.push(cloth[t], cloth[t + 1], cloth[t + 2]);
  const S = solid(limb), deep = new Map(), out = {}; for (const p of spread(near, .004)) { if (!S.has(p)) continue; const m = S.near(p); if (m && m[0] > .001 && m[0] > (deep.get(p[3])?.[0] || 0)) deep.set(p[3], [m[0], m[1], p.slice(0, 3)]); } for (const [d, k, p] of deep.values()) { const o = out[part(k)] ||= [0, 0, null]; o[1]++; if (d > o[0]) { o[0] = d; o[2] = p; } } return out;
}
/** Is there cloth further out that looks away from p, up to `far`? Then p is under it. n: away from what p lies on. */
export function beneath([px, py, pz], [nx, ny, nz], cloth, far = .09) {
  for (let t = 0; t < cloth.length; t += 3) { // written out: this is asked for every point of a hand
    const [ax, ay, az] = cloth[t], b = cloth[t + 1], c = cloth[t + 2], ux = b[0] - ax, uy = b[1] - ay, uz = b[2] - az, vx = c[0] - ax, vy = c[1] - ay, vz = c[2] - az, mx = uy * vz - uz * vy, my = uz * vx - ux * vz, mz = ux * vy - uy * vx, k = mx * nx + my * ny + mz * nz; if (k <= 1e-12) continue;
    const d = (mx * (ax - px) + my * (ay - py) + mz * (az - pz)) / k; if (d <= .001 || d >= far) continue; const qx = px + d * nx - ax, qy = py + d * ny - ay, qz = pz + d * nz - az, m = mx * mx + my * my + mz * mz, x = (mx * (qy * vz - qz * vy) + my * (qz * vx - qx * vz) + mz * (qx * vy - qy * vx)) / m, y = (mx * (uy * qz - uz * qy) + my * (uz * qx - ux * qz) + mz * (ux * qy - uy * qx)) / m; if (x >= 0 && y >= 0 && x + y <= 1) return true;
  } return false;
}
