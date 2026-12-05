// Pattern grading: one design made in a range of sizes at once (XS to 3XL).
//
// A tailor's pattern is drafted from a body, so the truest way to grade a
// drafted garment is to draft it again for each size's body. Each size's body
// is the size chart's measurements, or (the default) the client's own body
// moved up or down by the chart's step between sizes, so the sample's
// proportions carry through the whole range the way a sample size is graded
// in a factory. Layers, darts and Direct Select edits ride on the new draft
// as they do when the client's measurements change.
//
// Pieces drawn freehand on the mat (core/drawn.ts) have no draft behind
// them, so they are graded by moving their points: every point moves away
// from (or towards) the centre line by how much the body's round grows at
// that height (chest at the top, waist, then hip), and down from the shoulder
// by how much the body lengths grow. A sleeve grows round by the round sleeve
// and down by the arm length. Seams between two drawn pieces still meet,
// because both sides move by the same rule; every size's seams are checked.

import { Measurements, MeasurementKey, bodyValue, isTaken } from './measurements';
import { Pattern, PatternPiece, PieceEdge, cuttingLoop, diagnose, sewingLoop } from './pattern';
import { Vec2, bounds } from './geometry';
import { Project, draftProject, wornGarments } from './project';
import { printablePieces } from './kaftan';

export const SIZE_IDS = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'] as const;
export type SizeId = (typeof SIZE_IDS)[number];

/** The measurements a size chart gives for each size. */
export const CHART_KEYS = ['chest', 'waist', 'hip', 'neck', 'shoulderWidth', 'armLength', 'head', 'height'] as const satisfies readonly MeasurementKey[];
export type ChartKey = (typeof CHART_KEYS)[number];
export type ChartRow = Record<ChartKey, number>;

export interface SizeChart {
  id: string;
  name: string;
  /** body measurements per size, mm */
  sizes: Record<SizeId, ChartRow>;
}

const row = (chest: number, waist: number, hip: number, neck: number, shoulderWidth: number, armLength: number, head: number, height: number): ChartRow => ({
  chest,
  waist,
  hip,
  neck,
  shoulderWidth,
  armLength,
  head,
  height,
});

/**
 * Starting charts, body measurements in mm. They are a general guide, not any
 * one country's standard: a shop or a school should put its own numbers in
 * (the grading window keeps them on this computer).
 */
export const DEFAULT_CHARTS: SizeChart[] = [
  {
    id: 'women',
    name: 'Women',
    sizes: {
      XS: row(820, 640, 900, 330, 370, 580, 545, 1620),
      S: row(870, 690, 950, 340, 380, 585, 550, 1640),
      M: row(930, 750, 1010, 355, 395, 590, 555, 1650),
      L: row(1000, 820, 1080, 370, 410, 595, 560, 1660),
      XL: row(1080, 900, 1160, 385, 425, 600, 565, 1670),
      XXL: row(1160, 990, 1240, 400, 440, 605, 570, 1675),
      '3XL': row(1250, 1080, 1330, 415, 455, 610, 575, 1680),
    },
  },
  {
    id: 'men',
    name: 'Men',
    sizes: {
      XS: row(860, 720, 880, 360, 420, 600, 560, 1690),
      S: row(920, 780, 940, 375, 435, 610, 565, 1720),
      M: row(1000, 860, 1000, 395, 455, 620, 570, 1750),
      L: row(1080, 940, 1060, 415, 470, 630, 575, 1770),
      XL: row(1160, 1020, 1120, 435, 485, 640, 580, 1790),
      XXL: row(1240, 1110, 1190, 455, 500, 645, 585, 1800),
      '3XL': row(1330, 1200, 1270, 475, 515, 650, 590, 1810),
    },
  },
];

export const CHART_LABELS: Record<ChartKey, string> = {
  chest: 'Chest / bust',
  waist: 'Waist',
  hip: 'Hip',
  neck: 'Neck',
  shoulderWidth: 'Shoulder',
  armLength: 'Arm length',
  head: 'Head',
  height: 'Height',
};

/** How far a body is from a chart size: the three main rounds count most. */
function distance(m: Measurements, r: ChartRow): number {
  return Math.abs(m.chest - r.chest) * 1.0 + Math.abs(m.waist - r.waist) * 0.6 + Math.abs(m.hip - r.hip) * 0.8 + Math.abs(m.shoulderWidth - r.shoulderWidth) * 0.5;
}

/** The chart size nearest this body. */
export function nearestSize(m: Measurements, chart: SizeChart): SizeId {
  let best: SizeId = 'M';
  let d = Infinity;
  for (const s of SIZE_IDS) {
    const dd = distance(m, chart.sizes[s]);
    if (dd < d) ((d = dd), (best = s));
  }
  return best;
}

/** The chart that fits this body best (women's or men's, by the nearest size). */
export function bestChart(m: Measurements, charts: SizeChart[]): SizeChart {
  return charts.reduce((a, b) => (distance(m, b.sizes[nearestSize(m, b)]) < distance(m, a.sizes[nearestSize(m, a)]) ? b : a));
}

/**
 * 'client': the client's body moved by the chart's step from the base size
 * (keeps their proportions; the base size is exactly their pattern).
 * 'chart': each size drafted from the chart's own numbers.
 */
export type GradeFrom = 'client' | 'chart';

/** The optional measurements, and which chart measurement each grows with. */
const FOLLOWS: Partial<Record<MeasurementKey, ChartKey>> = {
  shoulderToWaist: 'height',
  waistToHip: 'height',
  rise: 'height',
  waistToKnee: 'height',
  trouserLength: 'height',
  bustPoint: 'height',
  bustSpan: 'chest',
  underBust: 'chest',
  stomach: 'waist',
  bicep: 'chest',
  wrist: 'chest',
  armhole: 'chest',
  thigh: 'hip',
};

/** The body a size is drafted for. */
export function sizeMeasurements(client: Measurements, chart: SizeChart, size: SizeId, base: SizeId, from: GradeFrom): Measurements {
  const target = chart.sizes[size];
  if (from === 'chart') return { ...target };
  if (size === base) return { ...client };
  const b = chart.sizes[base];
  const out: Measurements = { ...client };
  for (const k of CHART_KEYS) out[k] = Math.round(client[k] + (target[k] - b[k]));
  for (const [k, ref] of Object.entries(FOLLOWS) as [MeasurementKey, ChartKey][]) if (isTaken(client, k)) out[k] = Math.round((client[k] as number) * (out[ref] / client[ref]));
  return out;
}

// ---------- drawn pieces: grading by points ----------

type Zone = 'front' | 'back' | 'around' | 'armR' | 'armL' | 'flat';
interface Placement {
  zone: Zone;
  dx: number;
  dy: number;
}

const placementsOf = (p: Pattern): Record<string, Placement> => (p as Pattern & { placements?: Record<string, Placement> }).placements ?? {};

/** A piece drawn freehand on the mat (core/drawn.ts) rather than drafted. */
export const isDrawnPiece = (pc: PatternPiece) => !!(pc as PatternPiece & { drawn?: boolean }).drawn || pc.id.startsWith('cut-');

/** How much a body's round grows at a height below the high point of the shoulder (body y, mm). */
function roundRatio(base: Measurements, to: Measurements, y: number): number {
  const stw = bodyValue(base, 'shoulderToWaist');
  const yChest = stw * 0.45;
  const yHip = stw + bodyValue(base, 'waistToHip');
  const r = (k: 'chest' | 'waist' | 'hip') => to[k] / base[k];
  if (y <= yChest) return r('chest');
  if (y <= stw) return r('chest') + ((r('waist') - r('chest')) * (y - yChest)) / (stw - yChest);
  if (y <= yHip) return r('waist') + ((r('hip') - r('waist')) * (y - stw)) / (yHip - stw);
  return r('hip');
}

/** Where a body height (from the shoulder) moves to in the other size. */
function lengthMove(base: Measurements, to: Measurements, y: number): number {
  const s0 = bodyValue(base, 'shoulderToWaist');
  const s1 = bodyValue(to, 'shoulderToWaist');
  if (y <= s0) return (y * s1) / s0;
  return s1 + ((y - s0) * to.height) / base.height;
}

/** A drawn piece in another size, moved point by point (see the top of this file). */
export function gradeDrawnPiece(pc: PatternPiece, place: Placement | undefined, base: Measurements, to: Measurements): PatternPiece {
  let map: (q: Vec2) => Vec2;
  const zone = place?.zone ?? 'flat';
  const b = bounds(sewingLoop(pc));
  if (zone === 'front' || zone === 'back' || zone === 'around') {
    // body frame: x across from the centre line, y down from the shoulder; mat = body - (dx, dy)
    const cx = zone === 'around' ? (b.minX + b.maxX) / 2 : -(place?.dx ?? 0);
    const dy = place?.dy ?? 0;
    map = (q) => {
      const by = q.y + dy;
      return {
        x: cx + (q.x - cx) * roundRatio(base, to, by),
        y: lengthMove(base, to, by) - dy,
      };
    };
  } else {
    // a sleeve (or a pocket): round grows by the round sleeve / chest, down by the arm length / body
    const sx = zone === 'flat' ? (to.chest / base.chest + to.waist / base.waist + to.hip / base.hip) / 3 : bodyValue(to, 'bicep') / bodyValue(base, 'bicep');
    const sy = zone === 'flat' ? to.height / base.height : to.armLength / base.armLength;
    const cx = (b.minX + b.maxX) / 2;
    map = (q) => ({ x: cx + (q.x - cx) * sx, y: b.minY + (q.y - b.minY) * sy });
  }
  const edges: PieceEdge[] = pc.edges.map((e) => ({
    ...e,
    points: e.points.map(map),
  }));
  return {
    ...pc,
    edges,
    grainline: [map(pc.grainline[0]), map(pc.grainline[1])],
    labelAt: map(pc.labelAt),
    marks: pc.marks?.map((m) => ({ ...m, pts: m.pts.map(map) })),
  };
}

// ---------- the graded set ----------

export interface GradeOptions {
  chart: SizeChart;
  sizes: SizeId[];
  base: SizeId;
  from: GradeFrom;
}

export interface GradedGarment {
  name: string;
  prefix: string;
  pattern: Pattern;
}

export interface GradedSize {
  size: SizeId;
  base: boolean;
  measurements: Measurements;
  garments: GradedGarment[];
  /** seams that meet in the sample but not in this size, or a draft that failed */
  problems: string[];
  /** seams that already do not meet in the sample (the same in every size; fix them on the mat) */
  sampleProblems: number;
}

/** One garment's pattern drafted for another body, with its drawn pieces graded by points. */
export function gradeView(view: Project, base: Measurements, to: Measurements): Pattern {
  const basePattern = draftProject(view);
  const drafted = draftProject({
    ...view,
    client: { ...view.client, measurements: to },
  });
  const drawn = basePattern.pieces.filter(isDrawnPiece);
  if (!drawn.length) return drafted;
  const place = placementsOf(basePattern);
  const graded = new Map(drawn.map((pc) => [pc.id, gradeDrawnPiece(pc, place[pc.id], base, to)]));
  return {
    ...drafted,
    pieces: [...drafted.pieces.filter((pc) => !isDrawnPiece(pc)), ...drawn.map((pc) => graded.get(pc.id)!)],
  };
}

/** Every chosen size of the project, each garment of an ensemble drafted for that size. */
export function gradeProject(p: Project, o: GradeOptions): GradedSize[] {
  const client = p.client.measurements;
  const order = SIZE_IDS.filter((s) => o.sizes.includes(s));
  return order.map((size) => {
    const isBase = size === o.base && o.from === 'client';
    const m = sizeMeasurements(client, o.chart, size, o.base, o.from);
    const problems: string[] = [];
    let sampleProblems = 0;
    const garments: GradedGarment[] = [];
    for (const g of wornGarments(p)) {
      try {
        const pattern = isBase ? draftProject(g.view) : gradeView(g.view, client, m);
        garments.push({ name: g.name, prefix: g.prefix, pattern });
        const already = new Set(
          diagnose(draftProject(g.view))
            .seams.filter((x) => !x.ok)
            .map((x) => x.seamId),
        );
        sampleProblems += already.size;
        for (const s of diagnose(pattern).seams) if (!s.ok && !already.has(s.seamId)) problems.push(`${g.name}: ${s.message}`);
      } catch (e) {
        problems.push(`${g.name}: could not draft size ${size} (${(e as Error).message}).`);
      }
    }
    return { size, base: isBase, measurements: m, garments, problems, sampleProblems };
  });
}

// ---------- grade rules: how much each piece grows ----------

export interface PieceGrade {
  /** printable piece id (no #copy suffix) */
  id: string;
  name: string;
  garment: string;
  /** sewing-line width and length of the piece in each size, mm */
  width: Partial<Record<SizeId, number>>;
  length: Partial<Record<SizeId, number>>;
  /** cutting-line area per size, cm² (for fabric use) */
  area: Partial<Record<SizeId, number>>;
}

function loopArea(pts: Vec2[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return Math.abs(a) / 2;
}

/** Width, length and area of every piece in every size: the grade rules a student reads off a nest. */
export function gradeTable(sizes: GradedSize[]): PieceGrade[] {
  const out = new Map<string, PieceGrade>();
  for (const s of sizes)
    for (const g of s.garments)
      for (const pc of printablePieces(g.pattern)) {
        const key = `${g.prefix}${pc.id}`;
        const row = out.get(key) ?? {
          id: key,
          name: pc.name,
          garment: g.name,
          width: {},
          length: {},
          area: {},
        };
        const b = bounds(sewingLoop(pc));
        row.width[s.size] = b.maxX - b.minX;
        row.length[s.size] = b.maxY - b.minY;
        row.area[s.size] = loopArea(cuttingLoop(pc)) / 100;
        out.set(key, row);
      }
  return [...out.values()];
}

/** Colours for the sizes in a nest, smallest to largest (readable on white and when printed). */
export const SIZE_COLOURS: Record<SizeId, string> = {
  XS: '#6b4fa0',
  S: '#1f5fa8',
  M: '#18806b',
  L: '#6b8a12',
  XL: '#c07a0a',
  XXL: '#c0461f',
  '3XL': '#9c1f4a',
};

/** Line dashes so sizes still read apart on a black-and-white printer. */
export const SIZE_DASH: Record<SizeId, number[] | undefined> = {
  XS: [1, 1.5],
  S: [4, 2],
  M: undefined,
  L: [6, 2, 1, 2],
  XL: [2, 2],
  XXL: [8, 3],
  '3XL': [6, 2, 1, 2, 1, 2],
};
