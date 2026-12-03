// Poses for the realistic mannequin: hands down, hands on hips, walking...
//
// Garments are always sewn on the figure in its fitting pose (arms held out,
// so sleeves can settle). The figure then moves into the chosen pose and the
// cloth goes with it: each body part turns about its joint (shoulder, elbow,
// wrist, hip, knee, ankle), and every vertex of the figure follows one or two
// parts as the fitting does (src/sim/mannequin.ts). Where a vertex follows a
// part and the part it hangs from (a shoulder: torso and upper arm), it turns
// about the joint by its share of the angle, so a joint bends instead of
// pinching. The cloth is carried along by the body part under it, a little at
// a time, and settles on the posed body between steps (src/sim/posing.ts).

import type { V3 } from './body';

export type ArmPose = 'out' | 'down' | 'hips' | 'forward' | 'raised' | 'swing';
export type Stance = 'standing' | 'step' | 'wide';

export interface PoseDef {
  id: string;
  label: string;
  /** what a tailor checks in it */
  hint: string;
  arms: ArmPose;
  stance: Stance;
}

export const POSES: PoseDef[] = [
  { id: 'fitting', label: 'Arms out (fitting)', hint: 'The pose garments are sewn on in: sleeves and underarms in full view.', arms: 'out', stance: 'standing' },
  { id: 'down', label: 'Hands down', hint: 'Relaxed, arms by the sides: how the garment really hangs, sleeve length and fall.', arms: 'down', stance: 'standing' },
  { id: 'hips', label: 'Hands on hips', hint: 'Elbows out: ease across the back and round the armhole.', arms: 'hips', stance: 'standing' },
  { id: 'forward', label: 'Arms forward', hint: 'Reaching forward: is there enough room across the back and at the elbow?', arms: 'forward', stance: 'standing' },
  { id: 'raised', label: 'Arms raised', hint: 'Reaching up: how far the hem rides up and whether the armhole pulls.', arms: 'raised', stance: 'standing' },
  { id: 'walk', label: 'Walking', hint: 'Mid stride: is the hem or slit wide enough to walk in?', arms: 'swing', stance: 'step' },
  { id: 'wide', label: 'Wide stance, hands on hips', hint: 'Feet apart: room through the seat, crotch and wrapper.', arms: 'hips', stance: 'wide' },
];

export const DEFAULT_POSE = 'fitting';
export const poseById = (id: string | undefined): PoseDef => POSES.find((p) => p.id === id) ?? POSES[0];

// ------------------------------------------------------------------ rig

/** body parts, as in the mannequin data */
export const SEGS = ['column', 'head', 'upperArm+', 'upperArm-', 'forearm+', 'forearm-', 'hand+', 'hand-', 'thigh+', 'thigh-', 'shin+', 'shin-', 'foot+', 'foot-'];
/** which part each part hangs from (-1: the torso is the root) */
export const PARENT = [-1, 0, 0, 0, 2, 3, 4, 5, 0, 0, 8, 9, 10, 11];

/** What posing needs to know about a fitted figure (fitting pose, mm). */
export interface Rig {
  segIndex: Uint8Array;
  segWeight: Uint8Array;
  /** joints on the fitted figure: shoulder, elbow, wrist, hip, knee, ankle (+ and - sides) and the neck */
  joints: Record<string, V3>;
  waistY: number;
  height: number;
}

/** joint each part turns about */
const PIVOT = ['neck', 'neck', 'shoulder+', 'shoulder-', 'elbow+', 'elbow-', 'wrist+', 'wrist-', 'hip+', 'hip-', 'knee+', 'knee-', 'ankle+', 'ankle-'];

/** A pose as numbers: a turn (unit quaternion x, y, z, w) for each part about its joint, and how far the whole figure drops. */
export interface PoseParams {
  q: number[][];
  lift: number;
}

export const restParams = (): PoseParams => ({ q: SEGS.map(() => [0, 0, 0, 1]), lift: 0 });

// ------------------------------------------------------------------ maths

type Q = number[];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);

function qAxis(axis: V3, angle: number): Q {
  const n = norm(axis);
  const s = Math.sin(angle / 2);
  return [n[0] * s, n[1] * s, n[2] * s, Math.cos(angle / 2)];
}
/** shortest turn taking unit vector u onto unit vector v */
function qArc(u: V3, v: V3): Q {
  const c = dot(u, v);
  if (c < -0.9999) {
    const ax = Math.abs(u[0]) < 0.9 ? cross(u, [1, 0, 0]) : cross(u, [0, 1, 0]);
    return qAxis(ax, Math.PI);
  }
  const k = cross(u, v);
  const q = [k[0], k[1], k[2], 1 + c];
  const l = Math.hypot(q[0], q[1], q[2], q[3]);
  return q.map((x) => x / l);
}
function qMul(a: Q, b: Q): Q {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}
const qInv = (a: Q): Q => [-a[0], -a[1], -a[2], a[3]];
function qRot(q: Q, v: V3): V3 {
  const u: V3 = [q[0], q[1], q[2]];
  const t = mul(cross(u, v), 2);
  return add(add(v, mul(t, q[3])), cross(u, t));
}
/** from a to b by f (shortest way) */
export function qSlerp(a: Q, b: Q, f: number): Q {
  let c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const bb = c < 0 ? b.map((x) => -x) : b;
  c = Math.abs(c);
  if (c > 0.9995) {
    const r = a.map((x, i) => x + (bb[i] - x) * f);
    const l = Math.hypot(r[0], r[1], r[2], r[3]);
    return r.map((x) => x / l);
  }
  const th = Math.acos(c);
  const s = Math.sin(th);
  const wa = Math.sin((1 - f) * th) / s, wb = Math.sin(f * th) / s;
  return a.map((x, i) => x * wa + bb[i] * wb);
}

/** 3x4 affine matrix, row major: [r00 r01 r02 tx, r10 r11 r12 ty, r20 r21 r22 tz] */
type M = Float64Array;
function mRot(q: Q, pivot: V3): M {
  const [x, y, z, w] = q;
  const m = new Float64Array(12);
  m[0] = 1 - 2 * (y * y + z * z); m[1] = 2 * (x * y - z * w); m[2] = 2 * (x * z + y * w);
  m[4] = 2 * (x * y + z * w); m[5] = 1 - 2 * (x * x + z * z); m[6] = 2 * (y * z - x * w);
  m[8] = 2 * (x * z - y * w); m[9] = 2 * (y * z + x * w); m[10] = 1 - 2 * (x * x + y * y);
  // p' = R (p - c) + c
  for (let r = 0; r < 3; r++) m[4 * r + 3] = pivot[r] - (m[4 * r] * pivot[0] + m[4 * r + 1] * pivot[1] + m[4 * r + 2] * pivot[2]);
  return m;
}
function mMul(a: M, b: M, out: M = new Float64Array(12)): M {
  for (let r = 0; r < 3; r++) {
    const a0 = a[4 * r], a1 = a[4 * r + 1], a2 = a[4 * r + 2];
    out[4 * r] = a0 * b[0] + a1 * b[4] + a2 * b[8];
    out[4 * r + 1] = a0 * b[1] + a1 * b[5] + a2 * b[9];
    out[4 * r + 2] = a0 * b[2] + a1 * b[6] + a2 * b[10];
    out[4 * r + 3] = a0 * b[3] + a1 * b[7] + a2 * b[11] + a[4 * r + 3];
  }
  return out;
}

// ------------------------------------------------------------------ applying a pose

/** world transform of every part */
function partMatrices(rig: Rig, P: PoseParams): M[] {
  const W: M[] = [];
  for (let s = 0; s < SEGS.length; s++) {
    const L = mRot(P.q[s], rig.joints[PIVOT[s]]);
    if (PARENT[s] < 0) {
      L[7] += P.lift;
      W.push(L);
    } else W.push(mMul(W[PARENT[s]], L));
  }
  return W;
}

/**
 * The transform of every vertex of the figure (3x4 each, from the fitting
 * pose to pose P). A vertex shared by a part and the part it hangs from turns
 * about the joint by its share; any other pair is blended.
 */
export function vertexMatrices(rig: Rig, P: PoseParams): Float32Array {
  const W = partMatrices(rig, P);
  const n = rig.segWeight.length;
  const out = new Float32Array(n * 12);
  const ident: Q = [0, 0, 0, 1];
  // shares are 0..255: cache the partial turns per part and share
  const cache = new Map<number, M>();
  const partial = (s: number, k: number): M => {
    const key = s * 256 + k;
    let m = cache.get(key);
    if (!m) {
      m = mMul(W[PARENT[s]], mRot(qSlerp(ident, P.q[s], k / 255), rig.joints[PIVOT[s]]));
      cache.set(key, m);
    }
    return m;
  };
  for (let i = 0; i < n; i++) {
    const a = rig.segIndex[2 * i], b = rig.segIndex[2 * i + 1];
    const ka = rig.segWeight[i];
    let m: M;
    if (ka === 255 || a === b) m = W[a];
    else if (PARENT[a] === b) m = partial(a, ka);
    else if (PARENT[b] === a) m = partial(b, 255 - ka);
    else {
      const wa = ka / 255;
      m = new Float64Array(12);
      for (let k = 0; k < 12; k++) m[k] = W[a][k] * wa + W[b][k] * (1 - wa);
    }
    out.set(m, 12 * i);
  }
  return out;
}

export function transformPoints(mats: Float32Array, src: Float32Array, out = new Float32Array(src.length)): Float32Array {
  const n = src.length / 3;
  for (let i = 0; i < n; i++) {
    const x = src[3 * i], y = src[3 * i + 1], z = src[3 * i + 2];
    const o = 12 * i;
    out[3 * i] = mats[o] * x + mats[o + 1] * y + mats[o + 2] * z + mats[o + 3];
    out[3 * i + 1] = mats[o + 4] * x + mats[o + 5] * y + mats[o + 6] * z + mats[o + 7];
    out[3 * i + 2] = mats[o + 8] * x + mats[o + 9] * y + mats[o + 10] * z + mats[o + 11];
  }
  return out;
}

export function interpolate(a: PoseParams, b: PoseParams, f: number): PoseParams {
  return { q: a.q.map((qa, s) => qSlerp(qa, b.q[s], f)), lift: a.lift + (b.lift - a.lift) * f };
}

// ------------------------------------------------------------------ solving a pose

/** widest the torso and legs reach on each side, by height (10 mm bands), for arms to clear them */
function sideProfile(rig: Rig, rest: Float32Array) {
  const n = rig.segWeight.length;
  const bands = Math.ceil(rig.height / 10) + 40;
  const out = [new Float32Array(bands), new Float32Array(bands)];
  for (let i = 0; i < n; i++) {
    const a = rig.segIndex[2 * i], b = rig.segIndex[2 * i + 1], wa = rig.segWeight[i] / 255;
    const armW = (a >= 2 && a <= 7 ? wa : 0) + (b >= 2 && b <= 7 ? 1 - wa : 0);
    if (armW > 0.05) continue;
    const x = rest[3 * i], y = rest[3 * i + 1];
    const k = Math.max(0, Math.min(bands - 1, Math.round(y / 10)));
    const side = x >= 0 ? 0 : 1;
    out[side][k] = Math.max(out[side][k], Math.abs(x));
  }
  return (side: 0 | 1, y: number) => {
    const k = Math.round(y / 10);
    let m = 0;
    for (let j = k - 2; j <= k + 2; j++) if (j >= 0 && j < bands) m = Math.max(m, out[side][j]);
    return m;
  };
}

/**
 * The numbers for pose `def` on this figure. Arms hanging down are kept just
 * clear of the hips and thighs (a full figure holds them further out); hands
 * on hips find the waist with the elbows out (two-bone reach).
 */
export function solvePose(rig: Rig, rest: Float32Array, def: PoseDef): PoseParams {
  const P = restParams();
  const J = rig.joints;
  const H = rig.height;
  const deg = Math.PI / 180;
  const wide = sideProfile(rig, rest);

  // ---- legs
  for (const [s, sx] of [['+', 1], ['-', -1]] as const) {
    const th = SEGS.indexOf(`thigh${s}`), sh = SEGS.indexOf(`shin${s}`), ft = SEGS.indexOf(`foot${s}`);
    let thigh: Q = [0, 0, 0, 1], knee: Q = [0, 0, 0, 1];
    if (def.stance === 'step') {
      // + leg forward, - leg back with the knee a little bent
      const fwd = sx > 0;
      thigh = qAxis([1, 0, 0], (fwd ? -17 : 11) * deg);
      knee = qAxis([1, 0, 0], (fwd ? 3 : 15) * deg);
    } else if (def.stance === 'wide') {
      thigh = qAxis([0, 0, 1], sx * 9 * deg);
      knee = qAxis([0, 0, 1], -sx * 3 * deg);
    }
    // the thigh turns about the hip, the shin turns again about the knee
    P.q[th] = thigh;
    P.q[sh] = knee;
    // the foot stays flat on the floor
    P.q[ft] = qInv(qMul(P.q[th], P.q[sh]));
  }
  // drop the figure so the lower foot stands on the floor
  if (def.stance !== 'standing') {
    const mats = vertexMatrices(rig, P);
    let low = Infinity, low0 = Infinity;
    const n = rig.segWeight.length;
    for (let i = 0; i < n; i++) {
      const a = rig.segIndex[2 * i];
      if (a !== 12 && a !== 13) continue;
      const o = 12 * i, x = rest[3 * i], y = rest[3 * i + 1], z = rest[3 * i + 2];
      low = Math.min(low, mats[o + 4] * x + mats[o + 5] * y + mats[o + 6] * z + mats[o + 7]);
      low0 = Math.min(low0, y);
    }
    P.lift = low0 - low;
  }

  // ---- arms
  for (const [s, sx, side] of [['+', 1, 0], ['-', -1, 1]] as const) {
    const ua = SEGS.indexOf(`upperArm${s}`), fa = SEGS.indexOf(`forearm${s}`), hd = SEGS.indexOf(`hand${s}`);
    const S = J[`shoulder${s}`], E = J[`elbow${s}`], Wr = J[`wrist${s}`];
    const u0 = norm(sub(E, S)), f0 = norm(sub(Wr, E));
    const l1 = len(sub(E, S)), l2 = len(sub(Wr, E));
    const X = (v: V3): V3 => [v[0] * sx, v[1], v[2]];
    /** turn the arm so the upper arm points along u and the forearm along f (world) */
    const aim = (u: V3, f: V3, hand?: V3) => {
      const qs = qArc(u0, norm(u));
      const fl = qRot(qInv(qs), norm(f));
      const qe = qArc(f0, fl);
      P.q[ua] = qs;
      P.q[fa] = qe;
      if (hand) {
        const hl = qRot(qInv(qMul(qs, qe)), norm(hand));
        P.q[hd] = qArc(f0, hl);
      }
    };
    /** arm hanging `out` degrees out from straight down, swung `swing` degrees forward, elbow bent `bend` degrees forward */
    const hangAt = (out: number, bend: number, swing = 0) => {
      const u: V3 = X([Math.sin(out * deg) * Math.cos(swing * deg), -Math.cos(out * deg) * Math.cos(swing * deg), Math.sin(swing * deg)]);
      aim(u, add(mul(u, Math.cos(bend * deg)), [0, 0, Math.sin(bend * deg)]));
    };
    if (def.arms === 'out') continue;
    if (def.arms === 'down' || def.arms === 'swing') {
      const swing = def.arms === 'swing' ? (sx > 0 ? -14 : 14) : 0;
      // the smallest angle out from the side at which the arm and hand clear the body by 12 mm
      let pick = 30;
      for (let a = 4; a <= 30; a += 1) {
        hangAt(a, 10, swing);
        const mats = vertexMatrices(rig, P);
        let ok = true;
        const n = rig.segWeight.length;
        for (let i = 0; i < n && ok; i++) {
          const k = rig.segIndex[2 * i];
          if (k !== ua && k !== fa && k !== hd) continue;
          if (rig.segWeight[i] < 250) continue;
          const o = 12 * i, x = rest[3 * i], y = rest[3 * i + 1], z = rest[3 * i + 2];
          const py = mats[o + 4] * x + mats[o + 5] * y + mats[o + 6] * z + mats[o + 7];
          if (py > S[1] - 0.09 * H) continue; // under the armpit the arm rests against the side
          const px = mats[o] * x + mats[o + 1] * y + mats[o + 2] * z + mats[o + 3];
          if (sx * px < wide(side, py - P.lift) + 12) ok = false;
        }
        if (ok) {
          pick = a;
          break;
        }
      }
      hangAt(pick, 10, swing);
    } else if (def.arms === 'forward') {
      aim(X([0.12, -0.18, 1]), X([0.04, -0.02, 1]));
    } else if (def.arms === 'raised') {
      aim(X([0.7, 0.7, 0.12]), X([0.6, 0.78, 0.15]));
    } else if (def.arms === 'hips') {
      // wrist just off the side of the waist, a little forward; elbow out and back
      const wy = rig.waistY + 0.012 * H;
      const T: V3 = [sx * (wide(side, wy - P.lift) + 50), wy + P.lift, 25];
      const St: V3 = [S[0], S[1] + P.lift, S[2]];
      let d = sub(T, St);
      let dl = len(d);
      const reach = Math.min(dl, (l1 + l2) * 0.985);
      d = mul(d, 1 / dl);
      dl = reach;
      const a = (l1 * l1 - l2 * l2 + dl * dl) / (2 * dl);
      const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
      const pole = X([1, 0.05, -0.55]);
      const perp = norm(sub(pole, mul(d, dot(pole, d))));
      const Ep = add(add(St, mul(d, a)), mul(perp, h));
      const Wp = add(St, mul(d, dl));
      // the hand rests on the hip, fingers forward and down
      aim(sub(Ep, St), sub(Wp, Ep), X([0.12, -1, 0.45]));
    }
  }
  return P;
}
