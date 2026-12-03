// Parametric fitting avatar built from client measurements. Original geometry,
// generated in code (no third-party avatar asset). World units: mm, Y up,
// +Z = front of the body, origin on the floor between the feet.
//
// What it approximates (shown in the UI):
//  - Torso cross-sections are stadiums (rounded rectangles) whose girth equals
//    the entered chest, waist and hip; depth is estimated from girth.
//  - Shoulders are a rounded bar whose width equals the shoulder measurement.
//  - Arms, legs, neck are tapered capsules; the head is a sphere.
//  - Heights of chest, waist, hip, knee etc. are fixed proportions of height.
//  - Not modelled: bust shape, posture, back curve, belly, asymmetry.

import { Measurements, bodyValue, isTaken } from '../core/measurements';
import { Sdf, buildSdf, sampleSdf } from './sdf';
import type { Rig } from './pose';

export type V3 = [number, number, number];

export interface Station {
  y: number;
  /** half length of the straight part of the stadium */
  l: number;
  r: number;
}

export interface Capsule {
  name: string;
  a: V3;
  b: V3;
  ra: number;
  rb: number;
}

export interface BodyModel {
  torso: Station[]; // ascending y
  top: { y: number; l: number; r: number };
  limbs: Capsule[];
  head: { c: V3; r: number };
  landmarks: {
    hpsY: number;
    shoulderY: number;
    chestY: number;
    waistY: number;
    hipY: number;
    armAngleDeg: number;
    armJointR: V3;
    armJointL: V3;
    armDirR: V3;
    armDirL: V3;
    maxHalfDepth: number;
    /** extra tape levels, only where those rounds were taken */
    tapes?: { y: number; girth: number }[];
  };
  /**
   * A realistic mannequin's surface (src/sim/mannequin.ts). When present the
   * cloth collides with it instead of the shapes above, which then only place
   * garments before sewing. Built from `surface` where the cloth is simulated
   * (ensureSdf), so the UI thread only sends the mesh.
   */
  sdf?: Sdf;
  surface?: { key: string; positions: Float32Array; triangles: Uint16Array };
  /** how the realistic mannequin bends, for poses (src/sim/pose.ts) */
  rig?: Rig;
}

const stadium = (girth: number, depth: number) => {
  const r = depth / 2;
  const l = Math.max(0, (girth - Math.PI * depth) / 4);
  return { l, r };
};

export function buildBody(m: Measurements, armAngleDeg = 22): BodyModel {
  const H = m.height;
  const hpsY = 0.818 * H;
  const topR = Math.max(60, 0.085 * m.chest);
  const topY = hpsY - topR; // centre line of the shoulder bar = shoulder tip height
  const topL = Math.max(10, m.shoulderWidth / 2 - topR);

  const st = (y: number, girth: number, depthRatio: number): Station => ({ y, ...stadium(girth, girth * depthRatio) });
  // body heights from the lengths taken (or their estimates: waist 0.62 H,
  // hip 0.52 H, crotch 0.47 H, knee 0.285 H, ankle 0.05 H), kept in order
  // (when none is taken the original expressions are used as they were: the
  // drape is sensitive to the last digit, and older projects must not change)
  const t = (...k: Parameters<typeof isTaken>[1][]) => k.some((x) => isTaken(m, x));
  const chestY = 0.72 * H;
  const waistY = t('shoulderToWaist') ? Math.min(chestY - 40, hpsY - bodyValue(m, 'shoulderToWaist')) : 0.62 * H;
  const hipY = t('shoulderToWaist', 'waistToHip') ? Math.min(waistY - 40, waistY - bodyValue(m, 'waistToHip')) : 0.52 * H;
  const crotchY = t('shoulderToWaist', 'waistToHip', 'rise') ? Math.min(hipY - 20, waistY - bodyValue(m, 'rise')) : 0.47 * H;
  const hipJointY = t('shoulderToWaist', 'waistToHip', 'rise') ? crotchY + 0.02 * H : 0.49 * H;
  const kneeY = t('shoulderToWaist', 'waistToHip', 'rise', 'waistToKnee') ? Math.min(crotchY - 150, waistY - bodyValue(m, 'waistToKnee')) : 0.285 * H;
  const ankleY = t('shoulderToWaist', 'waistToHip', 'rise', 'waistToKnee', 'trouserLength')
    ? Math.max(0.03 * H, Math.min(kneeY - 150, waistY - bodyValue(m, 'trouserLength') - 0.01 * H))
    : 0.05 * H;
  const torso: Station[] = [
    st(crotchY, 0.92 * m.hip, 0.3),
    st(hipY, m.hip, 0.29),
    st(waistY, m.waist, 0.27),
    st(chestY, m.chest, 0.25),
    st(0.755 * H, 0.98 * m.chest, 0.24),
  ];
  // rounds that only shape the body once they are taken
  const tapes: { y: number; girth: number }[] = [];
  if (isTaken(m, 'underBust')) tapes.push({ y: chestY - 0.4 * (chestY - waistY), girth: m.underBust! });
  if (isTaken(m, 'stomach')) tapes.push({ y: waistY - 0.35 * (waistY - hipY), girth: m.stomach! });
  for (const t of tapes) torso.push(st(t.y, t.girth, t.y > waistY ? 0.26 : 0.32));
  // blend into the shoulder bar so the loft is continuous
  torso.push({ y: topY, l: topL, r: topR });
  torso.sort((a, b) => a.y - b.y);

  const a = (armAngleDeg * Math.PI) / 180;
  // round sleeve and wrist (estimated from the chest when not taken); the elbow between them
  const rUpper = isTaken(m, 'bicep') ? m.bicep! / (2 * Math.PI) : 0.052 * m.chest;
  const rWrist = isTaken(m, 'wrist') ? m.wrist! / (2 * Math.PI) : 0.027 * m.chest;
  const rElbow = isTaken(m, 'bicep') || isTaken(m, 'wrist') ? rWrist + 0.48 * (rUpper - rWrist) : 0.04 * m.chest;
  const mkArm = (side: 1 | -1): Capsule[] => {
    const J: V3 = [side * (m.shoulderWidth / 2 - rUpper * 0.9), topY - 8, 0];
    const d: V3 = [side * Math.cos(a), -Math.sin(a), 0];
    const at = (t: number): V3 => [J[0] + d[0] * t, J[1] + d[1] * t, J[2] + d[2] * t];
    const upper = 0.46 * m.armLength;
    const fore = 0.54 * m.armLength;
    const E = at(upper);
    const Wr = at(upper + fore);
    const Hd = at(upper + fore + 0.1 * H);
    const s = side > 0 ? 'R' : 'L';
    return [
      { name: `upperArm${s}`, a: J, b: E, ra: rUpper, rb: rElbow },
      { name: `forearm${s}`, a: E, b: Wr, ra: rElbow, rb: rWrist },
      { name: `hand${s}`, a: Wr, b: Hd, ra: rWrist * 1.1, rb: rWrist * 0.9 },
    ];
  };
  const hipHalf = torso[1].l + torso[1].r;
  const rThigh = isTaken(m, 'thigh') ? m.thigh! / (2 * Math.PI) : 0.092 * m.hip;
  const rKnee = 0.058 * m.hip;
  const rAnkle = 0.036 * m.hip;
  const mkLeg = (side: 1 | -1): Capsule[] => {
    // legs a little apart (a relaxed stance), so trouser legs fit between them
    const x = side * (hipHalf * 0.48 + 22);
    const s = side > 0 ? 'R' : 'L';
    const Hp: V3 = [x, hipJointY, 0];
    const K: V3 = [x * 0.95, kneeY, 0];
    const A: V3 = [x * 0.95, ankleY, -10];
    return [
      { name: `thigh${s}`, a: Hp, b: K, ra: rThigh, rb: rKnee },
      { name: `shin${s}`, a: K, b: A, ra: rKnee, rb: rAnkle },
      { name: `foot${s}`, a: [A[0], 40, -20], b: [A[0] * 1.05, 35, 0.12 * H], ra: 40, rb: 32 },
    ];
  };
  const rNeck = m.neck / (2 * Math.PI);
  const neck: Capsule = { name: 'neck', a: [0, topY + topR * 0.5, -10], b: [0, 0.875 * H, 5], ra: rNeck, rb: rNeck * 0.95 };
  const armR = mkArm(1);
  const armL = mkArm(-1);
  return {
    torso,
    top: { y: topY, l: topL, r: topR },
    limbs: [...armR, ...armL, ...mkLeg(1), ...mkLeg(-1), neck],
    head: { c: [0, 0.932 * H, 12], r: 0.062 * H },
    landmarks: {
      hpsY,
      shoulderY: topY,
      chestY,
      waistY,
      hipY,
      armAngleDeg,
      armJointR: armR[0].a,
      armJointL: armL[0].a,
      armDirR: [Math.cos(a), -Math.sin(a), 0],
      armDirL: [-Math.cos(a), -Math.sin(a), 0],
      maxHalfDepth: Math.max(...torso.map((s) => s.r)),
      ...(tapes.length ? { tapes } : {}),
    },
  };
}

export function stationAt(body: BodyModel, y: number): Station | null {
  const t = body.torso;
  if (y < t[0].y || y > t[t.length - 1].y) return null;
  for (let i = 1; i < t.length; i++) {
    if (y <= t[i].y) {
      const s0 = t[i - 1];
      const s1 = t[i];
      const f = (y - s0.y) / (s1.y - s0.y || 1);
      const k = f * f * (3 - 2 * f); // smoothstep for a softer silhouette
      return { y, l: s0.l + (s1.l - s0.l) * k, r: s0.r + (s1.r - s0.r) * k };
    }
  }
  return null;
}

/** Torso girth at height y (mm), from the stadium model. */
export function girthAt(body: BodyModel, y: number): number {
  const s = stationAt(body, y);
  return s ? 4 * s.l + 2 * Math.PI * s.r : 0;
}

/**
 * Push point (x,y,z) out of the body by `thickness`. Returns penetration depth
 * resolved (0 if outside) and writes the corrected position into out[o..o+2].
 * Also writes the contact normal into nrm if provided.
 */
/** depth of the rounded seat that closes the hips below the lowest station */
const SEAT = 60;

// collide() works on these instead of allocating a closure per call: it runs
// for every cloth vertex in every substep, so it is the solver's hottest loop
let cx = 0, cy = 0, cz = 0, cres = 0;
let cnrm: number[] | undefined;
function push(nx: number, ny: number, nz: number, depth: number) {
  cx += nx * depth;
  cy += ny * depth;
  cz += nz * depth;
  if (depth > cres) cres = depth;
  if (cnrm) {
    cnrm[0] = nx;
    cnrm[1] = ny;
    cnrm[2] = nz;
  }
}

const grad = [0, 0, 0];
function collideSdf(sdf: Sdf, p: Float32Array, o: number, thickness: number, nrm?: number[]): number {
  const d = sampleSdf(sdf, p[o], p[o + 1], p[o + 2], grad);
  if (d >= thickness) return 0;
  const gl = Math.hypot(grad[0], grad[1], grad[2]);
  if (gl < 1e-6) return 0;
  const nx = grad[0] / gl, ny = grad[1] / gl, nz = grad[2] / gl;
  const pen = thickness - d;
  p[o] += nx * pen;
  p[o + 1] += ny * pen;
  p[o + 2] += nz * pen;
  if (nrm) {
    nrm[0] = nx;
    nrm[1] = ny;
    nrm[2] = nz;
  }
  return pen;
}

export function collide(body: BodyModel, p: Float32Array, o: number, thickness: number, nrm?: number[]): number {
  if (body.sdf) return collideSdf(body.sdf, p, o, thickness, nrm);
  cres = 0;
  cnrm = nrm;
  cx = p[o];
  cy = p[o + 1];
  cz = p[o + 2];
  // torso below the shoulder bar: horizontal stadium cross-section
  const top = body.top;
  const t0 = body.torso[0];
  if (cy < t0.y && cy > t0.y - SEAT) {
    // the hips close in a rounded seat below the lowest station, so cloth
    // passing under them (a trouser crotch) is not caught on an open edge:
    // push out sideways or down, whichever is shorter
    const qx = Math.max(-t0.l, Math.min(t0.l, cx));
    const dx = cx - qx;
    const d = Math.hypot(dx, cz);
    const R0 = t0.r + thickness;
    if (d < R0) {
      const ySurf = t0.y - SEAT * Math.sqrt(1 - (d / R0) ** 2);
      const down = cy - ySurf;
      const side = R0 * Math.sqrt(Math.max(0, 1 - ((t0.y - cy) / SEAT) ** 2)) - d;
      if (down > 0 && side > 0) {
        if (down < side) push(0, -1, 0, down);
        else if (d > 1e-6) push(dx / d, 0, cz / d, side);
      }
    }
  } else if (cy <= top.y) {
    const s = stationAt(body, cy);
    if (s) {
      const qx = Math.max(-s.l, Math.min(s.l, cx));
      const dx = cx - qx;
      const d = Math.hypot(dx, cz);
      const pen = s.r + thickness - d;
      if (pen > 0) {
        if (d > 1e-6) push(dx / d, 0, cz / d, pen);
        else push(0, 0, 1, pen);
      }
    }
  } else {
    // shoulder bar: capsule along X
    const qx = Math.max(-top.l, Math.min(top.l, cx));
    const dx = cx - qx;
    const dy = cy - top.y;
    const d = Math.hypot(dx, dy, cz);
    const pen = top.r + thickness - d;
    if (pen > 0 && d > 1e-6) push(dx / d, dy / d, cz / d, pen);
  }
  for (const c of body.limbs) {
    // most points are nowhere near a given limb: reject on its bounding box first
    const rr = Math.max(c.ra, c.rb) + thickness;
    if (cy > Math.max(c.a[1], c.b[1]) + rr || cy < Math.min(c.a[1], c.b[1]) - rr) continue;
    if (cx > Math.max(c.a[0], c.b[0]) + rr || cx < Math.min(c.a[0], c.b[0]) - rr) continue;
    if (cz > Math.max(c.a[2], c.b[2]) + rr || cz < Math.min(c.a[2], c.b[2]) - rr) continue;
    const abx = c.b[0] - c.a[0];
    const aby = c.b[1] - c.a[1];
    const abz = c.b[2] - c.a[2];
    const l2 = abx * abx + aby * aby + abz * abz;
    let t = ((cx - c.a[0]) * abx + (cy - c.a[1]) * aby + (cz - c.a[2]) * abz) / l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = cx - (c.a[0] + abx * t);
    const dy = cy - (c.a[1] + aby * t);
    const dz = cz - (c.a[2] + abz * t);
    const r = c.ra + (c.rb - c.ra) * t + thickness;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < r * r) {
      const d = Math.sqrt(d2);
      if (d > 1e-6) push(dx / d, dy / d, dz / d, r - d);
    }
  }
  {
    const h = body.head;
    const dx = cx - h.c[0];
    const dy = cy - h.c[1];
    const dz = cz - h.c[2];
    const d = Math.hypot(dx, dy, dz);
    const r = h.r + thickness;
    if (d < r && d > 1e-6) push(dx / d, dy / d, dz / d, r - d);
  }
  p[o] = cx;
  p[o + 1] = cy;
  p[o + 2] = cz;
  cnrm = undefined;
  return cres;
}

/** Penetration of a point into the body (positive = inside), ignoring thickness. */
export function penetration(body: BodyModel, x: number, y: number, z: number): number {
  const tmp = new Float32Array([x, y, z]);
  return collide(body, tmp, 0, 0);
}

let sdfCache: { key: string; sdf: Sdf } | null = null;
/** Builds the collision field of a realistic mannequin (once per body: the last one is kept). */
export function ensureSdf(body: BodyModel): BodyModel {
  if (!body.surface || body.sdf) return body;
  if (sdfCache?.key !== body.surface.key) sdfCache = { key: body.surface.key, sdf: buildSdf(body.surface.positions, body.surface.triangles) };
  body.sdf = sdfCache.sdf;
  return body;
}
