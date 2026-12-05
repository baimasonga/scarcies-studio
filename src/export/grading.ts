// Printing a graded pattern: the nest (every size's cutting line on one
// piece, coloured and dashed by size, on one 1:1 sheet), the grade chart (an
// A4 page of the body measurements and how much each piece grows per size),
// and each size's own tiled A4 pattern in one PDF.

import { Vec2, bounds, v } from '../core/geometry';
import { cuttingLoop, sewingLoop } from '../core/pattern';
import { printablePieces } from '../core/kaftan';
import { constructionMarks } from '../core/marker';
import { CHART_KEYS, CHART_LABELS, GradedSize, PieceGrade, SIZE_COLOURS, SIZE_DASH, SizeId } from '../core/grading';
import { Unit } from '../core/measurements';
import { Op, Sheet, rect, translateOps } from './drawing';
import { PRINT_INSTRUCTIONS, PatternMeta, calibrationSquare, tiledSheets } from './cutting';

export interface NestPiece {
  key: string;
  name: string;
  garment: string;
  /** per size: cutting line (and sewing line for the base size) */
  loops: { size: SizeId; cut: Vec2[]; sew: Vec2[]; base: boolean; marks: { lines: Vec2[][]; holes: Vec2[] } }[];
  grain: [Vec2, Vec2];
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

/** Each printable piece with every size's outline in the same frame (the frame the draft uses). */
export function nestPieces(sizes: GradedSize[]): NestPiece[] {
  const out = new Map<string, NestPiece>();
  for (const s of sizes)
    for (const g of s.garments)
      for (const pc of printablePieces(g.pattern)) {
        const key = `${g.prefix}${pc.id}`;
        const np = out.get(key) ?? {
          key,
          name: pc.name,
          garment: g.name,
          loops: [],
          grain: pc.grainline,
          bounds: {
            minX: Infinity,
            minY: Infinity,
            maxX: -Infinity,
            maxY: -Infinity,
          },
        };
        const cut = cuttingLoop(pc);
        np.loops.push({ size: s.size, cut, sew: sewingLoop(pc), base: s.base, marks: constructionMarks(pc) });
        if (s.base) np.grain = pc.grainline;
        const b = bounds(cut);
        np.bounds = {
          minX: Math.min(np.bounds.minX, b.minX),
          minY: Math.min(np.bounds.minY, b.minY),
          maxX: Math.max(np.bounds.maxX, b.maxX),
          maxY: Math.max(np.bounds.maxY, b.maxY),
        };
        out.set(key, np);
      }
  return [...out.values()];
}

export interface NestMeta {
  projectName: string;
  clientName: string;
  chartName: string;
  from: string;
  date: string;
}

/** One piece of the nest, drawn in its own frame. */
export function nestPieceOps(np: NestPiece): Op[] {
  const ops: Op[] = [];
  for (const l of np.loops) {
    ops.push({
      t: 'path',
      pts: l.cut,
      closed: true,
      width: l.base ? 0.6 : 0.4,
      stroke: SIZE_COLOURS[l.size],
      dash: SIZE_DASH[l.size],
    });
    if (l.base)
      ops.push({
        t: 'path',
        pts: l.sew,
        closed: true,
        width: 0.2,
        stroke: '#888888',
        dash: [3, 2],
      });
  }
  // each size's notches, dart legs, drill holes and slashes, in its colour
  for (const l of np.loops) {
    for (const line of l.marks.lines) ops.push({ t: 'path', pts: line, width: 0.35, stroke: SIZE_COLOURS[l.size], dash: SIZE_DASH[l.size] });
    for (const h of l.marks.holes) ops.push({ t: 'path', pts: Array.from({ length: 12 }, (_, k) => v(h.x + 1.5 * Math.cos((k / 12) * 2 * Math.PI), h.y + 1.5 * Math.sin((k / 12) * 2 * Math.PI))), closed: true, width: 0.35, stroke: SIZE_COLOURS[l.size] });
  }
  const [a, b] = np.grain;
  ops.push({ t: 'path', pts: [a, b], width: 0.5, stroke: '#000000' });
  ops.push({
    t: 'text',
    x: a.x + 4,
    y: (a.y + b.y) / 2,
    size: 4,
    text: 'GRAIN',
    color: '#000000',
  });
  const cx = (np.bounds.minX + np.bounds.maxX) / 2;
  const cy = (np.bounds.minY + np.bounds.maxY) / 2;
  ops.push({
    t: 'text',
    x: cx,
    y: cy - 6,
    size: 8,
    bold: true,
    anchor: 'middle',
    text: np.name.toUpperCase(),
    color: '#000000',
  });
  ops.push({
    t: 'text',
    x: cx,
    y: cy + 2,
    size: 4.5,
    anchor: 'middle',
    text: `${np.garment} · sizes ${np.loops.map((l) => l.size).join(' ')}`,
    color: '#000000',
  });
  return ops;
}

/** Size legend: a short line in each size's colour and dash. */
function legend(sizes: GradedSize[], x: number, y: number): Op[] {
  const ops: Op[] = [];
  sizes.forEach((s, i) => {
    const xx = x + i * 26;
    ops.push({
      t: 'path',
      pts: [v(xx, y), v(xx + 12, y)],
      width: 0.8,
      stroke: SIZE_COLOURS[s.size],
      dash: SIZE_DASH[s.size],
    });
    ops.push({
      t: 'text',
      x: xx + 14,
      y: y + 1.5,
      size: 4,
      bold: s.base,
      text: s.size + (s.base ? '*' : ''),
      color: SIZE_COLOURS[s.size],
    });
  });
  return ops;
}

/** The nest on one 1:1 sheet (plotter or copy shop), pieces in rows. */
export function nestSheet(sizes: GradedSize[], meta: NestMeta): Sheet {
  const pieces = nestPieces(sizes);
  const gap = 30;
  const maxRow = 1800;
  const header = 140;
  let x = gap;
  let y = header;
  let rowH = 0;
  let W = 420;
  const ops: Op[] = [];
  for (const np of pieces) {
    const w = np.bounds.maxX - np.bounds.minX;
    const h = np.bounds.maxY - np.bounds.minY;
    if (x > gap && x + w > maxRow) ((x = gap), (y += rowH + gap), (rowH = 0));
    ops.push(...translateOps(nestPieceOps(np), x - np.bounds.minX, y - np.bounds.minY));
    x += w + gap;
    rowH = Math.max(rowH, h);
    W = Math.max(W, x);
  }
  const H = y + rowH + gap;
  const top: Op[] = [];
  top.push({
    t: 'text',
    x: 25,
    y: 20,
    size: 8,
    bold: true,
    text: `${meta.projectName}: graded nest (1:1)`,
  });
  top.push({
    t: 'text',
    x: 25,
    y: 28,
    size: 4.5,
    text: `Sample: ${meta.clientName}   Chart: ${meta.chartName}   ${meta.from}   ${meta.date}   Sheet ${Math.round(W)} x ${Math.round(H)} mm`,
  });
  PRINT_INSTRUCTIONS.forEach((t, i) =>
    top.push({
      t: 'text',
      x: 145,
      y: 45 + i * 7,
      size: 4,
      bold: i === 0,
      text: t,
    }),
  );
  top.push({
    t: 'text',
    x: 145,
    y: 66,
    size: 4,
    text: "Every size's cutting line is drawn on each piece. Trace the size you need, or cut each size from a copy.",
  });
  top.push({
    t: 'text',
    x: 145,
    y: 73,
    size: 4,
    text: 'Seam allowance is included. The grey dashed line is the sewing line of the sample size (*).',
  });
  top.push(...legend(sizes, 145, 86));
  top.push(...calibrationSquare(25, 35));
  return { widthMm: W, heightMm: H, ops: [...top, ...ops] };
}

/** An A4 landscape grade chart: body measurements per size, then each piece's width and length per size. */
export function gradeChartSheet(sizes: GradedSize[], table: PieceGrade[], meta: NestMeta, unit: Unit): Sheet[] {
  const W = 297;
  const H = 210;
  const M = 12;
  const sheets: Sheet[] = [];
  const n = (mm: number) => (unit === 'cm' ? (mm / 10).toFixed(1) : (mm / 25.4).toFixed(2));
  const colW = Math.min(26, (W - 2 * M - 70) / sizes.length);
  const x0 = M + 70;
  const page = (title: string): Op[] => {
    const ops: Op[] = [];
    ops.push({
      t: 'path',
      pts: rect(0, 0, W, 20),
      closed: true,
      fill: '#1d3b6b',
    });
    ops.push({
      t: 'text',
      x: M,
      y: 13,
      size: 6,
      bold: true,
      text: title,
      color: '#ffffff',
    });
    ops.push({
      t: 'text',
      x: W - M,
      y: 13,
      size: 3.4,
      anchor: 'end',
      text: `${meta.chartName} · ${meta.from} · ${meta.date}`,
      color: '#dfe6ef',
    });
    return ops;
  };
  const head = (ops: Op[], y: number, label: string) => {
    ops.push({
      t: 'text',
      x: M,
      y,
      size: 3.4,
      bold: true,
      text: label,
      color: '#1d3b6b',
    });
    sizes.forEach((s, i) =>
      ops.push({
        t: 'text',
        x: x0 + i * colW + colW - 2,
        y,
        size: 3.6,
        bold: true,
        anchor: 'end',
        text: s.size + (s.base ? '*' : ''),
        color: SIZE_COLOURS[s.size],
      }),
    );
    ops.push({
      t: 'path',
      pts: [v(M, y + 1.8), v(W - M, y + 1.8)],
      width: 0.25,
      stroke: '#9aa5b1',
    });
  };

  let ops = page(`${meta.projectName}: grade chart`);
  let y = 30;
  ops.push({
    t: 'text',
    x: M,
    y,
    size: 3.2,
    text: `Body measurements each size is drafted for, in ${unit}. * is the sample size (${meta.clientName}'s own pattern when grading from the client).`,
    color: '#333333',
  });
  y += 8;
  head(ops, y, 'BODY');
  y += 6;
  for (const k of CHART_KEYS) {
    ops.push({
      t: 'text',
      x: M,
      y,
      size: 3.3,
      text: CHART_LABELS[k],
      color: '#1b1b1b',
    });
    sizes.forEach((s, i) =>
      ops.push({
        t: 'text',
        x: x0 + i * colW + colW - 2,
        y,
        size: 3.3,
        anchor: 'end',
        text: n(s.measurements[k]),
        color: '#1b1b1b',
      }),
    );
    y += 5;
  }
  y += 4;
  head(ops, y, `PIECES (sewing line width x length, ${unit})`);
  y += 6;
  for (const r of table) {
    if (y > H - 14) {
      sheets.push({ widthMm: W, heightMm: H, ops });
      ops = page(`${meta.projectName}: grade chart (continued)`);
      y = 32;
      head(ops, y, `PIECES (sewing line width x length, ${unit})`);
      y += 6;
    }
    ops.push({
      t: 'text',
      x: M,
      y,
      size: 3.1,
      text: `${r.name}`.slice(0, 40),
      color: '#1b1b1b',
    });
    sizes.forEach((s, i) => {
      const w = r.width[s.size];
      const l = r.length[s.size];
      ops.push({
        t: 'text',
        x: x0 + i * colW + colW - 2,
        y,
        size: 2.8,
        anchor: 'end',
        text: w === undefined || l === undefined ? '-' : `${n(w)}x${n(l)}`,
        color: '#1b1b1b',
      });
    });
    y += 4.6;
  }
  const notes = sizes.flatMap((s) => s.problems.map((p) => `${s.size}: ${p}`));
  if (notes.length && y < H - 20) {
    y += 4;
    ops.push({
      t: 'text',
      x: M,
      y,
      size: 3.4,
      bold: true,
      text: 'Check before cutting',
      color: '#9c1f1f',
    });
    for (const t of notes.slice(0, Math.floor((H - 10 - y) / 4.6)))
      ops.push({
        t: 'text',
        x: M,
        y: (y += 4.6),
        size: 3,
        text: t.slice(0, 150),
        color: '#9c1f1f',
      });
  }
  sheets.push({ widthMm: W, heightMm: H, ops });
  return sheets;
}

/** Every size's own tiled A4 pattern, one after another in one PDF. */
export function allSizesTiled(sizes: GradedSize[], meta: PatternMeta): Sheet[] {
  const out: Sheet[] = [];
  for (const s of sizes)
    for (const g of s.garments) {
      const garment = sizes[0].garments.length > 1 ? `${g.name} ` : '';
      out.push(
        ...tiledSheets(g.pattern, {
          ...meta,
          projectName: `${meta.projectName} ${garment}size ${s.size}`,
          garment: `${g.name}, size ${s.size}`,
        }).sheets,
      );
    }
  return out;
}
