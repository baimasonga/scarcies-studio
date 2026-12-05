// Pieces drawn freehand: a tailor's own pattern pieces, drawn on the cutting
// mat with no block and no library part behind them. Chalk an outline (click
// points, drag curves, or draw it in one stroke), cut it out or cut it in two
// with the scissors, sew any line of it to any other line, and say where on the
// body it goes. The pieces then join the drafted pattern like any other piece:
// Direct Select, Seam Pen, darts, Fabric Fill, motifs, seam checks, the 3D drape
// and the printed pattern all work on them.
//
// A piece is a closed run of points (anchors) in cutting-mat coordinates (mm,
// y down). Each anchor can carry Bézier curve handles. Sharp (corner) anchors
// split the outline into lines (edges); a smooth anchor sits inside a line, so
// a curved side seam drawn with five points is still one line to sew.
//
// Lines are named after the anchor they start from, so a seam keeps pointing
// at the same line when points are added or moved.

import { EdgeKind, Pattern, PatternPiece, PieceEdge, Seam } from './pattern';
import { Vec2, v, add, sub, scale, dist, bounds, polylineLength, signedArea, pointInPolygon } from './geometry';
import { EDGE_NAMES } from './tools';

export interface DrawnNode {
  id: string;
  x: number;
  y: number;
  /** curve handle into the anchor (relative); absent or null: straight */
  hin?: Vec2 | null;
  /** curve handle out of the anchor, in the outline's running direction */
  hout?: Vec2 | null;
  /** a sharp corner: a line of the piece starts here */
  corner: boolean;
}

/**
 * Where a piece goes on the body for the 3D fitting.
 * front / back: on the body's front or back, in the same frame as a drafted
 * bodice (x across from the centre line, y down from the high point of shoulder).
 * around: wrapped round the body like a tube (a skirt cut in one piece).
 * armR / armL: wrapped round an arm, top of the piece at the shoulder.
 * flat: not draped (a pocket, a facing, a pattern part kept for printing).
 */
export type DrawnZone = 'front' | 'back' | 'around' | 'armR' | 'armL' | 'flat';

export const ZONES: { id: DrawnZone; name: string; note: string }[] = [
  { id: 'front', name: 'Front of the body', note: 'Bodice, dress or skirt front' },
  { id: 'back', name: 'Back of the body', note: 'Bodice, dress or skirt back' },
  { id: 'around', name: 'Round the body', note: 'A tube or skirt cut in one piece, ends at the back' },
  { id: 'armR', name: 'Right arm', note: 'A sleeve, top of the piece at the shoulder' },
  { id: 'armL', name: 'Left arm', note: 'A sleeve, top of the piece at the shoulder' },
  { id: 'flat', name: 'Not on the body', note: 'Pockets, facings, a piece only for printing' },
];

export interface DrawnLineInfo {
  /** what the line is when it is not sewn; a sewn line is always a seam */
  kind?: EdgeKind;
  /** cutting allowance outside the line, mm */
  allowance?: number;
  name?: string;
}

export interface DrawnPiece {
  id: string;
  name: string;
  nodes: DrawnNode[];
  /** per line, keyed by the id of the anchor the line starts from */
  lines: Record<string, DrawnLineInfo>;
  /** how many to cut */
  cut: number;
  /** cut in mirrored pairs (fabric folded face to face) */
  pair: boolean;
  /** grainline angle from straight down the mat, degrees */
  grainDeg: number;
  zone: DrawnZone;
  /** body position = mat position + (dx, dy) */
  dx: number;
  dy: number;
}

export interface DrawnSide {
  piece: string;
  edge: string;
}

export interface DrawnSeam {
  id: string;
  a: DrawnSide;
  b: DrawnSide;
  /** sew b's line the other way round */
  reversed: boolean;
  /** intended length difference (the eased side longer), mm */
  ease?: number;
}

export interface DrawnPattern {
  pieces: DrawnPiece[];
  seams: DrawnSeam[];
}

export interface DrawnPlacement {
  zone: DrawnZone;
  dx: number;
  dy: number;
}

export const DEFAULT_ALLOWANCE: Record<EdgeKind, number> = { seam: 10, hem: 25, neck: 8, open: 10 };
export const LINE_KINDS: { id: EdgeKind; name: string }[] = [
  { id: 'open', name: 'Raw edge (not sewn yet)' },
  { id: 'hem', name: 'Hem (turned and stitched)' },
  { id: 'neck', name: 'Neckline (faced or bound)' },
  { id: 'seam', name: 'Seam' },
];

export const emptyDrawn = (): DrawnPattern => ({ pieces: [], seams: [] });
export const isDrawnId = (id: string) => id.startsWith('cut-');

let seq = 0;
const uid = (p: string) => `${p}${Date.now().toString(36).slice(-4)}${(++seq).toString(36)}${Math.floor(Math.random() * 36 * 36).toString(36)}`;
export const newPieceId = () => uid('cut-');
export const newNodeId = () => uid('n');
export const newSeamId = () => uid('sew-');

// ---------- geometry ----------

const STEPS = 16;

export function cubicAt(p0: Vec2, c0: Vec2, c1: Vec2, p1: Vec2, t: number): Vec2 {
  const u = 1 - t;
  return v(u * u * u * p0.x + 3 * u * u * t * c0.x + 3 * u * t * t * c1.x + t * t * t * p1.x, u * u * u * p0.y + 3 * u * u * t * c0.y + 3 * u * t * t * c1.y + t * t * t * p1.y);
}

const P = (n: DrawnNode) => v(n.x, n.y);
const curved = (a: DrawnNode, b: DrawnNode) => !!(a.hout || b.hin);
const ctrl = (a: DrawnNode, b: DrawnNode): [Vec2, Vec2, Vec2, Vec2] => [P(a), add(P(a), a.hout ?? v(0, 0)), add(P(b), b.hin ?? v(0, 0)), P(b)];

/** Points of the segment from anchor a to anchor b, without a's own point. */
export function segmentPoints(a: DrawnNode, b: DrawnNode): Vec2[] {
  if (!curved(a, b)) return [P(b)];
  const [p0, c0, c1, p1] = ctrl(a, b);
  const out: Vec2[] = [];
  for (let k = 1; k <= STEPS; k++) out.push(cubicAt(p0, c0, c1, p1, k / STEPS));
  return out;
}

/** The whole outline as one closed loop of points, with which segment (anchor index) and curve parameter each point has. */
export function outline(pc: DrawnPiece): { pts: Vec2[]; seg: number[]; t: number[] } {
  const pts: Vec2[] = [];
  const seg: number[] = [];
  const t: number[] = [];
  const n = pc.nodes.length;
  for (let i = 0; i < n; i++) {
    const a = pc.nodes[i];
    const b = pc.nodes[(i + 1) % n];
    pts.push(P(a));
    seg.push(i);
    t.push(0);
    if (curved(a, b)) {
      const [p0, c0, c1, p1] = ctrl(a, b);
      for (let k = 1; k < STEPS; k++) {
        pts.push(cubicAt(p0, c0, c1, p1, k / STEPS));
        seg.push(i);
        t.push(k / STEPS);
      }
    }
  }
  return { pts, seg, t };
}

/** Indices of the anchors that start a line; a piece with no sharp corner is one line from its first anchor. */
export function cornerIndices(pc: DrawnPiece): number[] {
  const c = pc.nodes.map((nd, i) => (nd.corner ? i : -1)).filter((i) => i >= 0);
  return c.length ? c : [0];
}

/** The lines of a piece: id (its first anchor), and the points along it. */
export function pieceLines(pc: DrawnPiece): { id: string; from: number; to: number; points: Vec2[] }[] {
  const cs = cornerIndices(pc);
  const n = pc.nodes.length;
  return cs.map((ci, k) => {
    const cj = cs[(k + 1) % cs.length];
    const pts: Vec2[] = [P(pc.nodes[ci])];
    let i = ci;
    do {
      const j = (i + 1) % n;
      pts.push(...segmentPoints(pc.nodes[i], pc.nodes[j]));
      i = j;
    } while (i !== cj);
    return { id: pc.nodes[ci].id, from: ci, to: cj, points: pts };
  });
}

/** Lines of the drawn pieces that are sewn to something, "piece.edge". */
export function sewnLines(d: DrawnPattern): Set<string> {
  const s = new Set<string>();
  for (const sm of d.seams) {
    s.add(`${sm.a.piece}.${sm.a.edge}`);
    s.add(`${sm.b.piece}.${sm.b.edge}`);
  }
  return s;
}

/** The pattern piece for a drawn piece. */
export function drawnToPiece(pc: DrawnPiece, sewn: Set<string> = new Set()): PatternPiece {
  const lines = pieceLines(pc);
  const edges: PieceEdge[] = lines.map((ln, k) => {
    const info = pc.lines[ln.id] ?? {};
    const kind: EdgeKind = sewn.has(`${pc.id}.${ln.id}`) ? 'seam' : info.kind ?? 'open';
    return { id: ln.id, kind, points: ln.points, allowance: info.allowance ?? DEFAULT_ALLOWANCE[kind], label: info.name ?? `Line ${k + 1}` };
  });
  const loop = outline(pc).pts;
  const b = bounds(loop);
  const c = v((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2);
  const h = Math.max(40, Math.min(b.maxY - b.minY, b.maxX - b.minX) * 0.6);
  const a = (pc.grainDeg * Math.PI) / 180;
  const d = v(Math.sin(a) * (h / 2), Math.cos(a) * (h / 2));
  // the label sits inside the piece: the middle of its bounds if inside, else its widest row's middle
  let labelAt = v(c.x, c.y + 40);
  if (!pointInPolygon(labelAt, loop)) labelAt = add(loop.reduce((s, q) => add(s, q), v(0, 0)), v(0, 0));
  if (!pointInPolygon(labelAt, loop)) labelAt = scale(loop.reduce((s, q) => add(s, q), v(0, 0)), 1 / loop.length);
  return {
    id: pc.id,
    name: pc.name,
    edges,
    grainline: [sub(c, d), add(c, d)],
    notches: [],
    cutQuantity: Math.max(1, pc.cut),
    mirror: pc.pair ? 'mirror-pair' : 'single',
    labelAt,
    flatOnly: pc.zone === 'flat' ? true : undefined,
    drawn: true,
  };
}

/** The line's display name. */
export function lineName(pc: DrawnPiece, lineId: string): string {
  const k = pieceLines(pc).findIndex((l) => l.id === lineId);
  return pc.lines[lineId]?.name ?? `Line ${k + 1}`;
}

/** A seam that still points at two lines that exist. */
export function seamValid(d: DrawnPattern, s: DrawnSeam, pattern: Pattern): boolean {
  const has = (sd: DrawnSide) => {
    const dp = d.pieces.find((p) => p.id === sd.piece);
    if (dp) return dp.nodes.length >= 3 && cornerIndices(dp).some((i) => dp.nodes[i].id === sd.edge);
    return pattern.pieces.some((p) => p.id === sd.piece && p.edges.some((e) => e.id === sd.edge));
  };
  return has(s.a) && has(s.b) && !(s.a.piece === s.b.piece && s.a.edge === s.b.edge);
}

/** The drafted pattern with the drawn pieces and their seams added. */
export function withDrawn(pattern: Pattern, d: DrawnPattern | undefined): Pattern {
  if (!d || (!d.pieces.length && !d.seams.length)) return pattern;
  const seams = d.seams.filter((s) => seamValid(d, s, pattern));
  const sewn = sewnLines({ pieces: d.pieces, seams });
  const pieces = d.pieces.filter((p) => p.nodes.length >= 3).map((p) => drawnToPiece(p, sewn));
  const all = [...pattern.pieces, ...pieces];
  // a drafted edge sewn to a drawn line becomes a seam too
  const drafted = pattern.pieces.map((p) => (p.edges.some((e) => sewn.has(`${p.id}.${e.id}`)) ? { ...p, edges: p.edges.map((e) => (sewn.has(`${p.id}.${e.id}`) ? { ...e, kind: 'seam' as const } : e)) } : p));
  const nameOf = (sd: DrawnSide) => {
    const pc = all.find((p) => p.id === sd.piece)!;
    const e = pc.edges.find((x) => x.id === sd.edge)!;
    return `${pc.name} ${(e.label ?? EDGE_NAMES[sd.edge] ?? sd.edge).toLowerCase()}`;
  };
  const placements: Record<string, DrawnPlacement> = { ...(pattern.placements ?? {}) };
  for (const p of d.pieces) placements[p.id] = { zone: p.zone, dx: p.dx, dy: p.dy };
  return {
    ...pattern,
    pieces: [...drafted, ...pieces],
    seams: [
      // a drafted edge sewn to a drawn line leaves its old drafted seam (an edge sits in one seam only)
      ...pattern.seams.filter((s) => !sewn.has(`${s.a.piece}.${s.a.edge}`) && !sewn.has(`${s.b.piece}.${s.b.edge}`)),
      ...seams.map(
        (s): Seam => ({ id: s.id, name: `${nameOf(s.a)} to ${nameOf(s.b)}`, a: { ...s.a, reversed: false }, b: { ...s.b, reversed: s.reversed }, ease: s.ease ?? 0 }),
      ),
    ],
    placements,
  };
}

// ---------- making pieces ----------

export function basePiece(name: string, nodes: DrawnNode[], zone: DrawnZone = 'front'): DrawnPiece {
  return { id: newPieceId(), name, nodes, lines: {}, cut: 1, pair: false, grainDeg: 0, zone, dx: 0, dy: 0 };
}

const node = (x: number, y: number, corner = true, hin: Vec2 | null = null, hout: Vec2 | null = null): DrawnNode => ({ id: newNodeId(), x: r5(x), y: r5(y), corner, hin, hout });
const r5 = (x: number) => Math.round(x * 2) / 2;

export function rectanglePiece(name: string, a: Vec2, b: Vec2): DrawnPiece {
  const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
  return basePiece(name, [node(x0, y0), node(x1, y0), node(x1, y1), node(x0, y1)]);
}

export function ellipsePiece(name: string, a: Vec2, b: Vec2): DrawnPiece {
  const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, rx = Math.abs(b.x - a.x) / 2, ry = Math.abs(b.y - a.y) / 2;
  const k = 0.5523;
  return basePiece(name, [
    node(cx, cy - ry, true, v(-rx * k, 0), v(rx * k, 0)),
    node(cx + rx, cy, false, v(0, -ry * k), v(0, ry * k)),
    node(cx, cy + ry, false, v(rx * k, 0), v(-rx * k, 0)),
    node(cx - rx, cy, false, v(0, ry * k), v(0, -ry * k)),
  ]);
}

/** Douglas–Peucker simplification of an open polyline. */
export function simplify(pts: Vec2[], tol: number): Vec2[] {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop()!;
    let best = -1, bd = tol;
    const a = pts[i], b = pts[j];
    const ab = sub(b, a);
    const L = Math.hypot(ab.x, ab.y);
    for (let k = i + 1; k < j; k++) {
      const d = L < 1e-9 ? dist(pts[k], a) : Math.abs((pts[k].x - a.x) * ab.y - (pts[k].y - a.y) * ab.x) / L;
      if (d > bd) (bd = d), (best = k);
    }
    if (best >= 0) {
      keep[best] = 1;
      stack.push([i, best], [best, j]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Smooth anchors through points (Catmull–Rom), as Bézier handles; open: the ends get no outer handle. */
function smoothThrough(pts: Vec2[], closed: boolean): { hin: Vec2 | null; hout: Vec2 | null }[] {
  const n = pts.length;
  return pts.map((p, i) => {
    const prev = closed ? pts[(i - 1 + n) % n] : pts[i - 1];
    const next = closed ? pts[(i + 1) % n] : pts[i + 1];
    if (!prev || !next) {
      const o = prev ?? next;
      if (!o) return { hin: null, hout: null };
      // an end point: a third of the way towards its neighbour
      const d = scale(sub(o, p), 1 / 3);
      return prev ? { hin: d, hout: null } : { hin: null, hout: d };
    }
    const tan = scale(sub(next, prev), 1 / 6);
    const l1 = dist(prev, p), l2 = dist(p, next), lt = Math.hypot(tan.x, tan.y) || 1;
    // keep handles no longer than a third of their segment so curves do not loop
    const kin = Math.min(1, l1 / 3 / lt), kout = Math.min(1, l2 / 3 / lt);
    return { hin: scale(tan, -kin), hout: scale(tan, kout) };
  });
}

/** Turn of the stroke at each point, degrees (0 = straight on). */
function turnAt(pts: Vec2[], i: number): number {
  const n = pts.length;
  const a = sub(pts[i], pts[(i - 1 + n) % n]);
  const b = sub(pts[(i + 1) % n], pts[i]);
  const c = (a.x * b.x + a.y * b.y) / ((Math.hypot(a.x, a.y) || 1) * (Math.hypot(b.x, b.y) || 1));
  return (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI;
}

/** A piece from a freehand stroke: simplified, smooth where it flows, sharp where it turns. */
export function strokePiece(name: string, stroke: Vec2[], tol = 4): DrawnPiece | null {
  if (stroke.length < 3) return null;
  // a closed stroke is simplified in two halves, split at the point farthest from the start
  let far = 0;
  stroke.forEach((q, i) => dist(q, stroke[0]) > dist(stroke[far], stroke[0]) && (far = i));
  const pts = [...simplify(stroke.slice(0, far + 1), tol).slice(0, -1), ...simplify([...stroke.slice(far), stroke[0]], tol).slice(0, -1)].filter((q, i, a) => i === 0 || dist(q, a[i - 1]) > 1);
  if (pts.length > 3 && dist(pts[pts.length - 1], pts[0]) <= 1) pts.pop();
  if (pts.length < 3) return null;
  const sm = smoothThrough(pts, true);
  const nodes = pts.map((p, i) => {
    const sharp = turnAt(pts, i) > 55;
    return node(p.x, p.y, sharp, sharp ? null : sm[i].hin, sharp ? null : sm[i].hout);
  });
  if (!nodes.some((nd) => nd.corner)) nodes[0].corner = true;
  const pc = basePiece(name, nodes);
  return Math.abs(signedArea(outline(pc).pts)) < 400 ? null : pc;
}

/** A piece from clicked points (each may carry handles, as the pen pulls them). */
export function penPiece(name: string, nodes: { p: Vec2; hout: Vec2 | null }[]): DrawnPiece | null {
  if (nodes.length < 3) return null;
  const ns = nodes.map((q) => node(q.p.x, q.p.y, !q.hout, q.hout ? scale(q.hout, -1) : null, q.hout));
  if (!ns.some((nd) => nd.corner)) ns[0].corner = true;
  const pc = basePiece(name, ns);
  return Math.abs(signedArea(outline(pc).pts)) < 100 ? null : pc;
}

// ---------- editing ----------

export function movePiece(pc: DrawnPiece, d: Vec2): DrawnPiece {
  return { ...pc, nodes: pc.nodes.map((n) => ({ ...n, x: r5(n.x + d.x), y: r5(n.y + d.y) })) };
}

/** Mirror left to right about the piece's own centre (a left sleeve from a right one). */
export function flipPiece(pc: DrawnPiece): DrawnPiece {
  const b = bounds(pc.nodes.map(P));
  const cx = b.minX + b.maxX;
  const fl = (h: Vec2 | null | undefined) => (h ? v(-h.x, h.y) : h);
  // reverse the order so the outline keeps its direction; handles swap in and out
  const n = pc.nodes.length;
  const rev = pc.nodes.map((_, i) => pc.nodes[(n - i) % n]);
  const nodes = rev.map((nd) => ({ ...nd, x: cx - nd.x, hin: fl(nd.hout), hout: fl(nd.hin) }));
  // a line starts at its first corner; reversing moves each line's start to its other end
  const cs = cornerIndices(pc);
  const lines: Record<string, DrawnLineInfo> = {};
  cs.forEach((ci, k) => {
    const end = pc.nodes[cs[(k + 1) % cs.length]].id;
    if (pc.lines[pc.nodes[ci].id]) lines[end] = pc.lines[pc.nodes[ci].id];
  });
  return { ...pc, nodes, lines, grainDeg: -pc.grainDeg };
}

/** After a flip, which line id each old line id became. */
export function flipLineIds(pc: DrawnPiece): Map<string, string> {
  const cs = cornerIndices(pc);
  const ids = new Map<string, string>();
  cs.forEach((ci, k) => ids.set(pc.nodes[ci].id, pc.nodes[cs[(k + 1) % cs.length]].id));
  return ids;
}

/** A copy with new ids, moved by d. */
export function copyPiece(pc: DrawnPiece, d: Vec2, name: string): DrawnPiece {
  const ids = new Map(pc.nodes.map((n) => [n.id, newNodeId()]));
  const lines: Record<string, DrawnLineInfo> = {};
  for (const [k, x] of Object.entries(pc.lines)) if (ids.has(k)) lines[ids.get(k)!] = { ...x };
  return { ...movePiece(pc, d), id: newPieceId(), name, lines, nodes: movePiece(pc, d).nodes.map((n) => ({ ...n, id: ids.get(n.id)! })) };
}

/**
 * Unfold a piece drawn on the fold: mirror it about one of its straight lines
 * and join the halves, so the fold line disappears into the middle of the piece.
 */
export function unfoldPiece(pc: DrawnPiece, lineId: string): DrawnPiece | null {
  const lines = pieceLines(pc);
  const ln = lines.find((l) => l.id === lineId);
  if (!ln || ln.points.length !== 2) return null;
  const A = ln.points[0], B = ln.points[1];
  const ab = sub(B, A);
  const L2 = ab.x * ab.x + ab.y * ab.y;
  if (L2 < 1) return null;
  const refl = (q: Vec2) => {
    const t = ((q.x - A.x) * ab.x + (q.y - A.y) * ab.y) / L2;
    const f = add(A, scale(ab, t));
    return sub(scale(f, 2), q);
  };
  const reflV = (h: Vec2 | null | undefined) => {
    if (!h) return h ?? null;
    const t = (h.x * ab.x + h.y * ab.y) / L2;
    return sub(scale(scale(ab, t), 2), h);
  };
  const n = pc.nodes.length;
  // walk from B (the fold's end) round the outline back to A, then mirrored from A back to B
  const iA = ln.from, iB = ln.to;
  const walk: DrawnNode[] = [];
  for (let i = iB; ; i = (i + 1) % n) {
    walk.push(pc.nodes[i]);
    if (i === iA) break;
  }
  const half = walk.map((nd) => ({ ...nd }));
  const mirrored = walk
    .slice(1, -1)
    .reverse()
    .map((nd) => {
      const q = refl(P(nd));
      return { ...nd, id: newNodeId(), x: r5(q.x), y: r5(q.y), hin: reflV(nd.hout), hout: reflV(nd.hin) };
    });
  // the fold ends stop being corners where the outline runs smoothly through them
  const a = half[half.length - 1];
  const b = half[0];
  const nodes = [...half, ...mirrored];
  const lineInfo: Record<string, DrawnLineInfo> = { ...pc.lines };
  delete lineInfo[lineId];
  // A gets the mirror of the line ending there as its incoming side
  const aIdx = half.length - 1;
  nodes[aIdx] = { ...a, hout: reflV(a.hin) };
  nodes[0] = { ...b, hin: reflV(b.hout) };
  const out = { ...pc, nodes, lines: lineInfo };
  // a fold end where the two halves meet in a straight or smooth line is not a corner any more
  for (const i of [0, aIdx]) {
    const t = turnAt(nodes.map(P), i);
    if (t < 8) nodes[i] = { ...nodes[i], corner: false };
  }
  if (!nodes.some((x) => x.corner)) nodes[0] = { ...nodes[0], corner: true };
  return out;
}

/** Split the segment from anchor i to i+1 at curve parameter t; returns the nodes and the new anchor's index. */
export function splitSegment(nodes: DrawnNode[], i: number, t: number, corner: boolean, id = newNodeId()): { nodes: DrawnNode[]; at: number } {
  const n = nodes.length;
  const a = nodes[i], b = nodes[(i + 1) % n];
  let mid: DrawnNode;
  const out = nodes.slice();
  if (!curved(a, b)) {
    mid = { id, x: r5(a.x + (b.x - a.x) * t), y: r5(a.y + (b.y - a.y) * t), corner, hin: null, hout: null };
  } else {
    const [p0, c0, c1, p1] = ctrl(a, b);
    const l = (p: Vec2, q: Vec2) => v(p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t);
    const p01 = l(p0, c0), p12 = l(c0, c1), p23 = l(c1, p1);
    const p012 = l(p01, p12), p123 = l(p12, p23);
    const m = l(p012, p123);
    out[i] = { ...a, hout: a.hout ? sub(p01, p0) : null };
    out[(i + 1) % n] = { ...b, hin: b.hin ? sub(p23, p1) : null };
    mid = { id, x: m.x, y: m.y, corner, hin: sub(p012, m), hout: sub(p123, m) };
  }
  out.splice(i + 1, 0, mid);
  return { nodes: out, at: i + 1 };
}

// ---------- scissors ----------

function segIntersect(p: Vec2, p2: Vec2, q: Vec2, q2: Vec2): { t: number; u: number } | null {
  const r = sub(p2, p), s = sub(q2, q);
  const den = r.x * s.y - r.y * s.x;
  if (Math.abs(den) < 1e-9) return null;
  const qp = sub(q, p);
  const t = (qp.x * s.y - qp.y * s.x) / den;
  const u = (qp.x * r.y - qp.y * r.x) / den;
  return t >= 0 && t <= 1 && u >= 0 && u < 1 ? { t, u } : null;
}

export interface CutResult {
  pieces: [DrawnPiece, DrawnPiece];
  /** which piece each old line (anchor id) is in now */
  lineHome: Map<string, string>;
}

/**
 * Cut a piece in two along a scissor stroke (straight or curved) that crosses
 * its outline twice. The cut line becomes a new raw edge on both halves, ready
 * to be hemmed or sewn back with a seam allowance.
 */
export function cutPiece(pc: DrawnPiece, stroke: Vec2[], names: [string, string]): CutResult | null {
  if (stroke.length < 2) return null;
  const path = simplify(stroke, 2);
  const o = outline(pc);
  const m = o.pts.length;
  type X = { k: number; u: number; pathIdx: number; pathT: number; at: Vec2 };
  const hits: X[] = [];
  for (let j = 0; j < path.length - 1; j++) {
    const row: X[] = [];
    for (let k = 0; k < m; k++) {
      const a = o.pts[k], b = o.pts[(k + 1) % m];
      const r = segIntersect(path[j], path[j + 1], a, b);
      if (r) row.push({ k, u: r.u, pathIdx: j, pathT: r.t, at: add(path[j], scale(sub(path[j + 1], path[j]), r.t)) });
    }
    row.sort((x, y) => x.pathT - y.pathT);
    hits.push(...row);
  }
  if (hits.length < 2) return null;
  const [h1, h2] = hits;
  // the anchor segment and curve parameter of each crossing
  const segT = (h: X) => {
    const s = o.seg[h.k];
    const t0 = o.t[h.k];
    const nextSame = o.seg[(h.k + 1) % m] === s;
    const t1 = nextSame ? o.t[(h.k + 1) % m] : 1;
    return { s, t: t0 + (t1 - t0) * h.u };
  };
  const c1 = segT(h1), c2 = segT(h2);
  if (c1.s === c2.s && Math.abs(c1.t - c2.t) < 1e-4) return null;
  // insert the later crossing first so the earlier one's segment index stays put
  let nodes = pc.nodes.map((nd) => ({ ...nd }));
  const id1 = newNodeId(), id2 = newNodeId();
  const later = c1.s > c2.s || (c1.s === c2.s && c1.t > c2.t) ? 1 : 2;
  const first = later === 1 ? { c: c2, id: id2 } : { c: c1, id: id1 };
  const second = later === 1 ? { c: c1, id: id1 } : { c: c2, id: id2 };
  nodes = splitSegment(nodes, second.c.s, second.c.t, true, second.id).nodes;
  const tFirst = first.c.s === second.c.s ? first.c.t / second.c.t : first.c.t;
  nodes = splitSegment(nodes, first.c.s, tFirst, true, first.id).nodes;
  const i1 = nodes.findIndex((x) => x.id === id1), i2 = nodes.findIndex((x) => x.id === id2);
  // the cut line between the two crossings, as smooth anchors
  const inner = [h1.at, ...path.slice(h1.pathIdx + 1, h2.pathIdx + 1), h2.at];
  const cutPts = simplify(inner, 2.5);
  const straight = cutPts.length <= 2;
  const sm = smoothThrough(cutPts, false);
  const n = nodes.length;
  const walk = (from: number, to: number) => {
    const out: DrawnNode[] = [];
    for (let i = from; ; i = (i + 1) % n) {
      out.push(nodes[i]);
      if (i === to) break;
    }
    return out;
  };
  // the line each part of the old outline belonged to: the last corner at or before it
  const lineOf = new Map<string, string>();
  let cur = pc.nodes[cornerIndices(pc)[cornerIndices(pc).length - 1]].id;
  const startAt = nodes.findIndex((x) => x.id === pc.nodes[cornerIndices(pc)[0]].id);
  for (let k = 0; k < n; k++) {
    const nd = nodes[(startAt + k) % n];
    if (nd.corner && nd.id !== id1 && nd.id !== id2) cur = nd.id;
    lineOf.set(nd.id, cur);
  }
  const make = (from: number, to: number, cut: Vec2[], hs: { hin: Vec2 | null; hout: Vec2 | null }[], name: string): DrawnPiece => {
    // outline from `from` to `to`, then back along the cut to `from`
    const rim = walk(from, to).map((x) => ({ ...x }));
    const last = rim.length - 1;
    // ends of the cut are corners; on the cut side their handles follow the cut
    rim[0] = { ...rim[0], corner: true, hin: straight ? null : hs[hs.length - 1].hin };
    rim[last] = { ...rim[last], corner: true, hout: straight ? null : hs[0].hout };
    const mids = straight ? [] : cut.slice(1, -1).map((q, i) => ({ id: newNodeId(), x: r5(q.x), y: r5(q.y), corner: false, hin: hs[i + 1].hin, hout: hs[i + 1].hout }));
    const lines: Record<string, DrawnLineInfo> = {};
    for (const nd of rim) if (nd.corner && pc.lines[nd.id]) lines[nd.id] = pc.lines[nd.id];
    // the rim's first line (from the crossing) carries on the old line it was cut from
    const firstOld = lineOf.get(rim[0].id) ?? '';
    if (pc.lines[firstOld]) lines[rim[0].id] = pc.lines[firstOld];
    return { ...pc, id: newPieceId(), name, nodes: [...rim, ...mids], lines };
  };
  // piece A: rim from crossing 1 to crossing 2, back along the cut (2 -> 1)
  const rev = [...cutPts].reverse();
  const hsRev = smoothThrough(rev, false);
  const A = make(i1, i2, rev, hsRev, names[0]);
  const B = make(i2, i1, cutPts, sm, names[1]);
  // a cut too close to the outline leaves a sliver; refuse it
  for (const x of [A, B]) if (Math.abs(signedArea(outline(x).pts)) < 200) return null;
  const lineHome = new Map<string, string>();
  for (const [x, p] of [[A, A.id], [B, B.id]] as const) for (const i of cornerIndices(x)) if (pc.nodes.some((q) => q.id === x.nodes[i].id)) lineHome.set(x.nodes[i].id, p);
  return { pieces: [A, B], lineHome };
}

// ---------- sewing ----------

/** Sew b the way round that runs the same direction as a on the mat (pieces drawn the same way up). */
export function autoReversed(pa: Vec2[], pb: Vec2[]): boolean {
  const da = sub(pa[pa.length - 1], pa[0]);
  const db = sub(pb[pb.length - 1], pb[0]);
  // two lines of one outline drawn facing each other (a tube's ends) run opposite ways round
  return da.x * db.x + da.y * db.y < 0;
}

/** Where a piece goes on the body by default: centred on the body's centre line, top at the shoulder. */
export function defaultPlacement(pc: DrawnPiece, zone: DrawnZone, topAt = 0): { dx: number; dy: number } {
  const b = bounds(outline(pc).pts);
  if (zone === 'armR' || zone === 'armL' || zone === 'around' || zone === 'flat') return { dx: -(b.minX + b.maxX) / 2, dy: -b.minY + (zone === 'around' ? topAt : 0) };
  return { dx: Math.round(-(b.minX + b.maxX) / 2), dy: Math.round(topAt - b.minY) };
}

export const lineLength = (pts: Vec2[]) => polylineLength(pts);

/** Nearest point on a drawn piece's outline: segment, curve parameter, distance. */
export function nearestOnOutline(pc: DrawnPiece, q: Vec2): { seg: number; t: number; p: Vec2; d: number } {
  const o = outline(pc);
  const m = o.pts.length;
  let best = { seg: 0, t: 0, p: o.pts[0], d: Infinity };
  for (let k = 0; k < m; k++) {
    const a = o.pts[k], b = o.pts[(k + 1) % m];
    const ab = sub(b, a);
    const L2 = ab.x * ab.x + ab.y * ab.y || 1;
    const u = Math.max(0, Math.min(1, ((q.x - a.x) * ab.x + (q.y - a.y) * ab.y) / L2));
    const p = add(a, scale(ab, u));
    const d = dist(p, q);
    if (d < best.d) {
      const s = o.seg[k];
      const t1 = o.seg[(k + 1) % m] === s ? o.t[(k + 1) % m] : 1;
      best = { seg: s, t: o.t[k] + (t1 - o.t[k]) * u, p, d };
    }
  }
  return best;
}

/** Take a drawn piece away, with the seams it was in. */
export function removeDrawnPiece(d: DrawnPattern, id: string): DrawnPattern {
  return { pieces: d.pieces.filter((p) => p.id !== id), seams: d.seams.filter((s) => s.a.piece !== id && s.b.piece !== id) };
}

/** Flip a drawn piece in place; its seams follow their lines (which reverse, so each seam flips too). */
export function flipInPattern(d: DrawnPattern, id: string): DrawnPattern {
  const pc = d.pieces.find((p) => p.id === id);
  if (!pc) return d;
  const ids = flipLineIds(pc);
  const fix = (sd: DrawnSide) => (sd.piece === id ? { ...sd, edge: ids.get(sd.edge) ?? sd.edge } : sd);
  return {
    pieces: d.pieces.map((p) => (p.id === id ? flipPiece(p) : p)),
    seams: d.seams.map((s) => (s.a.piece === id || s.b.piece === id ? { ...s, a: fix(s.a), b: fix(s.b), reversed: s.a.piece === s.b.piece ? s.reversed : !s.reversed } : s)),
  };
}
