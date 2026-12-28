// The pose somebody holds: hips, trunk, head, both legs and both arms as settings (`pose.*` in centimetres and degrees), named poses made of them, and a hand that finds the hip on every build.
// Breathing, glances and small shifts of weight go on top of it (acting.js, body.js); where the feet stand and how the legs follow is worked out in core/legs.js.
import { DEG, ident, mul, rotAbout, xform, sub, add, scale, dot, cross, norm, len, clamp, smooth } from '../core/math.js';
import { spring } from './idle.js';
import { both } from './body.js';
import { Contact, ALONG } from './contact.js';
const SIDES = [['L', 'Left'], ['R', 'Right']], F = 'pose.';
/** Settings: name -> [label, least, most, unit, hint]. Those of arms and legs come twice, with L and R at the end. */
const TRUNK = { aside: ['Hips aside', -14, 14, 'cm', 'Right or left, as they see it'], ahead: ['Hips forward', -20, 20, 'cm'], down: ['Lower the hips', 0, 60, 'cm', 'Bends both knees; the feet stay where they are'], tilt: ['Hip tilt', -16, 16, '°', 'Which hip is higher'], turn: ['Turn the hips', -60, 60, '°'], tip: ['Tip the hips', -20, 40, '°'], bend: ['Bend forward', -25, 60, '°'], lean: ['Lean sideways', -30, 30, '°'], twist: ['Twist the trunk', -45, 45, '°'] };
const HEAD = { nod: ['Down or up', -30, 30, '°'], look: ['Turn', -60, 60, '°'], cock: ['Tilt', -25, 25, '°'] };
const LEG = { out: ['Foot to the side', -28, 40, 'cm', 'Left: across the other foot'], step: ['Foot forward', -50, 60, 'cm'], lift: ['Lift the foot', 0, 80, 'cm'], toe: ['Turn the toes out', -30, 70, '°'], heel: ['Raise the heel', -25, 75, '°'], knee: ['Knee outwards', -35, 60, '°'] };
const ARM = { hip: ['Hand on the hip', 0, 1, ''], thigh: ['Hand on the thigh', 0, 1, ''], lap: ['Hand on the knee', 0, 1, '', 'For crouching'], hair: ['Hand in the hair', 0, 1, ''], arm: ['Arm away', -12, 170, '°'], fore: ['Arm forward', -50, 170, '°'], roll: ['Turn the arm', -90, 90, '°'], elbow: ['Elbow', 0, 145, '°'], palm: ['Turn the hand', -90, 90, '°'], wrist: ['Bend the wrist', -60, 60, '°'], lift: ['Shoulder', -10, 25, '°'], grip: ['Close the fingers', -1, 1, ''] };
const PAIRS = { ...LEG }; for (const k in ARM) PAIRS[k === 'lift' ? 'shrug' : k] = ARM[k]; // both have a lift
export const KEYS = [...Object.keys(TRUNK), ...Object.keys(HEAD), ...SIDES.flatMap(([s]) => Object.keys(PAIRS).map(k => k + s))];
const SIGNED = new Set(['aside', 'tilt', 'turn', 'lean', 'twist', 'look', 'cock']);
/** The same pose the other way round. */
export const mirror = p => Object.fromEntries(KEYS.map(k => { const o = /[LR]$/.test(k) ? k.slice(0, -1) + (k.endsWith('L') ? 'R' : 'L') : k; return [k, SIGNED.has(k) ? -(p[o] || 0) || 0 : p[o] || 0]; }));
/** Named poses; what is not mentioned is 0. The weight is on the left leg unless the name says otherwise. */
export const POSES = {
  Natural: {},
  'Relaxed hip': { aside: 5, tilt: 5, turn: -8, lean: 7, twist: 6, cock: 3, outL: -5, outR: -2, stepR: 11, toeR: 18, toeL: 5, heelR: 14, kneeR: -6, thighL: 1, thighR: 1, gripR: -0.2 },
  'Slim line': { aside: 2.5, tilt: 3, turn: 4, lean: 4, twist: -3, cock: 2, outL: -7, outR: -8, stepR: 10, toeR: 12, toeL: 6, heelR: 10, thighL: 1, thighR: 1, gripL: -.25, gripR: -.15, kneeR: -8 },
  Catalogue: { aside: 4, tilt: 4, turn: 6, lean: 6, twist: -5, cock: -5, nod: -2, outL: -3, outR: -4, stepR: 12, toeR: 14, toeL: 6, heelR: 16, kneeR: -8, thighL: 1, thighR: 1, gripL: -.1, gripR: -.2 },
  'Hands on thighs': { aside: 3, tilt: 3, turn: 5, lean: 3, twist: -3, cock: -3, outL: -4, outR: -5, stepR: 12, toeR: 14, toeL: 6, heelR: 12, kneeR: -7, thighL: 1, thighR: 1, gripL: -.15, gripR: -.15 },
  'Hand on hip': { aside: 4, tilt: 4, turn: -14, lean: 4, twist: 8, cock: -3, outL: -6, outR: -3, stepR: 15, toeR: 20, toeL: 4, heelR: 12, hipL: 1, kneeR: -6, thighR: 1, gripR: -0.2 },
  'Both hands on hips': { outL: 7, outR: 7, toeL: 8, toeR: 8, hipL: 1, hipR: 1, nod: -3 },
  Walking: { tilt: 5, turn: -10, twist: 14, lean: 5, outL: -8, outR: -7, stepL: 24, stepR: -26, heelR: 38, heelL: 0, foreR: 20, foreL: -22, elbowR: 22, elbowL: 10, armL: 4, armR: 4 },
  'Crossed step': { aside: 4, tilt: 6, turn: -16, lean: 8, twist: 14, outL: -7, outR: -20, stepR: 17, stepL: -3, toeR: 12, heelR: 12, toeL: 8, hipR: 1, thighL: 1, gripL: -0.2 },
  'Leg forward': { ahead: -5, tilt: 4, turn: -20, lean: 5, twist: 12, bend: -3, outL: -5, outR: -2, stepR: 38, toeR: 14, toeL: 22, heelR: 3, hipL: 1, thighR: 1, gripR: -0.2 },
  'Wide stance': { outL: 19, outR: 19, toeL: 16, toeR: 16, down: 1, nod: -4, thighL: 1, thighR: 1 },
  'Three-quarter': { turn: -38, twist: -4, look: 34, aside: 3, tilt: 5, lean: 7, outL: -4, stepL: -4, toeL: -24, outR: -2, stepR: 13, toeR: 48, heelR: 8, thighL: 1, thighR: 1 },
  'Hand in hair': { aside: 5, tilt: 5, turn: -10, lean: 7, twist: 4, cock: 6, nod: -4, outL: -5, stepR: 12, outR: -2, toeR: 18, heelR: 12, kneeR: -6, hairR: 1, gripR: .2, hipL: 1 },
  'Heel kicked up': { aside: 5, tilt: -3, turn: -12, lean: 3, twist: 10, bend: 3, outL: -8, stepR: -36, liftR: 34, heelR: 75, outR: -8, armL: 10, armR: 14, elbowL: 24, elbowR: 24, foreL: 12, wristL: -20, wristR: -20, kneeR: -20 },
  Crouch: { down: 38, ahead: -10, bend: 28, tip: 14, turn: -8, outL: 0, outR: 0, stepL: 12, stepR: -16, heelR: 34, toeL: 4, toeR: 4, kneeL: -9, kneeR: -9, nod: -20, lapL: 1, lapR: 1 },
};
export const full = p => Object.fromEntries(KEYS.map(k => [k, p[k] || 0]));

/** A skirt cannot follow somebody all the way down: the knees come through. In a dress the hips go LOW centimetres down at most, with trunk and heels to match, and hands that would lie above the knees lie on the thighs. The settings stay as they are, for other clothes. */
export const LOW = 12, within = (p, dress) => { if (!dress || !p) return p; const o = { ...p }, k = Math.min(1, LOW / Math.max(+p.down || 0, 1e-6)); if (k < 1) { for (const n of ['down', 'ahead', 'bend', 'tip', 'nod']) o[n] = (+p[n] || 0) * k; for (const [s] of SIDES) o['heel' + s] = (+p['heel' + s] || 0) * Math.sqrt(k); } for (const [s] of SIDES) if (+p['lap' + s]) { o['thigh' + s] = Math.max(+p['thigh' + s] || 0, +p['lap' + s]); o['lap' + s] = 0; } return o; };

/** Axis and angle of a rotation matrix. */
/** A point in the space of m. */
const back = (m, p) => dir(flip(rotOf(m)), sub(p, [m[12], m[13], m[14]]));
const axisOf = m => { const v = [m[6] - m[9], m[8] - m[2], m[1] - m[4]], s = len(v) / 2, c = (m[0] + m[5] + m[10] - 1) / 2, a = Math.atan2(s, c); if (s > 1e-4) return scale(v, a / (2 * s)); if (c > 0) return scale(v, .5); const x = [0, 5, 10].map(k => Math.sqrt(Math.max(0, (m[k] + 1) / 2))); if (m[1] < 0) x[1] = -x[1]; if (m[2] < 0) x[2] = -x[2]; return scale(norm(x), Math.PI); };
const rot = v => rotAbout(v, [0, 0, 0]), dir = (m, v) => xform(m, v, 0), flip = m => { const o = ident(); for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) o[i * 4 + k] = m[k * 4 + i]; return o; };
const frame = (u, n) => { u = norm(u); n = norm(sub(n, scale(u, dot(u, n)))); const w = cross(n, u), o = ident(); [u, w, n].forEach((v, c) => { for (let r = 0; r < 3; r++) o[c * 4 + r] = v[r]; }); return o; }, onto = (u0, n0, u, n) => mul(frame(u, n), flip(frame(u0, n0)));
/** From one turn to another, by the share k. */
const between = (a, b, k) => k <= 0 ? a : k >= 1 ? b : both(axisOf(rot(scale(axisOf(mul(rot(b), flip(rot(a)))), k))), a);

const unit = k => (PAIRS[/[LR]$/.test(k) ? k.slice(0, -1) : ''] || TRUNK[k] || HEAD[k])[3], si = (u, x) => Math.abs(x) < 1e-5 ? 0 : x * (u === 'cm' ? .01 : u === '°' ? DEG : 1), PLACES = ['lap', 'thigh', 'hip', 'hair'], MOST = { lap: 4, thigh: 9, hip: 0, hair: 0 };

export class Pose {
  constructor(H) { this.h = H; H.hold = this; this.contact = new Contact(H); this.bends = [new Float32Array(15), new Float32Array(15)]; this.held = [0, 0]; this.s = Object.fromEntries(KEYS.map(k => [k, { x: 0, v: 0 }])); }
  /** Glides towards the settings. Gives the values now, in radians and metres. */
  update(dt, P) {
    P = within(P, this.h.skirt.dress); this.dt = dt; const o = this.raw ||= {}; for (const k of KEYS) { const u = unit(k), q = this.s[k], to = +P?.[k] || 0; let x = spring(q, to, 7, 1, dt); if (Math.abs(x - to) < (u ? .02 : .002) && Math.abs(q.v) < .5) { q.x = x = to; q.v = 0; } /* arrives, so that the shadows of the soles can be worked out */ o[k] = si(u, x); }
    /* Legs that would touch are moved apart (legs.js). From before the other one to behind it that would be a jump: it glides too. */
    delete o.push; const v = this._set(o), G = this.h.legs, to = G.push, a = this.apart ||= to?.map(x => ({ x, v: 0 })); if (!a) return v; a.forEach((q, c) => { spring(q, to[c], 12, 1, dt); if (Math.abs(q.x - to[c]) < 3e-4 && Math.abs(q.v) < .01) { q.x = to[c]; q.v = 0; } }); if (a.every((q, c) => q.x === to[c])) return v; o.push = a.map(q => q.x); return this._set(o);
  }
  /** Puts hips, legs and collarbones where the values want them. */
  _set(raw) {
    const o = this.v = { ...raw };
    /* The hips answer the feet: a foot that steps forward, stands on its toes or is lifted carries less, so the hip over the other one goes out and up, the trunk leans back over it, and the hip of the front foot comes along. The settings of hips and trunk go on top. */
    const free = s => Math.min(1, clamp(o['heel' + s] / .35) * .6 + clamp(o['lift' + s] / .1) * .6 + clamp(o['step' + s] / .3) * .4), w = free('R') - free('L'); o.aside += .035 * w; o.tilt += .10 * w; o.lean += .13 * w; o.turn += .07 * clamp((o.stepR - o.stepL) / .3, -1, 1);
    const S = this.h.legs.stance; Object.assign(S, { aside: o.aside, ahead: o.ahead, down: o.down, tilt: o.tilt, turn: o.turn, bend: o.tip, push: o.push }); SIDES.forEach(([s], e) => Object.assign(S.feet[e], { out: o['out' + s], ahead: o['step' + s], lift: Math.max(0, o['lift' + s]), turn: o['toe' + s], heel: o['heel' + s], knee: o['knee' + s] })); this.h.legs.solve();
    /* what body.js adds to its own channels */ this.arms = {}; for (const [s] of SIDES) { const a = o['arm' + s], f = o['fore' + s], up = Math.acos(clamp(Math.cos(a) * Math.cos(f), -1, 1)), own = Math.min(.5, .32 * Math.max(0, up - .4)), k = Math.max(o['hip' + s], o['hair' + s], 0), rest = o['hair' + s] > o['hip' + s] ? .42 : .2, share = Math.max(0, a) / (Math.max(0, a) + Math.abs(f) + 1e-6); /* a raised arm takes the collarbone along, or the shoulder caves in */ Object.assign(this.arms, { ['out' + s]: a - own * share, ['fwd' + s]: o['fore' + s], ['roll' + s]: o['roll' + s], ['bend' + s]: o['elbow' + s], ['lift' + s]: o['shrug' + s] + own + (rest - own) * k }); } this.yaw = o.turn + o.twist;
    /* for the camera: how far the head has moved, and how far a raised hand reaches over it */ const j = this.h.joints, I = this.h.jointIndex, G = this.h.legs; let m = G.base; for (const n of ['spine_1', 'spine_2', 'spine_3']) m = mul(m, rotAbout([o.bend / 3, o.twist / 3, -o.lean / 3], j.subarray(I[n] * 3, I[n] * 3 + 3))); const h = j.subarray(I.head * 3, I.head * 3 + 3); G.lead = sub(xform(m, h), h);
    G.over = Math.max(0, ...SIDES.map(([s]) => { const a = Math.max(o['arm' + s], o['fore' + s], o['hair' + s] * 1.9); return -.36 - .28 * Math.cos(a) - .42 * Math.cos(a + o['elbow' + s]); })); return o;
  }
  /** How far the upper arm has to turn about itself (u) for the elbow to bend the way an elbow does, forwards from the arm as made: towards f. Not for a straight arm, whose bend has no direction. */
  _hinge(flat, u, f) { const n = cross(u, f), l = len(n); if (l < 1e-3) return 0; const h = dir(flat, [-1, 0, 0]), a = norm(sub(h, scale(u, dot(h, u)))), b = scale(n, 1 / l); return Math.atan2(dot(cross(a, b), u), dot(a, b)) * smooth(.14, .44, Math.atan2(l, dot(u, f))); }
  /** How the forearm and the hand turn on top of the bent elbow. */
  hand(e) { const [s] = SIDES[e], q = e ? -1 : 1, o = this.v, p = o['palm' + s] * q / 2; return { fore: p, hand: both([0, 0, -q * o['wrist' + s]], [0, p, 0]) }; }
  /** A place on the skin of this body that a hand can rest on: beside the waist, where the thigh begins, or on the thigh above the knee. */
  _spot(e, place) { const H = this.h, q = e ? -1 : 1, [y, z, x0, x1] = { hip: [1, .012, .08, 9], thigh: [.875, .04, .08, 9], lap: [.60, .2, .07, .12] }[place]; return (this.w ||= {})[place + e] ??= (() => { let best = 9, b = 0; for (let i = H.nHead; i < H.nBody; i++) { const o = i * 3, x = H.template[o] * q; if (x < x0 || x > x1 || H.a.skinIdx[i * 4] > 3) continue; const d = Math.hypot((H.template[o + 1] - y) * 1.5, H.template[o + 2] - z); if (d < best) { best = d; b = i; } } return b; })(); }
  /** Where a hand is to lie, for contact.js: a line from outside onto the hip or the thigh, moved along the thigh until the arm can reach it, the way the fingers point there, and which heights matter. */
  _aim(e, place, from, reach, give) {
    const H = this.h, q = e ? -1 : 1, P = H.J[0].slice(), T = H.J[16 + e * 4].slice(), /* the search goes on when they have moved */ j = 16 + e * 4, hip = xform(T, Array.from(H.joints.subarray(j * 3, j * 3 + 3))), knee = Array.from(H.joints.subarray(j * 3 + 3, j * 3 + 6)), long = len(sub(knee, Array.from(H.joints.subarray(j * 3, j * 3 + 3)))), down = norm(sub(xform(T, knee), hip));
    if (place === 'hip') { const c = this._spot(e, 'hip'), p = add(H.posed(c), dir(P, [0, -.04, -.012])), way = norm(dir(P, [-q, -.05, -.12])); /* on the bone and not in the waist, where the palm would bridge the hollow */ const line = (more, lift = 0) => [add(sub(p, scale(way, .16)), dir(P, [0, 0, lift * -1.7])), way]; /* further back is where a round belly ends */ line.arm = [from, reach * .985]; return { line, u: () => dir(P, [-q * .3, -.6, .7]), region: [.72, 1.3] }; }
    if (place === 'lap') { const top = norm(dir(T, [0, 0, 1])), p = add(hip, scale(down, long * .80 + give * .012)), way = scale(top, -1), line = (more, lift = 0) => [add(p, add(scale(top, .14), scale(down, more - lift))), way]; line.reach = w => { const d = len(sub(w, from)); return d > reach * .985 ? reach * .98 - d : 0; }; line.arm = [from, reach * .985]; return { line, u: () => add(down, dir(T, [-q * .12, 0, 0])), region: [.40, 1.25] }; }
    /* on the outside of the thigh and a little before it, as far down as the arm reaches when it is nearly straight */ const line = (more = 0, lift = 0) => { const way = norm(dir(T, [-q, 0, -.55 - .05 * give - lift * 8])); return [add(add(hip, scale(down, .12 + more)), scale(way, -.28)), way]; }; line.reach = w => { const d = reach * (.972 - .02 * give) - len(sub(w, from)); return Math.abs(d) < .006 ? 0 : clamp(d, -.12, .12); }; line.keep = true; line.arm = [from, reach * .985]; return { line, u: () => add(down, dir(T, [-q * .10, 0, .06])), region: [.42, 1.25] };
  }
  /** When another place has been found for a hand that lies already (another pose, other clothes), it moves there within half a second instead of jumping. In the space of the bone T that it lies on, so that it goes along with it. */
  _glide(e, place, c, T) {
    const G = (this.glides ||= [{}, {}])[e], same = G.place === place, t = back(T, c.at), h = mul(flip(rotOf(T)), c.hand), jump = same && (len(sub(t, G.goal)) > .003 || len(axisOf(mul(G.aim, flip(h)))) > .02); if (jump) { G.k = 1; G.off = sub(G.t, t); G.turn = axisOf(mul(G.h, flip(h))); G.fingers = G.b.map((x, i) => x - c.bend[i]); }
    if (!same) G.k = 0; G.place = place; G.goal = t; G.aim = h; G.k = Math.max(0, (G.k || 0) - this.dt / .5); const k = smooth(0, 1, G.k); if (k) this.contact.going[e] = true; G.t = k ? add(t, scale(G.off, k)) : t; G.h = k ? mul(rot(scale(G.turn, k)), h) : h; G.b = k ? c.bend.map((x, i) => x + G.fingers[i] * k) : c.bend; return [mul(rotOf(T), G.h), xform(T, G.t), G.b];
  }
  /** The same in the hair: above and behind the ear, the fingers over the crown. In the space of the head as it was made. */
  _crown(e) { const q = e ? -1 : 1, eye = this.h.eyes[e], way = norm([-q * .8, -.56, .12]), p = [q * .035, eye[1] + .055, eye[2] - .10]; return { line: (more, lift = 0) => [add(p, add(scale(way, -.25), [0, 0, -lift])), way], u: () => norm([-q * .5, .62, -.5]), region: [0, 9] }; }
  /** The bone a hand at this place goes along with. */
  _bone(e, place) { return this.h.J[place === 'hair' ? 5 : place === 'hip' ? 0 : 16 + e * 4]; }
  /** Lengths and places of an arm at rest. */
  _arm(e) { const H = this.h, side = e ? 'right_' : 'left_', [A, E, W] = ['arm', 'elbow', 'hand'].map(n => { const i = H.jointIndex[side + n] * 3; return Array.from(H.joints.subarray(i, i + 3)); }); return { A, E, W, l1: len(sub(E, A)), l2: len(sub(W, E)) }; }
  /** The bend of an arm from the shoulder `from` to a wrist at `to`: the elbow turned about the line between them until the forearm is out of the clothes. over: how deep it still is in them; P: the hips. */
  _bow(e, place, from, to, { l1, l2 }, P) {
    const q = e ? -1 : 1, hair = place === 'hair', v = sub(to, from), d = clamp(len(v), Math.abs(l1 - l2) + .02, (l1 + l2) * .995), a = norm(v), x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), y = Math.sqrt(Math.max(0, l1 * l1 - x * x)); let p = dir(P, hair ? [q, .1, .35] : place === 'lap' ? [q, -.35, -.2] : place === 'thigh' ? [q * .6, 0, -.8] : [q, .1, -.55]); p = norm(sub(p, scale(a, dot(a, p)))); // the way the elbow points
    const end = add(from, scale(a, d)), elbow = w => add(from, add(scale(a, x), scale(dir(rot(scale(a, w * q)), p), y))); let best = 1e9, over = 0, turn = 0; if (!hair) { const thick = this.contact.thick(e), o = [0, 0, 0, 0]; for (const w of [0, .2, -.2, .4, -.4, .65, -.65, .95, -.95]) { const m = elbow(w); let in_ = 0; for (const [i, t] of ALONG.entries()) if (in_ + Math.abs(w) * .004 < best - 1e-5 && /* already worse: no need to go on */ this.contact.now.surface.room(add(m, scale(sub(end, m), t)), P, o)) in_ = Math.max(in_, thick[i] - (place === 'lap' && t < .2 ? .012 : 0) /* a bent elbow is slimmer on the side of the body */ - o[0]); const bad = in_ + Math.abs(w) * .004; if (bad < best - 1e-5) { best = bad; turn = w; over = in_; } } } return { end, elbow, turn, over };
  }
  /** Looks ahead: when somebody asks for another pose, other clothes or another body, the skeleton is put for a moment where it will stand in the end, the skirt is worked out for it (core/skirt.js), and then the hands that will lie on something begin to look for their place there (contact.js). P: the settings; calm: a pose is held and nobody gestures. */
  plan(P, calm) {
    const H = this.h, C = this.contact, K = H.skirt; P = within(P, K.dress); const to = Object.fromEntries(KEYS.map(k => [k, si(unit(k), +P?.[k] || 0)])), wear = H.shapeVersion + '/' + H.nGeo + '/' + H.extras.map(g => g.id + g.on), there = calm && !K.moving && !this.raw.push && KEYS.every(k => this.raw[k] === to[k]) /* on the way to another pose a hand looked for on legs and skirt as they are now would lie wrong in the end */, body = [...Object.keys(TRUNK), ...KEYS.filter(k => /[LR]$/.test(k) && k.slice(0, -1) in LEG)].map(k => to[k]).join(), need = [], goal = wear + body; this.to = to;
    // a slider that is dragged asks for another skirt in every picture: the first is worked out at once, the next only when nothing has changed for a moment
    this.since = (this.since ?? 9) + this.dt; if (this.asked !== goal) { this.asked = goal; this.hurry = this.since < .25; this.since = 0; } const other = !!K.dress && K.mark !== goal, sew = other && (!this.hurry || this.since > .15 || K.now); K.due = other && !sew;
    for (const [e, [s]] of SIDES.entries()) for (const place of PLACES) { const K = C.slot(e, place); if (!to[place + s]) { K.job = K.key = null; continue; } const hair = place === 'hair', base = hair ? H.shapeVersion + '/' + H.mane?.id : wear, key = [base, hair || body, hair || to['shrug' + s], to['grip' + s]].join(), S = there && !hair && !K.job && K.key === key ? C.trunk() : null; if (K.key !== key) { if (hair || !sew && !H.skirt.wait) need.push([e, place, key, base]); /* on the skirt as it will be there */ } else if (S && K.S.some((x, i) => Math.abs(x - S[i]) > .02)) { if ((K.off = (K.off || 0) + this.dt) > .5) { K.off = 0; this._ask(e, place, key, base); } /* bent by something else than the pose, for more than a moment */ } else K.off = 0; }
    if (need.length || sew) {
      const p = H.pose, was = p.slice(), root = [...H.root], I = H.jointIndex, put = (n, v) => p.set(v, I[n] * 3), o = this._set(to); p.fill(0); H.root.fill(0); for (const n of ['spine_1', 'spine_2', 'spine_3']) put(n, [o.bend / 3, o.twist / 3, -o.lean / 3]); put('left_shoulder', [0, 0, this.arms.liftL]); put('right_shoulder', [0, 0, -this.arms.liftR]); H._rig('ahead'); if (sew) { K.sew(); K.mark = goal; }
      H.lay.bare(() => { for (const n of need) this._ask(...n); }); p.set(was); for (let c = 0; c < 3; c++) H.root[c] = root[c]; this._set(this.raw); H._rig(true);
    } C.work();
  }
  /** The middle of a hand as it stands now. */
  palm(e) { const { c, along } = this.contact._hand(e); return xform(this.h.J[e ? 15 : 11], c.map((x, i) => x + .035 * along[i])); }
  _ask(e, place, key, base) {
    const H = this.h, [s] = SIDES[e], R = this._arm(e), reach = R.l1 + R.l2, from = xform(H.J[H.jointIndex[(e ? 'right_' : 'left_') + 'shoulder']], R.A), P = H.J[0].slice(), T = this._bone(e, place), hair = place === 'hair', all = []; if (!hair) for (let i = 0; i <= MOST[place]; i++) all.push(this._aim(e, place, from, reach, i)); // as it stands now
    this.contact.ask(e, place, key, base, { aim: i => hair ? this._crown(e) : all[i], arm: (r, K, where) => { if (!where && !MOST[place]) return 0; const b = this._bow(e, place, from, r.w, R, P); return where ? [b.elbow(b.turn), b.end] : b.over; }, most: MOST[place], grip: this.to['grip' + s], T });
  }
  /** Puts a hand on the knee, the thigh or the hip, or in the hair: turns for upper arm, forearm and hand, each against the bone before. J: matrix of the collarbone; now: what they would do otherwise, and do until a place has been found. The bends of the fingers are left in this.bends[e], and in this.held[e] how much of them counts. */
  rest(e, J, now) {
    const [s] = SIDES[e], C = this.contact, L = this._arm(e), { A, E, W } = L, P = this.h.J[0], from = xform(J, A); this.held[e] = 0; C.going[e] = false;
    for (const place of PLACES) {
      const K = C.slot(e, place), v = clamp(this.v[place + s]); K.k = 0; if (K.job) C.going[e] = true; if (v < 1e-3) { K.on = 0; if (this.to[place + s]) C.going[e] = true; continue; } if (!K.show || !K.on && K.job) continue; // nothing there to lie on, or not found yet
      if (this.to[place + s] && K.on < 1) { K.on = Math.min(1, K.on + this.dt / .5); C.going[e] = true; } const k = K.k = v * smooth(0, 1, K.on), T = this._bone(e, place), [hand, at, bend] = this._glide(e, place, C.lie(K, T), T), to = K.press ? add(at, scale(dir(hand, C._hand(e).palm), -(1.2 * K.press.slack + .02 * smooth(.005, .015, K.press.slack)) * smooth(0, .1, 1 - k))) : at /* cloth that it has pressed flat hangs loose right beside it: the hand comes straight down on it and goes up again before it moves on, or it would slip in under that */, b = this.bends[e], h = this.held[e]; for (let i = 0; i < 15; i++) b[i] = h ? b[i] + (bend[i] - b[i]) * k : bend[i]; this.held[e] = 1 - (1 - h) * (1 - k);
      const { end, elbow, turn } = this._bow(e, place, from, to, L, P), G = this.glides[e]; G.w = G.w == null || Math.abs(turn - G.w) < .004 ? turn : G.w + (turn - G.w) * (1 - Math.exp(-this.dt * 9)); if (G.w !== turn) C.going[e] = true; const el = elbow(G.w);
      const u = sub(el, from), f = sub(end, el), flat = swing(sub(E, A), u), up = mul(rot(scale(norm(u), this._hinge(flat, norm(u), norm(f)))), flat); let fore = mul(swing(dir(up, sub(W, E)), f), up);
      const ax = norm(f), t = axisOf(mul(hand, flip(fore))), w = 2 * Math.atan(Math.tan(clamp(len(t), 0, 3.1) / 2) * dot(norm(t), ax)); fore = mul(rot(scale(ax, w)), fore); /* all of the turn of the hand happens in the forearm, along its length (core/between.js) */ const R = [rotOf(J), up, fore, hand]; now = now.map((b, i) => between(b, axisOf(mul(flip(R[i]), R[i + 1])), k));
    } return now;
  }
}
/** The smallest rotation from one direction to another. */
const swing = (a, b) => { a = norm(a); b = norm(b); const c = cross(a, b), l = len(c); return l < 1e-6 ? ident() : rot(scale(c, Math.atan2(l, dot(a, b)) / l)); };
const rotOf = m => { const o = Float32Array.from(m); o[12] = o[13] = o[14] = 0; return o; };
/** Controls for the panel, one group per part of the body. */
export const controls = () => { const C = (group, k, [label, min, max, unit, hint]) => ({ tab: 'Pose', group, key: F + k, label, type: 'range', min, max, step: unit ? .5 : .01, hint, show: v => unit ? `${Math.round(v)}${unit === '°' ? '°' : ' cm'}` : v.toFixed(2) }), all = (g, o, s = '', r = k => k) => Object.keys(o).map(k => C(g, r(k) + s, o[k])); return [...all('Hips and trunk', TRUNK), ...all('Head', HEAD), ...SIDES.flatMap(([s, n]) => all(`${n} leg`, LEG, s)), ...SIDES.flatMap(([s, n]) => all(`${n} arm`, ARM, s, k => k === 'lift' ? 'shrug' : k))]; };
