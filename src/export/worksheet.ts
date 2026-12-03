// Student worksheet: one A4 page a student hands in with their project, and a
// teacher marks. It carries who made it, the brief, how the work meets each
// check, the measurements and design lines, every alteration, a flat sketch,
// the lessons done, and space for the teacher's mark and comments.

import { Pattern } from '../core/pattern';
import { Project, designParams, projectGarment } from '../core/project';
import { MEASUREMENT_INFO, isTaken, fmt } from '../core/measurements';
import { describeDeltas } from '../core/layers';
import { Vec2, v, bounds } from '../core/geometry';
import { Op, Sheet, rect, textWidth } from './drawing';
import { flatOutline } from './techsheet';
import type { Grade } from '../learn/assignments';

export interface WorksheetInput {
  project: Project;
  pattern: Pattern;
  /** the marked checks, when the project has an assignment */
  grade?: Grade;
  /** titles of the lessons the student has finished */
  lessonsDone: string[];
  student: { name: string; group: string };
  date: string;
}

/** Breaks text into lines no wider than `w` mm at this size. */
export function wrapText(text: string, w: number, size: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && textWidth(next, size) > w) {
        out.push(line);
        line = word;
      } else line = next;
    }
    out.push(line);
  }
  return out;
}

const INK = '#1b1b1b';
const MUTED = '#5b5b5b';
const BLUE = '#1d3b6b';
const OK = '#2e7d4f';
const WARN = '#b3261e';

/** The worksheet's pages: one A4 page, more when a long brief or many checks need it. */
export function worksheet({ project, pattern, grade, lessonsDone, student, date }: WorksheetInput): Sheet[] {
  const W = 210;
  const H = 297;
  const M = 12;
  let ops: Op[] = [];
  const pages: Op[][] = [ops];
  const unit = project.client.unit;
  const def = projectGarment(project);
  const a = project.assignment;
  const text = (x: number, y: number, s: string, size = 3.2, extra: Partial<Extract<Op, { t: 'text' }>> = {}) => ops.push({ t: 'text', x, y, size, text: s, color: INK, ...extra });
  const heading = (y: number, s: string, w = W - 2 * M) => {
    text(M, y, s.toUpperCase(), 3, { bold: true, color: BLUE });
    ops.push({ t: 'path', pts: [v(M, y + 1.4), v(M + w, y + 1.4)], width: 0.2, stroke: BLUE });
    return y + 6;
  };
  let y = 0;
  /** start a new page when the next `h` mm would run past the bottom margin */
  const need = (h: number) => {
    if (y + h <= H - M) return;
    ops = [];
    pages.push(ops);
    text(M, M + 4, `${student.name || 'Student worksheet'} · ${a ? a.title : project.name} (continued)`, 2.8, { color: MUTED });
    y = M + 12;
  };

  // ---------- header ----------
  ops.push({ t: 'path', pts: rect(0, 0, W, 30), closed: true, fill: '#1d3b6b' });
  text(M, 12, 'Student worksheet', 6.5, { bold: true, color: '#ffffff' });
  text(M, 19, `${a ? a.title : project.name}   ·   ${def.name}   ·   Scarcies Studio`, 3.4, { color: '#f4c542' });
  text(M, 25.5, a?.setBy ? `Set by ${a.setBy}` : 'Own project', 3, { color: '#dfe6ef' });
  const field = (x: number, label: string, val: string, w: number) => {
    text(x, 38, label, 2.6, { color: MUTED });
    text(x, 44, val || ' ', 4, { bold: true });
    ops.push({ t: 'path', pts: [v(x, 45.5), v(x + w, 45.5)], width: 0.2, stroke: MUTED });
  };
  field(M, 'Student', student.name, 70);
  field(M + 76, 'Class or group', student.group, 50);
  field(M + 132, 'Date', date, 54);
  y = 54;

  // ---------- brief and checks ----------
  if (a) {
    need(12);
    y = heading(y, 'The brief');
    for (const line of wrapText(a.brief, W - 2 * M, 3.2)) (need(4.4), text(M, y, line), (y += 4.4));
    y += 2;
  }
  if (grade && grade.total) {
    need(16);
    y = heading(y, `Checks: ${grade.passed} of ${grade.total} met (${grade.percent}%)`);
    text(M, y, 'Asked for', 2.6, { color: MUTED });
    text(118, y, 'The work has', 2.6, { color: MUTED });
    text(W - M, y, 'Result', 2.6, { color: MUTED, anchor: 'end' });
    y += 4.5;
    for (const r of grade.results) {
      need(r.ok ? 5 : 12);
      text(M, y, r.label, 3);
      text(118, y, r.value, 3);
      text(W - M, y, r.ok ? 'Met' : 'Not yet', 3, { bold: true, color: r.ok ? OK : WARN, anchor: 'end' });
      y += 4;
      if (!r.ok) for (const line of wrapText(r.feedback, W - 2 * M - 6, 2.6)) (need(3.4), text(M + 4, y, line, 2.6, { color: MUTED }), (y += 3.4));
      y += 0.8;
    }
    y += 2;
  }

  // ---------- measurements, design lines and the flat ----------
  need(96);
  const colTop = y;
  const leftW = 124;
  y = heading(y, `Client: ${project.client.name}`, leftW);
  const col = (x: number, yy: number, label: string, val: string, w = 58) => {
    text(x, yy, label, 2.9, { color: MUTED });
    text(x + w, yy, val, 2.9, { anchor: 'end' });
  };
  const ms = MEASUREMENT_INFO.filter((i) => i.group === 'main' || isTaken(project.client.measurements, i.key));
  ms.forEach((m, i) => col(M + (i % 2) * 64, y + Math.floor(i / 2) * 4, m.label, fmt(project.client.measurements[m.key]!, unit)));
  y += Math.ceil(ms.length / 2) * 4 + 3;

  y = heading(y, 'Design lines (block with alterations)', leftW);
  const P = designParams(project);
  const shown = def.params.filter((p) => p.group !== 'style' && P[p.key] !== undefined && (def.paramShown?.(p.key, P) ?? true));
  const lines = shown.map((p) => [p.label.replace(/\s*\(.*\)\s*$/, ''), fmt(P[p.key], unit)] as const);
  const half = Math.ceil(lines.length / 2);
  lines.forEach(([label, val], i) => col(M + Math.floor(i / half) * 64, y + (i % half) * 4, label, val));
  y += half * 4 + 1;
  if (P.chestEase !== undefined) {
    text(M, y + 2, `Finished chest ${fmt(project.client.measurements.chest + P.chestEase, unit)} = body chest ${fmt(project.client.measurements.chest, unit)} + ease ${fmt(P.chestEase, unit)}`, 2.9, { color: BLUE });
    y += 6;
  }

  // flat sketch beside the tables
  try {
    const loops = flatOutline(pattern, 'front');
    const b = bounds(loops.flat());
    const boxW = W - M - (M + leftW + 6);
    const boxH = 74;
    const k = Math.min(boxW / (b.maxX - b.minX), boxH / (b.maxY - b.minY));
    const ox = M + leftW + 6 + (boxW - (b.maxX - b.minX) * k) / 2 - b.minX * k;
    const oy = colTop + 8 - b.minY * k;
    const tr = (p: Vec2) => v(ox + p.x * k, oy + p.y * k);
    for (const l of loops) ops.push({ t: 'path', pts: l.map(tr), closed: true, width: 0.3, stroke: INK, fill: '#f6ead2' });
    text(M + leftW + 6 + boxW / 2, colTop + 4, `Front (flat), 1:${Math.round(1 / k)}`, 2.6, { color: MUTED, anchor: 'middle' });
  } catch {
    // a garment without a front body piece (a gele alone): no sketch
  }
  y = Math.max(y + 2, colTop + 84);

  // ---------- alterations and lessons ----------
  need(14);
  y = heading(y, 'Alterations made');
  const alts = project.alterations.filter((x) => x.visible);
  if (!alts.length) (text(M, y, 'None: the block as drafted.', 2.9, { color: MUTED }), (y += 4));
  for (const x of alts.slice(0, 8)) {
    need(4);
    const d = describeDeltas(x, (mm) => `${mm > 0 ? '+' : mm < 0 ? '-' : ''}${fmt(Math.abs(mm), unit)}`, def);
    text(M, y, `${x.name}${d && d !== x.name ? `: ${d}` : ''}`, 2.9);
    y += 4;
  }
  if (alts.length > 8) (text(M, y, `and ${alts.length - 8} more`, 2.9, { color: MUTED }), (y += 4));
  const fits = project.fittings.length;
  text(M, y, `${fits} fitting${fits === 1 ? '' : 's'} saved${fits ? `: ${project.fittings.map((f) => f.name).join(', ')}` : ''}`, 2.9, { color: MUTED });
  y += 7;
  need(14);
  y = heading(y, `Lessons done in the app (${lessonsDone.length})`);
  const ls = lessonsDone.length ? lessonsDone.join(' · ') : 'None yet.';
  for (const line of wrapText(ls, W - 2 * M, 2.9)) (need(4), text(M, y, line, 2.9), (y += 4));
  y += 3;

  // ---------- teacher's marking ----------
  // the teacher's box sits at the foot of the last page, below everything; on a page of its own if there is no room
  need(50);
  const boxTop = Math.max(y, H - 62);
  ops.push({ t: 'path', pts: rect(M, boxTop, W - 2 * M, H - M - boxTop), closed: true, width: 0.3, stroke: INK });
  text(M + 4, boxTop + 6, "Teacher's marking", 3.4, { bold: true });
  text(W - M - 52, boxTop + 6, 'Mark', 3.2);
  ops.push({ t: 'path', pts: rect(W - M - 40, boxTop + 2, 34, 8), closed: true, width: 0.25, stroke: MUTED });
  for (let ly = boxTop + 16; ly < H - M - 8; ly += 7) ops.push({ t: 'path', pts: [v(M + 4, ly), v(W - M - 4, ly)], width: 0.15, stroke: '#9a9a9a', dash: [0.8, 0.8] });
  text(M + 4, H - M - 3, 'Signed', 2.8, { color: MUTED });
  text(W - M - 4, H - M - 3, project.assignment?.submittedAt ? `Handed in ${project.assignment.submittedAt.slice(0, 10)}` : '', 2.8, { color: MUTED, anchor: 'end' });
  return pages.map((ops) => ({ widthMm: W, heightMm: H, ops }));
}
