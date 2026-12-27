"""Bakes assets/hands.{json,bin}: which finger bones move which vertices, where their hinges are, and which places of a hand lie on something it rests on.
   assets/human.bin only has whole hands; src/acting/contact.js bends single fingers with this. Needs gnm_body.npz only (tools/README.md) and the finished assets/human.*. HE_OUT = other output folder."""
import os, sys, json, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gnmio import *
import bodykit as BK, bodyshape as S_
A = os.path.join(HERE, '..', 'assets'); OUT = os.environ.get('HE_OUT') or A
m = json.load(open(f'{A}/human.json')); raw = open(f'{A}/human.bin', 'rb').read()
arr = lambda n: (lambda s: np.frombuffer(raw, s['dtype'], int(np.prod(s['shape'])), s['off']).reshape(s['shape']))(m['arrays'][n])
B = body(); NB = len(B['template_vertex_positions']); HV = np.zeros(NB, bool); HV[h2b()] = True; src = np.where(~HV)[0]; nH = m['nHead']; assert nH + len(src) == m['nGeo']   # the body's vertices keep their order (bake_geometry.py)
P0 = BK.Pose(BK.stance()); pv, pj = P0(S_.v0, S_.j0); base = arr('base').astype(float); JN = BK.JN; J_ = JN.index
W = np.zeros((NB, 64)); [np.add.at(W, (slice(None), c), B['deformation_rig/skinning_weights'][d]) for d, c in enumerate(B['deformation_rig/control_joint_indices'])]
tri = np.concatenate([arr('rGeo')[arr(f'idx_{k}')].reshape(-1, 3) for k in ('skinHead', 'skinBody')]); n = np.zeros_like(base); c = np.cross(base[tri[:, 1]] - base[tri[:, 0]], base[tri[:, 2]] - base[tri[:, 0]]); [np.add.at(n, tri[:, k], c) for k in range(3)]; n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
u = lambda v: v / np.linalg.norm(v)
def spread(ix, k, first=None):
    """k of these vertices, as far from each other as possible."""
    ix = np.asarray(ix); p = base[ix]; o = [int(np.argmax(((p - p.mean(0)) ** 2).sum(1)))] ; d = ((p - p[o[0]]) ** 2).sum(1)
    while len(o) < min(k, len(ix)): o.append(int(np.argmax(d))); d = np.minimum(d, ((p - p[o[-1]]) ** 2).sum(1))
    return ix[o]
F = ('thumb', 'index', 'middle', 'ring', 'pinky'); data = {}; meta = {'format': 1, 'fingers': F, 'arrays': {}}; blob = b''
def put(name, a):
    global blob
    blob += b'\0' * (-len(blob) % 4); meta['arrays'][name] = {'shape': list(a.shape), 'dtype': str(a.dtype), 'off': len(blob)}; blob += a.tobytes()
for s, side in enumerate(('left', 'right')):
    hj = J_(f'{side}_hand'); bones = [J_(f'{side}_hand_{f}_{k}') for f in F for k in (1, 2, 3)]; tips = [J_(f'{side}_hand_{f}_4') for f in F]; w = W[src][:, bones].copy(); w[:, 2::3] += W[src][:, tips]; hand = W[src][:, hj]; allh = hand + w.sum(1)
    on = np.where(allh > .5)[0]; X, Y = pv[src[on]], base[nH + on]; cx, cy = X.mean(0), Y.mean(0); U, _, Vt = np.linalg.svd((X - cx).T @ (Y - cy)); R = Vt.T @ np.diag([1, 1, np.sign(np.linalg.det(Vt.T @ U.T))]) @ U.T; fit = lambda p: (p - cx) @ R.T + cy; print(side, len(on), 'hand of the model onto that of the app: mm', round(np.abs(fit(X) - Y).max() * 1e3, 3))
    ix = np.where(w.sum(1) > .004)[0]; o = np.argsort(-w[ix], 1)[:, :4]; q = np.take_along_axis(w[ix], o, 1); print('  moved by fingers', len(ix), 'weight lost', round(float((w[ix].sum(1) - q.sum(1)).max()), 4))
    piv = fit(pj[bones]); G = P0.T; O = BK.O; ax = np.array([R @ (G[b] @ O[b][:, 1]) for b in bones])
    wr = fit(pj[[hj]])[0]; kn = piv[[3, 6, 9, 12]]; along = u(kn[1] - wr); x = 1 if s == 0 else -1; pn = u(np.cross(kn[0] - kn[3], along)); pn *= -x * np.sign(pn[0] + 1e-9)        # out of the palm, towards the thigh
    # bending is positive when a finger goes towards the palm
    for b in range(15):
        d = (piv[b + 1] if b % 3 < 2 else fit(pj[[tips[b // 3]]])[0]) - piv[b]
        if b < 3: t = u(d); ax[b] = u(np.cross(t, u(kn[2] - piv[b] + pn * .02)))                                                                                                   # the thumb closes towards the ring finger
        elif np.cross(ax[b], d) @ pn < 0: ax[b] = -ax[b]
    g = nH + np.arange(len(src)); face = n[g] @ pn; p = base[g]; hgt = (p - wr) @ pn; al = (p - wr) @ along; ac = (p - wr) @ u(kn[3] - kn[0]); L = (kn[1] - wr) @ along
    pads = []                                            # ball of the thumb, edge of the hand, below the fingers; the hollow between them need not touch
    palm = (hand + w[:, 0] > .75) & (allh > .97) & (face > .5); print('  palm side', palm.sum(), 'of', (allh > .97).sum(), 'along', al[palm].min().round(3), al[palm].max().round(3), 'knuckles', round(float(L), 3)); mid = (kn[0] + kn[3]) / 2; am = (mid - wr) @ u(kn[3] - kn[0])
    zones = [(al < .62 * L) & (ac < am), (al < .62 * L) & (ac >= am), al >= .72 * L]
    for z in zones: t = np.where(palm & z)[0]; t = t[hgt[t] > np.quantile(hgt[t], .45)]; pads.append(spread(g[t], 14)); print('  pad', len(t), base[pads[-1]].mean(0).round(3))
    pulp = [spread(g[np.where((w[:, b] > .6) & (face > .6 if b > 2 else n[g] @ u(np.cross(ax[b], piv[min(b + 1, 2)] - piv[max(b - 1, 0)])) > .5))[0]], 4) for b in range(15)]; print('  pulp', [len(k) for k in pulp])
    hull = spread(g[np.where(allh > .6)[0]], 170)
    put(f'idx{s}', g[ix].astype(np.uint16)); put(f'bone{s}', o.astype(np.uint8)); put(f'wgt{s}', np.round(q * 255).astype(np.uint8)); put(f'pivot{s}', piv.astype(np.float32)); put(f'axis{s}', ax.astype(np.float32)); put(f'frame{s}', np.array([along, pn]).astype(np.float32))
    ring = [g[np.argsort(-(w[:, b] * (w[:, b - 1] if b % 3 else hand)))[:12]] for b in range(15)]; put(f'ring{s}', np.array(ring).astype(np.uint16))       # the skin round a joint: when the body changes shape, the joint goes with it
    put(f'pad{s}', np.array(pads).astype(np.uint16)); put(f'pulp{s}', np.array(pulp).astype(np.uint16)); put(f'hull{s}', hull.astype(np.uint16)); print('  palm', pn.round(2), 'along', along.round(2))
open(f'{OUT}/hands.bin', 'wb').write(blob); json.dump(meta, open(f'{OUT}/hands.json', 'w'), separators=(',', ':')); print('bytes', len(blob))
