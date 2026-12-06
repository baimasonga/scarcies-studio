// Actual-size cutting pattern: piece drawing, tiled A4 and single-sheet
// plotter layouts. Physical scale is always 1 unit = 1 mm; the presentation
// layout transform (pattern view on screen) is a separate concern.

import { Pattern, PatternPiece, cuttingLoop, sewingLoop, notchGeometry } from '../core/pattern';
import { printablePieces, pieceLabelLines } from '../core/kaftan';
import { bounds, Vec2, add, scale, v, pointInPolygon } from '../core/geometry';
import { Op, Sheet, rect, translateOps, textWidth } from './drawing';

export interface PatternMeta {
  projectName: string;
  clientName: string;
  garment: string;
  draftVersion: number;
  date: string;
  units: 'cm' | 'in';
}

export interface LaidOutPiece {
  piece: PatternPiece;
  /** content position of piece origin */
  offset: Vec2;
  bounds: { x: number; y: number; w: number; h: number };
}

export interface Layout {
  pieces: LaidOutPiece[];
  widthMm: number;
  heightMm: number;
}

/** Simple row layout with gaps, at 1:1. */
export function layoutPieces(pattern: Pattern, gap = 25): Layout {
  const pieces: LaidOutPiece[] = [];
  let x = gap;
  let maxH = 0;
  for (const piece of printablePieces(pattern)) {
    const b = bounds(cuttingLoop(piece));
    const offset = v(x - b.minX, gap - b.minY);
    const w = b.maxX - b.minX;
    const h = b.maxY - b.minY;
    pieces.push({ piece, offset, bounds: { x, y: gap, w, h } });
    x += w + gap;
    maxH = Math.max(maxH, h);
  }
  return { pieces, widthMm: x, heightMm: maxH + 2 * gap };
}

function arrow(a: Vec2, b: Vec2, head = 8): Op[] {
  const d = { x: b.x - a.x, y: b.y - a.y };
  const l = Math.hypot(d.x, d.y) || 1;
  const u = { x: d.x / l, y: d.y / l };
  const n = { x: -u.y, y: u.x };
  const tip = (p: Vec2, dir: number): Op => ({
    t: 'path',
    pts: [add(add(p, scale(u, -head * dir)), scale(n, head * 0.45)), p, add(add(p, scale(u, -head * dir)), scale(n, -head * 0.45))],
    width: 0.5,
    stroke: '#000000',
  });
  return [{ t: 'path', pts: [a, b], width: 0.5, stroke: '#000000' }, tip(b, 1), tip(a, -1)];
}

/** All marks for one piece in piece coordinates. */
export function pieceOps(piece: PatternPiece, meta: PatternMeta): Op[] {
  const ops: Op[] = [];
  const cut = cuttingLoop(piece);
  const sew = sewingLoop(piece);
  ops.push({ t: 'path', pts: cut, closed: true, width: 0.6, stroke: '#000000' });
  ops.push({ t: 'path', pts: sew, closed: true, width: 0.3, stroke: '#444444', dash: [4, 2.5] });
  // notches: short cuts from cutting line toward the sewing line
  for (const n of piece.notches) {
    const { p, tangent } = notchGeometry(piece, n);
    const edge = piece.edges.find((e) => e.id === n.edgeId)!;
    const out = v(tangent.y, -tangent.x); // outward for clockwise (y-down) boundaries
    const offsets = n.count === 2 ? [-2.5, 2.5] : [0];
    for (const o of offsets) {
      const q = add(p, scale(tangent, o));
      ops.push({ t: 'path', pts: [add(q, scale(out, edge.allowance)), add(q, scale(out, Math.max(0, edge.allowance - 8)))], width: 0.6, stroke: '#000000' });
    }
  }
  ops.push(...arrow(piece.grainline[0], piece.grainline[1]));
  // darts: both legs drawn solid to the point, with a drill hole 10 mm short of it
  for (const e of piece.edges)
    for (const i of e.darts ?? []) {
      const [m1, apex, m2] = [e.points[i - 1], e.points[i], e.points[i + 1]];
      ops.push({ t: 'path', pts: [m1, apex, m2], width: 0.4, stroke: '#000000' });
      const mid = v((m1.x + m2.x) / 2, (m1.y + m2.y) / 2);
      const L = Math.hypot(apex.x - mid.x, apex.y - mid.y) || 1;
      const c = v(apex.x + ((mid.x - apex.x) / L) * 10, apex.y + ((mid.y - apex.y) / L) * 10);
      ops.push({ t: 'path', pts: Array.from({ length: 12 }, (_, k) => v(c.x + 1.5 * Math.cos((k / 12) * 2 * Math.PI), c.y + 1.5 * Math.sin((k / 12) * 2 * Math.PI))), closed: true, width: 0.4, stroke: '#000000' });
    }
  // fish-eye darts: the diamond drawn solid, with a drill hole 10 mm in from each point
  for (const f of piece.fishEyes ?? []) {
    ops.push({ t: 'path', pts: [f.top, f.right, f.bottom, f.left], closed: true, width: 0.4, stroke: '#000000' });
    for (const c of [v(f.top.x, f.top.y + 10), v(f.bottom.x, f.bottom.y - 10)])
      ops.push({ t: 'path', pts: Array.from({ length: 12 }, (_, k) => v(c.x + 1.5 * Math.cos((k / 12) * 2 * Math.PI), c.y + 1.5 * Math.sin((k / 12) * 2 * Math.PI))), closed: true, width: 0.4, stroke: '#000000' });
  }
  // a slash is cut along the line; a button is marked with a small circle
  for (const mk of piece.marks ?? []) {
    if (mk.kind !== 'button') {
      ops.push({ t: 'path', pts: mk.pts, width: 0.5, stroke: '#000000', dash: mk.kind === 'slash' ? [6, 2, 1, 2] : [2, 2] });
      if (mk.label) ops.push({ t: 'text', x: mk.pts[0].x + 3, y: (mk.pts[0].y + mk.pts[mk.pts.length - 1].y) / 2, size: 3.6, text: mk.label.toUpperCase(), color: '#000000', rotate: 90 });
    } else {
      const c = mk.pts[0];
      ops.push({ t: 'path', pts: Array.from({ length: 16 }, (_, i) => v(c.x + 4 * Math.cos((i / 16) * 2 * Math.PI), c.y + 4 * Math.sin((i / 16) * 2 * Math.PI))), closed: true, width: 0.4, stroke: '#000000' });
      ops.push({ t: 'path', pts: [v(c.x - 2, c.y), v(c.x + 2, c.y)], width: 0.3, stroke: '#000000' });
    }
  }
  const g = piece.grainline;
  ops.push({ t: 'text', x: g[0].x + 4, y: (g[0].y + g[1].y) / 2, size: 4, text: 'GRAIN', color: '#000000' });
  const lines = [...pieceLabelLines(piece, meta.garment), `${meta.clientName}`, `Draft v${meta.draftVersion}  ${meta.date}`, 'Sewing line dashed, cut on solid line'];
  lines.forEach((t, i) =>
    ops.push({ t: 'text', x: piece.labelAt.x, y: piece.labelAt.y + i * 9, size: i === 0 ? 8 : 5, bold: i === 0, anchor: 'middle', text: t, color: '#000000' }),
  );
  return ops;
}

export function contentOps(layout: Layout, meta: PatternMeta): Op[] {
  const ops: Op[] = [];
  for (const lp of layout.pieces) ops.push(...translateOps(pieceOps(lp.piece, meta), lp.offset.x, lp.offset.y));
  return ops;
}

export function calibrationSquare(x: number, y: number): Op[] {
  return [
    { t: 'path', pts: rect(x, y, 100, 100), closed: true, width: 0.4, stroke: '#000000' },
    { t: 'path', pts: [v(x, y + 50), v(x + 100, y + 50)], width: 0.2, stroke: '#888888' },
    { t: 'path', pts: [v(x + 50, y), v(x + 50, y + 100)], width: 0.2, stroke: '#888888' },
    { t: 'text', x: x + 50, y: y + 46, size: 5, anchor: 'middle', text: '100 mm x 100 mm', bold: true },
    { t: 'text', x: x + 50, y: y + 58, size: 3.6, anchor: 'middle', text: 'Measure before cutting' },
    { t: 'text', x: x + 50, y: y + 64, size: 3.6, anchor: 'middle', text: 'must be 100 mm (3.94 in) each way' },
  ];
}

export const PRINT_INSTRUCTIONS = [
  'Print at 100% / "Actual size". Turn OFF "Fit to page", "Shrink oversized pages" and any scaling.',
  'Measure the 100 mm calibration square with a ruler before cutting. If it is not 100 mm, check printer settings and reprint.',
];

// ---------- Tiled A4 ----------

export interface TileSpec {
  pageW: number;
  pageH: number;
  margin: number;
  overlap: number;
}

export const A4_PORTRAIT: TileSpec = { pageW: 210, pageH: 297, margin: 10, overlap: 15 };

export interface TileGrid {
  spec: TileSpec;
  cols: number;
  rows: number;
  stepX: number;
  stepY: number;
  printW: number;
  printH: number;
}

export function tileGrid(layout: Layout, spec = A4_PORTRAIT): TileGrid {
  const printW = spec.pageW - 2 * spec.margin;
  const printH = spec.pageH - 2 * spec.margin;
  const stepX = printW - spec.overlap;
  const stepY = printH - spec.overlap;
  const cols = Math.max(1, Math.ceil((layout.widthMm - spec.overlap) / stepX));
  const rows = Math.max(1, Math.ceil((layout.heightMm - spec.overlap) / stepY));
  return { spec, cols, rows, stepX, stepY, printW, printH };
}

/** Page position of a content point on tile (col,row). */
export function contentToTile(g: TileGrid, col: number, row: number, p: Vec2): Vec2 {
  return v(p.x - col * g.stepX + g.spec.margin, p.y - row * g.stepY + g.spec.margin);
}

const rowName = (r: number) => String.fromCharCode(65 + (r % 26)) + (r >= 26 ? String(Math.floor(r / 26)) : '');
export const tileName = (col: number, row: number) => `${rowName(row)}${col + 1}`;

function regMark(c: Vec2): Op[] {
  return [
    { t: 'path', pts: [v(c.x - 5, c.y), v(c.x + 5, c.y)], width: 0.25, stroke: '#000000' },
    { t: 'path', pts: [v(c.x, c.y - 5), v(c.x, c.y + 5)], width: 0.25, stroke: '#000000' },
    { t: 'path', pts: Array.from({ length: 25 }, (_, i) => v(c.x + 3 * Math.cos((i / 24) * Math.PI * 2), c.y + 3 * Math.sin((i / 24) * Math.PI * 2))), width: 0.25, stroke: '#000000' },
  ];
}

/** Registration marks live in content space, centred in the overlap strips, so they print identically on both neighbouring tiles. */
export function registrationMarks(g: TileGrid): Vec2[] {
  const marks: Vec2[] = [];
  const o = g.spec.overlap / 2;
  for (let c = 1; c < g.cols; c++) for (let r = 0; r < g.rows; r++) marks.push(v(c * g.stepX + o, r * g.stepY + g.printH * 0.3), v(c * g.stepX + o, r * g.stepY + g.printH * 0.7));
  for (let r = 1; r < g.rows; r++) for (let c = 0; c < g.cols; c++) marks.push(v(c * g.stepX + g.printW * 0.3, r * g.stepY + o), v(c * g.stepX + g.printW * 0.7, r * g.stepY + o));
  return marks;
}

/** Tiles that contain any part of a piece; blank tiles are not printed. */
export function usedTiles(layout: Layout, g: TileGrid): Set<string> {
  const used = new Set<string>();
  for (let r = 0; r < g.rows; r++)
    for (let c = 0; c < g.cols; c++) {
      const x0 = c * g.stepX;
      const y0 = r * g.stepY;
      const hit = layout.pieces.some((lp) => {
        const loop = cuttingLoop(lp.piece).map((p) => v(p.x + lp.offset.x, p.y + lp.offset.y));
        const corners = [v(x0, y0), v(x0 + g.printW, y0), v(x0, y0 + g.printH), v(x0 + g.printW, y0 + g.printH), v(x0 + g.printW / 2, y0 + g.printH / 2)];
        if (corners.some((q) => pointInPolygon(q, loop))) return true;
        return cuttingLoop(lp.piece).some((p, i, arr) => {
          // sample each edge so long edges crossing a tile count
          const q = arr[(i + 1) % arr.length];
          for (let k = 0; k <= 10; k++) {
            const x = p.x + (q.x - p.x) * (k / 10) + lp.offset.x;
            const y = p.y + (q.y - p.y) * (k / 10) + lp.offset.y;
            if (x >= x0 && x <= x0 + g.printW && y >= y0 && y <= y0 + g.printH) return true;
          }
          return false;
        });
      });
      if (hit) used.add(tileName(c, r));
    }
  return used;
}

function pageMap(layout: Layout, g: TileGrid, x: number, y: number, maxW: number, maxH: number, used: Set<string>): Op[] {
  const ops: Op[] = [];
  const totalW = g.cols * g.stepX + g.spec.overlap;
  const totalH = g.rows * g.stepY + g.spec.overlap;
  const k = Math.min(maxW / totalW, maxH / totalH);
  for (const lp of layout.pieces) {
    const loop = cuttingLoop(lp.piece).map((p) => v(x + (p.x + lp.offset.x) * k, y + (p.y + lp.offset.y) * k));
    ops.push({ t: 'path', pts: loop, closed: true, width: 0.3, stroke: '#7a1f1f', fill: '#f6ead2' });
  }
  for (let r = 0; r < g.rows; r++)
    for (let c = 0; c < g.cols; c++) {
      const px = x + c * g.stepX * k;
      const py = y + r * g.stepY * k;
      const on = used.has(tileName(c, r));
      ops.push({ t: 'path', pts: rect(px, py, g.printW * k, g.printH * k), closed: true, width: 0.2, stroke: on ? '#1d3b6b' : '#c0c6cc' });
      ops.push({ t: 'text', x: px + (g.printW * k) / 2, y: py + (g.printH * k) / 2 + 1.5, size: Math.min(5, g.printW * k * 0.25), anchor: 'middle', text: tileName(c, r), color: on ? '#1d3b6b' : '#c0c6cc' });
    }
  return ops;
}

export function tiledSheets(pattern: Pattern, meta: PatternMeta, spec = A4_PORTRAIT): { sheets: Sheet[]; grid: TileGrid; layout: Layout; used: Set<string> } {
  const layout = layoutPieces(pattern);
  const g = tileGrid(layout, spec);
  const content = contentOps(layout, meta);
  const marks = registrationMarks(g).flatMap(regMark);
  const sheets: Sheet[] = [];
  const used = usedTiles(layout, g);
  const printed = used.size;

  // cover page: title, instructions, calibration square, page map
  const cover: Op[] = [];
  const m = spec.margin;
  cover.push({ t: 'text', x: m, y: m + 8, size: 7, bold: true, text: `${meta.projectName}: cutting pattern` });
  cover.push({ t: 'text', x: m, y: m + 15, size: 4, text: `Client: ${meta.clientName}   Garment: ${meta.garment}   Draft v${meta.draftVersion}   ${meta.date}` });
  cover.push({ t: 'text', x: m, y: m + 21, size: 4, text: `Tiled A4 portrait, ${g.cols} x ${g.rows} grid, ${printed} pattern pages + this cover. Scale 1:1, units mm.` });
  PRINT_INSTRUCTIONS.forEach((t, i) => cover.push({ t: 'text', x: m, y: m + 29 + i * 6, size: 3.6, bold: i === 0, text: t }));
  cover.push({ t: 'text', x: m, y: m + 41, size: 3.6, text: `Assembly: tiles overlap by ${spec.overlap} mm. Trim the right and bottom margins, lay the next tile` });
  cover.push({ t: 'text', x: m, y: m + 46, size: 3.6, text: 'over the dashed line and align the + registration marks. Grey tiles on the map are blank and not printed.' });
  cover.push(...calibrationSquare(m, m + 50));
  const pieceList = printablePieces(pattern).map((p) => `${p.name}: cut ${p.cutQuantity}${p.mirror === 'mirror-pair' ? ' (mirrored pair)' : ''}`);
  pieceList.forEach((t, i) => cover.push({ t: 'text', x: m + 110, y: m + 56 + i * 6, size: 4, text: t }));
  cover.push({ t: 'text', x: m + 110, y: m + 56 + pieceList.length * 6 + 4, size: 3.6, text: 'Seam allowance included (outside dashed line).' });
  cover.push({ t: 'text', x: m, y: m + 162, size: 4.5, bold: true, text: 'Page map' });
  cover.push(...pageMap(layout, g, m, m + 166, spec.pageW - 2 * m, spec.pageH - m - (m + 166), used));
  sheets.push({ widthMm: spec.pageW, heightMm: spec.pageH, ops: cover });

  let pageNo = 0;
  for (let r = 0; r < g.rows; r++)
    for (let c = 0; c < g.cols; c++) {
      if (!used.has(tileName(c, r))) continue;
      pageNo++;
      const ops: Op[] = [];
      const M = spec.margin;
      ops.push({ t: 'path', pts: rect(M, M, g.printW, g.printH), closed: true, width: 0.15, stroke: '#9aa5b1' });
      // overlap guides: the neighbour's printable area starts here
      if (c < g.cols - 1) ops.push({ t: 'path', pts: [v(M + g.stepX, M), v(M + g.stepX, M + g.printH)], width: 0.2, stroke: '#1d3b6b', dash: [2, 2] });
      if (r < g.rows - 1) ops.push({ t: 'path', pts: [v(M, M + g.stepY), v(M + g.printW, M + g.stepY)], width: 0.2, stroke: '#1d3b6b', dash: [2, 2] });
      ops.push({ t: 'text', x: spec.pageW / 2, y: M - 3, size: 4, bold: true, anchor: 'middle', text: `Page ${tileName(c, r)}  (${pageNo} of ${printed})  print at 100%` });
      const nb: string[] = [];
      if (c > 0) nb.push(`left ${tileName(c - 1, r)}`);
      if (c < g.cols - 1) nb.push(`right ${tileName(c + 1, r)}`);
      if (r > 0) nb.push(`above ${tileName(c, r - 1)}`);
      if (r < g.rows - 1) nb.push(`below ${tileName(c, r + 1)}`);
      ops.push({ t: 'text', x: spec.pageW / 2, y: spec.pageH - M + 6, size: 3.2, anchor: 'middle', text: `Joins: ${nb.join(', ') || 'none'}   ${meta.projectName}` });
      sheets.push({
        widthMm: spec.pageW,
        heightMm: spec.pageH,
        ops,
        clip: { x: M, y: M, w: g.printW, h: g.printH },
        clipped: [...content, ...marks],
        clippedOffset: { x: M - c * g.stepX, y: M - r * g.stepY },
      });
    }
  return { sheets, grid: g, layout, used };
}

// ---------- single sheet (plotter / copy shop) ----------

export function plotterSheet(pattern: Pattern, meta: PatternMeta): Sheet {
  const layout = layoutPieces(pattern);
  const header = 125;
  const W = Math.max(layout.widthMm, 420);
  const H = layout.heightMm + header;
  const ops: Op[] = [];
  ops.push({ t: 'text', x: 25, y: 20, size: 8, bold: true, text: `${meta.projectName}: cutting pattern (single sheet, 1:1)` });
  ops.push({ t: 'text', x: 25, y: 28, size: 4.5, text: `Client: ${meta.clientName}   ${meta.garment}   Draft v${meta.draftVersion}   ${meta.date}   Sheet ${Math.round(W)} x ${Math.round(H)} mm` });
  PRINT_INSTRUCTIONS.forEach((t, i) => ops.push({ t: 'text', x: 145, y: 45 + i * 7, size: 4, bold: i === 0, text: t }));
  ops.push(...calibrationSquare(25, 15 + 20));
  ops.push(...translateOps(contentOps(layout, meta), 0, header));
  return { widthMm: W, heightMm: H, ops };
}

// ---------- SVG ----------

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function opsToSvg(ops: Op[]): string {
  const out: string[] = [];
  for (const o of ops) {
    if (o.t === 'path') {
      const d = o.pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(3)},${p.y.toFixed(3)}`).join(' ') + (o.closed ? ' Z' : '');
      out.push(`<path d="${d}" fill="${o.fill ?? 'none'}" stroke="${o.stroke ?? 'none'}" stroke-width="${o.width ?? 0.3}"${o.dash ? ` stroke-dasharray="${o.dash.join(' ')}"` : ''} stroke-linejoin="round" stroke-linecap="round"/>`);
    } else if (o.t === 'text') {
      out.push(`<text x="${o.x.toFixed(2)}" y="${o.y.toFixed(2)}" font-family="Helvetica, Arial, sans-serif" font-size="${o.size}"${o.bold ? ' font-weight="bold"' : ''} text-anchor="${o.anchor ?? 'start'}" fill="${o.color ?? '#000'}">${esc(o.text)}</text>`);
    } else {
      out.push(`<image x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" href="${o.dataUrl}" preserveAspectRatio="none"/>`);
    }
  }
  return out.join('\n');
}

export function sheetToSvg(sheet: Sheet, title: string): string {
  const body: string[] = [];
  if (sheet.clipped && sheet.clip) {
    const c = sheet.clip;
    const off = sheet.clippedOffset ?? { x: 0, y: 0 };
    body.push(`<clipPath id="tile"><rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}"/></clipPath>`);
    body.push(`<g clip-path="url(#tile)"><g transform="translate(${off.x} ${off.y})">${opsToSvg(sheet.clipped)}</g></g>`);
  }
  body.push(opsToSvg(sheet.ops));
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${sheet.widthMm.toFixed(3)}mm" height="${sheet.heightMm.toFixed(3)}mm" viewBox="0 0 ${sheet.widthMm.toFixed(3)} ${sheet.heightMm.toFixed(3)}">
<title>${esc(title)}</title>
<rect width="100%" height="100%" fill="#ffffff"/>
${body.join('\n')}
</svg>`;
}

export function textWidthMm(t: string, size: number) {
  return textWidth(t, size);
}
