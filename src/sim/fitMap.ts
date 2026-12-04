// Per-vertex fit readings for the fitting mirror's map views: how much the
// cloth is stretched past its cut size, and how much room (ease) there is
// between the cloth and the body. A tailor reads these as "where does it pull"
// and "where does it hug". Both come straight from the draped positions.

import { ClothMesh } from './clothMesh';
import { BodyModel, collide } from './body';

export type FitMapKind = 'stretch' | 'ease';

/** gaps at or beyond this are reported as this (mm) */
export const EASE_CAP = 80;

/**
 * Stretch at each vertex: the largest stretch of the cloth edges meeting there,
 * as a fraction of the cut length (0.03 = 3% longer than cut). Compressed
 * edges (cloth bunching into a fold) count as 0.
 */
export function vertexStretch(mesh: ClothMesh, x: Float32Array, out = new Float32Array(mesh.vertexCount)): Float32Array {
  out.fill(0);
  const e = mesh.edges;
  const r = mesh.rest2D;
  for (let k = 0; k < e.length; k += 2) {
    const i = e[k], j = e[k + 1];
    const rest = Math.hypot(r[2 * i] - r[2 * j], r[2 * i + 1] - r[2 * j + 1]);
    if (rest < 1e-6) continue;
    const d = Math.hypot(x[3 * i] - x[3 * j], x[3 * i + 1] - x[3 * j + 1], x[3 * i + 2] - x[3 * j + 2]);
    const s = d / rest - 1;
    if (s > out[i]) out[i] = s;
    if (s > out[j]) out[j] = s;
  }
  return out;
}

/**
 * Room between the cloth and the body at each vertex, in mm (0 = touching),
 * capped at EASE_CAP.
 */
export function vertexEase(body: BodyModel, x: Float32Array, n: number, out = new Float32Array(n)): Float32Array {
  const p = new Float32Array(3);
  for (let i = 0; i < n; i++) {
    p[0] = x[3 * i];
    p[1] = x[3 * i + 1];
    p[2] = x[3 * i + 2];
    // collide reports how far inside a shell `EASE_CAP` thick the point is
    const pen = collide(body, p, 0, EASE_CAP);
    out[i] = pen > 0 ? Math.max(0, EASE_CAP - pen) : EASE_CAP;
  }
  return out;
}

/** Colour stops for each map: value -> [r, g, b] (0..1) */
const STRETCH_STOPS: [number, [number, number, number]][] = [
  [0, [0.16, 0.36, 0.85]],
  [0.01, [0.1, 0.65, 0.75]],
  [0.02, [0.2, 0.75, 0.3]],
  [0.04, [0.95, 0.85, 0.15]],
  [0.07, [0.95, 0.45, 0.1]],
  [0.1, [0.85, 0.1, 0.1]],
];
const EASE_STOPS: [number, [number, number, number]][] = [
  [0, [0.85, 0.1, 0.1]],
  [5, [0.95, 0.45, 0.1]],
  [12, [0.95, 0.85, 0.15]],
  [25, [0.2, 0.75, 0.3]],
  [50, [0.1, 0.65, 0.75]],
  [EASE_CAP, [0.16, 0.36, 0.85]],
];

export const MAP_LEGEND: Record<FitMapKind, { title: string; stops: { at: number; label: string }[]; low: string; high: string }> = {
  stretch: { title: 'Stretch past cut size', stops: STRETCH_STOPS.map(([v]) => ({ at: v, label: `${Math.round(v * 100)}%` })), low: 'relaxed', high: 'pulling' },
  ease: { title: 'Room to the body', stops: EASE_STOPS.map(([v]) => ({ at: v, label: `${v} mm` })), low: 'touching', high: 'loose' },
};

export function mapStops(kind: FitMapKind) {
  return kind === 'stretch' ? STRETCH_STOPS : EASE_STOPS;
}

/** a value's colour on a map's scale, written to out[o..o+2] */
export function mapColor(kind: FitMapKind, v: number, out: Float32Array | number[], o = 0) {
  const st = mapStops(kind);
  if (v <= st[0][0]) {
    out[o] = st[0][1][0], out[o + 1] = st[0][1][1], out[o + 2] = st[0][1][2];
    return;
  }
  for (let k = 1; k < st.length; k++) {
    if (v <= st[k][0]) {
      const t = (v - st[k - 1][0]) / (st[k][0] - st[k - 1][0]);
      for (let c = 0; c < 3; c++) out[o + c] = st[k - 1][1][c] + (st[k][1][c] - st[k - 1][1][c]) * t;
      return;
    }
  }
  const last = st[st.length - 1][1];
  out[o] = last[0], out[o + 1] = last[1], out[o + 2] = last[2];
}
