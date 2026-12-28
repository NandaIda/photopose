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
  Crouch: { down: 38, ahead: -10, bend: 28, tip: 14, turn: -8, outL: 0, outR: 0, stepL: 12, stepR: -16, heelR: 34, toeL: 4, toeR: 4, kneeL: -9, kneeR: -3, nod: -20, lapL: 1, lapR: 1 },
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

const bent = (u, f) => smooth(.14, .44, Math.acos(clamp(dot(u, f), -1, 1))); // how much of an elbow's own way to bend a bend shows, from upper arm to forearm: none when straight
const ROUND = 8 * .13; // the straight line between two places on a round thigh or hip, this many metres thick (radius times 8), runs d * d / ROUND below its skin
/** How far a hand has to be off the cloth it had pressed flat, which hangs loose right beside that place. */
const slack = K => K.press ? 1.2 * K.press.slack + .02 * smooth(.005, .015, K.press.slack) : 0;
const unit = k => (PAIRS[/[LR]$/.test(k) ? k.slice(0, -1) : ''] || TRUNK[k] || HEAD[k])[3], si = (u, x) => Math.abs(x) < 1e-5 ? 0 : x * (u === 'cm' ? .01 : u === '°' ? DEG : 1), PLACES = ['lap', 'thigh', 'hip', 'hair'], MOST = { lap: 4, thigh: 9, hip: 0, hair: 0 };

export class Pose {
  constructor(H) { this.h = H; H.hold = this; this.contact = new Contact(H); this.bends = [new Float32Array(15), new Float32Array(15)]; this.held = [0, 0]; this.glides = [{}, {}]; this.s = Object.fromEntries(KEYS.map(k => [k, { x: 0, v: 0 }])); }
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
  _hinge(flat, u, f, share = bent(u, f)) { const n = cross(u, f), l = len(n); if (l < 1e-3) return 0; const h = dir(flat, [-1, 0, 0]), a = norm(sub(h, scale(u, dot(h, u)))), b = scale(n, 1 / l); return Math.atan2(dot(cross(a, b), u), dot(a, b)) * share; }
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
  /** When another place has been found for a hand that lies already (another pose, other clothes, the thigh after the hip), it goes there in one move, up and over and down again, because the straight line between two places on a body runs through it.
      In the space of the bone T that it will lie on, so that it goes along with it. Gives turn, place and fingers without the lift, which is left in G.up. */
  _glide(e, place, K, c, T) {
    const G = this.glides[e], P = this.h.J[0], t = back(T, c.at), h = mul(flip(rotOf(T)), c.hand), other = G.place !== place; if (other && G.place) { G.t = back(T, xform(P, G.at)); G.h = mul(flip(rotOf(T)), mul(rotOf(P), G.hand)); }
    if (G.place && (other || len(sub(t, G.goal)) > .003 || len(axisOf(mul(G.aim, flip(h)))) > .02)) { G.k = 1; G.off = sub(G.t, t); G.turn = axisOf(mul(G.h, flip(h))); G.fingers = G.b.map((x, i) => x - c.bend[i]); const d = len(G.off); G.from = G.up; G.high = d < .01 ? G.up : Math.max(G.up, slack(K) + .01) + Math.min(.08, d * d / ROUND); G.long = .5 + d; }
    else if (!G.place) { G.k = G.up = 0; } G.place = place; G.goal = t; G.aim = h; G.k = Math.max(0, G.k - this.dt / (G.long || .5)); const u = 1 - G.k, k = 1 - smooth(.08, .8, u); if (G.k) this.contact.going[e] = true;
    G.t = k ? add(t, scale(G.off, k)) : t; G.h = k ? mul(rot(scale(G.turn, k)), h) : h; G.b = k ? c.bend.map((x, i) => x + G.fingers[i] * k) : c.bend; if (G.k) G.up = (G.from + (G.high - G.from) * smooth(0, .3, u)) * (1 - smooth(.62, 1, u)); const hand = mul(rotOf(T), G.h), at = xform(T, G.t); G.hand = mul(flip(rotOf(P)), hand); G.at = back(P, at); return [hand, at, G.b];
  }
  /** The same in the hair: above and behind the ear, the fingers over the crown. In the space of the head as it was made. */
  _crown(e) { const q = e ? -1 : 1, eye = this.h.eyes[e], way = norm([-q * .8, -.56, .12]), p = [q * .035, eye[1] + .055, eye[2] - .10]; return { line: (more, lift = 0) => [add(p, add(scale(way, -.25), [0, 0, -lift])), way], u: () => norm([-q * .5, .62, -.5]), region: [0, 9] }; }
  /** The bone a hand at this place goes along with. */
  _bone(e, place) { return this.h.J[place === 'hair' ? 5 : place === 'hip' ? 0 : 16 + e * 4]; }
  /** Lengths and places of an arm at rest. */
  _arm(e) { const H = this.h, side = e ? 'right_' : 'left_', [A, E, W] = ['arm', 'elbow', 'hand'].map(n => { const i = H.jointIndex[side + n] * 3; return Array.from(H.joints.subarray(i, i + 3)); }); const l1 = len(sub(E, A)), l2 = len(sub(W, E)); return { A, E, W, l1, l2, reach: l1 + l2 }; }
  /** The bend of an arm from the shoulder `from` to a wrist at `to`: the elbow turned about the line between them until the forearm is out of the clothes. over: how deep it still is in them; P: the hips. set: the turn that has been found already. */
  _bow(e, place, from, to, { l1, l2 }, P, set) {
    const q = e ? -1 : 1, hair = place === 'hair', v = sub(to, from), d = clamp(len(v), Math.abs(l1 - l2) + .02, (l1 + l2) * .995), a = norm(v), x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), y = Math.sqrt(Math.max(0, l1 * l1 - x * x)); let p = dir(P, hair ? [q, .1, .35] : place === 'lap' ? [q, -.35, -.2] : place === 'thigh' ? [q * .6, 0, -.8] : [q, .1, -.55]); p = norm(sub(p, scale(a, dot(a, p)))); // the way the elbow points
    const end = add(from, scale(a, d)), turned = el => { const m = sub(sub(el, from), scale(a, dot(sub(el, from), a))); return Math.atan2(dot(a, cross(p, m)), dot(p, m)) * q; }, /* which turn an elbow at el has */ elbow = w => add(from, add(scale(a, x), scale(dir(rot(scale(a, w * q)), p), y))); let best = 1e9, over = 0, turn = set || 0; if (!hair && set === undefined) { const thick = this.contact.thick(e), o = [0, 0, 0, 0]; for (const w of [0, .2, -.2, .4, -.4, .65, -.65, .95, -.95]) { const m = elbow(w); let in_ = 0; for (const [i, t] of ALONG.entries()) if (in_ + Math.abs(w) * .004 < best - 1e-5 && /* already worse: no need to go on */ this.contact.now.surface.room(add(m, scale(sub(end, m), t)), P, o)) in_ = Math.max(in_, thick[i] - (place === 'lap' && t < .2 ? .012 : 0) /* a bent elbow is slimmer on the side of the body */ - o[0]); const bad = in_ + Math.abs(w) * .004; if (bad < best - 1e-5) { best = bad; turn = w; over = in_; } } } return { end, elbow, turned, turn, over };
  }
  /** Looks ahead: when somebody asks for another pose, other clothes or another body, the skeleton is put for a moment where it will stand in the end, the skirt is worked out for it (core/skirt.js), and then the hands that will lie on something begin to look for their place there (contact.js). P: the settings; calm: a pose is held and nobody gestures. */
  plan(P, calm) {
    const H = this.h, C = this.contact, K = H.skirt; P = within(P, K.dress); const to = Object.fromEntries(KEYS.map(k => [k, si(unit(k), +P?.[k] || 0)])), wear = H.shapeVersion + '/' + H.nGeo + '/' + H.extras.map(g => g.id + g.on), there = calm && !K.moving && !this.raw.push && KEYS.every(k => this.raw[k] === to[k]) /* on the way to another pose a hand looked for on legs and skirt as they are now would lie wrong in the end */, body = [...Object.keys(TRUNK), ...KEYS.filter(k => /[LR]$/.test(k) && k.slice(0, -1) in LEG)].map(k => to[k]).join(), need = [], goal = wear + body; this.to = to;
    // a slider that is dragged asks for another skirt in every picture: the first is worked out at once, the next only when nothing has changed for a moment
    this.since = (this.since ?? 9) + this.dt; if (this.asked !== goal) { this.asked = goal; this.hurry = this.since < .25; this.since = 0; } const other = !!K.dress && K.mark !== goal, sew = other && (!this.hurry || this.since > .15 || K.now); K.due = other && !sew;
    for (const [e, [s]] of SIDES.entries()) for (const place of PLACES) { const K = C.slot(e, place); if (!to[place + s]) { K.job = K.key = null; continue; } const hair = place === 'hair', base = hair ? H.shapeVersion + '/' + H.mane?.id : wear, key = [base, hair || body, hair || to['shrug' + s], to['grip' + s]].join(), S = there && !hair && !K.job && K.key === key ? C.trunk() : null; if (K.key !== key) { if (hair || !sew && !H.skirt.wait) need.push([e, place, key, base]); /* on the skirt as it will be there */ } else if (S && K.S.some((x, i) => Math.abs(x - S[i]) > .02)) { if ((K.off = (K.off || 0) + this.dt) > .5) { K.off = 0; H.lay.bare(() => this._ask(e, place, key, base)); } /* bent by something else than the pose, for more than a moment */ } else K.off = 0; }
    if (need.length || sew) {
      const p = H.pose, was = p.slice(), root = [...H.root], I = H.jointIndex, put = (n, v) => p.set(v, I[n] * 3), o = this._set(to); p.fill(0); H.root.fill(0); for (const n of ['spine_1', 'spine_2', 'spine_3']) put(n, [o.bend / 3, o.twist / 3, -o.lean / 3]); put('left_shoulder', [0, 0, this.arms.liftL]); put('right_shoulder', [0, 0, -this.arms.liftR]); H._rig('ahead'); if (sew) { K.sew(); K.mark = goal; }
      H.lay.bare(() => { for (const n of need) this._ask(...n); }); p.set(was); for (let c = 0; c < 3; c++) H.root[c] = root[c]; this._set(this.raw); H._rig(true);
    } C.work();
  }
  /** Has the clothes worked out for the pose somebody is on the way to (core/lay.js), as soon as it is known where the hands will lie: the skeleton is put there for a moment. stand(held): puts trunk and free arms into human.pose. */
  ahead(P, stand) {
    const H = this.h, C = this.contact, lay = H.lay; if (!lay.free) return; P = within(P, H.skirt.dress); const to = Object.fromEntries(KEYS.map(k => [k, si(unit(k), +P?.[k] || 0)])), key = lay._same() + KEYS.map(k => to[k]).join(); if (key !== this.wish) { this.wish = key; this.age = 0; } if (this.met === key) { const home = lay._same(); if (this.home !== home && lay.quiet > 1 && lay.holds) { this.home = home; this._there(Object.fromEntries(KEYS.map(k => [k, 0])), [], stand, true); } return; } /* with nothing else to do: for no pose at all, to which people always return */ if ((this.age += this.dt) < .1) return; /* not for every place of a slider that is dragged */
    const L = SIDES.map(([s], e) => { const n = PLACES.find(p => to[p + s]); return n && C.slot(e, n); }); if (L.some(K => K && (K.place === 'hair' || !K.show || K.job || !K.key))) return; this.met = key; this._there(to, L, stand);
  }
  /** That for the values `to` and the places L of the hands. */
  _there(to, L, stand, home) {
    const H = this.h, C = this.contact, p = H.pose, was = p.slice(), root = [...H.root], I = H.jointIndex; p.fill(0); this._set(to); stand(KEYS.some(k => to[k]) ? 1 : 0); H._rig('ahead');
    L.forEach((K, e) => { if (!K) return; const n = e ? 'right_' : 'left_', J = H.J[I[n + 'shoulder']], R = this._arm(e), from = xform(J, R.A), c = C.lie(K, this._bone(e, K.place)), { end, elbow, turn } = this._bow(e, K.place, from, c.at, R, H.J[0], K.show.turn); this._bones(J, R, from, elbow(turn), end, c.hand, K.show.share).forEach((b, i) => p.set(b, I[n + ['arm', 'elbow', 'hand'][i]] * 3)); });
    if (L.some(K => K)) H._rig('ahead'); H.lay.ahead(L.filter(K => K).map(K => [K, 1]), L.flatMap((K, e) => K ? [[this.palm(e), 1]] : []), home); p.set(was); for (let c = 0; c < 3; c++) H.root[c] = root[c]; this._set(this.raw); H._rig(true);
  }
  /** The middle of a hand as it stands now. */
  palm(e) { const { c, along } = this.contact._hand(e); return xform(this.h.J[e ? 15 : 11], c.map((x, i) => x + .035 * along[i])); }
  _ask(e, place, key, base) {
    const H = this.h, [s] = SIDES[e], R = this._arm(e), reach = R.l1 + R.l2, from = xform(H.J[H.jointIndex[(e ? 'right_' : 'left_') + 'shoulder']], R.A), P = H.J[0].slice(), T = this._bone(e, place), hair = place === 'hair', all = []; if (!hair) for (let i = 0; i <= MOST[place]; i++) all.push(this._aim(e, place, from, reach, i)); // as it stands now
    this.contact.ask(e, place, key, base, { aim: i => hair ? this._crown(e) : all[i], arm: (r, K, where) => { if (!where && !MOST[place]) return 0; const b = this._bow(e, place, from, r.w, R, P); if (!where) return b.over; const m = b.elbow(b.turn); return [m, b.end, b.turn, bent(norm(sub(m, from)), norm(sub(b.end, m)))]; }, most: MOST[place], grip: this.to['grip' + s], T });
  }
  /** Puts a hand on the knee, the thigh or the hip, or in the hair: turns for upper arm, forearm and hand, each against the bone before. J: matrix of the collarbone; now: what they would do otherwise, and do until a place has been found. The bends of the fingers are left in this.bends[e], and in this.held[e] how much of them counts.
      A hand that is to lie somewhere else waits a little off the place it has until the new one is found, and goes there directly. */
  rest(e, J, now) {
    const [s] = SIDES[e], C = this.contact, H = this.h, G = this.glides[e]; this.held[e] = 0; C.going[e] = false; for (const p of PLACES) C.slot(e, p).k = 0;
    const next = PLACES.find(p => p !== 'hair' && this.to[p + s]), N = next && C.slot(e, next), found = N?.show && N.key && (!N.job || G.K === N), v = clamp(PLACES.reduce((m, p) => p === 'hair' ? m : m + this.v[p + s], 0)); if (next && (!found || N.job)) C.going[e] = true;
    if (v < 1e-3) G.K = G.place = G.free = G.bent = G.w = G.share = null; else { if (found && G.K !== N) { if (!G.K) { G.on = 0; G.place = null; } G.K = N; G.wait = 0; }
      if (G.K) { const K = G.K, place = K.place, T = this._bone(e, place), lie = C.lie(K, T), waits = next && (!found || N.job && slack(K) > 0) /* the body leaves the loose cloth that was pressed for it, too */, far = !found && len(sub(lie.at, xform(J, this._arm(e).A))) > this._arm(e).reach * .97; G.wait = clamp((G.wait || 0) + (waits ? 1 : -1) * this.dt / .3); G.on = clamp(G.on + (waits && far ? -1 : 1) * this.dt / (waits ? .35 : .5)); if (G.on < 1) C.going[e] = true;
        const k = v * smooth(0, 1, G.on), [hand, at, bend] = this._glide(e, place, K, lie, T); const off = (slack(K) + (found ? 0 : .01)) * smooth(0, 1, G.wait); if (waits) G.up = Math.max(G.up, off); else if (!G.k) G.up = Math.min(G.up, off); /* called back to where it was */ K.k = k * (G.k && G.high ? smooth(.3, .7, 1 - G.k) : 1 - smooth(0, 1, G.wait)); /* how far the cloth gives way to it: before it comes down, and no more once it is off */ now = this._put(e, J, now, K, k, hand, at, bend, G.up); if (waits && !G.on) G.K = G.place = G.free = G.bent = G.w = G.share = null; } }
    const K = C.slot(e, 'hair'), x = clamp(this.v['hair' + s]); if (x < 1e-3) K.on = 0; else if (K.show && (K.on || !K.job)) { if (this.to['hair' + s] && K.on < 1) K.on = Math.min(1, K.on + this.dt / .5); const T = this._bone(e, 'hair'), c = C.lie(K, T); K.k = x * smooth(0, 1, K.on); now = this._put(e, J, now, K, K.k, c.hand, c.at, c.bend, 0); } if (this.to['hair' + s] && (K.on < 1 || K.job)) C.going[e] = true; return now;
  }
  /** The arm for a hand turned as `hand` with the wrist at `at`, by the share k of it; up: how far off that place. In between the wrist goes along a line in space, over what the straight line would run through; turning the joints by a share would take it anywhere. */
  _put(e, J, now, K, k, hand, at, bend, up) {
    const place = K.place, hair = place === 'hair', C = this.contact, L = this._arm(e), { A, E, W } = L, P = this.h.J[0], from = xform(J, A), G = this.glides[e], b = this.bends[e], h = this.held[e]; C.now = K; for (let i = 0; i < 15; i++) b[i] = h ? b[i] + (bend[i] - b[i]) * k : bend[i]; this.held[e] = 1 - (1 - h) * (1 - k);
    const out = scale(dir(hand, C._hand(e).palm), -1), R0 = mul(rotOf(J), rot(now[0])), el0 = add(from, dir(R0, sub(E, A))), R1 = mul(R0, rot(now[1])), at0 = add(el0, dir(R1, sub(W, E))), part = k < 1 && !hair; let to = add(at, scale(out, up)); if (part) { const d = len(sub(to, at0)), over = slack(K) * smooth(0, .15, 1 - k) * smooth(0, .3, k) + Math.min(.06, d * d / ROUND) * 4 * k * (1 - k); to = add(add(at0, scale(sub(to, at0), k)), scale(out, over)); const R2 = mul(R1, rot(now[2])); hand = mul(rot(scale(axisOf(mul(hand, flip(R2))), k)), R2); }
    const { end, elbow, turned, turn } = this._bow(e, place, from, to, L, P, K.show.turn); /* the cloth has given way to that elbow and to no other */ if (!hair && G.bent !== place) { if (G.bent && G.el) G.w = turned(xform(P, G.el)); /* each place counts it from another side: the elbow stays where it is */ G.bent = place; } if (!hair) G.w = G.w == null || Math.abs(turn - G.w) < .004 ? turn : G.w + (turn - G.w) * (1 - Math.exp(-this.dt * 9)); if (!hair && G.w !== turn) C.going[e] = true; let w = hair ? 0 : G.w; if (part) { if (G.free == null) { const d = turned(el0) - w; G.free = clamp(d - 2 * Math.PI * Math.round(d / (2 * Math.PI)), -1.2, 1.2); } /* once, as an arm that is nearly straight has its elbow now here, now there */ w += G.free * (1 - k); } else if (!hair) G.free = null; const el = elbow(w); if (!hair) G.el = back(P, el);
    const share = hair ? undefined : G.share = G.share == null || Math.abs(K.show.share - G.share) < .004 ? K.show.share : G.share + (K.show.share - G.share) * (1 - Math.exp(-this.dt * 9)) /* that of the place: with every breath the bend changes by two degrees, which rolled a nearly straight arm by twenty */, q = hair ? k : smooth(0, .35, k); /* how a free arm is turned about its own length is its own affair */ return this._bones(J, L, from, el, end, hand, share).map((b, i) => between(now[i], b, q));
  }
  /** The turns of arm, elbow and hand for an elbow at el and a wrist at end. J: the shoulder; hand: which way that points. */
  _bones(J, { A, E, W }, from, el, end, hand, share) {
    const u = sub(el, from), f = sub(end, el), flat = swing(sub(E, A), u), upper = mul(rot(scale(norm(u), this._hinge(flat, norm(u), norm(f), share))), flat); let fore = mul(swing(dir(upper, sub(W, E)), f), upper);
    const ax = norm(f), t = axisOf(mul(hand, flip(fore))), x = 2 * Math.atan(Math.tan(clamp(len(t), 0, 3.1) / 2) * dot(norm(t), ax)); fore = mul(rot(scale(ax, x)), fore); /* all of the turn of the hand happens in the forearm, along its length (core/between.js) */ const R = [rotOf(J), upper, fore, hand]; return [0, 1, 2].map(i => axisOf(mul(flip(R[i]), R[i + 1])));
  }
}
/** The smallest rotation from one direction to another. */
const swing = (a, b) => { a = norm(a); b = norm(b); const c = cross(a, b), l = len(c); return l < 1e-6 ? ident() : rot(scale(c, Math.atan2(l, dot(a, b)) / l)); };
const rotOf = m => { const o = Float32Array.from(m); o[12] = o[13] = o[14] = 0; return o; };
/** Controls for the panel, one group per part of the body. */
export const controls = () => { const C = (group, k, [label, min, max, unit, hint]) => ({ tab: 'Pose', group, key: F + k, label, type: 'range', min, max, step: unit ? .5 : .01, hint, show: v => unit ? `${Math.round(v)}${unit === '°' ? '°' : ' cm'}` : v.toFixed(2) }), all = (g, o, s = '', r = k => k) => Object.keys(o).map(k => C(g, r(k) + s, o[k])); return [...all('Hips and trunk', TRUNK), ...all('Head', HEAD), ...SIDES.flatMap(([s, n]) => all(`${n} leg`, LEG, s)), ...SIDES.flatMap(([s, n]) => all(`${n} arm`, ARM, s, k => k === 'lift' ? 'shrug' : k))]; };
