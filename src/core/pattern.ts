import { Vec2, polylineLength, offsetLoop, pointAt } from './geometry';

export type EdgeKind = 'seam' | 'hem' | 'neck' | 'open';

/** One named part of a piece boundary, in sewing-line coordinates (mm, y down). */
export interface PieceEdge {
  id: string;
  kind: EdgeKind;
  points: Vec2[];
  /** cutting allowance added outside the sewing line, mm */
  allowance: number;
  /** indices in `points` of dart points: the line runs in to each and back out (see darts.ts) */
  darts?: number[];
  /** the dart each of `darts` belongs to (Dart.id), in the same order */
  dartIds?: string[];
  /** a name to show for the line (drawn pieces: "Line 3"); drafted lines are named in tools.ts */
  label?: string;
}

export interface Notch {
  edgeId: string;
  /** arc-length fraction along the edge */
  t: number;
  count: 1 | 2;
}

export interface PatternPiece {
  id: string;
  name: string;
  /** boundary as consecutive edges; last point of edge i equals first of edge i+1 */
  edges: PieceEdge[];
  grainline: [Vec2, Vec2];
  notches: Notch[];
  cutQuantity: number;
  /** 'mirror-pair': cut pairs face to face; 'single': cut once on open fabric */
  mirror: 'single' | 'mirror-pair';
  labelAt: Vec2;
  /** lines drawn inside the piece: a slash to cut, a fold, button positions */
  marks?: PieceMark[];
  /** sewn flat onto another piece (a placket strip); left out of the 3D drape */
  flatOnly?: boolean;
  /**
   * Where a piece sewn flat onto another sits on it, for the 3D view: each
   * place maps a point q of this piece to (q.x * sx + dx, q.y + dy) on the
   * piece it is sewn to (one place per piece cut: two hip pockets, two places).
   */
  appliedTo?: { piece: string; places: { dx: number; dy: number; sx?: number; /** this place is on another piece (princess panels) */ piece?: string }[] };
  /** drawn freehand on the mat (core/drawn.ts): it keeps its own place on the mat */
  drawn?: boolean;
  /** fish-eye darts inside the piece (core/darts.ts), drawn and printed; closed for the drape */
  fishEyes?: import('./darts').FishEye[];
}

export interface PieceMark {
  kind: 'slash' | 'placement' | 'button';
  /** a slash or placement is a line (a placement usually a closed outline); a button is one point */
  pts: Vec2[];
  label?: string;
}

export interface SeamSide {
  piece: string;
  edge: string;
  /** walk the edge backwards so both sides run in the same sewing direction */
  reversed: boolean;
}

export interface Seam {
  id: string;
  name: string;
  a: SeamSide;
  b: SeamSide;
  /** intentional length difference (eased side longer), mm */
  ease: number;
}

export interface Pattern {
  garment: string;
  draftVersion: number;
  pieces: PatternPiece[];
  seams: Seam[];
  /** key finished dimensions for display and checks, mm */
  dimensions: Record<string, number>;
  /** edges held in place in 3D instead of sewn (a wrapper tied at the waist) */
  anchors?: { piece: string; edge: string; note: string }[];
  /** where each drawn piece goes on the body (core/drawn.ts), by piece id */
  placements?: Record<string, { zone: 'front' | 'back' | 'around' | 'armR' | 'armL' | 'flat'; dx: number; dy: number }>;
}

export function sewingLoop(piece: PatternPiece): Vec2[] {
  const pts: Vec2[] = [];
  for (const e of piece.edges) pts.push(...e.points.slice(0, -1));
  return pts;
}

/** The edge with each dart's point left out: the line straight across the folded dart. */
export const bridgedPoints = (e: PieceEdge): Vec2[] => (e.darts?.length ? e.points.filter((_, i) => !e.darts!.includes(i)) : e.points);

/** Cutting line: sewing line pushed outward by each edge's allowance. Darts are folded, not cut out, so it bridges them. */
export function cuttingLoop(piece: PatternPiece): Vec2[] {
  const pts: Vec2[] = [];
  const d: number[] = [];
  for (const e of piece.edges) {
    const ep = bridgedPoints(e);
    for (let i = 0; i < ep.length - 1; i++) {
      pts.push(ep[i]);
      d.push(e.allowance);
    }
  }
  return offsetLoop(pts, d);
}

export function edgeOf(p: Pattern, side: SeamSide): PieceEdge {
  const piece = p.pieces.find((x) => x.id === side.piece);
  const edge = piece?.edges.find((e) => e.id === side.edge);
  if (!edge) throw new Error(`Seam refers to missing edge ${side.piece}.${side.edge}`);
  return edge;
}

export function sidePoints(p: Pattern, side: SeamSide): Vec2[] {
  const pts = edgeOf(p, side).points;
  return side.reversed ? [...pts].reverse() : pts;
}

/** Sewing length of an edge; a dart's two legs fold away, so they do not count. */
export function edgeLength(e: PieceEdge): number {
  let L = polylineLength(e.points);
  for (const i of e.darts ?? []) L -= Math.hypot(e.points[i].x - e.points[i - 1].x, e.points[i].y - e.points[i - 1].y) + Math.hypot(e.points[i + 1].x - e.points[i].x, e.points[i + 1].y - e.points[i].y);
  return L;
}

export function notchGeometry(piece: PatternPiece, n: Notch): { p: Vec2; tangent: Vec2 } {
  const e = piece.edges.find((x) => x.id === n.edgeId)!;
  return pointAt(e.points, n.t);
}

export interface SeamCheck {
  seamId: string;
  name: string;
  lengthA: number;
  lengthB: number;
  difference: number;
  ease: number;
  ok: boolean;
  message: string;
}

export interface Diagnostics {
  seams: SeamCheck[];
  unpaired: { piece: string; edge: string }[];
  problems: string[];
}

/** Check that every seam edge has a partner and that paired lengths agree after ease. */
export function diagnose(p: Pattern, toleranceMm = 2): Diagnostics {
  const seams: SeamCheck[] = [];
  const used = new Set<string>();
  const problems: string[] = [];
  for (const s of p.seams) {
    let la = 0;
    let lb = 0;
    try {
      la = edgeLength(edgeOf(p, s.a));
      lb = edgeLength(edgeOf(p, s.b));
    } catch (err) {
      problems.push(String((err as Error).message));
      continue;
    }
    used.add(`${s.a.piece}.${s.a.edge}`);
    used.add(`${s.b.piece}.${s.b.edge}`);
    const diff = Math.abs(la - lb);
    const ok = diff <= s.ease + toleranceMm;
    const message = ok
      ? `${s.name}: lengths match (${la.toFixed(1)} / ${lb.toFixed(1)} mm${s.ease ? `, ${s.ease} mm ease allowed` : ''}).`
      : `${s.name}: ${la.toFixed(1)} mm vs ${lb.toFixed(1)} mm differs by ${diff.toFixed(1)} mm, more than the ${s.ease} mm intended ease.`;
    if (!ok) problems.push(message);
    seams.push({ seamId: s.id, name: s.name, lengthA: la, lengthB: lb, difference: diff, ease: s.ease, ok, message });
  }
  const unpaired: { piece: string; edge: string }[] = [];
  for (const piece of p.pieces)
    for (const e of piece.edges)
      if (e.kind === 'seam' && !used.has(`${piece.id}.${e.id}`)) {
        unpaired.push({ piece: piece.id, edge: e.id });
        problems.push(`${piece.name}: seam edge "${e.id}" has no partner.`);
      }
  return { seams, unpaired, problems };
}
