// Free-form drafting: points and Bézier curves on every seam line.
//
// The drafted block gives each piece a boundary made of named edges. Here each
// edge becomes a run of points (anchors): every corner where two edges meet,
// a middle point on curved edges such as the neckline, and any points the
// tailor adds. Each point can be moved and can carry curve handles.
//
// Edits are stored as offsets from the drafted positions, not as absolute
// coordinates. So when the client's measurements or the block change, the
// pattern is re-drafted and the tailor's reshaping rides on top of it, the
// same way an alteration layer does.

import { Pattern, PatternPiece, PieceEdge, sewingLoop, edgeLength } from './pattern';
import { Vec2, v, add, sub, scale, dist, norm, len, pointAt, polylineLength } from './geometry';
import { EDGE_NAMES } from './tools';
import { Dart, applyDarts } from './darts';

export interface NodeEdit {
  /** offset from the drafted position, mm */
  dx: number;
  dy: number;
  /** curve handle into the point (relative vector); null = no handle (straight); absent = as drafted */
  hin?: Vec2 | null;
  /** curve handle out of the point, in the edge's running direction */
  hout?: Vec2 | null;
}

export interface InsertedNode {
  id: string;
  edgeId: string;
  /** arc-length fraction along the drafted edge where the point was added */
  t: number;
}

export interface PieceShape {
  nodes: Record<string, NodeEdit>;
  inserted: InsertedNode[];
  /** removed points (never corners) */
  deleted: string[];
  /** darts cut into the piece's edges (see darts.ts) */
  darts?: Dart[];
}

/** Keyed by piece ("front", "back", "sleeve"). */
export type ShapeEdits = Record<string, PieceShape>;

export interface ShapeOptions {
  /** an edit on one half is mirrored to the other half */
  mirror: boolean;
  /** seams that sew together move together: a point on the front side seam moves the back side seam too */
  link: boolean;
  /** seams set to move on their own even while `link` is on (edge ids, e.g. "sideR") */
  unlinked?: string[];
}

export type NodeKind = 'corner' | 'curve' | 'added';

export interface ResolvedNode {
  key: string;
  edgeId: string;
  t: number;
  p: Vec2;
  hin: Vec2 | null;
  hout: Vec2 | null;
  kind: NodeKind;
}

const K = 0.39; // handle length as a fraction of chord: matches a quarter ellipse closely
const CURVE_STEPS = 16;

const emptyPiece = (): PieceShape => ({ nodes: {}, inserted: [], deleted: [] });

export const isEmptyShape = (s: ShapeEdits | undefined) => !s || Object.values(s).every((ps) => !Object.keys(ps.nodes).length && !ps.inserted.length && !ps.deleted.length && !ps.darts?.length);

// ---------- names ----------

const MIRROR_EDGE: Record<string, string> = {
  shoulderR: 'shoulderL',
  shoulderL: 'shoulderR',
  armholeR: 'armholeL',
  armholeL: 'armholeR',
  sideR: 'sideL',
  sideL: 'sideR',
  slitR: 'slitL',
  slitL: 'slitR',
  capFront: 'capBack',
  capBack: 'capFront',
  underarmBack: 'underarmFront',
  underarmFront: 'underarmBack',
  endR: 'endL',
  endL: 'endR',
  necklineR: 'necklineL',
  necklineL: 'necklineR',
  neckFrontR: 'neckFrontL',
  neckFrontL: 'neckFrontR',
  openingR: 'openingL',
  openingL: 'openingR',
};
export const mirrorEdgeId = (id: string) => MIRROR_EDGE[id] ?? id;

/**
 * Seam partners: other pieces sewn to this one along an edge of the same name
 * (front and back side seams, trouser front and back inseams), with those
 * edge names. A hem or slit that both pieces have goes with them, so the
 * corner where the side seam meets the hem stays matched.
 */
export function seamPartners(pattern: Pattern, base: string): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  const piece = pattern.pieces.find((p) => pieceBase(p.id) === base);
  if (!piece) return out;
  for (const sm of pattern.seams) {
    const a = pieceBase(sm.a.piece), b = pieceBase(sm.b.piece);
    if (sm.a.edge !== sm.b.edge || a === b || (a !== base && b !== base)) continue;
    const other = a === base ? b : a;
    if (!out.has(other)) out.set(other, new Set());
    out.get(other)!.add(sm.a.edge);
  }
  for (const [other, edges] of out) {
    const op = pattern.pieces.find((p) => pieceBase(p.id) === other)!;
    for (const e of piece.edges) if ((e.kind === 'hem' || /^slit[RL]$/.test(e.id)) && op.edges.some((x) => x.id === e.id)) edges.add(e.id);
  }
  return out;
}

/** Edges that move with their partner under these options. */
const linkedHere = (edges: Set<string>, opts: ShapeOptions) => new Set([...edges].filter((e) => !(opts.unlinked ?? []).includes(e)));

const CORNER_NAMES: Record<string, string> = {
  'neckline@0': 'left neck point',
  'necklineL@0': 'left neck point',
  'necklineR@0': 'centre front neck',
  'shoulderR@0': 'right neck point',
  'armholeR@0': 'right shoulder point',
  'sideR@0': 'right underarm',
  'slitR@0': 'right slit top',
  'hem@0': 'right hem corner',
  'slitL@0': 'left hem corner',
  'armholeL@0': 'left underarm',
  'shoulderL@0': 'left shoulder point',
  'capFront@0': 'front underarm',
  'capBack@0': 'sleeve top',
  'underarmBack@0': 'back underarm',
  'cuff@0': 'back cuff corner',
  'underarmFront@0': 'front cuff corner',
};

export function nodeName(piece: PatternPiece, key: string): string {
  if (key === 'sideL@0') return piece.edges.some((e) => e.id === 'slitL') ? 'left slit top' : 'left hem corner';
  if (CORNER_NAMES[key]) return CORNER_NAMES[key];
  const edgeId = key.split(/[@~]/)[0];
  const edgeName = (EDGE_NAMES[edgeId] ?? edgeId).toLowerCase();
  return key.endsWith('@mid') ? `middle of the ${edgeName}` : `added point on the ${edgeName}`;
}

const keyEdge = (key: string) => key.split(/[@~]/)[0];
const isCornerKey = (key: string) => key.endsWith('@0');

// ---------- resolving ----------

interface EdgeCurve {
  curved: boolean;
  mid?: Vec2;
  startOut?: Vec2;
  midIn?: Vec2;
  midOut?: Vec2;
  endIn?: Vec2;
}

function edgeCurve(e: PieceEdge): EdgeCurve {
  const pts = e.points;
  const n = pts.length;
  if (n <= 2) return { curved: false };
  const { p: mid, tangent } = pointAt(pts, 0.5);
  const t = norm(tangent);
  const h1 = dist(pts[0], mid);
  const h2 = dist(mid, pts[n - 1]);
  return {
    curved: true,
    mid,
    startOut: scale(norm(sub(pts[1], pts[0])), K * h1),
    midIn: scale(t, -K * h1),
    midOut: scale(t, K * h2),
    endIn: scale(norm(sub(pts[n - 1], pts[n - 2])), -K * h2),
  };
}

const pick = (edit: Vec2 | null | undefined, base: Vec2 | null): Vec2 | null => (edit === undefined ? base : edit);

/** The points of each edge of a drafted piece, after the edits; edge i runs from nodes[i][0] to nodes[i+1][0]. */
export function resolvePiece(piece: PatternPiece, ps?: PieceShape): ResolvedNode[][] {
  const E = piece.edges;
  const n = E.length;
  const curves = E.map(edgeCurve);
  return E.map((e, i) => {
    const prev = curves[(i - 1 + n) % n];
    const c = curves[i];
    const nodes: ResolvedNode[] = [{ key: `${e.id}@0`, edgeId: e.id, t: 0, p: e.points[0], hin: prev.curved ? prev.endIn! : null, hout: c.curved ? c.startOut! : null, kind: 'corner' }];
    if (c.curved) nodes.push({ key: `${e.id}@mid`, edgeId: e.id, t: 0.5, p: c.mid!, hin: c.midIn!, hout: c.midOut!, kind: 'curve' });
    for (const ins of ps?.inserted ?? []) if (ins.edgeId === e.id) nodes.push({ key: `${e.id}~${ins.id}`, edgeId: e.id, t: ins.t, p: pointAt(e.points, ins.t).p, hin: null, hout: null, kind: 'added' });
    return nodes
      .filter((nd) => nd.kind === 'corner' || !ps?.deleted.includes(nd.key))
      .sort((a, b) => a.t - b.t)
      .map((nd) => {
        const ed = ps?.nodes[nd.key];
        if (!ed) return nd;
        return { ...nd, p: v(nd.p.x + ed.dx, nd.p.y + ed.dy), hin: pick(ed.hin, nd.hin), hout: pick(ed.hout, nd.hout) };
      });
  });
}

function cubic(p0: Vec2, c0: Vec2, c1: Vec2, p1: Vec2, t: number): Vec2 {
  const u = 1 - t;
  return v(u * u * u * p0.x + 3 * u * u * t * c0.x + 3 * u * t * t * c1.x + t * t * t * p1.x, u * u * u * p0.y + 3 * u * u * t * c0.y + 3 * u * t * t * c1.y + t * t * t * p1.y);
}

function segmentPoints(a: ResolvedNode, b: ResolvedNode): Vec2[] {
  if (!a.hout && !b.hin) return [b.p];
  const c0 = add(a.p, a.hout ?? v(0, 0));
  const c1 = add(b.p, b.hin ?? v(0, 0));
  const out: Vec2[] = [];
  for (let k = 1; k <= CURVE_STEPS; k++) out.push(cubic(a.p, c0, c1, b.p, k / CURVE_STEPS));
  return out;
}

function edgeTouched(piece: PatternPiece, i: number, ps: PieceShape): boolean {
  const e = piece.edges[i];
  const next = piece.edges[(i + 1) % piece.edges.length];
  if (ps.inserted.some((x) => x.edgeId === e.id)) return true;
  if (ps.deleted.some((k) => keyEdge(k) === e.id)) return true;
  return Object.keys(ps.nodes).some((k) => keyEdge(k) === e.id || k === `${next.id}@0`);
}

/** A piece with its edges rebuilt from the edited points; untouched edges keep their drafted points exactly. */
export function shapePiece(piece: PatternPiece, ps?: PieceShape): PatternPiece {
  if (!ps || (!Object.keys(ps.nodes).length && !ps.inserted.length && !ps.deleted.length)) return piece;
  const lists = resolvePiece(piece, ps);
  const n = piece.edges.length;
  const edges = piece.edges.map((e, i) => {
    if (!edgeTouched(piece, i, ps)) return e;
    const nodes = [...lists[i], lists[(i + 1) % n][0]];
    const pts: Vec2[] = [nodes[0].p];
    for (let k = 1; k < nodes.length; k++) pts.push(...segmentPoints(nodes[k - 1], nodes[k]));
    return { ...e, points: pts };
  });
  return { ...piece, edges };
}

/** Several layers' edits combined: offsets add up, later handles win. */
export function combineShapes(list: (ShapeEdits | undefined)[]): ShapeEdits {
  const out: ShapeEdits = {};
  for (const s of list) {
    if (!s) continue;
    for (const [pid, ps] of Object.entries(s)) {
      const o = (out[pid] ??= emptyPiece());
      for (const [k, ed] of Object.entries(ps.nodes)) {
        const cur = o.nodes[k] ?? { dx: 0, dy: 0 };
        o.nodes[k] = { dx: cur.dx + ed.dx, dy: cur.dy + ed.dy, hin: ed.hin !== undefined ? ed.hin : cur.hin, hout: ed.hout !== undefined ? ed.hout : cur.hout };
        if (o.nodes[k].hin === undefined) delete o.nodes[k].hin;
        if (o.nodes[k].hout === undefined) delete o.nodes[k].hout;
      }
      for (const ins of ps.inserted) if (!o.inserted.some((x) => x.id === ins.id && x.edgeId === ins.edgeId)) o.inserted.push(ins);
      for (const d of ps.deleted) if (!o.deleted.includes(d)) o.deleted.push(d);
      for (const d of ps.darts ?? []) o.darts = [...(o.darts ?? []).filter((x) => x.id !== d.id), d];
    }
  }
  return out;
}

const pieceBase = (id: string) => id.split('#')[0];

/** Apply free-form edits to a drafted pattern and re-measure its key dimensions. */
export function applyShapes(pattern: Pattern, shapes: ShapeEdits | undefined): Pattern {
  if (isEmptyShape(shapes)) return pattern;
  const shaped = { ...pattern, pieces: pattern.pieces.map((p) => shapePiece(p, shapes![pieceBase(p.id)])) };
  // finished sizes are measured before the darts are folded in
  const dimensions = measureDimensions(shaped);
  return { ...shaped, pieces: shaped.pieces.map((p) => applyDarts(p, shapes![pieceBase(p.id)]?.darts)), dimensions };
}

/** Finished dimensions taken from the geometry, so freehand changes show in the numbers. */
export function measureDimensions(pattern: Pattern): Record<string, number> {
  const D = { ...pattern.dimensions };
  const piece = (id: string) => pattern.pieces.find((p) => p.id === id);
  const edge = (p: PatternPiece | undefined, id: string) => p?.edges.find((e) => e.id === id);
  const front = piece('front');
  const back = piece('back');
  const sleeve = piece('sleeve#R');
  const maxY = (pts: Vec2[]) => Math.max(...pts.map((q) => q.y));
  if (front) {
    D.length = maxY(sewingLoop(front));
    const ar = edge(front, 'sideR')?.points[0];
    const alPts = edge(front, 'sideL')?.points;
    const al = alPts?.[alPts.length - 1];
    const widthOf = (p: PatternPiece | undefined) => {
      const a = edge(p, 'sideR')?.points[0];
      const bp = edge(p, 'sideL')?.points;
      return a && bp ? a.x - bp[bp.length - 1].x : 0;
    };
    if (ar && al) {
      D.panelWidth = ar.x - al.x;
      D.finishedChest = widthOf(front) + (widthOf(back) || widthOf(front));
    }
    const hem = edge(front, 'hem')?.points;
    if (hem) D.hemWidthPerPanel = Math.abs(hem[0].x - hem[hem.length - 1].x);
    const slit = edge(front, 'slitR')?.points;
    D.sideSlit = slit ? Math.abs(slit[slit.length - 1].y - slit[0].y) : 0;
    const necks = front.edges.filter((e) => e.kind === 'neck');
    if (necks.length) D.frontNeckDepth = Math.max(...necks.map((e) => maxY(e.points)));
    const bn = edge(back, 'neckline');
    if (necks.length && bn) D.neckOpeningPerimeter = necks.reduce((a, e) => a + edgeLength(e), 0) + edgeLength(bn);
    const ah = edge(front, 'armholeR')?.points;
    if (ah) D.armholeDepth = Math.abs(ah[ah.length - 1].y - ah[0].y);
  }
  if (sleeve) {
    D.sleevePieceLength = maxY(sewingLoop(sleeve));
    D.sleeveFinishedFromShoulder = D.sleevePieceLength + (D.shoulderDrop ?? 0) + (D.cuffDepth ?? 0);
    const cuff = edge(sleeve, 'cuff');
    if (cuff) D.cuff = polylineLength(cuff.points);
  }
  return D;
}

// ---------- editing ----------

interface Change {
  /** added to the offset */
  dd?: Vec2;
  hin?: Vec2 | null;
  hout?: Vec2 | null;
}

const mirrorVec = (p: Vec2) => v(-p.x, p.y);
const mirrorHandle = (h: Vec2 | null | undefined) => (h === undefined ? undefined : h === null ? null : mirrorVec(h));

function mirrorChange(c: Change): Change {
  // running direction reverses on the other half, so in and out swap
  return { dd: c.dd && mirrorVec(c.dd), hin: mirrorHandle(c.hout), hout: mirrorHandle(c.hin) };
}

/** The matching point on the other half of the piece, or null if there is none. */
export function mirrorKey(piece: PatternPiece, key: string): string | null {
  const edgeId = keyEdge(key);
  const me = mirrorEdgeId(edgeId);
  const idx = piece.edges.findIndex((e) => e.id === me);
  if (idx < 0) return null;
  if (isCornerKey(key)) return `${piece.edges[(idx + 1) % piece.edges.length].id}@0`;
  if (key.endsWith('@mid')) return `${me}@mid`;
  const id = key.split('~')[1];
  if (me === edgeId && id.endsWith('c')) return key; // a centre point on a symmetric edge
  return `${me}~${id.endsWith('m') ? id.slice(0, -1) : `${id}m`}`;
}

function linkable(piece: PatternPiece, key: string, linked: Set<string>) {
  const edgeId = keyEdge(key);
  if (linked.has(edgeId)) return true;
  if (!isCornerKey(key)) return false;
  const i = piece.edges.findIndex((e) => e.id === edgeId);
  const prev = piece.edges[(i - 1 + piece.edges.length) % piece.edges.length];
  return linked.has(prev.id);
}

interface Target {
  piece: string;
  key: string;
  change: Change;
}

function basePiece(pattern: Pattern, base: string) {
  return pattern.pieces.find((p) => pieceBase(p.id) === base)!;
}

/** Where one change lands once mirroring and front/back linking are applied. */
function targets(pattern: Pattern, base: string, key: string, change: Change, opts: ShapeOptions): Target[] {
  const piece = basePiece(pattern, base);
  const out: Target[] = [];
  const mk = opts.mirror ? mirrorKey(piece, key) : null;
  let c = change;
  if (mk === key) {
    // a point on the centre line stays on it, with symmetric handles
    c = { ...change, dd: change.dd && v(0, change.dd.y) };
    if (change.hout !== undefined) c.hin = mirrorHandle(change.hout);
    else if (change.hin !== undefined) c.hout = mirrorHandle(change.hin);
  }
  out.push({ piece: base, key, change: c });
  if (mk && mk !== key) out.push({ piece: base, key: mk, change: mirrorChange(c) });
  if (!opts.link) return out;
  for (const [other, edges] of seamPartners(pattern, base)) {
    const linked = linkedHere(edges, opts);
    if (linkable(piece, key, linked)) out.push({ piece: other, key, change: c });
    if (mk && mk !== key && linkable(piece, mk, linked)) out.push({ piece: other, key: mk, change: mirrorChange(c) });
  }
  return out;
}

function applyChange(ps: PieceShape, key: string, c: Change) {
  const cur = ps.nodes[key] ?? { dx: 0, dy: 0 };
  const next: NodeEdit = { ...cur };
  if (c.dd) {
    next.dx = cur.dx + c.dd.x;
    next.dy = cur.dy + c.dd.y;
  }
  if (c.hin !== undefined) next.hin = c.hin;
  if (c.hout !== undefined) next.hout = c.hout;
  ps.nodes[key] = next;
}

const cloneShapes = (s: ShapeEdits | undefined): ShapeEdits => structuredClone(s ?? {});

function applyTargets(s: ShapeEdits | undefined, ts: Target[]): ShapeEdits {
  const out = cloneShapes(s);
  const seen = new Set<string>();
  for (const t of ts) {
    const id = `${t.piece}|${t.key}`;
    if (seen.has(id)) continue;
    seen.add(id);
    applyChange((out[t.piece] ??= emptyPiece()), t.key, t.change);
  }
  return out;
}

/** Move a point by `delta` mm. */
export function moveNode(s: ShapeEdits | undefined, pattern: Pattern, base: string, key: string, delta: Vec2, opts: ShapeOptions): ShapeEdits {
  return applyTargets(s, targets(pattern, base, key, { dd: delta }, opts));
}

/** Set a point's curve handles (null = straight on that side). */
export function setHandles(s: ShapeEdits | undefined, pattern: Pattern, base: string, key: string, h: { hin?: Vec2 | null; hout?: Vec2 | null }, opts: ShapeOptions): ShapeEdits {
  return applyTargets(s, targets(pattern, base, key, h, opts));
}

/** Move a whole edge (all its points and both corners). */
export function moveEdge(s: ShapeEdits | undefined, pattern: Pattern, base: string, edgeId: string, delta: Vec2, opts: ShapeOptions, current?: ShapeEdits): ShapeEdits {
  const piece = basePiece(pattern, base);
  const i = piece.edges.findIndex((e) => e.id === edgeId);
  const lists = resolvePiece(piece, (current ?? s)?.[base]);
  const keys = [...lists[i].map((n) => n.key), lists[(i + 1) % lists.length][0].key];
  const symmetricEdge = mirrorEdgeId(edgeId) === edgeId;
  const d = opts.mirror && symmetricEdge ? v(0, delta.y) : delta;
  const direct = new Set(keys);
  const ts: Target[] = [];
  for (const k of keys) {
    for (const t of targets(pattern, base, k, { dd: d }, { ...opts, mirror: false })) ts.push(t);
    const mk = opts.mirror ? mirrorKey(piece, k) : null;
    if (mk && !direct.has(mk)) for (const t of targets(pattern, base, mk, { dd: mirrorVec(d) }, { ...opts, mirror: false })) ts.push(t);
  }
  return applyTargets(s, ts);
}

let seq = 0;
export const newPointId = () => `${Date.now().toString(36)}${++seq}`;
/** Add a point on an edge at arc-length fraction `t` of the drafted edge, placed at `at` (piece coordinates). Returns the new key. */
export function insertNode(s: ShapeEdits | undefined, pattern: Pattern, base: string, edgeId: string, t: number, at: Vec2, opts: ShapeOptions, fixedId?: string): { shapes: ShapeEdits; key: string } {
  const piece = basePiece(pattern, base);
  const e = piece.edges.find((x) => x.id === edgeId)!;
  const symmetricEdge = mirrorEdgeId(edgeId) === edgeId;
  const centred = opts.mirror && symmetricEdge && Math.abs(t - 0.5) < 0.03;
  const tt = centred ? 0.5 : Math.min(0.98, Math.max(0.02, t));
  const id = `${fixedId ?? newPointId()}${centred ? 'c' : ''}`;
  const key = `${edgeId}~${id}`;
  const out = cloneShapes(s);
  const add1 = (pid: string, ins: InsertedNode) => {
    const ps = (out[pid] ??= emptyPiece());
    if (!ps.inserted.some((x) => x.id === ins.id && x.edgeId === ins.edgeId)) ps.inserted.push(ins);
  };
  const pieces = [base, ...(opts.link ? [...seamPartners(pattern, base)].filter(([, edges]) => linkedHere(edges, opts).has(edgeId)).map(([other]) => other) : [])];
  for (const pid of pieces) {
    add1(pid, { id, edgeId, t: tt });
    if (opts.mirror && !centred) add1(pid, { id: `${id}m`, edgeId: mirrorEdgeId(edgeId), t: symmetricEdge ? 1 - tt : 1 - tt });
  }
  // put the new point exactly where it was clicked
  const basePos = pointAt(e.points, tt).p;
  const delta = sub(at, basePos);
  return { shapes: delta.x || delta.y ? moveNode(out, pattern, base, key, delta, opts) : out, key };
}

/** Remove an added or curve point (corners stay). */
export function deleteNode(s: ShapeEdits | undefined, pattern: Pattern, base: string, key: string, opts: ShapeOptions): ShapeEdits {
  if (isCornerKey(key)) return cloneShapes(s);
  const out = cloneShapes(s);
  for (const t of targets(pattern, base, key, {}, opts)) {
    const ps = (out[t.piece] ??= emptyPiece());
    delete ps.nodes[t.key];
    if (t.key.includes('~')) {
      const id = t.key.split('~')[1];
      ps.inserted = ps.inserted.filter((x) => !(x.id === id && x.edgeId === keyEdge(t.key)));
    } else if (!ps.deleted.includes(t.key)) ps.deleted.push(t.key);
  }
  return out;
}

/** Turn a point into a smooth curve point (handles along its neighbours) or back into a sharp corner. */
export function toggleSmooth(s: ShapeEdits | undefined, pattern: Pattern, base: string, key: string, opts: ShapeOptions, current: ResolvedNode[][]): ShapeEdits {
  const flat = current.flat();
  const i = flat.findIndex((n) => n.key === key);
  if (i < 0) return cloneShapes(s);
  const nd = flat[i];
  if (nd.hin || nd.hout) return setHandles(s, pattern, base, key, { hin: null, hout: null }, opts);
  const prev = flat[(i - 1 + flat.length) % flat.length];
  const next = flat[(i + 1) % flat.length];
  const dir = norm(sub(next.p, prev.p));
  const a = dist(prev.p, nd.p) * K;
  const b = dist(nd.p, next.p) * K;
  return setHandles(s, pattern, base, key, { hin: scale(dir, -a), hout: scale(dir, b) }, opts);
}

// ---------- measuring and exact values ----------

/** The current length of an edge once all edits are applied. */
export const shapedEdgeLength = (pattern: Pattern, all: ShapeEdits, base: string, edgeId: string) => {
  const piece = shapePiece(basePiece(pattern, base), all[base]);
  return edgeLength(piece.edges.find((e) => e.id === edgeId)!);
};

/**
 * Make an edge an exact length by moving its free end along the edge's chord,
 * holding the other end fixed, the way a tailor walks a tape along a seam.
 * `others` = edits from the other visible layers, `layer` = the layer being edited.
 */
export function setEdgeLength(layer: ShapeEdits | undefined, others: ShapeEdits, pattern: Pattern, base: string, edgeId: string, target: number, anchor: 'start' | 'end', opts: ShapeOptions): ShapeEdits {
  const piece = basePiece(pattern, base);
  const i = piece.edges.findIndex((e) => e.id === edgeId);
  const n = piece.edges.length;
  const all = () => combineShapes([others, layer]);
  const lists = resolvePiece(piece, all()[base]);
  const startNode = lists[i][0];
  const endNode = lists[(i + 1) % n][0];
  const free = anchor === 'start' ? endNode : startNode;
  const fixed = anchor === 'start' ? startNode : endNode;
  const dir = norm(sub(free.p, fixed.p));
  const lengthWith = (amount: number) => {
    const s = moveNode(layer, pattern, base, free.key, scale(dir, amount), opts);
    return { s, L: shapedEdgeLength(pattern, combineShapes([others, s]), base, edgeId) };
  };
  let a0 = 0;
  let L0 = shapedEdgeLength(pattern, all(), base, edgeId);
  let a1 = target - L0;
  let r = lengthWith(a1);
  for (let k = 0; k < 12 && Math.abs(r.L - target) > 0.01; k++) {
    const slope = (r.L - L0) / (a1 - a0 || 1e-9);
    const a2 = a1 + (target - r.L) / (Math.abs(slope) > 1e-6 ? slope : 1);
    a0 = a1;
    L0 = r.L;
    a1 = a2;
    r = lengthWith(a1);
  }
  return r.s;
}

/** Angle of a straight edge from the horizontal, degrees (y down, so positive slopes downwards). */
export function edgeAngle(pts: Vec2[]): number {
  const a = pts[0];
  const b = pts[pts.length - 1];
  return (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
}

/** Turn an edge about its fixed end to an exact angle, keeping its chord length. */
export function setEdgeAngle(layer: ShapeEdits | undefined, others: ShapeEdits, pattern: Pattern, base: string, edgeId: string, angleDeg: number, anchor: 'start' | 'end', opts: ShapeOptions): ShapeEdits {
  const piece = basePiece(pattern, base);
  const i = piece.edges.findIndex((e) => e.id === edgeId);
  const lists = resolvePiece(piece, combineShapes([others, layer])[base]);
  const s0 = lists[i][0];
  const e0 = lists[(i + 1) % lists.length][0];
  const r = dist(s0.p, e0.p);
  const th = (angleDeg * Math.PI) / 180;
  if (anchor === 'start') return moveNode(layer, pattern, base, e0.key, sub(add(s0.p, v(r * Math.cos(th), r * Math.sin(th))), e0.p), opts);
  return moveNode(layer, pattern, base, s0.key, sub(sub(e0.p, v(r * Math.cos(th), r * Math.sin(th))), s0.p), opts);
}

/** Nearest point on an edge polyline: arc-length fraction and distance. */
export function nearestOnEdge(pts: Vec2[], q: Vec2): { t: number; d: number; p: Vec2 } {
  const total = polylineLength(pts);
  let best = { t: 0, d: Infinity, p: pts[0] };
  let acc = 0;
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1];
    const b = pts[k];
    const ab = sub(b, a);
    const L = len(ab);
    const f = L > 0 ? Math.max(0, Math.min(1, ((q.x - a.x) * ab.x + (q.y - a.y) * ab.y) / (L * L))) : 0;
    const p = add(a, scale(ab, f));
    const d = dist(p, q);
    if (d < best.d) best = { t: total > 0 ? (acc + f * L) / total : 0, d, p };
    acc += L;
  }
  return best;
}

/** True when a piece's sewing line crosses itself (the cloth mesh and cutting would be wrong). */
export function selfIntersects(piece: PatternPiece): boolean {
  const loop = sewingLoop(piece);
  const n = loop.length;
  const cross = (a: Vec2, b: Vec2, c: Vec2) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  for (let i = 0; i < n; i++) {
    const a = loop[i];
    const b = loop[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const c = loop[j];
      const d = loop[(j + 1) % n];
      const d1 = cross(a, b, c);
      const d2 = cross(a, b, d);
      const d3 = cross(c, d, a);
      const d4 = cross(c, d, b);
      if (((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) && ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9))) return true;
    }
  }
  return false;
}

export function shapeSummary(s: ShapeEdits | undefined): string {
  if (!s) return 'no change';
  let moved = 0;
  let added = 0;
  let curved = 0;
  let darts = 0;
  for (const ps of Object.values(s)) {
    darts += ps.darts?.length ?? 0;
    for (const ed of Object.values(ps.nodes)) {
      if (Math.abs(ed.dx) + Math.abs(ed.dy) > 0.05) moved++;
      if (ed.hin !== undefined || ed.hout !== undefined) curved++;
    }
    added += ps.inserted.length;
  }
  const parts = [moved && `${moved} point${moved > 1 ? 's' : ''} moved`, added && `${added} added`, curved && `${curved} curve${curved > 1 ? 's' : ''} shaped`, darts && `${darts} dart${darts > 1 ? 's' : ''}`].filter(Boolean);
  return parts.length ? parts.join(', ') : 'no change';
}

/**
 * Keep the sleeve head the same length as the armhole it is set into: after an
 * armhole changes, move the sleeve's underarm corners along the cap so the
 * front and back halves of the cap match the front and back armholes.
 */
export function trueSleeveToArmholes(layer: ShapeEdits | undefined, others: ShapeEdits, pattern: Pattern): ShapeEdits | undefined {
  const all = () => combineShapes([others, layer]);
  const front = shapePiece(basePiece(pattern, 'front'), all().front);
  const back = shapePiece(basePiece(pattern, 'back'), all().back);
  const armF = front.edges.find((e) => e.id === 'armholeR');
  const armB = back.edges.find((e) => e.id === 'armholeR');
  if (!armF || !armB || !pattern.pieces.some((p) => pieceBase(p.id) === 'sleeve')) return layer;
  const solo: ShapeOptions = { mirror: false, link: false };
  let out = layer;
  const fix = (edgeId: string, target: number, anchor: 'start' | 'end') => {
    const cur = shapedEdgeLength(pattern, combineShapes([others, out]), 'sleeve', edgeId);
    if (Math.abs(cur - target) > 0.05) out = setEdgeLength(out, others, pattern, 'sleeve', edgeId, target, anchor, solo);
  };
  fix('capFront', edgeLength(armF), 'end'); // sleeve top stays, front underarm moves
  fix('capBack', edgeLength(armB), 'start'); // sleeve top stays, back underarm moves
  return out;
}
