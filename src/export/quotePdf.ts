// The quote a tailor hands the client: one A4 page with the workshop, the
// client, what is being made, each cost line, the price and the deposit, and
// how much cloth to buy at what width.

import { Quote } from '../core/quote';
import { FabricLayout } from '../core/fabricLayout';
import { money } from '../core/clients';
import { v } from '../core/geometry';
import { Op, Sheet, rect } from './drawing';
import { wrapText } from './worksheet';

export interface QuotePdfInput {
  shopName: string;
  shopContact: string;
  clientName: string;
  clientPhone?: string;
  title: string;
  garment: string;
  date: string;
  currency: string;
  quote: Quote;
  /** kept for the workshop's own copy (the order card); not printed */
  labourNote: string;
  fabrics: { name: string; garment: string; yards: number; metres: number; widthMm: number; supplied: boolean; layout: FabricLayout }[];
  /** e.g. "Valid for 14 days" */
  terms?: string;
}

const INK = '#1b1b1b';
const MUTED = '#5b5b5b';
const BLUE = '#1d3b6b';

export function quoteSheet(q: QuotePdfInput): Sheet {
  const W = 210;
  const M = 14;
  const ops: Op[] = [];
  const text = (x: number, y: number, s: string, size = 3.4, extra: Partial<Extract<Op, { t: 'text' }>> = {}) => ops.push({ t: 'text', x, y, size, text: s, color: INK, ...extra });
  const m = (n: number) => money(n, q.currency);

  ops.push({ t: 'path', pts: rect(0, 0, W, 30), closed: true, fill: BLUE });
  text(M, 13, q.shopName || 'Tailoring and dressmaking', 6.5, { bold: true, color: '#ffffff' });
  if (q.shopContact) text(M, 21, q.shopContact, 3.4, { color: '#dfe6ef' });
  text(W - M, 13, 'QUOTE', 6.5, { bold: true, color: '#f4c542', anchor: 'end' });
  text(W - M, 21, q.date, 3.4, { color: '#dfe6ef', anchor: 'end' });

  let y = 42;
  text(M, y, 'For', 2.8, { color: MUTED });
  text(M, y + 6, q.clientName, 4.4, { bold: true });
  if (q.clientPhone) text(M, y + 11.5, q.clientPhone, 3.2, { color: MUTED });
  text(100, y, 'To make', 2.8, { color: MUTED });
  text(100, y + 6, q.title, 4.4, { bold: true });
  text(100, y + 11.5, q.garment, 3.2, { color: MUTED });
  y += 24;

  const line = (yy: number) => ops.push({ t: 'path', pts: [v(M, yy), v(W - M, yy)], width: 0.2, stroke: '#c9c2b6' });
  text(M, y, 'ITEM', 2.8, { bold: true, color: BLUE });
  text(W - M, y, 'AMOUNT', 2.8, { bold: true, color: BLUE, anchor: 'end' });
  y += 2;
  line(y);
  y += 5.5;
  const row = (label: string, detail: string, amount: number, bold = false) => {
    text(M, y, label, 3.4, { bold });
    if (detail) text(M + 70, y, detail, 3, { color: MUTED });
    text(W - M, y, m(amount), 3.4, { bold, anchor: 'end' });
    y += 6;
  };
  for (const l of q.quote.lines) row(l.label, l.detail, l.amount);
  line(y - 3);
  y += 1;
  row('Materials', '', q.quote.materials, true);
  // the client sees one charge for the work; the workshop's costs and margin stay in the app
  // (what rounding the price up added goes here too, so the two lines add up to the price)
  row('Sewing and finishing', '', q.quote.total - q.quote.materials, true);
  line(y - 3);
  y += 3;
  ops.push({ t: 'path', pts: rect(W - M - 80, y - 6, 80, 22), closed: true, fill: '#f6ead2' });
  text(W - M - 76, y + 1, 'Price', 3.6, { bold: true });
  text(W - M - 4, y + 1, m(q.quote.total), 5, { bold: true, anchor: 'end' });
  text(W - M - 76, y + 10, 'Deposit to start', 3.2);
  text(W - M - 4, y + 10, m(q.quote.deposit), 3.8, { bold: true, anchor: 'end' });
  y += 26;

  if (q.fabrics.length) {
    text(M, y, 'CLOTH', 2.8, { bold: true, color: BLUE });
    y += 2;
    line(y);
    y += 5.5;
    for (const f of q.fabrics) {
      text(M, y, `${f.name}${q.fabrics.some((x) => x.garment !== f.garment) ? ` (${f.garment.toLowerCase()})` : ''}`, 3.4, { bold: true });
      text(W - M, y, `${f.yards} yd (${f.metres.toFixed(1)} m) at ${Math.round(f.widthMm / 10)} cm / ${Math.round(f.widthMm / 25.4)}" wide${f.supplied ? ', client brings' : ''}`, 3.2, { anchor: 'end' });
      y += 3;
      // a small picture of the layout, length left to right
      const L = Math.max(1, f.layout.lengthMm);
      const Wd = f.layout.laidWidthMm;
      const k = Math.min((W - 2 * M) / L, 18 / Wd);
      ops.push({ t: 'path', pts: rect(M, y, L * k, Wd * k), closed: true, width: 0.2, stroke: MUTED, fill: '#faf6ee' });
      for (const p of f.layout.placed) ops.push({ t: 'path', pts: p.loop.map((pt) => v(M + pt.y * k, y + pt.x * k)), closed: true, width: 0.15, stroke: '#7a1f1f', fill: '#ead9bf' });
      y += Wd * k + 7;
      if (y > 250) break;
    }
  }

  const terms = q.terms ?? 'Prices for the work above. The cloth length allows for washing before cutting. Work starts when the deposit is paid; the balance is due on collection.';
  y = Math.max(y, 262);
  for (const t of wrapText(terms, W - 2 * M, 3)) (text(M, y, t, 3, { color: MUTED }), (y += 4.2));
  text(M, 288, 'Made with Scarcies Studio', 2.6, { color: MUTED });
  return { widthMm: W, heightMm: 297, ops };
}
