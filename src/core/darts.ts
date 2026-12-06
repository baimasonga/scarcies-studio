// Darts: a wedge folded out of a piece and stitched closed, to shape flat
// cloth round the bust, waist or seat.
//
// A dart sits on one edge of a piece: its mouth is centred at a point on the
// edge, it is `width` wide there and its point (apex) lies `length` inside the
// piece. On the pattern the wedge is part of the sewing line (the line dips in
// to the apex and comes back out), the way a dart is drawn on paper; the
// cutting line bridges straight across the mouth, as the dart is folded, not
// cut out. For the 3D drape the edge is split at the dart and the two legs are
// sewn to each other, so the cloth is shaped by it like a real dart.
//
// Darts ride on alteration layers with the free-form edits (PieceShape.darts),
// as positions along the shaped edge, so they move with a new measurement.

import { Pattern, PatternPiece, PieceEdge, Seam, sewingLoop } from './pattern';
import { Vec2, v, add, sub, scale, dist, len, pointAt, polylineLength, pointInPolygon, splitAtLengths, bounds, resample } from './geometry';
import type { ShapeEdits, PieceShape } from './shape';
import { Measurements, bodyValue, isTaken } from './measurements';

export interface Dart {
  id: string;
  edgeId: string;
  /** centre of the mouth as an arc-length fraction along the shaped edge (before any dart) */
  t: number;
  /** mouth width on the sewing line, mm */
  width: number;
  /** from the mouth centre to the point, mm */
  length: number;
  /** tilt from square to the edge, degrees (positive turns towards the edge's end) */
  angle: number;
  /**
   * A fish-eye (double-pointed) dart sits inside the piece, not on an edge:
   * widest at its centre (u, v: fractions across and down the piece's
   * sewing-line box), pointed `length` above and `down` below it. Its edgeId
   * is empty and t / angle are unused.
   */
  kind?: 'fisheye';
  u?: number;
  v?: number;
  down?: number;
}

export const DART_LIMITS = { width: [4, 120], length: [20, 400], angle: [-60, 60] } as const;

/** Where a fish-eye dart sits on a piece, its four corners in piece coordinates. */
export interface FishEye {
  id: string;
  top: Vec2;
  bottom: Vec2;
  left: Vec2;
  right: Vec2;
  /** the widest line, where the dart takes the most cloth */
  centre: Vec2;
  width: number;
}

export const isFishEye = (d: Dart) => d.kind === 'fisheye';

/** A fish-eye's corners on a piece (the piece as shaped, before darts). */
export function fishEyeGeometry(piece: PatternPiece, d: Dart): FishEye {
  const b = bounds(sewingLoop(piece));
  const c = v(b.minX + clamp(d.u ?? 0.5, 0, 1) * (b.maxX - b.minX), b.minY + clamp(d.v ?? 0.5, 0, 1) * (b.maxY - b.minY));
  const w = clamp(d.width, DART_LIMITS.width[0], DART_LIMITS.width[1]);
  const up = clamp(d.length, DART_LIMITS.length[0], DART_LIMITS.length[1]);
  const dn = clamp(d.down ?? d.length, DART_LIMITS.length[0], DART_LIMITS.length[1]);
  return { id: d.id, top: v(c.x, c.y - up), bottom: v(c.x, c.y + dn), left: v(c.x - w / 2, c.y), right: v(c.x + w / 2, c.y), centre: c, width: w };
}

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

function nearestT(pts: Vec2[], q: Vec2): number {
  const total = polylineLength(pts);
  let best = Infinity;
  let bt = 0;
  let acc = 0;
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1];
    const ab = sub(pts[k], a);
    const L = len(ab);
    const f = L > 0 ? clamp(((q.x - a.x) * ab.x + (q.y - a.y) * ab.y) / (L * L), 0, 1) : 0;
    const d = dist(add(a, scale(ab, f)), q);
    if (d < best) {
      best = d;
      bt = total > 0 ? (acc + f * L) / total : 0;
    }
    acc += L;
  }
  return bt;
}

/** Where a dart's mouth and point land on an edge (points of the undarted edge). */
export function dartGeometry(piece: PatternPiece, pts: Vec2[], d: Dart): { m1: Vec2; m2: Vec2; apex: Vec2; u1: number; u2: number } {
  const L = polylineLength(pts);
  const w = clamp(d.width, DART_LIMITS.width[0], Math.max(DART_LIMITS.width[0], L - 20));
  const c = clamp(d.t * L, w / 2 + 5, L - w / 2 - 5);
  const u1 = c - w / 2;
  const u2 = c + w / 2;
  const { p: mid, tangent } = pointAt(pts, c / L);
  // into the piece: square to the edge, on the side the cloth is
  let inward = v(-tangent.y, tangent.x);
  if (!pointInPolygon(add(mid, scale(inward, 2)), sewingLoop(piece))) inward = scale(inward, -1);
  const a = (clamp(d.angle, DART_LIMITS.angle[0], DART_LIMITS.angle[1]) * Math.PI) / 180;
  // positive angle leans the point towards the edge's end
  const along = tangent;
  const dir = add(scale(inward, Math.cos(a)), scale(along, Math.sin(a)));
  const apex = add(mid, scale(dir, clamp(d.length, DART_LIMITS.length[0], DART_LIMITS.length[1])));
  return { m1: pointAt(pts, u1 / L).p, m2: pointAt(pts, u2 / L).p, apex, u1, u2 };
}

/** One piece with its darts cut into the sewing line. */
export function applyDarts(piece: PatternPiece, all: Dart[] | undefined): PatternPiece {
  if (!all?.length) return piece;
  const fish = all.filter(isFishEye);
  const darts = all.filter((d) => !isFishEye(d));
  // fish-eyes stay inside the piece: drawn and printed, closed only for the drape
  const fishEyes = fish.map((d) => fishEyeGeometry(piece, d)).filter((f) => pointInPolygon(f.centre, sewingLoop(piece)));
  const withFish = fishEyes.length ? { ...piece, fishEyes } : piece;
  if (!darts.length) return withFish;
  piece = withFish;
  const edges = piece.edges.map((e) => {
    const mine = darts.filter((d) => d.edgeId === e.id).sort((a, b) => a.t - b.t);
    if (!mine.length) return e;
    const geo: ReturnType<typeof dartGeometry>[] = [];
    const ids: string[] = [];
    for (const d of mine) {
      const g = dartGeometry(piece, e.points, d);
      // darts on one edge never overlap: a later one that would is left out
      if (geo.length && g.u1 < geo[geo.length - 1].u2 + 2) continue;
      geo.push(g);
      ids.push(d.id);
    }
    const cuts: number[] = [];
    let at = 0;
    for (const g of geo) {
      cuts.push(g.u1 - at, g.u2 - g.u1);
      at = g.u2;
    }
    const parts = splitAtLengths(e.points, cuts);
    const pts: Vec2[] = [...parts[0]];
    const apexes: number[] = [];
    geo.forEach((g, k) => {
      apexes.push(pts.length);
      pts.push(g.apex);
      pts.push(...parts[2 * k + 2]);
    });
    return { ...e, points: pts, darts: apexes, dartIds: ids };
  });
  // notches keep their place on the cloth
  const notches = piece.notches.map((n) => {
    const before = piece.edges.find((x) => x.id === n.edgeId);
    const after = edges.find((x) => x.id === n.edgeId);
    if (!before || !after || before === after) return n;
    return { ...n, t: nearestT(after.points, pointAt(before.points, n.t).p) };
  });
  return { ...piece, edges, notches };
}

// ---------- for the 3D drape: split edges at darts and sew the legs ----------

interface Cut {
  /** sewn-length fraction along the edge, in the edge's own direction */
  f: number;
  /** index of the dart's point in the edge's points, if this cut is a dart */
  apex?: number;
}

/** The sewn runs of an edge between its darts, with their lengths. */
function runs(e: PieceEdge): Vec2[][] {
  const out: Vec2[][] = [];
  let cur: Vec2[] = [];
  e.points.forEach((p, i) => {
    if (e.darts?.includes(i)) {
      out.push(cur);
      cur = [];
    } else cur.push(p);
  });
  out.push(cur);
  return out;
}

/**
 * A pattern whose darted edges are split at each dart, with each dart's two
 * legs sewn to each other, and the edge they sew to split to match, so the
 * cloth mesh pairs vertices one to one. Only the 3D drape uses it.
 */
export function splitDarts(p: Pattern): Pattern {
  if (!p.pieces.some((pc) => pc.edges.some((e) => e.darts?.length))) return p;
  const key = (piece: string, edge: string) => `${piece}.${edge}`;
  const cuts = new Map<string, Cut[]>();
  const edgeOf = (piece: string, edge: string) => p.pieces.find((x) => x.id === piece)?.edges.find((x) => x.id === edge);
  const own = (e: PieceEdge): Cut[] => {
    if (!e.darts?.length) return [];
    const rs = runs(e).map(polylineLength);
    const S = rs.reduce((a, b) => a + b, 0) || 1;
    let acc = 0;
    return e.darts.map((apex, k) => {
      acc += rs[k];
      return { f: acc / S, apex };
    });
  };
  for (const pc of p.pieces) for (const e of pc.edges) cuts.set(key(pc.id, e.id), own(e));
  // a dart on one side of a seam splits the other side at the same place along the seam
  for (const s of p.seams) {
    const ea = edgeOf(s.a.piece, s.a.edge), eb = edgeOf(s.b.piece, s.b.edge);
    if (!ea || !eb) continue;
    const ca = own(ea), cb = own(eb);
    const toB = (f: number) => (s.a.reversed !== s.b.reversed ? 1 - f : f);
    const ka = key(s.a.piece, s.a.edge), kb = key(s.b.piece, s.b.edge);
    cuts.set(ka, [...cuts.get(ka)!, ...cb.map((c) => ({ f: toB(c.f) }))]);
    cuts.set(kb, [...cuts.get(kb)!, ...ca.map((c) => ({ f: toB(c.f) }))]);
  }
  for (const [k, list] of cuts) {
    list.sort((a, b) => a.f - b.f);
    const merged: Cut[] = [];
    for (const c of list) {
      const last = merged[merged.length - 1];
      if (last && Math.abs(last.f - c.f) < 1e-4) {
        if (c.apex !== undefined) last.apex = c.apex;
      } else merged.push({ ...c });
    }
    cuts.set(k, merged.filter((c) => c.f > 1e-4 && c.f < 1 - 1e-4));
  }

  const parts = new Map<string, string[]>();
  const seams: Seam[] = [];
  const partId = (edge: string, k: number) => (k === 0 ? edge : `${edge}/${k + 1}`);
  const pieces = p.pieces.map((pc) => {
    const edges: PieceEdge[] = [];
    for (const e of pc.edges) {
      const list = cuts.get(key(pc.id, e.id)) ?? [];
      if (!list.length) {
        edges.push(e);
        parts.set(key(pc.id, e.id), [e.id]);
        continue;
      }
      const rs = runs(e);
      const lens = rs.map(polylineLength);
      const S = lens.reduce((a, b) => a + b, 0);
      // sewn distance -> run index and local distance; a dart boundary belongs to the run after it
      const bounds = [0, ...list.map((c) => c.f * S), S];
      const ids: string[] = [];
      let dartNo = 0;
      for (let k = 0; k < bounds.length - 1; k++) {
        const s0 = bounds[k], s1 = bounds[k + 1];
        const mid = (s0 + s1) / 2;
        let ri = 0, off = 0;
        while (ri < rs.length - 1 && off + lens[ri] < mid) off += lens[ri++];
        const run = rs[ri];
        const pieces3 = splitAtLengths(run, [Math.max(0, s0 - off), Math.max(1e-6, s1 - s0)]);
        const seg = s0 - off <= 1e-6 ? splitAtLengths(run, [s1 - off])[0] : pieces3[1];
        const id = partId(e.id, k);
        ids.push(id);
        edges.push({ ...e, id, points: seg, darts: undefined, dartIds: undefined });
        const c = list[k];
        if (c && c.apex !== undefined) {
          dartNo++;
          const a = `${e.id}/d${dartNo}a`, b = `${e.id}/d${dartNo}b`;
          const m1 = seg[seg.length - 1];
          const apex = e.points[c.apex];
          const nextRun = rs[ri + 1];
          const m2 = nextRun ? nextRun[0] : m1;
          edges.push({ id: a, kind: 'seam', allowance: e.allowance, points: [m1, apex] });
          edges.push({ id: b, kind: 'seam', allowance: e.allowance, points: [apex, m2] });
          // both legs sewn from the mouth to the point
          seams.push({ id: `${pc.id}.${e.id}/d${dartNo}`, name: 'Dart', a: { piece: pc.id, edge: a, reversed: false }, b: { piece: pc.id, edge: b, reversed: true }, ease: 0 });
        }
      }
      parts.set(key(pc.id, e.id), ids);
    }
    return { ...pc, edges, notches: [] };
  });

  for (const s of p.seams) {
    const pa = parts.get(key(s.a.piece, s.a.edge)) ?? [s.a.edge];
    const pb = parts.get(key(s.b.piece, s.b.edge)) ?? [s.b.edge];
    if (pa.length !== pb.length) {
      seams.push({ ...s, a: { ...s.a, edge: pa[0] }, b: { ...s.b, edge: pb[0] } });
      continue;
    }
    const A = s.a.reversed ? [...pa].reverse() : pa;
    const B = s.b.reversed ? [...pb].reverse() : pb;
    A.forEach((ea, k) => seams.push({ ...s, id: k ? `${s.id}/${k + 1}` : s.id, a: { ...s.a, edge: ea }, b: { ...s.b, edge: B[k] } }));
  }
  const anchors = p.anchors?.flatMap((an) => (parts.get(key(an.piece, an.edge)) ?? [an.edge]).map((edge) => ({ ...an, edge })));
  return { ...p, pieces, seams, ...(anchors ? { anchors } : {}) };
}

/**
 * For the 3D drape only: each fish-eye dart closed, the way it is sewn. The
 * outline on either side of the dart is drawn in by half its width at the
 * dart's centre, tapering to nothing at its two points, so the piece is that
 * much narrower round the waist and the cloth shapes over the bust and seat.
 */
export function closeFishEyes(p: Pattern): Pattern {
  if (!p.pieces.some((pc) => pc.fishEyes?.length)) return p;
  return {
    ...p,
    pieces: p.pieces.map((pc) => {
      if (!pc.fishEyes?.length) return pc;
      const shift = (q: Vec2) => {
        let dx = 0;
        for (const f of pc.fishEyes!) {
          const y0 = f.top.y, y1 = f.bottom.y, cy = f.centre.y;
          if (q.y <= y0 || q.y >= y1) continue;
          const taper = q.y < cy ? (q.y - y0) / (cy - y0) : (y1 - q.y) / (y1 - cy);
          // a point just over the dart's centre line moves less, so nothing crosses
          const side = clamp((q.x - f.centre.x) / (f.width / 2), -1, 1);
          dx -= (side * f.width * taper) / 2;
        }
        return v(q.x + dx, q.y);
      };
      // edges are sampled finely first so a straight side seam takes the curve
      const edges = pc.edges.map((e) => {
        const L = polylineLength(e.points);
        const fine = L > 20 && !e.darts?.length ? resample(e.points, Math.ceil(L / 10)) : e.points;
        // with a point exactly where it crosses each dart's points and widest line
        const ys = pc.fishEyes!.flatMap((f) => [f.top.y, f.centre.y, f.bottom.y]);
        const pts: Vec2[] = [fine[0]];
        for (let k = 1; k < fine.length; k++) {
          const a = fine[k - 1], b = fine[k];
          const cross = ys.filter((y) => (y - a.y) * (y - b.y) < 0).map((y) => (y - a.y) / (b.y - a.y));
          cross.sort((x, z) => x - z).forEach((f) => pts.push(v(a.x + f * (b.x - a.x), a.y + f * (b.y - a.y))));
          pts.push(b);
        }
        return { ...e, points: pts.map(shift) };
      });
      return { ...pc, edges, labelAt: shift(pc.labelAt) };
    }),
  };
}

// ---------- editing ----------

let seq = 0;
export const newDartId = () => `d${Date.now().toString(36)}${++seq}`;
/** A dart's twin on the other half of the piece (mirror on), by id. */
const twinId = (id: string) => (id.endsWith('m') ? id.slice(0, -1) : `${id}m`);

const emptyPiece = (): PieceShape => ({ nodes: {}, inserted: [], deleted: [] });

export function dartsOf(s: ShapeEdits | undefined, base: string): Dart[] {
  return s?.[base]?.darts ?? [];
}

export function findDart(s: ShapeEdits | undefined, base: string, id: string): Dart | undefined {
  return dartsOf(s, base).find((d) => d.id === id);
}

/** Sensible first size for a dart on an edge this long. */
export function defaultDart(edgeLen: number): Pick<Dart, 'width' | 'length' | 'angle'> {
  return { width: Math.round(clamp(edgeLen * 0.08, 10, 30)), length: Math.round(clamp(edgeLen * 0.25, 40, 100)), angle: 0 };
}

/**
 * The bust points on a front piece (x = 0 at centre front, y = 0 at the high
 * point of shoulder), when the client's bust point was measured; else null.
 */
export function bustApexes(m: Measurements): Vec2[] | null {
  if (!isTaken(m, 'bustPoint')) return null;
  const half = bodyValue(m, 'bustSpan') / 2;
  return [v(half, m.bustPoint!), v(-half, m.bustPoint!)];
}

/**
 * A new dart on the front aims at the nearer bust point and stops short of it
 * (2 cm from the side or waist, as tailors draw them). Null when the point is
 * not on the piece or out of a dart's reach from there: the usual default then.
 */
export function dartTowards(piece: PatternPiece, pts: Vec2[], t: number, apexes: Vec2[] | null, stopShort = 20): Pick<Dart, 'length' | 'angle'> | null {
  if (!apexes?.length || basePieceOf(piece.id) !== 'front') return null;
  const loop = sewingLoop(piece);
  const { p: mid, tangent } = pointAt(pts, clamp(t, 0, 1));
  let inward = v(-tangent.y, tangent.x);
  if (!pointInPolygon(add(mid, scale(inward, 2)), loop)) inward = scale(inward, -1);
  const target = apexes.filter((a) => pointInPolygon(a, loop)).sort((a, b) => dist(a, mid) - dist(b, mid))[0];
  if (!target) return null;
  const d = sub(target, mid);
  const length = Math.round(len(d) - stopShort);
  const angle = Math.round((Math.atan2(d.x * tangent.x + d.y * tangent.y, d.x * inward.x + d.y * inward.y) * 180) / Math.PI);
  if (length < DART_LIMITS.length[0] || length > DART_LIMITS.length[1] || Math.abs(angle) > DART_LIMITS.angle[1]) return null;
  return { length, angle };
}

const basePieceOf = (id: string) => id.split('#')[0];

/**
 * Add a dart centred at `t` along an edge. With `mirrorEdge` (the matching
 * edge on the other half) a twin is added there too, at the mirrored place.
 */
export function addDart(s: ShapeEdits | undefined, base: string, dart: Omit<Dart, 'id'>, mirrorEdge?: string | null, id = newDartId()): { shapes: ShapeEdits; id: string } {
  const out = structuredClone(s ?? {});
  const ps = (out[base] ??= emptyPiece());
  ps.darts = [...(ps.darts ?? []), { ...dart, id }];
  if (mirrorEdge && !(mirrorEdge === dart.edgeId && Math.abs(dart.t - 0.5) < 0.05)) ps.darts.push({ ...dart, id: twinId(id), edgeId: mirrorEdge, t: 1 - dart.t, angle: -dart.angle });
  return { shapes: out, id };
}

/** Sensible first size for a fish-eye dart on a piece this long. */
export function defaultFishEye(pieceLen: number): Pick<Dart, 'width' | 'length' | 'down'> {
  return { width: 24, length: Math.round(clamp(pieceLen * 0.14, 60, 160)), down: Math.round(clamp(pieceLen * 0.16, 60, 180)) };
}

/**
 * Add a fish-eye dart centred at (u, v) of the piece's box. With `mirror` a
 * twin goes on the other half, the same distance the other side of centre.
 */
export function addFishEye(s: ShapeEdits | undefined, base: string, at: { u: number; v: number }, size: Pick<Dart, 'width' | 'length' | 'down'>, mirror: boolean, id = newDartId()): { shapes: ShapeEdits; id: string } {
  const out = structuredClone(s ?? {});
  const ps = (out[base] ??= emptyPiece());
  const d: Dart = { id, kind: 'fisheye', edgeId: '', t: 0, angle: 0, u: at.u, v: at.v, ...size };
  ps.darts = [...(ps.darts ?? []), d];
  if (mirror && Math.abs(at.u - 0.5) > 0.05) ps.darts.push({ ...d, id: twinId(id), u: 1 - at.u });
  return { shapes: out, id };
}

/** Change a dart (and its mirrored twin, if it has one). */
export function updateDart(s: ShapeEdits | undefined, base: string, id: string, patch: Partial<Omit<Dart, 'id' | 'edgeId'>>): ShapeEdits {
  const out = structuredClone(s ?? {});
  const ps = out[base];
  if (!ps?.darts) return out;
  ps.darts = ps.darts.map((d) => {
    if (d.id === id) return { ...d, ...patch };
    if (d.id === twinId(id)) {
      const m: Partial<Dart> = { ...patch };
      if (patch.t !== undefined) m.t = 1 - patch.t;
      if (patch.angle !== undefined) m.angle = -patch.angle;
      if (patch.u !== undefined) m.u = 1 - patch.u;
      return { ...d, ...m };
    }
    return d;
  });
  return out;
}

export function removeDart(s: ShapeEdits | undefined, base: string, id: string): ShapeEdits {
  const out = structuredClone(s ?? {});
  const ps = out[base];
  if (ps?.darts) ps.darts = ps.darts.filter((d) => d.id !== id && d.id !== twinId(id));
  return out;
}
