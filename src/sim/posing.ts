// Moves the draped cloth with the mannequin from one pose to another.
//
// The figure turns into the new pose in small steps. At each step every cloth
// point is carried by the body part nearest to it (the same turn about the
// shoulder, elbow, hip...), less so the further it hangs from the body, then
// the cloth settles for a few frames against the body in its new position
// before the next step. Cloth hanging well clear of the body (a wide sleeve's
// fall, an agbada's sides) is left to follow by its own weight and seams.

import { BodyModel } from './body';
import { buildSdf } from './sdf';
import { ClothSolver } from './solver';
import { PoseParams, Rig, interpolate, poseById, restParams, solvePose, transformPoints, vertexMatrices } from './pose';

/** degrees between two poses: the largest turn of any part */
function turnDeg(a: PoseParams, b: PoseParams): number {
  let m = 0;
  for (let s = 0; s < a.q.length; s++) {
    const d = Math.abs(a.q[s][0] * b.q[s][0] + a.q[s][1] * b.q[s][1] + a.q[s][2] * b.q[s][2] + a.q[s][3] * b.q[s][3]);
    m = Math.max(m, (2 * Math.acos(Math.min(1, d)) * 180) / Math.PI);
  }
  return m;
}

/** inverse of a 3x4 affine matrix (as stored by vertexMatrices) */
function invert(m: ArrayLike<number>, o: number, out: Float64Array) {
  const a = m[o], b = m[o + 1], c = m[o + 2], d = m[o + 4], e = m[o + 5], f = m[o + 6], g = m[o + 8], h = m[o + 9], i = m[o + 10];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C || 1e-12;
  const r = [A, -(b * i - c * h), b * f - c * e, B, a * i - c * g, -(a * f - c * d), C, -(a * h - b * g), a * e - b * d].map((x) => x / det);
  const tx = m[o + 3], ty = m[o + 7], tz = m[o + 11];
  for (let k = 0; k < 3; k++) {
    out[4 * k] = r[3 * k];
    out[4 * k + 1] = r[3 * k + 1];
    out[4 * k + 2] = r[3 * k + 2];
    out[4 * k + 3] = -(r[3 * k] * tx + r[3 * k + 1] * ty + r[3 * k + 2] * tz);
  }
}

/** nearest of a set of points, on a uniform grid */
class PointGrid {
  private cells = new Map<number, number[]>();
  constructor(
    private pts: Float32Array,
    private h = 40,
  ) {
    for (let i = 0; i < pts.length / 3; i++) {
      const k = this.key(Math.floor(pts[3 * i] / h), Math.floor(pts[3 * i + 1] / h), Math.floor(pts[3 * i + 2] / h));
      let c = this.cells.get(k);
      if (!c) this.cells.set(k, (c = []));
      c.push(i);
    }
  }
  private key(x: number, y: number, z: number) {
    return ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512);
  }
  /** nearest point within `max` mm and its distance, or -1 */
  nearest(x: number, y: number, z: number, max = 400): [number, number] {
    const h = this.h;
    const cx = Math.floor(x / h), cy = Math.floor(y / h), cz = Math.floor(z / h);
    let best = -1, bd = Infinity;
    for (let r = 0; r * h <= max + h; r++) {
      // once something is found, one more ring settles it
      if (best >= 0 && (r - 1) * h > Math.sqrt(bd)) break;
      for (let i = -r; i <= r; i++)
        for (let j = -r; j <= r; j++)
          for (let k = -r; k <= r; k++) {
            if (Math.max(Math.abs(i), Math.abs(j), Math.abs(k)) !== r) continue;
            const c = this.cells.get(this.key(cx + i, cy + j, cz + k));
            if (!c) continue;
            for (const p of c) {
              const dx = this.pts[3 * p] - x, dy = this.pts[3 * p + 1] - y, dz = this.pts[3 * p + 2] - z;
              const d = dx * dx + dy * dy + dz * dz;
              if (d < bd) (bd = d), (best = p);
            }
          }
    }
    return [best, Math.sqrt(bd)];
  }
}

/**
 * Which body vertex carries each cloth point, and how much: chosen once, in
 * the fitting pose the garment was sewn in, so cloth keeps following the part
 * it was dressed on (a wrapper under a hand on the hip stays with the hip).
 * Points within `near` mm of the body move fully with it, fading to not at
 * all at `far`.
 */
export interface ClothBinding {
  vertex: Int32Array;
  weight: Float32Array;
}

export function bindCloth(x: Float32Array, body: Float32Array, near = 80, far = 300): ClothBinding {
  const grid = new PointGrid(body);
  const n = x.length / 3;
  const vertex = new Int32Array(n);
  const weight = new Float32Array(n);
  for (let v = 0; v < n; v++) {
    const [i, d] = grid.nearest(x[3 * v], x[3 * v + 1], x[3 * v + 2], far);
    vertex[v] = i;
    weight[v] = i < 0 ? 0 : d <= near ? 1 : Math.max(0, 1 - (d - near) / (far - near));
  }
  return { vertex, weight };
}

/** Carry cloth points with the body from pose A (vertex matrices ma) to pose B (mb). */
export function carryCloth(x: Float32Array, bind: ClothBinding, ma: Float32Array, mb: Float32Array) {
  const inv = new Float64Array(12);
  const n = x.length / 3;
  for (let v = 0; v < n; v++) {
    const i = bind.vertex[v], f = bind.weight[v];
    if (i < 0 || f <= 0) continue;
    const px = x[3 * v], py = x[3 * v + 1], pz = x[3 * v + 2];
    invert(ma, 12 * i, inv);
    // back to the fitting pose, then into pose B
    const rx = inv[0] * px + inv[1] * py + inv[2] * pz + inv[3];
    const ry = inv[4] * px + inv[5] * py + inv[6] * pz + inv[7];
    const rz = inv[8] * px + inv[9] * py + inv[10] * pz + inv[11];
    const o = 12 * i;
    const qx = mb[o] * rx + mb[o + 1] * ry + mb[o + 2] * rz + mb[o + 3];
    const qy = mb[o + 4] * rx + mb[o + 5] * ry + mb[o + 6] * rz + mb[o + 7];
    const qz = mb[o + 8] * rx + mb[o + 9] * ry + mb[o + 10] * rz + mb[o + 11];
    x[3 * v] = px + (qx - px) * f;
    x[3 * v + 1] = py + (qy - py) * f;
    x[3 * v + 2] = pz + (qz - pz) * f;
  }
}

export interface PosedBody {
  positions: Float32Array;
  /** how far the whole figure dropped (head, hair and caps go with it) */
  lift: number;
}

const ease = (t: number) => t * t * (3 - 2 * t);

export class PoseDriver {
  readonly rig: Rig | null;
  private rest: Float32Array | null;
  private current: PoseParams = restParams();
  private currentId = 'fitting';
  private targetId = 'fitting';
  private plan: { from: PoseParams; to: PoseParams; k: number; K: number; wait: number } | null = null;
  private mats: Float32Array | null = null;
  private posed: Float32Array | null = null;
  private bind: ClothBinding | null = null;
  private pinBind: ClothBinding | null = null;
  /** frames of settling between steps */
  framesPerStep = 5;
  /** steps no bigger than this (degrees) */
  stepDeg = 7;
  /** cloth gets this long (s) to drop under gravity after sewing before the figure moves */
  startAfter = 0.8;

  constructor(readonly restBody: BodyModel) {
    this.rig = restBody.rig ?? null;
    this.rest = restBody.surface?.positions ?? null;
  }

  get busy() {
    return this.plan !== null || (this.rig !== null && this.currentId !== this.targetId);
  }

  setTarget(id: string) {
    this.targetId = poseById(id).id;
  }

  /** a garment sewn again from flat: the figure is back in the fitting pose */
  reset() {
    this.current = restParams();
    this.currentId = 'fitting';
    this.plan = null;
    this.mats = null;
    this.posed = null;
    this.bind = null;
    this.pinBind = null;
  }

  /** the posed body at params P (with its collision field) */
  private bodyAt(P: PoseParams, h: number) {
    const mats = vertexMatrices(this.rig!, P);
    const positions = transformPoints(mats, this.rest!);
    const tris = this.restBody.surface!.triangles;
    const body: BodyModel = {
      ...this.restBody,
      surface: { key: `${this.restBody.surface!.key}|pose|${Math.random()}`, positions, triangles: tris },
      sdf: buildSdf(positions, tris, h),
    };
    return { mats, positions, body };
  }

  /** Call before each solver step. Returns the posed figure when it moved. */
  beforeStep(solver: ClothSolver): PosedBody | null {
    if (!this.rig || !this.rest) return null;
    if (!this.plan) {
      if (this.currentId === this.targetId) return null;
      if (solver.time < solver.sewDuration + this.startAfter) return null;
      const to = solvePose(this.rig, this.rest, poseById(this.targetId));
      const K = Math.max(2, Math.min(16, Math.ceil(turnDeg(this.current, to) / this.stepDeg)));
      this.plan = { from: this.current, to, k: 0, K, wait: 0 };
      this.currentId = this.targetId;
      this.mats ??= vertexMatrices(this.rig, this.current);
      this.posed ??= transformPoints(this.mats, this.rest);
      // the first move after sewing: tie each cloth point to the body part it was sewn on
      if (!this.bind) {
        this.bind = bindCloth(solver.x, this.rest);
        if (solver.pinTarget) this.pinBind = bindCloth(solver.pinTarget, this.rest);
      }
    }
    const p = this.plan;
    if (p.wait > 0) {
      p.wait--;
      return null;
    }
    p.k++;
    const last = p.k >= p.K;
    const P = last ? p.to : interpolate(p.from, p.to, ease(p.k / p.K));
    const next = this.bodyAt(P, last ? 10 : 14);
    // cloth (and a tied wrapper's held edge) moves with the body
    carryCloth(solver.x, this.bind!, this.mats!, next.mats);
    if (solver.pinTarget && this.pinBind) carryCloth(solver.pinTarget, this.pinBind, this.mats!, next.mats);
    solver.prev.set(solver.x);
    solver.vel.fill(0);
    solver.setBody(next.body);
    solver.restartSettle();
    this.current = P;
    this.mats = next.mats;
    this.posed = next.positions;
    p.wait = this.framesPerStep;
    if (last) this.plan = null;
    // a new pose asked for mid-way starts from here at the next frame
    if (!last && this.targetId !== this.currentId) this.plan = null;
    return { positions: next.positions, lift: P.lift };
  }
}
