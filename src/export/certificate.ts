// Certificates (A4 landscape) and the class register sheet (A4 portrait).

import { Certificate, CourseStatus } from '../learn/courses';
import { Op, Sheet, rect } from './drawing';
import { wrapText } from './worksheet';

const INK = '#1b1b1b';
const MUTED = '#6b6258';
const GOLD = '#b8892a';
const DEEP = '#1d3b6b';
type TextOp = Extract<Op, { t: 'text' }>;

/** A certificate of completion, with the award, the units and a check code. */
export function certificateSheet(c: Certificate): Sheet {
  const W = 297;
  const H = 210;
  const ops: Op[] = [];
  const text = (x: number, y: number, s: string, size: number, extra: Partial<TextOp> = {}) => ops.push({ t: 'text', x, y, size, text: s, color: INK, anchor: 'middle', ...extra });
  ops.push({ t: 'path', pts: rect(0, 0, W, H), closed: true, fill: '#fbf7ef' });
  ops.push({ t: 'path', pts: rect(8, 8, W - 16, H - 16), closed: true, stroke: DEEP, width: 1.4 });
  ops.push({ t: 'path', pts: rect(11, 11, W - 22, H - 22), closed: true, stroke: GOLD, width: 0.5 });
  // a band of kente-like blocks along the top and bottom
  const band = ['#1d3b6b', '#b8892a', '#b5461b', '#2e7d4f'];
  for (let i = 0; i < 34; i++) {
    const x = 14 + i * ((W - 28) / 34);
    ops.push({ t: 'path', pts: rect(x, 14, (W - 28) / 34 - 0.6, 3), closed: true, fill: band[i % 4] });
    ops.push({ t: 'path', pts: rect(x, H - 17, (W - 28) / 34 - 0.6, 3), closed: true, fill: band[(i + 2) % 4] });
  }
  text(W / 2, 34, (c.school || 'Scarcies Studio').toUpperCase(), 4.2, { bold: true, color: DEEP });
  text(W / 2, 54, 'Certificate of Completion', 11, { bold: true });
  text(W / 2, 66, 'This is to certify that', 4, { color: MUTED });
  text(W / 2, 84, c.student, c.student.length > 28 ? 10 : 13, { bold: true, color: DEEP });
  ops.push({
    t: 'path',
    pts: [
      { x: W / 2 - 80, y: 88 },
      { x: W / 2 + 80, y: 88 },
    ],
    stroke: GOLD,
    width: 0.6,
  });
  if (c.group) text(W / 2, 95, c.group, 3.6, { color: MUTED });
  text(W / 2, 106, 'has completed the course', 4, { color: MUTED });
  text(W / 2, 118, c.courseTitle, c.courseTitle.length > 40 ? 6 : 7.4, { bold: true });
  text(W / 2, 127, `${c.level} · ${c.hours} guided hours · awarded with ${c.award.toUpperCase()}${c.average !== null ? ` (average mark ${c.average}%)` : ''}`, 3.8, { color: INK });
  // the units, in two lines at most
  const units = c.units.map((u, i) => `${i + 1}. ${u}`).join('  ·  ');
  wrapText(units, 220, 3)
    .slice(0, 2)
    .forEach((l, i) => text(W / 2, 137 + i * 4.6, l, 3, { color: MUTED }));
  // seal
  const cx = W / 2;
  const cy = 165;
  const seal = (r: number, n: number, k: number) =>
    Array.from({ length: n }, (_, i) => ({ x: cx + Math.cos((i / n) * Math.PI * 2) * r * (i % 2 ? k : 1), y: cy + Math.sin((i / n) * Math.PI * 2) * r * (i % 2 ? k : 1) }));
  ops.push({ t: 'path', pts: seal(13, 48, 0.9), closed: true, fill: GOLD });
  ops.push({ t: 'path', pts: seal(10, 40, 1), closed: true, stroke: '#fbf7ef', width: 0.5 });
  text(cx, cy - 1, c.award.toUpperCase(), c.award.length > 6 ? 2.6 : 3.2, { bold: true, color: '#ffffff' });
  text(cx, cy + 3.5, c.date.slice(0, 4), 2.6, { color: '#ffffff' });
  // signatures
  const sig = (x: number, label: string, name?: string) => {
    ops.push({
      t: 'path',
      pts: [
        { x: x - 40, y: 172 },
        { x: x + 40, y: 172 },
      ],
      stroke: INK,
      width: 0.35,
    });
    if (name) text(x, 169, name, 3.6, { color: INK });
    text(x, 177, label, 3, { color: MUTED });
  };
  sig(70, 'Teacher', c.teacher);
  sig(W - 70, 'Date', c.date);
  text(W / 2, H - 22, `Check code ${c.code}`, 2.8, { color: MUTED });
  return { widthMm: W, heightMm: H, ops };
}

/** The class register: each student's progress in a course, with their award. */
type RegisterRow = { name: string; group: string; status: CourseStatus };
const REGISTER_ROWS = 40;

/** The class register, 40 students to an A4 page, as many pages as the class needs. */
export function registerSheets(rows: RegisterRow[], courseTitle: string, date: string, school?: string): Sheet[] {
  const pages = Math.max(1, Math.ceil(rows.length / REGISTER_ROWS));
  return Array.from({ length: pages }, (_, k) => registerPage(rows.slice(k * REGISTER_ROWS, (k + 1) * REGISTER_ROWS), courseTitle, date, school, k + 1, pages));
}

function registerPage(rows: RegisterRow[], courseTitle: string, date: string, school: string | undefined, page: number, pages: number): Sheet {
  const W = 210;
  const H = 297;
  const M = 14;
  const ops: Op[] = [];
  const text = (x: number, y: number, s: string, size = 3.2, extra: Partial<TextOp> = {}) => ops.push({ t: 'text', x, y, size, text: s, color: INK, ...extra });
  ops.push({ t: 'path', pts: rect(0, 0, W, 24), closed: true, fill: DEEP });
  text(M, 11, 'CLASS REGISTER', 5.6, { bold: true, color: '#ffffff' });
  text(M, 18.5, `${courseTitle}${school ? ` · ${school}` : ''}`, 3.4, { color: '#dfe6ef' });
  text(W - M, 11, date, 3.2, { anchor: 'end', color: '#dfe6ef' });
  if (pages > 1) text(W - M, 18.5, `Page ${page} of ${pages}`, 3, { anchor: 'end', color: '#dfe6ef' });
  let y = 34;
  const cols = [M, M + 62, M + 100, M + 124, M + 148, W - M];
  ['Student', 'Group', 'Done', 'Average', 'Award', ''].forEach((h, i) => text(cols[i], y, h, 3, { bold: true, color: MUTED }));
  y += 3;
  ops.push({
    t: 'path',
    pts: [
      { x: M, y },
      { x: W - M, y },
    ],
    stroke: INK,
    width: 0.3,
  });
  for (const r of rows) {
    y += 6.2;
    text(cols[0], y, r.name.slice(0, 32), 3.2, { bold: true });
    text(cols[1], y, r.group.slice(0, 20), 3);
    text(cols[2], y, `${r.status.done}/${r.status.total}`, 3);
    text(cols[3], y, r.status.average === null ? '-' : `${r.status.average}%`, 3);
    text(cols[4], y, r.status.award ?? (r.status.passed ? 'Pass' : 'Not yet'), 3, { bold: !!r.status.award, color: r.status.award ? '#2e7d4f' : MUTED });
    ops.push({ t: 'path', pts: rect(cols[4] + 22, y - 3.2, r.status.percent * 0.18, 2.6), closed: true, fill: r.status.passed ? '#2e7d4f' : GOLD });
    ops.push({ t: 'path', pts: rect(cols[4] + 22, y - 3.2, 18, 2.6), closed: true, stroke: '#c9bda8', width: 0.2 });
    ops.push({
      t: 'path',
      pts: [
        { x: M, y: y + 2.2 },
        { x: W - M, y: y + 2.2 },
      ],
      stroke: '#e6dccb',
      width: 0.2,
    });
  }
  return { widthMm: W, heightMm: H, ops };
}
