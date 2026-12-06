// Cutting a drafted piece in two along a style line, the way a pattern cutter
// traces a princess line across a bodice block and cuts it apart. Every seam
// that sewed to an edge the line crosses is split with it, so the other piece
// (a sleeve, a skirt, a collar) is cut at the matching point and still sews on.
// The two new pieces stay in the original piece's frame, so marks, applied
// pieces and the 3D placement keep their places. Used for princess seams on
// the fitted bodice (core/parts.ts).

import { Pattern, PatternPiece, PieceEdge, Seam } from './pattern';
import { Vec2, v, add, sub, scale, len, dist, polylineLength, pointInPolygon, splitAtLengths } from './geometry';

/** Where a point is nearest on a piece's outline: the edge and the length along it. */
function nearestOnEdges(edges: PieceEdge[], q: Vec2): { edge: number; at: number; p: Vec2 } {
  let best = { edge: 0, at: 0, p: edges[0].points[0], d: Infinity };
  edges.forEach((e, ei) => {
    let acc = 0;
    for (let k = 1; k < e.points.length; k++) {
      const a = e.points[k - 1];
      const ab = sub(e.points[k], a);
      const L = len(ab);
      const f = L > 0 ? Math.max(0, Math.min(1, ((q.x - a.x) * ab.x + (q.y - a.y) * ab.y) / (L * L))) : 0;
      const p = add(a, scale(ab, f));
      const d = dist(p, q);
      if (d < best.d) best = { edge: ei, at: acc + f * L, p, d };
      acc += L;
    }
  });
  return best;
}

const reverse = (pts: Vec2[]) => [...pts].reverse();

/** Points along a line at a length from its start, and the two halves. */
function cutLine(pts: Vec2[], at: number): [Vec2[], Vec2[]] {
  const [a, b] = splitAtLengths(pts, [at]);
  return [a, b];
}

export interface SplitOptions {
  /** the style line, from one point on the outline to another (it is snapped onto it) */
  line: Vec2[];
  /** a point inside the part that keeps the piece's id */
  keepAt: Vec2;
  keepName: string;
  /** the part cut off */
  other: { id: string; name: string };
  /** the new edge's id on both parts */
  edgeId: string;
  seamId: string;
  seamName: string;
  seamAllowance: number;
  /** extra width over the bust, mm: each part's edge bows out this much at most (weight 0..1 along the line) */
  bow?: { mm: number; weight: (t: number, p: Vec2) => number };
  /** where the cut-off part starts in the 3D drape, if the pattern does not place it already */
  zone?: 'front' | 'back';
}

/** Cut one piece of a pattern in two along a line, splitting the seams it crosses. */
export function splitPiece(pattern: Pattern, pieceId: string, o: SplitOptions): Pattern {
  const pc = pattern.pieces.find((x) => x.id === pieceId);
  if (!pc || o.line.length < 2) return pattern;
  const edges = pc.edges.map((e) => ({ ...e, points: [...e.points] }));
  // where the line meets the outline, and the edges split there
  const S = nearestOnEdges(edges, o.line[0]);
  const E = nearestOnEdges(edges, o.line[o.line.length - 1]);
  if (S.edge === E.edge) return pattern;
  type Part = { edge: PieceEdge; from: string; first: boolean | null };
  const parts: Part[] = [];
  let sAt = -1;
  let eAt = -1;
  edges.forEach((e, ei) => {
    const L = polylineLength(e.points);
    const cuts = [ei === S.edge ? { at: S.at, which: 's' } : null, ei === E.edge ? { at: E.at, which: 'e' } : null].filter((x): x is { at: number; which: string } => !!x);
    if (!cuts.length) return void parts.push({ edge: e, from: e.id, first: null });
    const c = cuts[0];
    if (c.at < 0.5) {
      // at the edge's start: no split
      if (c.which === 's') sAt = parts.length;
      else eAt = parts.length;
      return void parts.push({ edge: e, from: e.id, first: null });
    }
    if (c.at > L - 0.5) {
      parts.push({ edge: e, from: e.id, first: null });
      if (c.which === 's') sAt = parts.length;
      else eAt = parts.length;
      return;
    }
    const [a, b] = cutLine(e.points, c.at);
    parts.push({ edge: { ...e, points: a, darts: undefined, dartIds: undefined }, from: e.id, first: true });
    if (c.which === 's') sAt = parts.length;
    else eAt = parts.length;
    parts.push({ edge: { ...e, points: b, darts: undefined, dartIds: undefined }, from: e.id, first: false });
  });
  const n = parts.length;
  if (sAt === n) sAt = 0;
  if (eAt === n) eAt = 0;
  // the line itself, from S to E, ends on the outline
  const line = [S.p, ...o.line.slice(1, -1), E.p];
  const bowed = (sign: number) => {
    if (!o.bow || o.bow.mm <= 0) return line;
    const total = polylineLength(line);
    let acc = 0;
    return line.map((q, i) => {
      if (i > 0) acc += dist(line[i - 1], q);
      if (i === 0 || i === line.length - 1) return q;
      const t = acc / total;
      const d = sub(line[i + 1], line[i - 1]);
      const nrm = scale(v(-d.y, d.x), 1 / (len(d) || 1));
      return add(q, scale(nrm, sign * o.bow!.mm * o.bow!.weight(t, q)));
    });
  };
  const run = (from: number, to: number) => {
    const out: Part[] = [];
    for (let i = from; i !== to; i = (i + 1) % n) out.push(parts[i]);
    return out;
  };
  // part A: the outline from S to E, closed back along the line; part B: from E to S, then the line
  const A = run(sAt, eAt);
  const B = run(eAt, sAt);
  const loopOf = (ps: Part[], cut: Vec2[]) => [...ps.flatMap((x) => x.edge.points), ...cut];
  // which way the bow goes: away from each part, so both gain width over the bust
  // each part's edge bows into the other's side (n is to the left of the line, S to E)
  const probe = pointAt(line, 0.5);
  const aOnLeft = pointInPolygon(add(probe.p, scale(probe.n, 3)), loopOf(A, reverse(line)));
  const cutA = reverse(bowed(aOnLeft ? -1 : 1));
  const cutB = bowed(aOnLeft ? 1 : -1);
  const keepA = pointInPolygon(o.keepAt, loopOf(A, reverse(line)));
  const keep = keepA ? A : B;
  const cut = keepA ? B : A;
  const keepCut = keepA ? cutA : cutB;
  const otherCut = keepA ? cutB : cutA;
  const cutEdge = (pts: Vec2[]): PieceEdge => ({ id: o.edgeId, kind: 'seam', points: pts, allowance: o.seamAllowance });
  const keepEdges = [...keep.map((x) => x.edge), cutEdge(keepCut)];
  const otherEdges = [...cut.map((x) => x.edge), cutEdge(otherCut)];
  const keepLoop = keepEdges.flatMap((e) => e.points);
  const otherLoop = otherEdges.flatMap((e) => e.points);
  const centroid = (loop: Vec2[]) => {
    const xs = loop.map((q) => q.x);
    const ys = loop.map((q) => q.y);
    return v((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2);
  };
  const inside = (q: Vec2, loop: Vec2[]) => pointInPolygon(q, loop);
  const whole = new Set(parts.filter((x) => x.first === null).map((x) => x.from));
  const owner = (edgeId: string) => (keep.some((x) => x.from === edgeId) ? pieceId : o.other.id);
  const notchesFor = (mine: Part[]) => pc.notches.filter((nt) => whole.has(nt.edgeId) && mine.some((x) => x.from === nt.edgeId));
  const keepPiece: PatternPiece = {
    ...pc,
    name: o.keepName,
    edges: keepEdges,
    notches: [...notchesFor(keep), { edgeId: o.edgeId, t: 0.5, count: 1 }],
    marks: pc.marks?.filter((mk) => inside(mk.pts[0], keepLoop)),
    labelAt: inside(pc.labelAt, keepLoop) ? pc.labelAt : centroid(keepLoop),
  };
  const oc = centroid(otherLoop);
  const ys = otherLoop.map((q) => q.y);
  const span = Math.max(...ys) - Math.min(...ys);
  const otherPiece: PatternPiece = {
    ...pc,
    id: o.other.id,
    name: o.other.name,
    edges: otherEdges,
    notches: [...notchesFor(cut), { edgeId: o.edgeId, t: 0.5, count: 1 }],
    marks: pc.marks?.filter((mk) => inside(mk.pts[0], otherLoop)),
    grainline: [v(oc.x, oc.y - span * 0.3), v(oc.x, oc.y + span * 0.3)],
    labelAt: oc,
  };

  // seams: those on a whole edge follow it; those on a split edge are split, and the other side cut to match
  const pieces = pattern.pieces.flatMap((x) => (x.id === pieceId ? [keepPiece, otherPiece] : [x]));
  const seams: Seam[] = [];
  const splitPartner = new Map<string, PieceEdge[]>(); // `${piece}/${edge}` -> the two new edges
  for (const s of pattern.seams) {
    const sides = [s.a, s.b];
    const mine = sides.findIndex((x) => x.piece === pieceId && !whole.has(x.edge) && parts.some((p) => p.from === x.edge && p.first !== null));
    if (mine < 0) {
      const fix = (x: Seam['a']) => (x.piece === pieceId ? { ...x, piece: owner(x.edge) } : x);
      seams.push({ ...s, a: fix(s.a), b: fix(s.b) });
      continue;
    }
    const x = sides[mine];
    const y = sides[1 - mine];
    const first = parts.find((p) => p.from === x.edge && p.first === true)!;
    const second = parts.find((p) => p.from === x.edge && p.first === false)!;
    const l1 = polylineLength(first.edge.points);
    const l2 = polylineLength(second.edge.points);
    // in the seam's sewing order
    const order = x.reversed ? [second, first] : [first, second];
    const f = (x.reversed ? l2 : l1) / (l1 + l2);
    const yPiece = pieces.find((q) => q.id === y.piece);
    const yEdge = yPiece?.edges.find((e) => e.id === y.edge);
    if (!yPiece || !yEdge) continue;
    const ySew = y.reversed ? reverse(yEdge.points) : yEdge.points;
    const [q1, q2] = cutLine(ySew, f * polylineLength(ySew));
    // back in the edge's own order: the part sewn first is ya unless the side is reversed
    const ya = { ...yEdge, id: `${y.edge}~1`, points: y.reversed ? reverse(q2) : q1, darts: undefined, dartIds: undefined };
    const yb = { ...yEdge, id: `${y.edge}~2`, points: y.reversed ? reverse(q1) : q2, darts: undefined, dartIds: undefined };
    splitPartner.set(`${y.piece}/${y.edge}`, [ya, yb]);
    const sewnWithFirst = y.reversed ? yb : ya;
    const sewnWithSecond = y.reversed ? ya : yb;
    const pieceOf = (p: Part) => (keep.includes(p) ? pieceId : o.other.id);
    const half = (k: 0 | 1): Seam => {
      const part = order[k];
      const ys = { ...y, edge: (k === 0 ? sewnWithFirst : sewnWithSecond).id };
      const xs = { ...x, piece: pieceOf(part) };
      const ease = s.ease * (k === 0 ? f : 1 - f);
      return mine === 0
        ? { ...s, id: `${s.id}~${k + 1}`, name: `${s.name} (${k ? 'side' : 'centre'} part)`, a: xs, b: ys, ease }
        : { ...s, id: `${s.id}~${k + 1}`, name: `${s.name} (${k ? 'side' : 'centre'} part)`, a: ys, b: xs, ease };
    };
    seams.push(half(0), half(1));
  }
  // the other pieces' split edges, in place of the whole one
  const finalPieces = pieces.map((q) => {
    const hit = q.edges.some((e) => splitPartner.has(`${q.id}/${e.id}`));
    if (!hit) return q;
    return {
      ...q,
      edges: q.edges.flatMap((e) => splitPartner.get(`${q.id}/${e.id}`) ?? [e]),
      notches: q.notches.filter((nt) => !splitPartner.has(`${q.id}/${nt.edgeId}`)),
    };
  });
  // a bowed line is a little longer on one part than the other: that is eased in over the bust
  const ease = Math.round(Math.abs(polylineLength(keepCut) - polylineLength(otherCut)) * 10) / 10;
  seams.push({ id: o.seamId, name: o.seamName, a: { piece: pieceId, edge: o.edgeId, reversed: false }, b: { piece: o.other.id, edge: o.edgeId, reversed: true }, ease });
  // applied pieces and handles that sit on the part cut off go with it
  // (place by place: two hip pockets can land on opposite side panels)
  const out = finalPieces.map((q) => {
    const ap = q.appliedTo;
    if (!ap || !ap.places.some((pl) => (pl.piece ?? ap.piece) === pieceId)) return q;
    const places = ap.places.map((pl) => ((pl.piece ?? ap.piece) === pieceId && inside(v(pl.dx, pl.dy), otherLoop) ? { ...pl, piece: o.other.id } : pl));
    // when every place moved, the piece as a whole moves
    const all = places.every((pl) => pl.piece === o.other.id);
    return { ...q, appliedTo: all ? { piece: o.other.id, places: places.map(({ piece: _p, ...rest }) => rest) } : { ...ap, places } };
  });
  const anchors = pattern.anchors?.map((an) => (an.piece === pieceId && !keepEdges.some((e) => e.id === an.edge) ? { ...an, piece: o.other.id } : an));
  const placements = o.zone && !pattern.placements?.[o.other.id] ? { ...(pattern.placements ?? {}), [o.other.id]: { zone: o.zone, dx: 0, dy: 0 } } : pattern.placements;
  return { ...pattern, pieces: out, seams, ...(anchors ? { anchors } : {}), ...(placements ? { placements } : {}) };
}

function pointAt(pts: Vec2[], t: number): { p: Vec2; n: Vec2 } {
  const total = polylineLength(pts);
  let acc = 0;
  for (let k = 1; k < pts.length; k++) {
    const L = dist(pts[k - 1], pts[k]);
    if (acc + L >= t * total || k === pts.length - 1) {
      const f = L > 0 ? (t * total - acc) / L : 0;
      const d = sub(pts[k], pts[k - 1]);
      return { p: add(pts[k - 1], scale(d, Math.max(0, Math.min(1, f)))), n: scale(v(-d.y, d.x), 1 / (len(d) || 1)) };
    }
    acc += L;
  }
  return { p: pts[0], n: v(1, 0) };
}
