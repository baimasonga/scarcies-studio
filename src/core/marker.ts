// The cutting room's marker: every piece of one or more garments (in one or
// more sizes) laid on the cloth as tightly as it will go, for cutting, the
// way a cutting room makes a marker before spreading the cloth in layers.
//
// The fabric-needed estimate (fabricLayout.ts) packs pieces on a skyline, so a
// piece can never sit under the overhang of another. The marker keeps every
// column's filled stretches as separate runs, so a sleeve head can drop into
// the hollow beside an armhole and small pieces fill gaps left between big
// ones. Pieces keep their grainline along the selvedge; they may be turned
// end for end (not for a one-way print) and a mirrored pair is laid as a left
// and a right. Several orders are tried and the shortest marker kept.
//
// The cutting tickets for the bundles come from the same marker: each size's
// pieces, how many of each are cut through all the layers, in bundles small
// enough for one apprentice to carry to a machine.

import { Pattern, PatternPiece, cuttingLoop, notchGeometry } from './pattern';
import { printablePieces } from './kaftan';
import { Vec2, bounds, v } from './geometry';
import { BuyAmount, LayoutFold, buyAmount, flipX, grainAligned, halfForFold, isSymmetric, laidWidth, loopArea, shiftToOrigin, turn180, turn90 } from './fabricLayout';

export interface MarkerSize {
  /** size label ("M", or the client's name for a one-off) */
  size: string;
  /** this size's pattern, only the pieces cut from this cloth */
  pattern: Pattern;
  /** garments of this size in one layer of the marker (the size ratio) */
  ratio: number;
}

export interface MarkerOptions {
  /** cloth width selvedge to selvedge, mm */
  widthMm: number;
  /** 'open': each layer flat; 'folded': each layer folded selvedge to selvedge, cut as pairs */
  fold: LayoutFold;
  /** a one-way print or a pile: pieces are never turned end for end */
  oneWay: boolean;
  /** layers of cloth spread on the table, cut at once */
  plies: number;
  /** grid of the search, mm: smaller is tighter and slower */
  cellMm?: number;
  /** pieces of one size kept together in a bundle, at most this many layers per bundle */
  bundlePlies?: number;
}

export interface MarkerPiece {
  /** "M Front", for the label */
  label: string;
  size: string;
  name: string;
  /** cutting line on the marker: x across the cloth from the left selvedge (or the fold), y along the length */
  loop: Vec2[];
  turned: boolean;
  flipped: boolean;
  crossGrain: boolean;
  onFold: boolean;
  /** pieces this placement cuts in one layer: 2 for a pair through folded cloth */
  cuts: number;
  /** construction marks moved with the piece: notches, dart legs, slashes and placement lines */
  lines: Vec2[][];
  /** drill holes and button marks */
  holes: Vec2[];
}

/** A piece's construction marks in its own coordinates, as the single-piece print draws them. */
export function constructionMarks(piece: PatternPiece): { lines: Vec2[][]; holes: Vec2[] } {
  const lines: Vec2[][] = [];
  const holes: Vec2[] = [];
  for (const n of piece.notches) {
    const e = piece.edges.find((x) => x.id === n.edgeId);
    if (!e) continue;
    const { p, tangent } = notchGeometry(piece, n);
    const out = v(tangent.y, -tangent.x);
    for (const o of n.count === 2 ? [-2.5, 2.5] : [0]) {
      const q = v(p.x + tangent.x * o, p.y + tangent.y * o);
      lines.push([v(q.x + out.x * e.allowance, q.y + out.y * e.allowance), v(q.x + out.x * Math.max(0, e.allowance - 8), q.y + out.y * Math.max(0, e.allowance - 8))]);
    }
  }
  for (const e of piece.edges)
    for (const i of e.darts ?? []) {
      const [m1, apex, m2] = [e.points[i - 1], e.points[i], e.points[i + 1]];
      lines.push([m1, apex, m2]);
      const mid = v((m1.x + m2.x) / 2, (m1.y + m2.y) / 2);
      const L = Math.hypot(apex.x - mid.x, apex.y - mid.y) || 1;
      holes.push(v(apex.x + ((mid.x - apex.x) / L) * 10, apex.y + ((mid.y - apex.y) / L) * 10));
    }
  for (const mk of piece.marks ?? [])
    if (mk.kind === 'button') holes.push(mk.pts[0]);
    else lines.push(mk.pts);
  return { lines, holes };
}

type Affine = (p: Vec2) => Vec2;

/** The rigid move (turns, flips, shifts) taking points a[i] to b[i], fitted on three spread points. */
function affineFit(a: Vec2[], b: Vec2[]): Affine {
  const n = a.length;
  let idx = [0, Math.floor(n / 3), Math.floor((2 * n) / 3)];
  // the three must not be in a line
  const area = (i: number[]) => Math.abs((a[i[1]].x - a[i[0]].x) * (a[i[2]].y - a[i[0]].y) - (a[i[2]].x - a[i[0]].x) * (a[i[1]].y - a[i[0]].y));
  if (area(idx) < 1) {
    let best = idx;
    for (let j = 1; j < n; j++) for (let k = j + 1; k < n; k += Math.max(1, Math.floor(n / 20))) if (area([0, j, k]) > area(best)) best = [0, j, k];
    idx = best;
  }
  const [p0, p1, p2] = idx.map((i) => a[i]);
  const [q0, q1, q2] = idx.map((i) => b[i]);
  const det = (p1.x - p0.x) * (p2.y - p0.y) - (p2.x - p0.x) * (p1.y - p0.y) || 1;
  // solve for M in q - q0 = M (p - p0)
  const ux = p1.x - p0.x,
    uy = p1.y - p0.y,
    wx = p2.x - p0.x,
    wy = p2.y - p0.y;
  const m = (du: number, dw: number) => [(du * wy - dw * uy) / det, (dw * ux - du * wx) / det];
  const [a11, a12] = m(q1.x - q0.x, q2.x - q0.x);
  const [a21, a22] = m(q1.y - q0.y, q2.y - q0.y);
  return (p) => v(q0.x + a11 * (p.x - p0.x) + a12 * (p.y - p0.y), q0.y + a21 * (p.x - p0.x) + a22 * (p.y - p0.y));
}

export interface Bundle {
  no: number;
  size: string;
  piece: string;
  /** pieces in this bundle */
  qty: number;
  /** which layers, 1-based, inclusive */
  plies: [number, number];
  /** the piece's outline (grain down), for the ticket */
  outline: Vec2[];
}

export interface Marker {
  options: Required<MarkerOptions>;
  laidWidthMm: number;
  lengthMm: number;
  placed: MarkerPiece[];
  /** pieces as a share of the cloth in the marker, 0..1 */
  efficiency: number;
  /** garments per size cut from the whole spread */
  garments: Record<string, number>;
  /** cloth for the whole spread: each layer the marker's length plus the ends */
  spreadMm: number;
  buy: BuyAmount;
  bundles: Bundle[];
  warnings: string[];
}

/** Cloth left at each end of every layer of a spread, for cutting it off square. */
export const END_ALLOWANCE_MM = 20;

interface Shape {
  loop: Vec2[];
  turned: boolean;
  flipped: boolean;
  crossGrain: boolean;
  /** per column [top, bottom) in cells, or null for an empty column */
  cols: ([number, number] | null)[];
  depth: number;
  /** piece coordinates to this shape's own (before it is placed) */
  move?: Affine;
}

interface Job {
  label: string;
  size: string;
  name: string;
  shapes: Shape[];
  onFold: boolean;
  cuts: number;
  area: number;
  marks: { lines: Vec2[][]; holes: Vec2[] };
}

/** Where the line x = X crosses the loop: lowest and highest y, or null. */
function spanAt(loop: Vec2[], X: number): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < loop.length; i++) {
    const p = loop[i];
    const q = loop[(i + 1) % loop.length];
    if ((p.x <= X && q.x >= X) || (q.x <= X && p.x >= X)) {
      if (q.x === p.x) ((lo = Math.min(lo, p.y, q.y)), (hi = Math.max(hi, p.y, q.y)));
      else {
        const y = p.y + ((X - p.x) / (q.x - p.x)) * (q.y - p.y);
        ((lo = Math.min(lo, y)), (hi = Math.max(hi, y)));
      }
    }
  }
  return lo <= hi ? [lo, hi] : null;
}

/** The loop as columns of cells, conservative: a column covers all the loop does anywhere in it. */
function shapeOf(loopIn: Vec2[], cell: number, how: Omit<Shape, 'loop' | 'cols' | 'depth'>): Shape {
  const loop = shiftToOrigin(loopIn);
  const bb = bounds(loop);
  const n = Math.max(1, Math.ceil(bb.maxX / cell - 1e-6));
  const cols: ([number, number] | null)[] = [];
  let depth = 0;
  for (let c = 0; c < n; c++) {
    let lo = Infinity;
    let hi = -Infinity;
    const x0 = c * cell;
    const x1 = Math.min((c + 1) * cell, bb.maxX);
    for (let k = 0; k <= 3; k++) {
      const s = spanAt(loop, x0 + ((x1 - x0) * k) / 3);
      if (s) ((lo = Math.min(lo, s[0])), (hi = Math.max(hi, s[1])));
    }
    for (const p of loop) if (p.x >= x0 && p.x <= x1) ((lo = Math.min(lo, p.y)), (hi = Math.max(hi, p.y)));
    if (lo > hi) cols.push(null);
    else {
      const b = Math.ceil(hi / cell - 1e-9);
      cols.push([Math.floor(lo / cell + 1e-9), Math.max(b, Math.floor(lo / cell + 1e-9) + 1)]);
      depth = Math.max(depth, b);
    }
  }
  return { ...how, loop, cols, depth };
}

function jobsFor(sizes: MarkerSize[], o: Required<MarkerOptions>, warnings: string[]): Job[] {
  const laidW = laidWidth(o);
  const cell = o.cellMm;
  const ncols = Math.floor(laidW / cell);
  const jobs: Job[] = [];
  const acrossGrain = new Map<string, string[]>();
  const tooWide = new Map<string, string[]>();
  for (const sz of sizes) {
    if (sz.ratio <= 0) continue;
    for (const piece of printablePieces(sz.pattern)) {
      const src = cuttingLoop(piece);
      const marks = constructionMarks(piece);
      const base = shiftToOrigin(grainAligned(piece));
      const pair = piece.mirror === 'mirror-pair';
      const sym = isSymmetric(base);
      let count = piece.cutQuantity * sz.ratio;
      let onFold = false;
      let cuts = 1;
      let loops: { loop: Vec2[]; flipped: boolean }[] = [{ loop: base, flipped: false }];
      if (o.fold === 'folded') {
        if (sym && !pair) ((onFold = true), (loops = [{ loop: halfForFold(base), flipped: false }]));
        else if (pair) ((count = Math.ceil(count / 2)), (cuts = 2));
      } else if (pair)
        loops = [
          { loop: base, flipped: false },
          { loop: flipX(base), flipped: true },
        ];
      for (let i = 0; i < count; i++) {
        const { loop, flipped } = loops[i % loops.length];
        // every shape remembers how piece points move onto it, for the marks
        const fit = (sh: Shape): Shape => ({ ...sh, move: affineFit(src, sh.loop) });
        let shapes: Shape[];
        if (onFold) {
          // the half against the fold: the whole piece's move, less the half the fold takes away
          const sh = shapeOf(loop, cell, { turned: false, flipped, crossGrain: false });
          const toBase = affineFit(src, base);
          const mid = bounds(base).maxX / 2;
          const hb = bounds(loop);
          shapes = [
            {
              ...sh,
              move: (p) => {
                const q = toBase(p);
                return v(q.x - mid - hb.minX, q.y - hb.minY);
              },
            },
          ];
        } else {
          shapes = [fit(shapeOf(loop, cell, { turned: false, flipped, crossGrain: false }))];
          if (!o.oneWay) shapes.push(fit(shapeOf(turn180(loop), cell, { turned: true, flipped, crossGrain: false })));
        }
        if (shapes[0].cols.length > ncols) {
          const add = (m: Map<string, string[]>) => m.set(piece.name, [...new Set([...(m.get(piece.name) ?? []), sz.size])]);
          // a half on the fold must keep its centre on the fold: it cannot be turned across the grain
          if (onFold) {
            add(tooWide);
            continue;
          }
          const across = fit(shapeOf(turn90(loop), cell, { turned: false, flipped, crossGrain: true }));
          if (across.cols.length <= ncols) {
            shapes = [across];
            add(acrossGrain);
          } else {
            add(tooWide);
            continue;
          }
        }
        jobs.push({ label: `${sz.size} ${piece.name}`, size: sz.size, name: piece.name, shapes, onFold, cuts, area: loopArea(loop), marks });
      }
    }
  }
  const folded = o.fold === 'folded' ? ' folded' : '';
  const which = (sz: string[]) => (sizes.length > 1 ? ` (${sz.join(', ')})` : '');
  for (const [name, sz] of acrossGrain) warnings.push(`${name}${which(sz)} is wider than the cloth${folded}: laid across the grain. Cut it that way only if the cloth allows.`);
  for (const [name, sz] of tooWide) warnings.push(`${name}${which(sz)} is wider than the cloth${folded} either way and is left off the marker. Join widths for it, or use wider cloth.`);
  return jobs;
}

/** Filled runs of one column, sorted, [start, end) in cells. */
type Column = [number, number][];

/** The lowest place a shape fits with its left column at x. */
function dropAt(occ: Column[], s: Shape, x: number): number {
  let y = 0;
  for (;;) {
    let moved = false;
    for (let c = 0; c < s.cols.length; c++) {
      const span = s.cols[c];
      if (!span) continue;
      const a = y + span[0];
      const b = y + span[1];
      for (const [p, q] of occ[x + c]) {
        if (p >= b) break;
        if (q > a) {
          y = q - span[0];
          moved = true;
          break;
        }
      }
    }
    if (!moved) return y;
  }
}

function fill(occ: Column[], s: Shape, x: number, y: number) {
  for (let c = 0; c < s.cols.length; c++) {
    const span = s.cols[c];
    if (!span) continue;
    const col = occ[x + c];
    col.push([y + span[0], y + span[1]]);
    col.sort((m, n) => m[0] - n[0]);
    // merge touching runs
    const out: Column = [];
    for (const r of col) {
      const last = out[out.length - 1];
      if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
      else out.push([r[0], r[1]]);
    }
    occ[x + c] = out;
  }
}

function pack(jobs: Job[], ncols: number): { length: number; at: { job: Job; shape: Shape; x: number; y: number }[] } {
  const occ: Column[] = Array.from({ length: ncols }, () => []);
  let length = 0;
  const at: { job: Job; shape: Shape; x: number; y: number }[] = [];
  for (const job of jobs) {
    let best: { end: number; y: number; x: number; shape: Shape } | null = null;
    for (const shape of job.shapes) {
      const w = shape.cols.length;
      if (w > ncols) continue;
      const xs = job.onFold ? [0] : Array.from({ length: ncols - w + 1 }, (_, i) => i);
      for (const x of xs) {
        const y = dropAt(occ, shape, x);
        // keep the marker short first, then fill from the start of the cloth, then from the left
        const end = Math.max(length, y + shape.depth);
        if (!best || end < best.end || (end === best.end && (y < best.y || (y === best.y && x < best.x)))) best = { end, y, x, shape };
      }
    }
    if (!best) continue;
    fill(occ, best.shape, best.x, best.y);
    length = best.end;
    at.push({ job, shape: best.shape, x: best.x, y: best.y });
  }
  return { length, at };
}

/** A small seeded shuffle so the same pattern always gives the same marker. */
function shuffled<T>(xs: T[], seed: number): T[] {
  const a = [...xs];
  let s = seed;
  for (let i = a.length - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const j = s % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Make the marker for these sizes on this cloth. */
export function makeMarker(sizes: MarkerSize[], opts: MarkerOptions): Marker {
  // a big marker (many sizes) is searched on a coarser grid so it stays quick
  const pieceCount = sizes.reduce((n, s) => n + (s.ratio > 0 ? printablePieces(s.pattern).reduce((k, pc) => k + pc.cutQuantity * s.ratio, 0) : 0), 0);
  const o: Required<MarkerOptions> = { cellMm: pieceCount > 30 ? 7.5 : 5, bundlePlies: 10, ...opts, plies: Math.max(1, Math.round(opts.plies)) };
  const warnings: string[] = [];
  const laidWidthMm = laidWidth(o);
  const ncols = Math.max(1, Math.floor(laidWidthMm / o.cellMm));
  const jobs = jobsFor(sizes, o, warnings);
  const depth = (j: Job) => Math.min(...j.shapes.map((s) => s.depth));
  const width = (j: Job) => Math.min(...j.shapes.map((s) => s.cols.length));
  const byArea = [...jobs].sort((a, b) => b.area - a.area);
  const orders: Job[][] = [
    byArea,
    [...jobs].sort((a, b) => depth(b) - depth(a) || b.area - a.area),
    [...jobs].sort((a, b) => width(b) - width(a) || b.area - a.area),
    [...jobs].sort((a, b) => Number(b.onFold) - Number(a.onFold) || b.area - a.area),
  ];
  // a few more: the big pieces first in area order, the rest shaken up
  const big = Math.max(1, Math.ceil(jobs.length / 3));
  const tries = jobs.length > 30 ? 1 : 4;
  for (let k = 1; k <= tries; k++) orders.push([...byArea.slice(0, big), ...shuffled(byArea.slice(big), k * 7919)]);
  let best: ReturnType<typeof pack> | null = null;
  for (const order of orders) {
    const r = pack(order, ncols);
    if (!best || r.length < best.length) best = r;
  }
  const cell = o.cellMm;
  const placed: MarkerPiece[] = best!.at.map(({ job, shape, x, y }) => {
    const at = (p: Vec2) => {
      const q = shape.move ? shape.move(p) : p;
      return v(q.x + x * cell, q.y + y * cell);
    };
    const fold = job.onFold ? x * cell - 0.5 : -Infinity;
    // on the fold only the half laid against it is cut: marks on the other half are dropped
    const lines = job.marks.lines.map((l) => l.map(at)).filter((l) => l.every((q) => q.x >= fold));
    const holes = job.marks.holes.map(at).filter((q) => q.x >= fold);
    return {
      label: job.label,
      size: job.size,
      name: job.name,
      loop: shape.loop.map((p) => ({ x: p.x + x * cell, y: p.y + y * cell })),
      turned: shape.turned,
      flipped: shape.flipped,
      crossGrain: shape.crossGrain,
      onFold: job.onFold,
      cuts: job.cuts,
      lines,
      holes,
    };
  });
  const lengthMm = best!.length * cell;
  const pieceArea = placed.reduce((s, p) => s + loopArea(p.loop), 0);
  const garments: Record<string, number> = {};
  for (const s of sizes) if (s.ratio > 0) garments[s.size] = (garments[s.size] ?? 0) + s.ratio * o.plies;
  const spreadMm = lengthMm ? o.plies * (lengthMm + 2 * END_ALLOWANCE_MM) : 0;
  return {
    options: o,
    laidWidthMm,
    lengthMm,
    placed,
    efficiency: lengthMm ? Math.min(1, pieceArea / (lengthMm * laidWidthMm)) : 0,
    garments,
    spreadMm,
    buy: buyAmount(spreadMm),
    bundles: bundlesOf(placed, o),
    warnings,
  };
}

const SIZE_ORDER = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'];
const sizeOrder = (seen: string[], s: string) => (SIZE_ORDER.includes(s) ? 100 + SIZE_ORDER.indexOf(s) : seen.indexOf(s));

/**
 * The bundles a cut spread is tied into: one size's one piece, through at
 * most `bundlePlies` layers, each with its own ticket so the pieces of a
 * garment are sewn from the same layer (shade) of cloth.
 */

export function bundlesOf(placed: MarkerPiece[], o: Required<MarkerOptions>): Bundle[] {
  const per = new Map<string, { size: string; piece: string; cutsPerPly: number; outline: Vec2[] }>();
  for (const p of placed) {
    const key = `${p.size}|${p.name}`;
    const cur = per.get(key);
    if (cur) cur.cutsPerPly += p.cuts;
    else {
      // the piece as drafted, grain down: undo the turns and the flip made on the marker
      let q = p.crossGrain ? turn90(turn90(turn90(p.loop))) : p.loop;
      if (p.turned) q = turn180(q);
      if (p.flipped) q = flipX(q);
      per.set(key, { size: p.size, piece: p.name, cutsPerPly: p.cuts, outline: shiftToOrigin(q) });
    }
  }
  const out: Bundle[] = [];
  let no = 1;
  const step = Math.max(1, o.bundlePlies);
  // in size order (as the sizes were given), then by piece name
  const order = [...new Set(placed.map((p) => p.size))];
  const groups = [...per.values()].sort((a, b) => sizeOrder(order, a.size) - sizeOrder(order, b.size) || a.piece.localeCompare(b.piece));
  for (const v of groups)
    for (let from = 1; from <= o.plies; from += step) {
      const to = Math.min(o.plies, from + step - 1);
      out.push({ no: no++, size: v.size, piece: v.piece, qty: v.cutsPerPly * (to - from + 1), plies: [from, to], outline: v.outline });
    }
  return out;
}
