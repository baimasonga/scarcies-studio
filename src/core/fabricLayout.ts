// How much fabric a pattern needs: the pieces laid on a length of cloth of a
// given width, grainline along the selvedge, the way a tailor lays them before
// cutting. The layout is a "profile skyline": each piece is reduced to its top
// and bottom edge in 1 cm columns, so tapered pieces (a sleeve, a flared
// panel) nest into each other instead of each taking a whole rectangle.
// It is an estimate for buying cloth, never a cutting marker.

import { Pattern, PatternPiece, cuttingLoop } from './pattern';
import { printablePieces } from './kaftan';
import { Vec2, bounds } from './geometry';

/** Column width of the layout grid, mm. Pieces never overlap; about 5 mm is left between them. */
export const CELL_MM = 10;

/** Fabric widths sold in West African markets, mm: 36", 45" (most wax prints) and 60" bolts. */
export const COMMON_WIDTHS_MM = [914, 1143, 1524];

/** A common width within 4 cm of this one, else the width itself (a bolt measured at 112 cm is sold as 45"). */
export const nominalWidth = (mm: number) => COMMON_WIDTHS_MM.find((w) => Math.abs(w - mm) <= 40) ?? mm;

export const YARD_MM = 914.4;

/** Left uncut at each selvedge: it is woven tighter and often printed with the maker's name. */
export const SELVEDGE_MM = 15;

/** The width pieces can lie on: selvedges trimmed off, halved when the cloth is folded. */
export const laidWidth = (o: { widthMm: number; fold: LayoutFold }) => (o.widthMm - 2 * SELVEDGE_MM) / (o.fold === 'folded' ? 2 : 1);

export type LayoutFold = 'open' | 'folded';

export interface LayoutOptions {
  /** usable width selvedge to selvedge, mm */
  widthMm: number;
  /** 'open': one layer, every piece laid out. 'folded': selvedges together, two layers cut at once. */
  fold: LayoutFold;
  /** a one-way print or a pile (velvet): pieces cannot be turned upside down */
  oneWay?: boolean;
}

export interface PlacedPiece {
  name: string;
  /** cutting loop in fabric coordinates: x across the width from the left selvedge (or the fold), y down the length */
  loop: Vec2[];
  /** turned 180 degrees, turned across the grain (90 degrees), laid on the fold */
  turned: boolean;
  crossGrain: boolean;
  onFold: boolean;
  /** a whole width of cloth for a piece joined from several widths */
  join?: boolean;
  /** pieces this placement cuts: 2 for a mirrored pair cut through folded cloth */
  cuts: number;
}

export interface FabricLayout {
  options: LayoutOptions;
  /** length of cloth the pieces take, mm */
  lengthMm: number;
  /** width the pieces lie on: the width less the selvedges, halved when folded */
  laidWidthMm: number;
  placed: PlacedPiece[];
  /** pieces as a share of the cloth used, 0..1 */
  efficiency: number;
  /** things the tailor must know: a piece too wide for the cloth, one cut across the grain */
  warnings: string[];
}

interface Profile {
  /** per column, the piece's top and bottom in cells (top <= bottom), or -1 for an empty column */
  top: number[];
  bottom: number[];
  /** the loop it came from, shifted so its bounding box starts at (0, 0) */
  loop: Vec2[];
}

/** Rotate a loop so its grainline runs straight down (along the selvedge). */
export function grainAligned(piece: PatternPiece): Vec2[] {
  const [a, b] = piece.grainline;
  const ang = Math.atan2(b.x - a.x, b.y - a.y); // angle from straight down
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return cuttingLoop(piece).map((p) => ({ x: p.x * c - p.y * s, y: p.x * s + p.y * c }));
}

export const shiftToOrigin = (loop: Vec2[]): Vec2[] => {
  const bb = bounds(loop);
  return loop.map((p) => ({ x: p.x - bb.minX, y: p.y - bb.minY }));
};

export const flipX = (loop: Vec2[]) => shiftToOrigin(loop.map((p) => ({ x: -p.x, y: p.y })));
export const turn180 = (loop: Vec2[]) => shiftToOrigin(loop.map((p) => ({ x: -p.x, y: -p.y })));
export const turn90 = (loop: Vec2[]) => shiftToOrigin(loop.map((p) => ({ x: p.y, y: -p.x })));

/** Where the vertical line x = X crosses the loop: lowest and highest y, or null. */
function spanAt(loop: Vec2[], X: number): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < loop.length; i++) {
    const p = loop[i];
    const q = loop[(i + 1) % loop.length];
    if ((p.x <= X && q.x >= X) || (q.x <= X && p.x >= X)) {
      const y = q.x === p.x ? Math.min(p.y, q.y) : p.y + ((X - p.x) / (q.x - p.x)) * (q.y - p.y);
      const y2 = q.x === p.x ? Math.max(p.y, q.y) : y;
      lo = Math.min(lo, y);
      hi = Math.max(hi, y2);
    }
  }
  return lo <= hi ? [lo, hi] : null;
}

/** The piece as columns, conservative: a column covers everything the loop does anywhere inside it. */
function profileOf(loopIn: Vec2[]): Profile {
  const loop = shiftToOrigin(loopIn);
  const bb = bounds(loop);
  const cols = Math.max(1, Math.ceil(bb.maxX / CELL_MM - 1e-6));
  const top: number[] = [];
  const bottom: number[] = [];
  for (let c = 0; c < cols; c++) {
    let lo = Infinity;
    let hi = -Infinity;
    const x0 = c * CELL_MM;
    const x1 = Math.min((c + 1) * CELL_MM, bb.maxX);
    for (let k = 0; k <= 4; k++) {
      const s = spanAt(loop, x0 + ((x1 - x0) * k) / 4);
      if (s) (lo = Math.min(lo, s[0])), (hi = Math.max(hi, s[1]));
    }
    // corners of the loop inside the column count too (a sharp point between sample lines)
    for (const p of loop) if (p.x >= x0 && p.x <= x1) (lo = Math.min(lo, p.y)), (hi = Math.max(hi, p.y));
    if (lo > hi) top.push(-1), bottom.push(-1);
    else top.push(Math.floor(lo / CELL_MM)), bottom.push(Math.ceil(hi / CELL_MM));
  }
  return { top, bottom, loop };
}

/** True when a grain-aligned piece is the same on both sides of its centre line (a front or back cut whole). */
export function isSymmetric(loop: Vec2[], tolMm = 6): boolean {
  const l = shiftToOrigin(loop);
  const bb = bounds(l);
  const w = bb.maxX;
  for (let k = 1; k < 20; k++) {
    const x = (w * k) / 40;
    const a = spanAt(l, x);
    const b = spanAt(l, w - x);
    if (!a || !b || Math.abs(a[0] - b[0]) > tolMm || Math.abs(a[1] - b[1]) > tolMm) return false;
  }
  return true;
}

/** The right half of a symmetric piece, its centre line at x = 0, to lay against the fold. */
export function halfForFold(loop: Vec2[]): Vec2[] {
  const l = shiftToOrigin(loop);
  const mid = bounds(l).maxX / 2;
  // clip the loop to x >= mid (Sutherland-Hodgman against one line)
  const out: Vec2[] = [];
  for (let i = 0; i < l.length; i++) {
    const p = l[i];
    const q = l[(i + 1) % l.length];
    const pin = p.x >= mid;
    const qin = q.x >= mid;
    if (pin) out.push(p);
    if (pin !== qin) out.push({ x: mid, y: p.y + ((mid - p.x) / (q.x - p.x)) * (q.y - p.y) });
  }
  return out.map((p) => ({ x: p.x - mid, y: p.y }));
}

interface Job {
  name: string;
  /** the ways it may lie, each with a note of how */
  options: { profile: Profile; turned: boolean; crossGrain: boolean }[];
  onFold: boolean;
  area: number;
  /** one width of cloth for a piece joined from several */
  join?: boolean;
  cuts?: number;
}

export function loopArea(loop: Vec2[]): number {
  let a = 0;
  for (let i = 0; i < loop.length; i++) {
    const p = loop[i];
    const q = loop[(i + 1) % loop.length];
    a += p.x * q.y - q.x * p.y;
  }
  return Math.abs(a / 2);
}

/** Every piece to lay, each once per placement (a folded pair counts once). */
function jobsFor(pattern: Pattern, o: LayoutOptions, warnings: string[]): Job[] {
  const laidW = laidWidth(o);
  const cols = Math.floor(laidW / CELL_MM);
  const jobs: Job[] = [];
  for (const piece of printablePieces(pattern)) {
    const base = shiftToOrigin(grainAligned(piece));
    const sym = isSymmetric(base);
    const pair = piece.mirror === 'mirror-pair';
    let count = piece.cutQuantity;
    let onFold = false;
    let shapes: Vec2[][] = [];
    if (o.fold === 'folded') {
      if (sym && !pair) {
        onFold = true; // half on the fold opens out to the whole piece
        shapes = [halfForFold(base)];
      } else if (pair) {
        count = Math.ceil(count / 2); // both layers: one placement cuts a mirrored pair
        shapes = [base];
      } else shapes = [base]; // cut through two layers anyway; the second copy is spare
    } else if (pair) shapes = [base, flipX(base)]; // single layer: half the copies face the other way
    else shapes = [base];
    for (let i = 0; i < count; i++) {
      const shape = shapes[i % shapes.length];
      const opts: Job['options'] = [{ profile: profileOf(shape), turned: false, crossGrain: false }];
      if (!o.oneWay && !onFold) opts.push({ profile: profileOf(turn180(shape)), turned: true, crossGrain: false });
      if (!opts.some((x) => x.profile.top.length <= cols)) {
        const across = profileOf(turn90(shape));
        if (across.top.length <= cols) {
          opts.splice(0, opts.length, { profile: across, turned: false, crossGrain: true });
          if (i === 0) warnings.push(`${piece.name} is wider than the cloth${o.fold === 'folded' ? ' folded' : ''}. It is laid across the grain here; cut it that way only if the cloth allows, or join the piece.`);
        } else {
          // too wide either way: cut it from widths of cloth joined side by side, each the piece's length
          const bb = bounds(shape);
          const n = Math.ceil(bb.maxX / (cols * CELL_MM));
          if (i === 0) warnings.push(`${piece.name} is wider than the cloth${o.fold === 'folded' ? ' folded' : ''}. It needs ${n} widths joined; each is counted the full length of the piece.`);
          const panel = shiftToOrigin([{ x: 0, y: 0 }, { x: cols * CELL_MM, y: 0 }, { x: cols * CELL_MM, y: bb.maxY }, { x: 0, y: bb.maxY }]);
          for (let k = 0; k < n; k++)
            jobs.push({ name: `${piece.name} (width ${k + 1} of ${n})`, options: [{ profile: profileOf(panel), turned: false, crossGrain: false }], onFold: false, area: loopArea(shape) / n, join: true });
          continue;
        }
      }
      jobs.push({ name: piece.name, options: opts, onFold, area: loopArea(shape), cuts: o.fold === 'folded' && pair ? 2 : 1 });
    }
  }
  return jobs;
}

/** Lay the jobs in this order, each where it raises the cloth used least, then lowest, then leftmost. */
function pack(jobs: Job[], cols: number): { height: number; placed: { job: Job; opt: number; x: number; y: number }[] } {
  const sky = new Array<number>(cols).fill(0);
  let peak = 0;
  const placed: { job: Job; opt: number; x: number; y: number }[] = [];
  for (const job of jobs) {
    let best: { score: number; y: number; x: number; opt: number } | null = null;
    job.options.forEach((opt, oi) => {
      const { top, bottom } = opt.profile;
      const w = top.length;
      const xs = job.onFold ? [0] : Array.from({ length: Math.max(1, cols - w + 1) }, (_, i) => i);
      for (const x of xs) {
        let y = 0;
        let low = 0;
        for (let c = 0; c < w; c++) {
          if (top[c] < 0) continue;
          const h = x + c < cols ? sky[x + c] : peak;
          y = Math.max(y, h - top[c]);
        }
        for (let c = 0; c < w; c++) if (bottom[c] >= 0) low = Math.max(low, y + bottom[c]);
        const score = Math.max(peak, low);
        if (!best || score < best.score || (score === best.score && (y < best.y || (y === best.y && x < best.x)))) best = { score, y, x, opt: oi };
      }
    });
    const b = best!;
    const { top, bottom } = job.options[b.opt].profile;
    for (let c = 0; c < top.length; c++) if (bottom[c] >= 0 && b.x + c < cols) sky[b.x + c] = Math.max(sky[b.x + c], b.y + bottom[c]);
    peak = Math.max(peak, b.score);
    placed.push({ job, opt: b.opt, x: b.x, y: b.y });
  }
  return { height: peak, placed };
}

/** Lay out the pattern's pieces on the cloth, trying a few orders and keeping the shortest. */
export function layoutOnFabric(pattern: Pattern, options: LayoutOptions): FabricLayout {
  const warnings: string[] = [];
  const laidWidthMm = laidWidth(options);
  const cols = Math.max(1, Math.floor(laidWidthMm / CELL_MM));
  const jobs = jobsFor(pattern, options, warnings);
  const tall = (j: Job) => Math.max(...j.options.map((o) => Math.max(...o.profile.bottom)));
  const wide = (j: Job) => Math.min(...j.options.map((o) => o.profile.top.length));
  const orders: Job[][] = [
    [...jobs].sort((a, b) => b.area - a.area),
    [...jobs].sort((a, b) => tall(b) - tall(a) || b.area - a.area),
    [...jobs].sort((a, b) => wide(b) - wide(a) || b.area - a.area),
    [...jobs].sort((a, b) => Number(b.onFold) - Number(a.onFold) || b.area - a.area),
  ];
  let best: ReturnType<typeof pack> | null = null;
  for (const order of orders) {
    const r = pack(order, cols);
    if (!best || r.height < best.height) best = r;
  }
  const placed: PlacedPiece[] = best!.placed.map(({ job, opt, x, y }) => {
    const o = job.options[opt];
    return { name: job.name, loop: o.profile.loop.map((p) => ({ x: p.x + x * CELL_MM, y: p.y + y * CELL_MM })), turned: o.turned, crossGrain: o.crossGrain, onFold: job.onFold, join: job.join, cuts: job.cuts ?? 1 };
  });
  const lengthMm = best!.height * CELL_MM;
  const pieceArea = jobs.reduce((s, j) => s + j.area, 0);
  return { options, lengthMm, laidWidthMm, placed, efficiency: lengthMm ? Math.min(1, pieceArea / (lengthMm * laidWidthMm)) : 0, warnings };
}

export interface BuyOptions {
  /** expected shrinkage when the cloth is washed before cutting, percent */
  shrinkPct: number;
  /** added for straightening the cut ends and mistakes, mm */
  extraMm: number;
}

export const DEFAULT_BUY: BuyOptions = { shrinkPct: 3, extraMm: 100 };

export interface BuyAmount {
  /** the length to buy, mm, before rounding to what a seller cuts */
  needMm: number;
  /** rounded up to 10 cm */
  metres: number;
  /** rounded up to a quarter yard */
  yards: number;
}

/** The length to buy for a layout: shrinkage and a little for the ends, rounded up as sellers cut. */
export function buyAmount(lengthMm: number, o: BuyOptions = DEFAULT_BUY): BuyAmount {
  const needMm = lengthMm * (1 + o.shrinkPct / 100) + o.extraMm;
  return { needMm, metres: Math.ceil(needMm / 100 - 1e-9) / 10, yards: Math.ceil((needMm / YARD_MM) * 4 - 1e-9) / 4 };
}

/** Both ways of laying the cloth, the shorter one recommended. */
export function bestLayout(pattern: Pattern, widthMm: number, oneWay = false): { open: FabricLayout; folded: FabricLayout; best: FabricLayout } {
  const open = layoutOnFabric(pattern, { widthMm, fold: 'open', oneWay });
  const folded = layoutOnFabric(pattern, { widthMm, fold: 'folded', oneWay });
  // folded is easier to cut (pairs match), so it wins a tie and anything within 5 cm
  const best = folded.lengthMm <= open.lengthMm + 50 && !folded.warnings.length ? folded : open;
  return { open, folded, best };
}
