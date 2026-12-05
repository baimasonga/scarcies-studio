// The lookbook: a collection printed as a catalogue (a cover with the mood
// board and palette, one page per look, and a line sheet of every look on a
// few pages for buyers), and a presentation sheet for one client to choose a
// colourway and sign. A4 portrait. Pictures arrive as JPEGs with their sizes,
// made in the window (the PDF writer only takes JPEGs).

import { Collection, Look, colourName, lookNumber } from '../core/collections';
import { money } from '../core/clients';
import { Op, Sheet, rect } from './drawing';
import { wrapText } from './worksheet';

export interface Pic {
  src: string;
  w: number;
  h: number;
}

export interface LookbookOptions {
  /** look pictures by look id; cloth swatches by `${lookId}:${index}`; the board by 'board' */
  pics: Record<string, Pic | undefined>;
  currency: string;
  showPrices: boolean;
  /** the studio's name for the footer and the client sheet */
  studio?: string;
  date: string;
}

const W = 210;
const H = 297;
const M = 14;
const INK = '#1b1b1b';
const MUTED = '#6b6258';
const ACCENT = '#b5461b';
const CREAM = '#f6f1e8';

type TextOp = Extract<Op, { t: 'text' }>;

function writer(ops: Op[]) {
  const text = (x: number, y: number, s: string, size = 3.3, extra: Partial<TextOp> = {}) => ops.push({ t: 'text', x, y, size, text: s, color: INK, ...extra });
  /** a picture fitted inside a box, centred, keeping its shape; returns where it went */
  const pic = (p: Pic | undefined, x: number, y: number, w: number, h: number, align: 'middle' | 'top' = 'middle') => {
    if (!p) return null;
    const k = Math.min(w / p.w, h / p.h);
    const pw = p.w * k;
    const ph = p.h * k;
    const px = x + (w - pw) / 2;
    const py = align === 'top' ? y : y + (h - ph) / 2;
    ops.push({ t: 'image', x: px, y: py, w: pw, h: ph, dataUrl: p.src });
    return { x: px, y: py, w: pw, h: ph };
  };
  const box = (x: number, y: number, w: number, h: number, fill?: string, stroke?: string, width = 0.25) => ops.push({ t: 'path', pts: rect(x, y, w, h), closed: true, fill, stroke, width });
  /** wrapped lines; returns the y under the last line */
  const para = (x: number, y: number, s: string, w: number, size = 3.2, extra: Partial<TextOp> = {}, maxLines = 99) => {
    const lines = s
      .split('\n')
      .flatMap((l) => (l.trim() ? wrapText(l, w, size) : ['']))
      .slice(0, maxLines);
    lines.forEach((l, i) => text(x, y + i * size * 1.45, l, size, extra));
    return y + lines.length * size * 1.45;
  };
  return { text, pic, box, para };
}

const priceOf = (l: Look, o: LookbookOptions) => (o.showPrices && l.price ? money(l.price, o.currency) : '');

function footer(ops: Op[], c: Collection, o: LookbookOptions, page: number) {
  const { text } = writer(ops);
  ops.push({
    t: 'path',
    pts: [
      { x: M, y: H - 14 },
      { x: W - M, y: H - 14 },
    ],
    stroke: '#d8cdbb',
    width: 0.3,
  });
  text(M, H - 9, `${c.name.toUpperCase()}  ·  ${c.season}`, 2.6, { color: MUTED, bold: true });
  text(W - M, H - 9, `${o.studio ? `${o.studio}  ·  ` : ''}${page}`, 2.6, { color: MUTED, anchor: 'end' });
}

function chips(ops: Op[], colours: string[], x: number, y: number, size: number, gap = 1) {
  colours.forEach((col, i) => ops.push({ t: 'path', pts: rect(x + i * (size + gap), y, size, size), closed: true, fill: col, stroke: '#00000022', width: 0.15 }));
  return x + colours.length * (size + gap);
}

/** The cover: name, season and story, the mood board, the palette. */
export function coverSheet(c: Collection, o: LookbookOptions): Sheet {
  const ops: Op[] = [];
  const { text, pic, box, para } = writer(ops);
  box(0, 0, W, H, CREAM);
  text(M, 26, (o.studio ?? 'Collection').toUpperCase(), 3, { color: ACCENT, bold: true });
  const nameSize = c.name.length > 22 ? 10 : 13;
  let y = para(M, 42, c.name, W - 2 * M, nameSize, { bold: true }, 2);
  text(M, y + 2, c.season, 4.6, { color: MUTED });
  y += 10;
  if (c.theme) y = para(M, y + 2, c.theme, W - 2 * M, 3.8, { color: INK }, 4) + 2;
  const at = pic(o.pics.board, M, y + 2, W - 2 * M, Math.min(140, H - y - 80), 'top');
  if (at) box(at.x, at.y, at.w, at.h, undefined, '#d8cdbb', 0.3);
  y = (at ? at.y + at.h : y) + 10;
  if (c.palette.length) {
    text(M, y, 'PALETTE', 2.8, { bold: true, color: ACCENT });
    y += 3;
    const n = Math.min(8, c.palette.length);
    const cw = (W - 2 * M - (n - 1) * 2) / n;
    c.palette.slice(0, n).forEach((col, i) => {
      const x = M + i * (cw + 2);
      box(x, y, cw, 16, col, '#00000022', 0.15);
      text(x, y + 20, colourName(col), 2.5, { color: INK });
      text(x, y + 23.5, col.toUpperCase(), 2.3, { color: MUTED });
    });
    y += 30;
  }
  text(M, H - 22, `${c.looks.length} look${c.looks.length === 1 ? '' : 's'}`, 4, { bold: true });
  text(W - M, H - 22, o.date, 3, { anchor: 'end', color: MUTED });
  return { widthMm: W, heightMm: H, ops };
}

/** One look on its own page: the picture large, then its cloth, colourways, sizes and price. */
export function lookSheet(c: Collection, l: Look, o: LookbookOptions, page: number): Sheet {
  const ops: Op[] = [];
  const { text, pic, box, para } = writer(ops);
  const n = lookNumber(c, l.id);
  const imgW = 118;
  box(M, M, imgW, H - 2 * M - 18, CREAM);
  pic(o.pics[l.id], M + 4, M + 4, imgW - 8, H - 2 * M - 26);
  const x = M + imgW + 8;
  const cw = W - M - x;
  text(x, M + 8, `LOOK ${String(n).padStart(2, '0')}`, 3.4, { bold: true, color: ACCENT });
  let y = para(x, M + 18, l.name, cw, 6.2, { bold: true }, 3);
  y = para(x, y + 1, l.garment, cw, 3.3, { color: MUTED }, 2) + 6;
  if (l.fabrics.length) {
    text(x, y, 'CLOTH', 2.8, { bold: true, color: ACCENT });
    y += 4;
    l.fabrics.slice(0, 4).forEach((f, i) => {
      const sw = o.pics[`${l.id}:${i}`];
      if (sw) (pic(sw, x, y, 12, 12), box(x, y, 12, 12, undefined, '#00000033', 0.2));
      para(x + 15, y + 4, f.name, cw - 15, 3, {}, 2);
      y += 15;
    });
    y += 3;
  }
  if (l.colourways.length) {
    text(x, y, 'COLOURWAYS', 2.8, { bold: true, color: ACCENT });
    y += 4;
    for (const w of l.colourways.slice(0, 6)) {
      chips(ops, w.colours.slice(0, 5), x, y, 6, 0.6);
      text(x, y + 10, w.name, 3, { bold: true });
      y += 15;
    }
    y += 2;
  }
  if (l.sizes) (text(x, y, 'SIZES', 2.8, { bold: true, color: ACCENT }), (y = para(x, y + 5, l.sizes, cw, 3.3, {}, 2) + 4));
  const price = priceOf(l, o);
  if (price) (text(x, y, 'PRICE', 2.8, { bold: true, color: ACCENT }), text(x, y + 7, price, 5, { bold: true }), (y += 15));
  if (l.notes) (text(x, y, 'NOTES', 2.8, { bold: true, color: ACCENT }), para(x, y + 5, l.notes, cw, 3, { color: INK }, Math.max(1, Math.floor((H - 30 - y) / 4.4))));
  footer(ops, c, o, page);
  return { widthMm: W, heightMm: H, ops };
}

/** The line sheet: every look small, nine to a page, with its number, name, cloth and price. */
export function lineSheets(c: Collection, o: LookbookOptions, firstPage: number): Sheet[] {
  const cols = 3;
  const rows = 3;
  const per = cols * rows;
  const cellW = (W - 2 * M - (cols - 1) * 5) / cols;
  const top = 30;
  const cellH = (H - top - 20 - (rows - 1) * 5) / rows;
  const sheets: Sheet[] = [];
  for (let s = 0; s * per < c.looks.length || (s === 0 && !c.looks.length); s++) {
    const ops: Op[] = [];
    const { text, pic, box } = writer(ops);
    text(M, 18, 'LINE SHEET', 5, { bold: true });
    text(W - M, 18, `${c.name} · ${c.season}`, 3.2, { anchor: 'end', color: MUTED });
    c.looks.slice(s * per, s * per + per).forEach((l, i) => {
      const x = M + (i % cols) * (cellW + 5);
      const y = top + Math.floor(i / cols) * (cellH + 5);
      const imgH = cellH - 22;
      box(x, y, cellW, imgH, CREAM);
      pic(o.pics[l.id], x + 2, y + 2, cellW - 4, imgH - 4);
      text(x, y + imgH + 5, `${lookNumber(c, l.id)}.`, 3.4, { bold: true, color: ACCENT });
      const price = priceOf(l, o);
      const nameW = cellW - 8 - price.length * 3.2 * 0.56;
      const nm = wrapText(l.name, nameW, 3.2);
      text(x + 6, y + imgH + 5, nm.length > 1 ? `${nm[0].replace(/[ ,.]+$/, '')}...` : (nm[0] ?? ''), 3.2, { bold: true });
      text(x, y + imgH + 9.5, [l.garment, l.fabrics[0]?.name].filter(Boolean).join(' · ').slice(0, 52), 2.5, { color: MUTED });
      const end = l.colourways.length ? chips(ops, l.colourways.map((w) => w.colours[0]).slice(0, 6), x, y + imgH + 12.5, 3.5, 0.8) : x;
      if (l.colourways.length) text(end + 1, y + imgH + 15.5, `${l.colourways.length} colourway${l.colourways.length === 1 ? '' : 's'}`, 2.4, { color: MUTED });
      if (price) text(x + cellW, y + imgH + 5, price, 3.2, { anchor: 'end', bold: true });
      if (l.sizes) text(x + cellW, y + imgH + 9.5, l.sizes.slice(0, 24), 2.5, { anchor: 'end', color: MUTED });
    });
    footer(ops, c, o, firstPage + s);
    sheets.push({ widthMm: W, heightMm: H, ops });
  }
  return sheets;
}

/** The whole catalogue: the cover, a page per look, then the line sheet. */
export function lookbookSheets(c: Collection, o: LookbookOptions): Sheet[] {
  const looks = c.looks.map((l, i) => lookSheet(c, l, o, i + 2));
  return [coverSheet(c, o), ...looks, ...(c.looks.length ? lineSheets(c, o, looks.length + 2) : [])];
}

/** A sheet for one client: the look, the colourways to tick, cloth, price, and a place to sign. */
export function clientSheet(c: Collection, l: Look, o: LookbookOptions & { client: string }): Sheet {
  const ops: Op[] = [];
  const { text, pic, box, para } = writer(ops);
  box(0, 0, W, 30, ACCENT);
  text(M, 14, (o.studio || 'Design proposal').toUpperCase(), 5.2, { bold: true, color: '#ffffff' });
  text(M, 23, `Prepared for ${o.client || '____________________'}`, 3.6, { color: '#fbe7dc' });
  text(W - M, 14, o.date, 3.2, { anchor: 'end', color: '#fbe7dc' });
  text(W - M, 23, `${c.name} · look ${lookNumber(c, l.id)}`, 3.2, { anchor: 'end', color: '#fbe7dc' });
  const imgW = 96;
  const imgH = 150;
  box(M, 38, imgW, imgH, CREAM);
  pic(o.pics[l.id], M + 3, 41, imgW - 6, imgH - 6);
  const x = M + imgW + 8;
  const cw = W - M - x;
  let y = para(x, 46, l.name, cw, 5.4, { bold: true }, 3);
  y = para(x, y + 1, l.garment, cw, 3.3, { color: MUTED }, 2) + 5;
  l.fabrics.slice(0, 3).forEach((f, i) => {
    const sw = o.pics[`${l.id}:${i}`];
    if (sw) (pic(sw, x, y, 11, 11), box(x, y, 11, 11, undefined, '#00000033', 0.2));
    para(x + 14, y + 4, f.name, cw - 14, 3, {}, 2);
    y += 14;
  });
  const price = priceOf(l, o);
  if (price) (text(x, y + 4, 'Price', 3, { color: MUTED }), text(x, y + 11, price, 5.4, { bold: true }), (y += 18));
  if (l.sizes) text(x, y + 2, `Sizes: ${l.sizes}`, 3, { color: MUTED });
  // colourways to choose from
  y = 198;
  text(M, y, 'CHOOSE YOUR COLOURWAY', 3.2, { bold: true, color: ACCENT });
  y += 5;
  const ways = l.colourways.length ? l.colourways.slice(0, 6) : [{ id: 'own', name: 'As shown', colours: [] as string[] }];
  const wcol = (W - 2 * M) / 2;
  ways.forEach((w, i) => {
    const wx = M + (i % 2) * wcol;
    const wy = y + Math.floor(i / 2) * 12;
    box(wx, wy, 5, 5, '#ffffff', INK, 0.3);
    const end = chips(ops, w.colours.slice(0, 5), wx + 8, wy - 0.5, 6, 0.5);
    text(end + 2, wy + 4, w.name, 3.2);
  });
  y += Math.ceil(ways.length / 2) * 12 + 4;
  text(M, y, 'Changes wanted', 3, { color: MUTED });
  for (let k = 0; k < 2; k++)
    ops.push({
      t: 'path',
      pts: [
        { x: M + 30, y: y + k * 8 },
        { x: W - M, y: y + k * 8 },
      ],
      stroke: '#b9ab95',
      width: 0.25,
    });
  y += 20;
  text(M, y, 'Approved by', 3, { color: MUTED });
  ops.push({
    t: 'path',
    pts: [
      { x: M + 22, y },
      { x: 120, y },
    ],
    stroke: INK,
    width: 0.3,
  });
  text(126, y, 'Date', 3, { color: MUTED });
  ops.push({
    t: 'path',
    pts: [
      { x: 136, y },
      { x: W - M, y },
    ],
    stroke: INK,
    width: 0.3,
  });
  if (price) text(M, y + 10, 'A deposit holds the order; the balance is paid at the last fitting.', 2.8, { color: MUTED });
  return { widthMm: W, heightMm: H, ops };
}
