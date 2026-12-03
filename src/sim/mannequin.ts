// Realistic fitting mannequins: human figures of different African body types,
// bent and sized to the client's measurements.
//
// The figures come from scripts/mannequins/build.py (MakeHuman's CC0 base mesh
// and morph targets with the African ethnic targets; hair, eyes and colours are
// generated there). Each vertex is moved by one or two body parts (from the
// MakeHuman rig's weights):
//  - torso and neck: heights are mapped landmark to landmark (crotch, hip,
//    waist, bust, armpit, shoulder, neck) onto the measured body, and each
//    level is scaled round its centre so a tape round it reads the measured
//    girth (hip, waist, chest, neck; levels in between follow the avatar's
//    smooth girth curve). The figure keeps its own shape: where the volume sits
//    (bust, seat, belly) is the body type, how big it is is the client.
//  - arms and legs: each part is turned and stretched onto the matching part of
//    the measured avatar (so the arms hang at the fitting angle and reach the
//    measured length) and thickened to the avatar's limb size;
//  - head: scaled to the measured head round, top of the head at the height;
//  - hands and feet ride along.
// The cloth then collides with this surface itself (a distance field, sdf.ts),
// so garments drape over the bust, seat and belly the user sees.

import { BodyModel, V3, girthAt } from './body';
import { Measurements } from '../core/measurements';

export interface FigureLandmarks {
  H: number;
  crotch: number;
  hip: number;
  waist: number;
  underbust: number;
  chest: number;
  armpit: number;
  shoulder: number;
  hps: number;
  neckY: number;
  headJoint: V3;
  headTop: number;
  eyeY: number;
  girth: { hip: number; waist: number; chest: number; neck: number; head: number };
  profile: { y0: number; step: number; girth: number[]; z: number[] };
  joints: Record<string, V3>;
}

export interface FigureInfo {
  id: string;
  label: string;
  sex: 'female' | 'male';
  /** the figure's own measurements (mm), for "use this body's sizes" */
  typical: Measurements;
}

export interface Figure extends FigureInfo {
  landmarks: FigureLandmarks;
  limbs: Record<string, number[]>;
  eyeRadius: number;
  positions: Float32Array;
  /** signed distance to the underwear's edge, 128 + 4 * mm */
  underwear: Uint8Array;
}

export interface HairStyle {
  id: string;
  label: string;
  /** how strongly the scalp is painted hair colour (low cut = 1) */
  paint: number;
  /** hair thickness (1/3 mm) and shade (0..255) on a latitude/longitude grid round the head's centre (lat 0 = up, lon 0 = front) */
  nlat?: number;
  nlon?: number;
  thick?: Uint8Array;
  shade?: Uint8Array;
}

export interface MannequinData {
  vertexCount: number;
  triangles: Uint16Array;
  segIndex: Uint8Array;
  /** weight of the first part, 0..255 (the second gets the rest) */
  segWeight: Uint8Array;
  /** per vertex: scalp, brows, lips (0..255) */
  masks: Uint8Array;
  figures: Figure[];
  hair: { styles: HairStyle[] };
}

interface RawFigure {
  id: string;
  label: string;
  sex: 'female' | 'male';
  landmarks: FigureLandmarks;
  limbs: Record<string, number[]>;
  eyeRadius: number;
  typical: Measurements;
  positions: string;
  underwear: string;
}

interface RawData {
  vertexCount: number;
  triangles: string;
  segIndex: string;
  segWeight: string;
  masks: string;
  figures: RawFigure[];
  hair: { styles: { id: string; label: string; paint: number; nlat?: number; nlon?: number; thick?: string; shade?: string }[] };
}

function bytes(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
const i16 = (b64: string) => new Int16Array(bytes(b64).buffer);
const u16 = (b64: string) => new Uint16Array(bytes(b64).buffer);
const quarterMm = (a: Int16Array) => Float32Array.from(a, (v) => v / 4);

export function decodeMannequins(raw: RawData): MannequinData {
  return {
    vertexCount: raw.vertexCount,
    triangles: u16(raw.triangles),
    segIndex: bytes(raw.segIndex),
    segWeight: bytes(raw.segWeight),
    masks: bytes(raw.masks),
    figures: raw.figures.map((f) => ({ ...f, positions: quarterMm(i16(f.positions)), underwear: bytes(f.underwear) })),
    hair: {
      styles: raw.hair.styles.map((s) => ({
        id: s.id,
        label: s.label,
        paint: s.paint,
        nlat: s.nlat,
        nlon: s.nlon,
        thick: s.thick ? bytes(s.thick) : undefined,
        shade: s.shade ? bytes(s.shade) : undefined,
      })),
    },
  };
}

let loading: Promise<MannequinData> | null = null;
/** The figures are a separate ~2 MB chunk, loaded when first needed. */
export function loadMannequins(): Promise<MannequinData> {
  loading ??= import('../assets/mannequins/mannequins.json').then((m) => decodeMannequins((m.default ?? m) as unknown as RawData));
  return loading;
}

/** Figures shown in the picker before the data has loaded (same order and ids as the data). */
export const FIGURES: { id: string; label: string; sex: 'female' | 'male' }[] = [
  { id: 'f-slim', label: 'Slim', sex: 'female' },
  { id: 'f-average', label: 'Average', sex: 'female' },
  { id: 'f-curvy', label: 'Curvy (pear)', sex: 'female' },
  { id: 'f-full', label: 'Full figure', sex: 'female' },
  { id: 'f-mature', label: 'Mature (apple)', sex: 'female' },
  { id: 'm-slim', label: 'Slim', sex: 'male' },
  { id: 'm-athletic', label: 'Athletic', sex: 'male' },
  { id: 'm-average', label: 'Average', sex: 'male' },
  { id: 'm-big', label: 'Big man', sex: 'male' },
];

export const HAIR_STYLES: { id: string; label: string }[] = [
  { id: 'lowcut', label: 'Low cut' },
  { id: 'cornrows', label: 'Cornrows' },
  { id: 'afro', label: 'Afro' },
  { id: 'puff', label: 'Puff' },
  { id: 'bun', label: 'Sleek bun' },
  { id: 'shaved', label: 'Shaved' },
];

export const SKIN_TONES: { id: string; label: string; hex: string }[] = [
  { id: 'ebony', label: 'Ebony', hex: '#3a2219' },
  { id: 'espresso', label: 'Espresso', hex: '#4b2d21' },
  { id: 'mahogany', label: 'Mahogany', hex: '#5d3827' },
  { id: 'chestnut', label: 'Chestnut', hex: '#6e432e' },
  { id: 'umber', label: 'Umber', hex: '#805136' },
  { id: 'caramel', label: 'Caramel', hex: '#946040' },
  { id: 'honey', label: 'Honey', hex: '#a9744d' },
  { id: 'sand', label: 'Sand', hex: '#c08d62' },
];

export const HAIR_COLOURS: { id: string; label: string; hex: string }[] = [
  { id: 'black', label: 'Black', hex: '#141110' },
  { id: 'brown', label: 'Dark brown', hex: '#3a2418' },
  { id: 'auburn', label: 'Auburn', hex: '#5e2416' },
  { id: 'grey', label: 'Grey', hex: '#8d8984' },
];

// ---------------------------------------------------------------- fitting

const SEGS = ['column', 'head', 'upperArm+', 'upperArm-', 'forearm+', 'forearm-', 'hand+', 'hand-', 'thigh+', 'thigh-', 'shin+', 'shin-', 'foot+', 'foot-'];

type Fn = (p: V3) => V3;

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** rotation taking unit vector u onto unit vector v (Rodrigues), as a function */
function rotation(u: V3, v: V3): (p: V3) => V3 {
  const k = cross(u, v);
  const s = len(k);
  const c = dot(u, v);
  if (s < 1e-9) return (p) => p;
  const n = mul(k, 1 / s);
  return (p) => {
    const t = cross(n, p);
    const d = dot(n, p) * (1 - c);
    return [p[0] * c + t[0] * s + n[0] * d, p[1] * c + t[1] * s + n[1] * d, p[2] * c + t[2] * s + n[2] * d];
  };
}

/** piecewise linear through sorted (x, y) knots, extended past the ends with the end slopes */
function piecewise(xs: number[], ys: number[]) {
  return (x: number) => {
    let i = 1;
    while (i < xs.length - 1 && x > xs[i]) i++;
    const f = (x - xs[i - 1]) / (xs[i] - xs[i - 1] || 1);
    return ys[i - 1] + f * (ys[i] - ys[i - 1]);
  };
}

/** through sorted knots, easing in and out of each (flat at every knot), constant past the ends */
function smoothKnots(xs: number[], ys: number[]) {
  return (x: number) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[xs.length - 1]) return ys[ys.length - 1];
    let i = 1;
    while (x > xs[i]) i++;
    const f = (x - xs[i - 1]) / (xs[i] - xs[i - 1] || 1);
    return ys[i - 1] + (ys[i] - ys[i - 1]) * f * f * (3 - 2 * f);
  };
}

export interface FittedMannequin {
  figure: Figure;
  /** fitted vertex positions (mm, world) */
  positions: Float32Array;
  /** shoulder joints (+X, -X) and the high point of the shoulder, on the fitted body */
  armJoints: [V3, V3];
  hpsY: number;
  /** where the hair frame maps to on this head */
  headFrame: { c: V3; half: V3; top: number };
  eyes: { c: V3; r: number }[];
  /** joints on the fitted body (shoulder, elbow, wrist, hip, knee, ankle on the + and - sides; neck), for posing */
  joints: Record<string, V3>;
}

/** Sizes and poses a figure onto the measured avatar. */
export function fitFigure(data: MannequinData, fig: Figure, body: BodyModel, m: Measurements): FittedMannequin {
  const L = fig.landmarks;
  const B = body.landmarks;
  const H = m.height;
  const kH = H / L.H;
  const limb = (n: string) => body.limbs.find((c) => c.name === n)!;
  const sh = m.head / L.girth.head;
  const headJointT = H - (L.headTop - L.headJoint[1]) * sh;

  // heights: figure landmark -> avatar landmark
  const ys = [L.crotch, L.hip, L.waist, L.chest, L.armpit, L.shoulder, L.hps, L.headJoint[1]];
  // above the bust the figure keeps its own proportions (neck length, shoulder height):
  // the avatar's landmarks there are then moved to match (mannequinBody)
  const yt = [body.torso[0].y, B.hipY, B.waistY, B.chestY, Math.max(B.chestY + 10, L.armpit * kH), L.shoulder * kH, L.hps * kH, headJointT];
  for (let i = 1; i < yt.length; i++) yt[i] = Math.max(yt[i], yt[i - 1] + 5);
  const Y = piecewise(ys, yt);

  // girth ratio by figure height, from the figure's profile
  const P = L.profile;
  const n = P.girth.length;
  const ratio = new Float32Array(n);
  const neckR = m.neck / L.girth.neck;
  const topY = body.top.y;
  const shR = m.shoulderWidth / fig.typical.shoulderWidth;
  for (let i = 0; i < n; i++) {
    const y = P.y0 + i * P.step;
    const gs = P.girth[i];
    const t = Y(y);
    let r = gs > 0 ? girthAt(body, Math.min(t, topY - 1)) / gs : 1;
    if (!(r > 0)) r = 1;
    // across the shoulders: the measured shoulder width
    const ks = Math.min(1, Math.max(0, (y - L.chest) / Math.max(10, L.shoulder - L.chest)));
    r = r + (shR - r) * ks * ks * (3 - 2 * ks);
    // through the neck: the measured neck round
    const k = Math.min(1, Math.max(0, (y - L.hps) / Math.max(10, L.neckY - L.hps)));
    r = r + (neckR - r) * k * k * (3 - 2 * k);
    ratio[i] = Math.min(2.2, Math.max(0.45, r));
  }
  // smooth the ratios a little: the profile is measured on a mesh
  const sm = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0, c = 0;
    for (let j = Math.max(0, i - 3); j <= Math.min(n - 1, i + 3); j++) { s += ratio[j]; c++; }
    sm[i] = s / c;
  }
  ratio.set(sm);
  const at = (arr: ArrayLike<number>, y: number) => {
    const f = Math.min(n - 1, Math.max(0, (y - P.y0) / P.step));
    const i = Math.min(n - 2, Math.floor(f));
    return arr[i] + (arr[i + 1] - arr[i]) * (f - i);
  };
  const zc = (y: number) => at(P.z, y);
  const column: Fn = (p) => {
    const r = at(ratio, p[1]);
    const c = zc(p[1]);
    return [p[0] * r, Y(p[1]), (p[2] - c) * r + c * kH];
  };
  const hj = L.headJoint;
  const hjT = column(hj);
  const head: Fn = (p) => add(hjT, mul(sub(p, hj), sh));

  const J = L.joints;
  /** a limb part from source joints a..b onto a target segment from `from`, along the avatar's capsule direction */
  const limbFn = (seg: string, a: string, b: string, cap: string, from: V3, end?: V3) => {
    const as = J[a], bs = J[b];
    const c = limb(cap);
    const us0 = sub(bs, as);
    const ls = len(us0);
    const us = mul(us0, 1 / ls);
    const tb = end ?? add(from, sub(c.b, c.a));
    const ut0 = sub(tb, from);
    const lt = len(ut0);
    const ut = mul(ut0, 1 / lt);
    const rot = rotation(us, ut);
    const prof = fig.limbs[seg];
    const srcR = (t: number) => {
      const f = Math.min(7, Math.max(0, t * 8 - 0.5));
      const i = Math.min(6, Math.floor(f));
      return prof[i] + (prof[i + 1] - prof[i]) * (f - i);
    };
    const fn: Fn = (p) => {
      const d = sub(p, as);
      const ax = dot(d, us);
      const t = ax / ls;
      const tc = Math.min(1, Math.max(0, t));
      const rad = sub(d, mul(us, ax));
      const k = Math.min(1.8, Math.max(0.6, (c.ra + (c.rb - c.ra) * tc) / srcR(tc)));
      return add(from, rot(add(mul(us, t * lt), mul(rad, k))));
    };
    return { fn, rot, ls, lt, at: tb, as: bs };
  };
  const fns: Fn[] = new Array(SEGS.length);
  fns[0] = column;
  fns[1] = head;
  const kFoot = Math.min(1.25, Math.max(0.8, kH));
  const armJoints: [V3, V3] = [column(J['l-shoulder']), column(J['r-shoulder'])];
  const joints: Record<string, V3> = { neck: column(J['neck']) };
  for (const [s, side, cs] of [['+', 'l', 'R'], ['-', 'r', 'L']] as const) {
    // each limb starts where the torso carries its joint, so shoulder and hip stay joined
    const ua = limbFn(`upperArm${s}`, `${side}-shoulder`, `${side}-elbow`, `upperArm${cs}`, column(J[`${side}-shoulder`]));
    const fa = limbFn(`forearm${s}`, `${side}-elbow`, `${side}-hand`, `forearm${cs}`, ua.at);
    const th = limbFn(`thigh${s}`, `${side}-upper-leg`, `${side}-knee`, `thigh${cs}`, column(J[`${side}-upper-leg`]));
    // the ankle over the avatar's, at the figure's ankle height so the feet stand on the floor
    const A = limb(`shin${cs}`).b;
    const sn = limbFn(`shin${s}`, `${side}-knee`, `${side}-ankle`, `shin${cs}`, th.at, [A[0], J[`${side}-ankle`][1] * kFoot, A[2]]);
    joints[`shoulder${s}`] = column(J[`${side}-shoulder`]);
    joints[`elbow${s}`] = ua.at;
    joints[`wrist${s}`] = fa.at;
    joints[`hip${s}`] = column(J[`${side}-upper-leg`]);
    joints[`knee${s}`] = th.at;
    joints[`ankle${s}`] = sn.at;
    fns[SEGS.indexOf(`upperArm${s}`)] = ua.fn;
    fns[SEGS.indexOf(`forearm${s}`)] = fa.fn;
    fns[SEGS.indexOf(`thigh${s}`)] = th.fn;
    fns[SEGS.indexOf(`shin${s}`)] = sn.fn;
    // the hand turns with the forearm and keeps its size relative to the arm
    const kHand = Math.min(1.25, Math.max(0.8, fa.lt / fa.ls));
    fns[SEGS.indexOf(`hand${s}`)] = (p) => add(fa.at, fa.rot(mul(sub(p, fa.as), kHand)));
    // the foot stays flat on the floor under the ankle
    fns[SEGS.indexOf(`foot${s}`)] = (p) => add(sn.at, mul(sub(p, sn.as), kFoot));
  }

  const N = data.vertexCount;
  const src = fig.positions;
  const out = new Float32Array(N * 3);
  /** how much each vertex belongs to an arm or hand (not measured by the tape) */
  const armW = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const p: V3 = [src[3 * i], src[3 * i + 1], src[3 * i + 2]];
    const s0 = data.segIndex[2 * i], s1 = data.segIndex[2 * i + 1];
    const w0 = data.segWeight[i] / 255;
    const a = fns[s0](p);
    let q = a;
    if (w0 < 0.999) {
      const b = fns[s1](p);
      q = add(mul(a, w0), mul(b, 1 - w0));
    }
    armW[i] = (s0 >= 2 && s0 <= 7 ? w0 : 0) + (s1 >= 2 && s1 <= 7 ? 1 - w0 : 0);
    out[3 * i] = q[0];
    out[3 * i + 1] = q[1];
    out[3 * i + 2] = q[2];
  }

  // Tape check: the blend of torso and limbs leaves the girths a little off.
  // Scale each level round its centre until a tape at the avatar's hip, waist
  // and chest lines reads the measurement (a few passes; fading out above and below).
  const levels = [
    { y: B.hipY, want: m.hip },
    { y: B.waistY, want: m.waist },
    { y: B.chestY, want: m.chest },
    ...(B.tapes ?? []).map((t) => ({ y: t.y, want: t.girth })),
  ].sort((a, b) => a.y - b.y);
  for (let pass = 0; pass < 4; pass++) {
    const ky: number[] = [body.torso[0].y - 150];
    const kf: number[] = [1];
    const kz: number[] = [0];
    for (const lv of levels) {
      const { girth, zMid } = levelOf(data, out, armW, lv.y);
      ky.push(lv.y);
      kf.push(girth > 0 ? lv.want / girth : 1);
      kz.push(zMid);
    }
    ky.push(B.armJointR[1]);
    kf.push(1);
    kz.push(kz[kz.length - 1]);
    kz[0] = kz[1];
    const fy = smoothKnots(ky, kf);
    const zy = smoothKnots(ky, kz);
    for (let i = 0; i < N; i++) {
      const y = out[3 * i + 1];
      if (y < ky[0] || y > ky[ky.length - 1]) continue;
      const f = 1 + (fy(y) - 1) * (1 - armW[i]);
      const z0 = zy(y);
      out[3 * i] *= f;
      out[3 * i + 2] = z0 + (out[3 * i + 2] - z0) * f;
    }
  }
  const minY = 0;

  const headFrame = frameOfHead(data, out);
  const eyes = (['l-eye', 'r-eye'] as const).map((k) => {
    const c = head(J[k]);
    c[1] -= minY;
    return { c, r: fig.eyeRadius * sh };
  });
  return { figure: fig, positions: out, headFrame, eyes, armJoints, hpsY: Y(L.hps), joints };
}

/**
 * Tape round the body at height y: the convex hull of where the plane cuts the
 * surface, leaving out arms and hands. Also the middle of the section's depth.
 */
function levelOf(data: MannequinData, pos: Float32Array, armW: Float32Array, y: number) {
  const pts: [number, number][] = [];
  let zl = Infinity, zh = -Infinity;
  const T = data.triangles;
  for (let t = 0; t < T.length; t += 3) {
    const a = T[t], b = T[t + 1], c = T[t + 2];
    if (armW[a] + armW[b] + armW[c] >= 1.5) continue;
    const ya = pos[3 * a + 1], yb = pos[3 * b + 1], yc = pos[3 * c + 1];
    if ((ya < y && yb < y && yc < y) || (ya > y && yb > y && yc > y)) continue;
    for (const [i, j] of [[a, b], [b, c], [c, a]]) {
      const yi = pos[3 * i + 1], yj = pos[3 * j + 1];
      if ((yi - y) * (yj - y) > 0 || yi === yj) continue;
      const f = (y - yi) / (yj - yi);
      const x = pos[3 * i] + f * (pos[3 * j] - pos[3 * i]);
      const z = pos[3 * i + 2] + f * (pos[3 * j + 2] - pos[3 * i + 2]);
      pts.push([x, z]);
      zl = Math.min(zl, z);
      zh = Math.max(zh, z);
    }
  }
  return { girth: hullPerimeter(pts), zMid: pts.length ? (zl + zh) / 2 : 0 };
}

/** arm and hand share of each vertex */
export function armWeights(data: MannequinData): Float32Array {
  const w = new Float32Array(data.vertexCount);
  for (let i = 0; i < data.vertexCount; i++) {
    const s0 = data.segIndex[2 * i], s1 = data.segIndex[2 * i + 1], w0 = data.segWeight[i] / 255;
    w[i] = (s0 >= 2 && s0 <= 7 ? w0 : 0) + (s1 >= 2 && s1 <= 7 ? 1 - w0 : 0);
  }
  return w;
}

/** centre and half size of the top of the head (above the eyes), as the hair was built on */
export function frameOfHead(data: MannequinData, pos: Float32Array): { c: V3; half: V3; top: number } {
  const ys: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i < data.vertexCount; i++) {
    const s0 = data.segIndex[2 * i], w = data.segWeight[i] / 255;
    const hw = (s0 === 1 ? w : 0) + (data.segIndex[2 * i + 1] === 1 ? 1 - w : 0);
    if (hw > 0.5) {
      idx.push(i);
      ys.push(pos[3 * i + 1]);
    }
  }
  const sorted = [...ys].sort((a, b) => a - b);
  const eye = sorted[Math.floor(0.55 * (sorted.length - 1))];
  const lo: V3 = [Infinity, Infinity, Infinity];
  const hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (const i of idx) {
    if (pos[3 * i + 1] <= eye) continue;
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], pos[3 * i + k]);
      hi[k] = Math.max(hi[k], pos[3 * i + k]);
    }
  }
  // c sits at eye level, so c + half is not the crown: keep the top itself
  return { c: [0, eye, (lo[2] + hi[2]) / 2], half: [(hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2, (hi[2] - lo[2]) / 2], top: hi[1] };
}

/** Tape round the fitted body at height y, as a tailor measures it (arms left out). */
export function fittedGirth(data: MannequinData, pos: Float32Array, y: number): number {
  return levelOf(data, pos, armWeights(data), y).girth;
}

export function hullPerimeter(pts: [number, number][]): number {
  if (pts.length < 3) return 0;
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: number[][] = [], hi: number[][] = [];
  for (const q of p) {
    while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop();
    lo.push(q);
  }
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (hi.length >= 2 && cr(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop();
    hi.push(q);
  }
  const h = [...lo.slice(0, -1), ...hi.slice(0, -1)];
  let s = 0;
  for (let i = 0; i < h.length; i++) {
    const a = h[i], b = h[(i + 1) % h.length];
    s += Math.hypot(a[0] - b[0], a[1] - b[1]);
  }
  return s;
}

/**
 * The avatar for the sim when a realistic figure is chosen: the measured
 * avatar's landmarks (garments are placed from them) with the fitted figure's
 * surface as the collision body, and its head for caps.
 */
export function mannequinBody(body: BodyModel, fit: FittedMannequin, data: MannequinData, m: Measurements): BodyModel {
  // garments start clear of the deepest part of the torso (a bust or belly may stand out past the avatar's)
  let maxZ = body.landmarks.maxHalfDepth;
  const L = body.landmarks;
  for (let i = 0; i < data.vertexCount; i++) {
    const y = fit.positions[3 * i + 1];
    if (y > body.torso[0].y && y < L.shoulderY && data.segIndex[2 * i] === 0) maxZ = Math.max(maxZ, Math.abs(fit.positions[3 * i + 2]));
  }
  const r = m.head / (2 * Math.PI);
  const top = fit.headFrame.top;
  return {
    ...body,
    head: { c: [0, top - r * 1.05, fit.headFrame.c[2]], r: r * 1.05 },
    landmarks: {
      ...L,
      maxHalfDepth: maxZ,
      hpsY: fit.hpsY,
      shoulderY: fit.armJoints[0][1],
      armJointR: fit.armJoints[0],
      armJointL: fit.armJoints[1],
    },
    surface: { key: `${fit.figure.id}|${JSON.stringify(m)}|${body.landmarks.armAngleDeg}`, positions: fit.positions, triangles: data.triangles },
    rig: { segIndex: data.segIndex, segWeight: data.segWeight, joints: fit.joints, waistY: L.waistY, height: m.height },
  };
}

export interface AvatarLookSettings {
  /** 'simple' (the original shape), 'auto' (by garment), or a figure id */
  figure?: string;
  skin?: string;
  hair?: string;
  hairColour?: string;
}

/** The figure shown: 'auto' picks a woman for women's garments and a man otherwise. */
export function resolveFigure(a: AvatarLookSettings, garment: string): string {
  const f = a.figure ?? 'auto';
  if (f !== 'auto') return f;
  return garment === 'iro-buba' || garment === 'parts' ? 'f-average' : 'm-average';
}

export function resolveLook(a: AvatarLookSettings, figureId: string): { skin: string; hair: string; hairColour: string } {
  const female = figureId.startsWith('f-');
  return {
    skin: SKIN_TONES.find((t) => t.id === a.skin)?.hex ?? SKIN_TONES[2].hex,
    hair: a.hair ?? (female ? 'puff' : 'lowcut'),
    hairColour: HAIR_COLOURS.find((c) => c.id === a.hairColour)?.hex ?? HAIR_COLOURS[0].hex,
  };
}

/**
 * The hair as a shell round this fitted head: in each direction from the head's
 * centre, the scalp's radius - 3 mm + the style's thickness. Where the style has
 * no hair the shell would sit inside the skin, so those triangles are left out.
 */
export function hairShell(data: MannequinData, fit: FittedMannequin, style: HairStyle): { positions: Float32Array; triangles: Uint32Array; shade: Float32Array; alpha: Float32Array; soft: boolean } | null {
  const { nlat, nlon, thick, shade } = style;
  if (!nlat || !nlon || !thick || !shade) return null;
  const c = fit.headFrame.c;
  const pos = fit.positions;
  const R = new Float32Array(nlat * nlon);
  const has = new Uint8Array(nlat * nlon);
  for (let i = 0; i < data.vertexCount; i++) {
    const s0 = data.segIndex[2 * i], s1 = data.segIndex[2 * i + 1], w = data.segWeight[i] / 255;
    const y = pos[3 * i + 1];
    const up = y > c[1] - 120 ? 1 : 0;
    const k = (s0 === 1 ? w : s0 === 0 ? w * up : 0) + (s1 === 1 ? 1 - w : s1 === 0 ? (1 - w) * up : 0);
    if (k <= 0.3) continue;
    const dx = pos[3 * i] - c[0], dy = y - c[1], dz = pos[3 * i + 2] - c[2];
    const r = Math.hypot(dx, dy, dz);
    const lat = Math.acos(Math.max(-1, Math.min(1, dy / r)));
    const lon = Math.atan2(dx, dz);
    const a = Math.min(nlat - 1, Math.floor((lat / Math.PI) * nlat));
    const b = Math.floor(((lon + Math.PI) / (2 * Math.PI)) * nlon) % nlon;
    const id = a * nlon + b;
    if (r > R[id]) R[id] = r;
    has[id] = 1;
  }
  const at = (a: number, b: number) => Math.min(nlat - 1, Math.max(0, a)) * nlon + ((b + nlon) % nlon);
  for (let it = 0; it < 40; it++) {
    let empty = false;
    const next = R.slice();
    const nh = has.slice();
    for (let a = 0; a < nlat; a++)
      for (let b = 0; b < nlon; b++) {
        const id = a * nlon + b;
        if (has[id]) continue;
        empty = true;
        let sum = 0, n = 0;
        for (const [da, db] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const j = at(a + da, b + db);
          if (has[j]) (sum += R[j]), n++;
        }
        if (n) (next[id] = sum / n), (nh[id] = 1);
      }
    R.set(next);
    has.set(nh);
    if (!empty) break;
  }
  // the scalp's radius from scattered vertices is noisy cell to cell, and where the
  // hair is thin that noise is the hairline's outline: smooth it over ~10 degrees
  const rPasses = Math.max(2, Math.round(nlat / 10));
  for (let pass = 0; pass < rPasses; pass++) {
    const src = R.slice();
    for (let a = 0; a < nlat; a++)
      for (let b = 0; b < nlon; b++)
        R[a * nlon + b] = (4 * src[a * nlon + b] + src[at(a + 1, b)] + src[at(a - 1, b)] + src[at(a, b + 1)] + src[at(a, b - 1)]) / 8;
  }
  const n = nlat * nlon;
  // The hairline: a thickness that jumps from nothing to full at one grid cell
  // stands up as a wall with a stepped outline (a helmet). Blurred, the hair
  // thins to nothing over a few millimetres and the shell slides under the skin
  // along a smooth line between the grid points, as a real hairline does.
  // (a blurred map of where there is hair scales the thickness down at its
  // edge only, so fine patterns inside it, such as cornrows, are kept)
  const T0 = new Float32Array(n);
  for (let i = 0; i < n; i++) T0[i] = thick[i] / 3;
  let M = new Float32Array(n);
  for (let i = 0; i < n; i++) M[i] = T0[i] > 1 ? 1 : 0;
  for (let pass = 0; pass < Math.max(3, Math.round(nlat / 16)); pass++) {
    const src = M;
    M = new Float32Array(n);
    for (let a = 0; a < nlat; a++)
      for (let b = 0; b < nlon; b++) {
        let sum = 0, w = 0;
        for (let da = -1; da <= 1; da++)
          for (let db = -1; db <= 1; db++) {
            const k = da === 0 && db === 0 ? 4 : da === 0 || db === 0 ? 2 : 1;
            sum += k * src[at(a + da, b + db)];
            w += k;
          }
        M[a * nlon + b] = sum / w;
      }
  }
  // close-cut hair (cornrows, a bun's pulled-back sides) fades out at its edge; thick
  // hair (an afro, a puff) is a mass, and seen through it would look grey
  let sumT = 0, hairN = 0;
  for (let i = 0; i < n; i++) if (T0[i] > 1) (sumT += T0[i]), hairN++;
  const fade = hairN > 0 && sumT / hairN < 15;
  const TH = new Float32Array(n);
  // at the very edge it is under 3 mm and the shell lies under the skin: the line where it comes out is smooth
  for (let i = 0; i < n; i++) TH[i] = T0[i] * Math.min(1, Math.max(0, (M[i] - 0.3) / 0.55));
  const P = new Float32Array((n + 2) * 3);
  const S = new Float32Array(n + 2);
  const vis = new Uint8Array(n + 2);
  const A = new Float32Array(n + 2);
  let topR = 0, topT = 0, botR = 0;
  for (let a = 0; a < nlat; a++) {
    const la = ((a + 0.5) / nlat) * Math.PI;
    for (let b = 0; b < nlon; b++) {
      const lo = ((b + 0.5) / nlon) * 2 * Math.PI - Math.PI;
      const id = a * nlon + b;
      const t = TH[id];
      const rr = R[id] - 3 + t;
      P[3 * id] = c[0] + rr * Math.sin(la) * Math.sin(lo);
      P[3 * id + 1] = c[1] + rr * Math.cos(la);
      P[3 * id + 2] = c[2] + rr * Math.sin(la) * Math.cos(lo);
      S[id] = shade[id] / 255;
      // the hair's edge is see-through: the shell fades onto the painted scalp
      A[id] = fade ? Math.min(1, Math.max(0, (M[id] - 0.3) / 0.5)) : 1;
      vis[id] = t > 0.4 ? 1 : 0;
      if (a === 0) (topR += R[id] / nlon), (topT += t / nlon);
      if (a === nlat - 1) botR += R[id] / nlon;
    }
  }
  P.set([c[0], c[1] + topR - 3 + topT, c[2]], 3 * n);
  P.set([c[0], c[1] - botR + 3, c[2]], 3 * (n + 1));
  A[n] = 1;
  A[n + 1] = 1;
  S[n] = S[0];
  S[n + 1] = S[n - 1];
  vis[n] = topT > 1 ? 1 : 0;
  const T: number[] = [];
  const tri = (i: number, j: number, k: number) => {
    if (vis[i] || vis[j] || vis[k]) T.push(i, j, k);
  };
  for (let a = 0; a < nlat - 1; a++)
    for (let b = 0; b < nlon; b++) {
      const p = a * nlon + b, q = a * nlon + ((b + 1) % nlon);
      tri(p, p + nlon, q);
      tri(q, p + nlon, q + nlon);
    }
  for (let b = 0; b < nlon; b++) {
    tri(n, b, (b + 1) % nlon);
    const p = (nlat - 1) * nlon;
    tri(n + 1, p + ((b + 1) % nlon), p + b);
  }
  return { positions: P, triangles: Uint32Array.from(T), shade: S, alpha: A, soft: fade };
}
