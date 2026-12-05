// The cutting room's prints: the marker at 1:1 for a plotter (laid on the
// top layer of the spread and cut through), the cutting order (one A4 page the
// cutter works from), and the cutting tickets (A4 pages of slips, one tied to
// each bundle).

import { Vec2, bounds, v } from '../core/geometry';
import { Bundle, END_ALLOWANCE_MM, Marker } from '../core/marker';
import { SELVEDGE_MM } from '../core/fabricLayout';
import { Op, Sheet, rect, translateOps } from './drawing';
import { calibrationSquare, PRINT_INSTRUCTIONS } from './cutting';
import { wrapText } from './worksheet';

export interface MarkerMeta {
  projectName: string;
  /** the client or order, or a style number */
  forWhom: string;
  cloth: string;
  date: string;
}

const SIZE_INK = ['#1f5fa8', '#18806b', '#c07a0a', '#9c1f4a', '#6b4fa0', '#6b8a12', '#c0461f'];

/** A colour per size, the same on screen and paper. */
export function sizeInk(sizes: string[]): Record<string, string> {
  return Object.fromEntries(sizes.map((s, i) => [s, SIZE_INK[i % SIZE_INK.length]]));
}

const centroid = (loop: Vec2[]): Vec2 => {
  const b = bounds(loop);
  return v((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2);
};

/** The marker's pieces, cloth edges and fold, in marker mm (x across, y along the length). */
export function markerOps(m: Marker, ink: Record<string, string>, opts: { labels: boolean; fill?: boolean } = { labels: true }): Op[] {
  const ops: Op[] = [];
  const W = m.laidWidthMm;
  const L = m.lengthMm;
  ops.push({ t: 'path', pts: rect(0, 0, W, L), closed: true, width: 0.5, stroke: '#7a7060', fill: opts.fill ? '#fbf6ec' : undefined });
  if (m.options.fold === 'folded') {
    ops.push({ t: 'path', pts: [v(0, 0), v(0, L)], width: 1.2, stroke: '#1d3b6b', dash: [10, 4] });
    ops.push({ t: 'text', x: 4, y: 30, size: 8, bold: true, text: 'FOLD', color: '#1d3b6b', rotate: 90 });
  }
  for (const p of m.placed) {
    const c = ink[p.size] ?? '#000000';
    ops.push({ t: 'path', pts: p.loop, closed: true, width: 0.6, stroke: c, fill: opts.fill ? '#ffffff' : undefined });
    // notches, dart legs, slashes and placement lines, with drill holes, as on the single pattern
    for (const l of p.lines ?? []) ops.push({ t: 'path', pts: l, width: 0.4, stroke: c });
    for (const h of p.holes ?? [])
      ops.push({
        t: 'path',
        pts: Array.from({ length: 12 }, (_, k) => v(h.x + 1.5 * Math.cos((k / 12) * 2 * Math.PI), h.y + 1.5 * Math.sin((k / 12) * 2 * Math.PI))),
        closed: true,
        width: 0.4,
        stroke: c,
      });
    const ctr = centroid(p.loop);
    const b = bounds(p.loop);
    const h = Math.min(140, (b.maxY - b.minY) * 0.6);
    if (!p.crossGrain) {
      ops.push({ t: 'path', pts: [v(ctr.x, ctr.y - h / 2), v(ctr.x, ctr.y + h / 2)], width: 0.4, stroke: '#000000' });
      ops.push({ t: 'path', pts: [v(ctr.x - 3, ctr.y - h / 2 + 6), v(ctr.x, ctr.y - h / 2), v(ctr.x + 3, ctr.y - h / 2 + 6)], width: 0.4, stroke: '#000000' });
    }
    if (opts.labels) {
      const size = Math.max(4, Math.min(12, (b.maxX - b.minX) / Math.max(6, p.label.length) / 0.55));
      ops.push({ t: 'text', x: ctr.x + 4, y: ctr.y - 2, size, bold: true, text: p.size, color: c });
      ops.push({ t: 'text', x: ctr.x + 4, y: ctr.y + size * 0.9, size: size * 0.6, text: p.name + (p.flipped ? ' (other side)' : '') + (p.turned ? ' ↓' : ''), color: '#000000' });
    }
  }
  return ops;
}

/** The marker on one 1:1 sheet the cloth's width, for a plotter roll. */
export function markerSheet(m: Marker, meta: MarkerMeta): Sheet {
  const ink = sizeInk(Object.keys(m.garments));
  const header = 125;
  const W = Math.max(420, m.laidWidthMm + 50);
  const H = m.lengthMm + header + 30;
  const ops: Op[] = [];
  ops.push({ t: 'text', x: 25, y: 20, size: 8, bold: true, text: `${meta.projectName}: marker (1:1)` });
  ops.push({ t: 'text', x: 25, y: 28, size: 4.5, text: `${meta.forWhom}   ${meta.cloth}   ${m.options.widthMm / 10} cm cloth, ${m.options.fold === 'folded' ? 'folded' : 'open'}   ${meta.date}` });
  ops.push({ t: 'text', x: 145, y: 45, size: 4, bold: true, text: PRINT_INSTRUCTIONS[0] });
  ops.push({ t: 'text', x: 145, y: 52, size: 4, text: `Marker ${(m.lengthMm / 10).toFixed(1)} cm long, ${(m.laidWidthMm / 10).toFixed(1)} cm wide (${SELVEDGE_MM / 10} cm selvedge left each side).` });
  ops.push({
    t: 'text',
    x: 145,
    y: 59,
    size: 4,
    text: `Lay it on the top layer of ${m.options.plies} layer${m.options.plies > 1 ? 's' : ''}, pin or weight it, and cut through all the layers on the lines.`,
  });
  ops.push({ t: 'text', x: 145, y: 66, size: 4, text: 'Arrows are the grainline: keep them along the selvedge. "(other side)" is the left of a pair.' });
  ops.push(...calibrationSquare(25, 15 + 20));
  ops.push(...translateOps(markerOps(m, ink), 25, header));
  return { widthMm: W, heightMm: H, ops };
}

/** One A4 page: the marker drawn small, the spread, sizes and layers, cloth to have, warnings. */
export function cuttingOrderSheet(m: Marker, meta: MarkerMeta): Sheet {
  const W = 210;
  const H = 297;
  const M = 14;
  const ops: Op[] = [];
  const ink = sizeInk(Object.keys(m.garments));
  const text = (x: number, y: number, s: string, size = 3.4, extra: Partial<Extract<Op, { t: 'text' }>> = {}) => ops.push({ t: 'text', x, y, size, text: s, color: '#1b1b1b', ...extra });
  ops.push({ t: 'path', pts: rect(0, 0, W, 26), closed: true, fill: '#1d3b6b' });
  text(M, 12, 'CUTTING ORDER', 6, { bold: true, color: '#ffffff' });
  text(M, 20, `${meta.projectName} · ${meta.forWhom}`, 3.4, { color: '#dfe6ef' });
  text(W - M, 12, meta.date, 3.4, { anchor: 'end', color: '#dfe6ef' });
  let y = 36;
  const row = (k: string, val: string) => {
    text(M, y, k, 3.2, { color: '#5b5b5b' });
    text(M + 42, y, val, 3.6, { bold: true });
    y += 6;
  };
  row('Cloth', meta.cloth);
  row(
    'Width',
    `${(m.options.widthMm / 10).toFixed(1)} cm, ${m.options.fold === 'folded' ? 'folded selvedge to selvedge' : 'open, one layer face up'}${m.options.oneWay ? ', one-way (no turning)' : ''}`,
  );
  row('Marker', `${(m.lengthMm / 10).toFixed(1)} cm long, ${Math.round(m.efficiency * 100)}% of the cloth used`);
  row('Layers', `${m.options.plies} (each ${((m.lengthMm + 2 * END_ALLOWANCE_MM) / 10).toFixed(1)} cm with ${END_ALLOWANCE_MM / 10} cm at each end)`);
  row('Cloth to have', `${(m.spreadMm / 1000).toFixed(2)} m for the spread; buy ${m.buy.yards} yd / ${m.buy.metres} m with shrinkage`);
  row(
    'Garments',
    Object.entries(m.garments)
      .map(([s, n]) => `${s}: ${n}`)
      .join('   '),
  );
  row('Bundles', `${m.bundles.length} (tickets on the next pages)`);
  // the marker small, length across the page, in rows when it is long
  y += 4;
  const boxW = W - 2 * M;
  const boxH = 120;
  const rowGap = 6;
  let rows = 1;
  let k = 0;
  for (let r = 1; r <= 6; r++) {
    const kk = Math.min(boxW / Math.max(1, m.lengthMm / r), (boxH - (r - 1) * rowGap) / r / Math.max(1, m.laidWidthMm));
    if (kk > k) ((k = kk), (rows = r));
  }
  const seg = m.lengthMm / rows;
  const all = markerOps(m, ink, { labels: false, fill: true });
  for (let r = 0; r < rows; r++) {
    const top = y + r * (m.laidWidthMm * k + rowGap);
    const map = (p: Vec2) => v(M + (p.y - r * seg) * k, top + p.x * k);
    const inRow = (pts: Vec2[]) => pts.some((p) => p.y >= r * seg - 1 && p.y <= (r + 1) * seg + 1);
    const body: Op[] = all.filter((o) => o.t === 'path' && inRow(o.pts)).map((o) => (o.t === 'path' ? { ...o, pts: o.pts.map(map), width: Math.max(0.15, (o.width ?? 0.3) * 0.5) } : o));
    ops.push({ t: 'path', pts: rect(M, top, seg * k, m.laidWidthMm * k), closed: true, fill: '#fbf6ec', stroke: '#7a7060', width: 0.3 });
    // pieces that cross into the next row are clipped by the cloth: draw them in both, kept inside the row's box
    for (const o of body) if (o.t === 'path') ops.push({ ...o, pts: o.pts.map((p) => v(Math.max(M, Math.min(M + seg * k, p.x)), p.y)) });
    for (const p of m.placed) {
      const c = centroid(p.loop);
      if (c.y < r * seg || c.y >= (r + 1) * seg) continue;
      const q = map(c);
      ops.push({ t: 'text', x: q.x, y: q.y + 1, size: 2.4, anchor: 'middle', bold: true, text: p.size, color: ink[p.size] });
    }
  }
  y += rows * (m.laidWidthMm * k + rowGap);
  text(
    M,
    y,
    `Drawn at 1:${Math.round(1 / k)}${rows > 1 ? `, in ${rows} rows` : ''}. The marker runs left to right along the cloth; the top edge is the ${m.options.fold === 'folded' ? 'fold' : 'selvedge'}.`,
    2.8,
    { color: '#5b5b5b' },
  );
  y += 10;
  if (m.warnings.length) {
    text(M, y, 'CHECK BEFORE CUTTING', 3.2, { bold: true, color: '#9c1f1f' });
    y += 5;
    for (const w of m.warnings)
      for (const line of wrapText(w, W - 2 * M, 3)) {
        text(M, y, line, 3, { color: '#9c1f1f' });
        y += 4.4;
      }
    y += 3;
  }
  text(M, y, 'CUTTER', 3.2, { bold: true, color: '#1d3b6b' });
  const steps = [
    'Spread the layers face to face, edges straight, no tension, every layer the same way up.',
    'Lay the marker on top and pin through. Check the calibration square measures 100 mm.',
    'Cut through all layers on the lines; notch and mark darts through the stack.',
    "Tie each size's piece into its bundle and pin its ticket on, layer numbers in order.",
  ];
  for (const s of steps) {
    y += 5;
    ops.push({ t: 'path', pts: rect(M, y - 3, 3, 3), closed: true, width: 0.3, stroke: '#1b1b1b' });
    text(M + 6, y, s, 3);
  }
  y += 12;
  text(M, y, 'Cut by ____________________   Checked by ____________________   Date ____________', 3.2);
  return { widthMm: W, heightMm: H, ops };
}

/** The slip tied to one bundle. */
function ticketOps(b: Bundle, meta: MarkerMeta, x: number, y: number, w: number, h: number, ink: string): Op[] {
  const ops: Op[] = [];
  const text = (xx: number, yy: number, s: string, size = 3, extra: Partial<Extract<Op, { t: 'text' }>> = {}) =>
    ops.push({ t: 'text', x: x + xx, y: y + yy, size, text: s, color: '#1b1b1b', ...extra });
  ops.push({ t: 'path', pts: rect(x, y, w, h), closed: true, width: 0.25, stroke: '#9aa5b1', dash: [2, 1.5] });
  ops.push({ t: 'path', pts: rect(x, y, w, 9), closed: true, fill: ink });
  text(3, 6.4, `BUNDLE ${b.no}`, 4, { bold: true, color: '#ffffff' });
  text(w - 3, 6.4, `SIZE ${b.size}`, 4, { bold: true, color: '#ffffff', anchor: 'end' });
  text(3, 15.5, b.piece.toUpperCase().slice(0, 30), 3.8, { bold: true });
  text(3, 21, `${b.qty} piece${b.qty > 1 ? 's' : ''}  ·  layers ${b.plies[0]} to ${b.plies[1]}`, 3);
  text(3, 26, meta.projectName.slice(0, 40), 2.7, { color: '#5b5b5b' });
  text(3, 30.5, meta.forWhom.slice(0, 40), 2.7, { color: '#5b5b5b' });
  text(3, 35, `${meta.cloth}`.slice(0, 40), 2.7, { color: '#5b5b5b' });
  text(3, 39.5, meta.date, 2.7, { color: '#5b5b5b' });
  // the piece, small
  const ob = bounds(b.outline);
  const bw = w * 0.32;
  const bh = h - 22;
  const k = Math.min(bw / Math.max(1, ob.maxX), bh / Math.max(1, ob.maxY));
  const ox = x + w - 4 - ob.maxX * k;
  const oy = y + 12;
  ops.push({ t: 'path', pts: b.outline.map((p) => v(ox + p.x * k, oy + p.y * k)), closed: true, width: 0.3, stroke: ink, fill: '#f6ecd9' });
  // the stages a bundle goes through
  const marks = ['Cut', 'Checked', 'Sewn', 'Pressed'];
  marks.forEach((s, i) => {
    const xx = 3 + i * ((w - 6) / 4);
    ops.push({ t: 'path', pts: rect(x + xx, y + h - 6.5, 3, 3), closed: true, width: 0.3, stroke: '#1b1b1b' });
    text(xx + 4, h - 3.8, s, 2.6);
  });
  return ops;
}

/** A4 pages of bundle tickets, two across and five down, with dashed lines to cut them apart. */
export function ticketSheets(m: Marker, meta: MarkerMeta): Sheet[] {
  const ink = sizeInk(Object.keys(m.garments));
  const W = 210;
  const H = 297;
  const M = 10;
  const cols = 2;
  const rows = 5;
  const tw = (W - 2 * M) / cols;
  const th = (H - 2 * M - 8) / rows;
  const sheets: Sheet[] = [];
  for (let i = 0; i < m.bundles.length; i += cols * rows) {
    const ops: Op[] = [];
    ops.push({
      t: 'text',
      x: M,
      y: M + 3,
      size: 3.4,
      bold: true,
      text: `${meta.projectName}: cutting tickets ${i + 1} to ${Math.min(m.bundles.length, i + cols * rows)} of ${m.bundles.length}`,
      color: '#1d3b6b',
    });
    m.bundles.slice(i, i + cols * rows).forEach((b, j) => {
      const c = j % cols;
      const r = Math.floor(j / cols);
      ops.push(...ticketOps(b, meta, M + c * tw + 1, M + 8 + r * th + 1, tw - 2, th - 2, ink[b.size] ?? '#1d3b6b'));
    });
    sheets.push({ widthMm: W, heightMm: H, ops });
  }
  return sheets;
}
