// Workshop prints: the sewing order sheet that travels with a job (pieces,
// measurements, cloth, every step in order with a box to tick and a name to
// sign), and the day's job list for the apprentices.

import { v, bounds } from '../core/geometry';
import { Job, JOB_STAGES, OP_KINDS, Staff, Workshop, jobMinutes, jobProgress, nextOp } from '../core/production';
import { Unit, fmt } from '../core/measurements';
import { Op, Sheet, rect } from './drawing';
import { wrapText } from './worksheet';

const BLUE = '#1d3b6b';
const INK = '#1b1b1b';
const MUTED = '#5b5b5b';
const hm = (min: number) => (min >= 60 ? `${Math.floor(min / 60)} h ${String(Math.round(min % 60)).padStart(2, '0')}` : `${Math.round(min)} min`);

/** The sewing order sheet: one job, A4 portrait, as many pages as its steps need. */
export function sewingOrderSheets(job: Job, staff: Staff[], unit: Unit, date: string): Sheet[] {
  const W = 210;
  const H = 297;
  const M = 14;
  const name = (id?: string) => staff.find((s) => s.id === id)?.name ?? '';
  const sheets: Sheet[] = [];
  let ops: Op[] = [];
  let y = 0;
  const text = (x: number, yy: number, s: string, size = 3.3, extra: Partial<Extract<Op, { t: 'text' }>> = {}) => ops.push({ t: 'text', x, y: yy, size, text: s, color: INK, ...extra });
  const header = (cont: boolean) => {
    ops.push({ t: 'path', pts: rect(0, 0, W, 26), closed: true, fill: BLUE });
    text(M, 12, cont ? 'SEWING ORDER (continued)' : 'SEWING ORDER', 6, { bold: true, color: '#ffffff' });
    text(M, 20, `${job.title} · ${job.garment} · for ${job.clientName}`, 3.4, { color: '#dfe6ef' });
    text(W - M, 12, job.due ? `Due ${job.due}` : 'No due date', 4, { anchor: 'end', bold: true, color: '#f4c542' });
    text(W - M, 20, `Printed ${date}`, 3, { anchor: 'end', color: '#dfe6ef' });
    y = 34;
  };
  header(false);
  // who and how long
  text(M, y, 'Given to', 3, { color: MUTED });
  text(M + 22, y, name(job.assignee) || '____________________', 3.6, { bold: true });
  text(110, y, 'Work', 3, { color: MUTED });
  text(124, y, `${job.ops.length} steps, about ${hm(jobMinutes(job))}`, 3.6, { bold: true });
  y += 8;
  // measurements
  text(M, y, 'MEASUREMENTS', 3, { bold: true, color: BLUE });
  y += 5;
  job.measures.forEach((m, i) => text(M + (i % 6) * 30, y, `${m.label} ${fmt(m.mm, unit)}`, 3.1));
  y += 8;
  // pieces, drawn small
  text(M, y, 'PIECES', 3, { bold: true, color: BLUE });
  y += 3;
  const cell = 26;
  const per = Math.floor((W - 2 * M) / cell);
  job.pieces.forEach((pc, i) => {
    const cx = M + (i % per) * cell;
    const cy = y + Math.floor(i / per) * (cell + 8);
    const b = bounds(pc.outline);
    const k = Math.min((cell - 4) / Math.max(1, b.maxX - b.minX), (cell - 4) / Math.max(1, b.maxY - b.minY));
    const ox = cx + (cell - (b.maxX - b.minX) * k) / 2;
    ops.push({ t: 'path', pts: pc.outline.map((q) => v(ox + (q.x - b.minX) * k, cy + 2 + (q.y - b.minY) * k)), closed: true, width: 0.3, stroke: INK, fill: '#f6ecd9' });
    text(cx + cell / 2, cy + cell + 1.5, `${pc.name}`.slice(0, 16), 2.4, { anchor: 'middle' });
    text(cx + cell / 2, cy + cell + 4.5, `cut ${pc.cut}${pc.pair ? ' (pair)' : ''}`, 2.2, { anchor: 'middle', color: MUTED });
  });
  y += Math.ceil(job.pieces.length / per) * (cell + 8) + 4;
  // cloth and trims
  if (job.materials.length) {
    text(M, y, 'CLOTH AND TRIMS', 3, { bold: true, color: BLUE });
    y += 5;
    for (const m of job.materials) {
      const need = `${(m.needMm / 1000).toFixed(2)} m${m.widthMm ? ` at ${(m.widthMm / 10).toFixed(0)} cm wide` : ''}`;
      const issued = m.issuedMm ? `, ${(m.issuedMm / 1000).toFixed(2)} m taken from stock` : '';
      text(M, y, `${m.name}: ${need}${issued}`, 3.1);
      y += 4.6;
    }
    y += 3;
  }
  // the steps
  const stepsHead = () => {
    text(M, y, 'STEPS', 3, { bold: true, color: BLUE });
    text(W - M - 52, y, 'TIME', 2.8, { bold: true, color: BLUE });
    text(W - M - 36, y, 'DONE BY', 2.8, { bold: true, color: BLUE });
    y += 2;
    ops.push({ t: 'path', pts: [v(M, y), v(W - M, y)], width: 0.25, stroke: '#9aa5b1' });
    y += 5;
  };
  stepsHead();
  let garment: string | undefined;
  job.ops.forEach((o, i) => {
    const lines = wrapText(`${i + 1}. ${o.text}`, W - 2 * M - 70, 3.2);
    const need = lines.length * 4.4 + (o.garment && o.garment !== garment ? 6 : 0) + 1.5;
    if (y + need > H - 30) {
      sheets.push({ widthMm: W, heightMm: H, ops });
      ops = [];
      header(true);
      stepsHead();
    }
    if (o.garment && o.garment !== garment) {
      garment = o.garment;
      text(M, y, garment.toUpperCase(), 3, { bold: true, color: MUTED });
      y += 5;
    }
    ops.push({ t: 'path', pts: rect(M, y - 3, 3.2, 3.2), closed: true, width: 0.3, stroke: INK });
    if (o.done) ops.push({ t: 'path', pts: [v(M + 0.6, y - 1.4), v(M + 1.4, y - 0.4), v(M + 2.8, y - 2.6)], width: 0.5, stroke: '#18806b' });
    text(M + 5.5, y - 0.2, OP_KINDS.find((k) => k.id === o.kind)?.label.toUpperCase() ?? '', 2.2, { color: MUTED });
    lines.forEach((l, k) => text(M + 18, y + k * 4.4, l, 3.2));
    text(W - M - 52, y, hm(o.minutes), 3);
    text(W - M - 36, y, o.done ? `${name(o.by)} ${o.doneAt ?? ''}`.trim() : '________________', 3, { color: o.done ? INK : '#9aa5b1' });
    y += lines.length * 4.4 + 1.5;
  });
  y += 4;
  if (job.notes) {
    for (const l of wrapText(`Notes: ${job.notes}`, W - 2 * M, 3.2)) {
      text(M, y, l, 3.2);
      y += 4.4;
    }
  }
  text(M, H - 14, 'Checked by the tailor ____________________     Date ____________     Client collected ____________', 3.2);
  sheets.push({ widthMm: W, heightMm: H, ops });
  return sheets;
}

/** The day's list, A4 landscape: each person's jobs, the next step, how far along, due dates; as many pages as it takes. */
export function jobListSheets(w: Workshop, date: string): Sheet[] {
  const W = 297;
  const H = 210;
  const M = 12;
  const cols = [M, M + 40, M + 100, M + 145, M + 178, M + 192, M + 214];
  const open = w.jobs.filter((j) => j.stage !== 'ready');
  const people: (Staff | undefined)[] = [...w.staff.filter((s) => open.some((j) => j.assignee === s.id)), undefined];
  const sheets: Sheet[] = [];
  let ops: Op[] = [];
  let y = 0;
  const text = (x: number, yy: number, s: string, size = 3.2, extra: Partial<Extract<Op, { t: 'text' }>> = {}) => ops.push({ t: 'text', x, y: yy, size, text: s, color: INK, ...extra });
  const page = () => {
    ops = [];
    sheets.push({ widthMm: W, heightMm: H, ops });
    ops.push({ t: 'path', pts: rect(0, 0, W, 20), closed: true, fill: BLUE });
    text(M, 13, sheets.length > 1 ? `JOBS IN THE WORKSHOP (continued, page ${sheets.length})` : 'JOBS IN THE WORKSHOP', 6, { bold: true, color: '#ffffff' });
    text(W - M, 13, date, 3.4, { anchor: 'end', color: '#dfe6ef' });
    y = 30;
    ['Who', 'Job', 'Client', 'Stage', 'Done', 'Due', 'Next step'].forEach((h, i) => text(cols[i], y, h.toUpperCase(), 2.8, { bold: true, color: BLUE }));
    y += 2;
    ops.push({ t: 'path', pts: [v(M, y), v(W - M, y)], width: 0.25, stroke: '#9aa5b1' });
    y += 5;
  };
  page();
  for (const s of people) {
    const mine = open.filter((j) => (s ? j.assignee === s.id : !j.assignee || !w.staff.some((x) => x.id === j.assignee))).sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999'));
    mine.forEach((j, i) => {
      // a full page goes on to the next, with the person's name again at its top
      const first = i === 0 || y > H - 12;
      if (y > H - 12) page();
      if (first) text(cols[0], y, (s?.name ?? 'Not given yet') + (i > 0 ? ' (cont.)' : ''), 3.2, { bold: true });
      text(cols[1], y, j.title.slice(0, 32), 3.1);
      text(cols[2], y, j.clientName.slice(0, 26), 3.1);
      text(cols[3], y, JOB_STAGES.find((x) => x.id === j.stage)?.label ?? '', 3.1);
      text(cols[4], y, `${Math.round(jobProgress(j) * 100)}%`, 3.1);
      text(cols[5], y, j.due ?? '', 3.1, { color: j.due && j.due < date ? '#9c1f1f' : INK, bold: !!j.due && j.due < date });
      text(cols[6], y, (nextOp(j)?.text ?? 'Ready to check').slice(0, 44), 2.7);
      y += 5;
    });
    if (mine.length) {
      ops.push({ t: 'path', pts: [v(M, y - 2.5), v(W - M, y - 2.5)], width: 0.15, stroke: '#d8d2c6' });
      y += 2;
    }
  }
  if (!open.length) text(M, y, 'No jobs in the workshop.', 3.4, { color: MUTED });
  return sheets;
}
