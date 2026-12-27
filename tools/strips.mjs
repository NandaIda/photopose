// Is the cloth of a skirt long and wide enough for a pose? Strips from the hips to the hem and rows round it, cut out of the dress as made and out of the same dress in a pose: how long is each piece here and there.
// Pure numbers, no browser: runs in the page and in node (tools/test_strips.mjs). What goes in comes from src/core/skirt.js: Q = g.still, E = skirt.made.E, Y = skirt.probe.Y (set skirt.probe = {} before the pose) or the drawn positions.
/** Q, Y: places as made and in the pose, three numbers a vertex. E: three numbers a vertex, the first is its share of the way round (0..1, only below the hips). outerTri: vertex numbers of the outer layer, three a triangle.
 * hip, hem: heights as made, metres. All arrays that come back are laid out strip by strip, each from the hips down: [strip * rows + row].
 * levels: height of each row as made. restXYZ, poseXYZ: the samples. restArc, poseArc: way along the strip from its first sample, metres; pieces next to a sample that is not valid count on neither side. widthRatio: way to the same row of the next strip (the last goes on to the first), pose by made; NaN where one of the two is missing.
 * valid: 1 = found once, 0 = no cloth there, 2 = found in several places that are not the same (cloth that lies double as seen from outside), not used. */
export function measureStrips(Q, E, Y, outerTri, hip, hem, columns = 24, step = .015) {
  const rows = Math.max(0, Math.floor((hip - hem) / step - .5 + 1e-9)) + 1, N = columns * rows, levels = Float64Array.from({ length: rows }, (_, r) => hip - step * (r + .5)), restXYZ = new Float64Array(N * 3).fill(NaN), poseXYZ = new Float64Array(N * 3).fill(NaN), valid = new Uint8Array(N), restArc = new Float64Array(N), poseArc = new Float64Array(N), widthRatio = new Float64Array(N).fill(NaN);
  for (let t = 0; t < outerTri.length; t += 3) {
    const v = [outerTri[t], outerTri[t + 1], outerTri[t + 2]], y = v.map(i => Q[i * 3 + 1]); if (y.some(q => q > hip)) continue; // above the hips nothing is laid out: no share of the way round
    const u = v.map(i => E[i * 3]), m = Math.max(...u); for (let c = 0; c < 3; c++) if (m - u[c] > .5) u[c]++; // across the seam where 1 meets 0
    const area = (u[1] - u[0]) * (y[2] - y[0]) - (u[2] - u[0]) * (y[1] - y[0]); if (Math.abs(area) < 1e-12) continue;
    const lo = Math.min(...u), hi = Math.max(...u), top = Math.max(...y), low = Math.min(...y);
    for (let r = Math.max(0, Math.ceil((hip - top) / step - .5 - 1e-6)); r < rows && levels[r] >= low - 1e-7; r++) for (let k = Math.ceil(lo * columns - 1e-6); k <= hi * columns + 1e-6; k++) {
      const x = k / columns, h = levels[r], b = ((x - u[0]) * (y[2] - y[0]) - (u[2] - u[0]) * (h - y[0])) / area, c = ((u[1] - u[0]) * (h - y[0]) - (x - u[0]) * (y[1] - y[0])) / area, a = 1 - b - c; if (a < -1e-6 || b < -1e-6 || c < -1e-6) continue;
      const s = (k + columns) % columns * rows + r, at = A => [0, 1, 2].map(q => a * A[v[0] * 3 + q] + b * A[v[1] * 3 + q] + c * A[v[2] * 3 + q]), p = at(Q);
      if (!valid[s]) { valid[s] = 1; restXYZ.set(p, s * 3); poseXYZ.set(at(Y), s * 3); } else if (Math.hypot(p[0] - restXYZ[s * 3], p[1] - restXYZ[s * 3 + 1], p[2] - restXYZ[s * 3 + 2]) > 1e-4) valid[s] = 2; // on an edge two triangles give the same place
    }
  }
  for (let s = 0; s < N; s++) if (valid[s] !== 1) { restXYZ.fill(NaN, s * 3, s * 3 + 3); poseXYZ.fill(NaN, s * 3, s * 3 + 3); }
  const way = (A, i, j) => Math.hypot(A[i * 3] - A[j * 3], A[i * 3 + 1] - A[j * 3 + 1], A[i * 3 + 2] - A[j * 3 + 2]);
  for (let k = 0; k < columns; k++) for (let r = 0; r < rows; r++) {
    const s = k * rows + r, n = (k + 1) % columns * rows + r; if (r) { const both = valid[s] === 1 && valid[s - 1] === 1; restArc[s] = restArc[s - 1] + (both ? way(restXYZ, s, s - 1) : 0); poseArc[s] = poseArc[s - 1] + (both ? way(poseXYZ, s, s - 1) : 0); }
    if (valid[s] === 1 && valid[n] === 1) widthRatio[s] = way(poseXYZ, s, n) / way(restXYZ, s, n);
  }
  return { levels, restXYZ, poseXYZ, restArc, poseArc, widthRatio, valid };
}
/** The same in few numbers: length of each strip pose by made, how far round each row is pose by made (only over pieces found in both), and how much of the cloth was found. */
export function summary(M, columns = 24) {
  const rows = M.levels.length, long = [], wide = []; for (let k = 0; k < columns; k++) { const e = k * rows + rows - 1; long.push(M.restArc[e] ? M.poseArc[e] / M.restArc[e] : NaN); }
  const way = (A, i, j) => Math.hypot(A[i * 3] - A[j * 3], A[i * 3 + 1] - A[j * 3 + 1], A[i * 3 + 2] - A[j * 3 + 2]); for (let r = 0; r < rows; r++) { let a = 0, b = 0, n = 0; for (let k = 0; k < columns; k++) { const s = k * rows + r, q = (k + 1) % columns * rows + r; if (M.valid[s] !== 1 || M.valid[q] !== 1) continue; a += way(M.restXYZ, s, q); b += way(M.poseXYZ, s, q); n++; } wide.push(n > columns * .8 ? b / a : NaN); }
  return { long, wide, found: M.valid.filter(v => v === 1).length / M.valid.length, double: M.valid.filter(v => v === 2).length / M.valid.length };
}
