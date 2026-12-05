// Courses: the lessons and practice exercises put in order, in units, with a
// pass mark, for a school or a workshop that teaches. A student works through
// them in the app; the lessons tick themselves off and each exercise keeps the
// student's best mark. When every lesson is done and every exercise is at the
// pass mark, the course is passed with an award (pass, merit, distinction) and
// a certificate can be printed. Teachers make their own courses from the same
// lessons and exercises, and keep a class register from the records students
// hand them. Pure and tested; the window is ui/app/CoursesWindow.

import { LESSONS, LearnProgress, lessonDone, currentStep } from './lessons';
import { EXERCISES } from './assignments';

export type CourseItem = { kind: 'lesson'; id: string } | { kind: 'exercise'; id: string };

export interface CourseUnit {
  id: string;
  title: string;
  items: CourseItem[];
}

export interface Course {
  id: string;
  title: string;
  level: 'Beginner' | 'Intermediate' | 'Advanced';
  summary: string;
  /** guided hours, for the certificate */
  hours: number;
  /** each exercise must reach this mark (0 to 100) */
  passMark: number;
  units: CourseUnit[];
  /** who wrote it: "Scarcies Studio", or a teacher */
  by: string;
  /** a teacher's own course (it can be edited and deleted) */
  custom?: boolean;
}

export const L = (id: string): CourseItem => ({ kind: 'lesson', id });
export const X = (id: string): CourseItem => ({ kind: 'exercise', id });

export const COURSES: Course[] = [
  {
    id: 'c-foundations',
    title: 'Foundations of pattern cutting',
    level: 'Beginner',
    summary: 'Measure a client, draft a block with the right ease, change lengths, add allowances, make seams that sew together, fit on the mannequin and print the pattern at full size.',
    hours: 12,
    passMark: 75,
    by: 'Scarcies Studio',
    units: [
      { id: 'u1', title: 'Measuring the client', items: [L('measure'), X('ex-measure-inches'), X('ex-measurement-book')] },
      { id: 'u2', title: 'The block and ease', items: [L('ease'), L('reshape'), X('ex-ease'), X('ex-short-kaftan')] },
      { id: 'u3', title: 'Allowances and true seams', items: [L('allowances'), L('seams'), X('ex-true-seams')] },
      { id: 'u4', title: 'Fitting and printing', items: [L('fit'), L('print')] },
    ],
  },
  {
    id: 'c-shaping',
    title: 'Shaping, cloth and garment parts',
    level: 'Intermediate',
    summary: 'Shape a bodice with darts, choose cloth for the drape and the grain, cut contrast pieces, and build West African garments from the parts library.',
    hours: 10,
    passMark: 80,
    by: 'Scarcies Studio',
    units: [
      { id: 'u1', title: 'Darts', items: [L('darts'), X('ex-bust-darts')] },
      { id: 'u2', title: 'Cloth and grain', items: [L('fabric'), X('ex-voile'), X('ex-contrast')] },
      { id: 'u3', title: 'Garment parts', items: [L('parts')] },
    ],
  },
];

export const AWARDS = ['Pass', 'Merit', 'Distinction'] as const;
export type Award = (typeof AWARDS)[number];

export interface ItemStatus {
  item: CourseItem;
  title: string;
  done: boolean;
  /** lessons: steps done of all; exercises: best mark */
  score: number;
  /** a lesson's steps */
  steps?: [number, number];
  /** when an exercise's best mark was made */
  at?: string;
}

export interface CourseStatus {
  course: Course;
  units: { unit: CourseUnit; items: ItemStatus[]; done: number }[];
  done: number;
  total: number;
  /** 0 to 100, how far through */
  percent: number;
  /** the average exercise mark (null without exercises) */
  average: number | null;
  passed: boolean;
  award?: Award;
  /** the last date anything was finished, for the certificate */
  finishedAt?: string;
}

export const itemTitle = (it: CourseItem) => (it.kind === 'lesson' ? LESSONS.find((l) => l.id === it.id)?.title : EXERCISES.find((e) => e.id === it.id)?.title) ?? it.id;

/** The award for an average mark: distinction from 90, merit halfway between the pass mark and 90 (at least 80), else pass. */
export function awardFor(average: number | null, passMark: number): Award | undefined {
  const a = average ?? 100;
  if (a < passMark) return undefined;
  const merit = Math.min(89, Math.max(80, Math.round((passMark + 90) / 2)));
  return a >= 90 ? 'Distinction' : a >= merit ? 'Merit' : 'Pass';
}

export function courseStatus(course: Course, p: LearnProgress): CourseStatus {
  let done = 0;
  let total = 0;
  const marks: number[] = [];
  let finishedAt: string | undefined;
  const units = course.units.map((unit) => {
    const items = unit.items.map((item): ItemStatus => {
      total++;
      if (item.kind === 'lesson') {
        const lesson = LESSONS.find((l) => l.id === item.id);
        if (!lesson) return { item, title: item.id, done: false, score: 0 };
        const ok = lessonDone(lesson, p);
        const at = Math.min(currentStep(lesson, p), lesson.steps.length);
        const n = (p.done[lesson.id] ?? []).length;
        if (ok) done++;
        return {
          item,
          title: lesson.title,
          done: ok,
          score: Math.round((100 * Math.min(n, lesson.steps.length)) / lesson.steps.length),
          steps: [Math.max(at, Math.min(n, lesson.steps.length)), lesson.steps.length],
        };
      }
      const best = p.scores?.[item.id];
      const score = best?.best ?? 0;
      marks.push(score);
      const ok = !!best && score >= course.passMark;
      if (ok) done++;
      if (best?.at && (!finishedAt || best.at > finishedAt)) finishedAt = best.at;
      return { item, title: itemTitle(item), done: ok, score, at: best?.at };
    });
    return { unit, items, done: items.filter((i) => i.done).length };
  });
  const average = marks.length ? Math.round(marks.reduce((s, m) => s + m, 0) / marks.length) : null;
  const passed = total > 0 && done === total;
  return { course, units, done, total, percent: total ? Math.round((100 * done) / total) : 0, average, passed, award: passed ? awardFor(average, course.passMark) : undefined, finishedAt };
}

/** Keep a student's best mark for an exercise. */
export function recordScore(p: LearnProgress, exerciseId: string, percent: number, date: string): LearnProgress {
  const cur = p.scores?.[exerciseId];
  if (cur && cur.best >= percent) return cur.tries !== undefined ? { ...p, scores: { ...p.scores, [exerciseId]: { ...cur, tries: cur.tries + 1 } } } : p;
  return { ...p, scores: { ...p.scores, [exerciseId]: { best: Math.round(percent), at: date, tries: (cur?.tries ?? 0) + 1 } } };
}

// ---------- certificates ----------

export interface Certificate {
  student: string;
  group: string;
  courseId: string;
  courseTitle: string;
  level: Course['level'];
  hours: number;
  award: Award;
  average: number | null;
  units: string[];
  date: string;
  /** the school or workshop, and the teacher who signs */
  school?: string;
  teacher?: string;
  code: string;
}

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * A short check code made from the name, course, award and date, so a teacher
 * can see a printed certificate was not changed by hand. It is a check, not a
 * proof: anyone with the app can make one.
 */
export function certificateCode(student: string, courseId: string, award: string, date: string): string {
  const text = `${norm(student)}|${courseId}|${award}|${date}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 + c, 2246822519) >>> 0;
  }
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  let n = h1;
  let m = h2;
  for (let i = 0; i < 10; i++) {
    const v = i < 5 ? n & 31 : m & 31;
    out += A[v];
    if (i < 5) n >>>= 5;
    else m >>>= 5;
  }
  return `SC-${out.slice(0, 5)}-${out.slice(5)}`;
}

export const checkCertificate = (code: string, student: string, courseId: string, award: string, date: string) => code.trim().toUpperCase() === certificateCode(student, courseId, award, date);

export function makeCertificate(s: CourseStatus, student: { name: string; group: string }, date: string, more: { school?: string; teacher?: string } = {}): Certificate | null {
  if (!s.passed || !s.award || !student.name.trim()) return null;
  return {
    student: student.name.trim(),
    group: student.group.trim(),
    courseId: s.course.id,
    courseTitle: s.course.title,
    level: s.course.level,
    hours: s.course.hours,
    award: s.award,
    average: s.average,
    units: s.course.units.map((u) => u.title),
    date,
    ...more,
    code: certificateCode(student.name, s.course.id, s.award, date),
  };
}

// ---------- a student's record, handed to the teacher ----------

export const RECORD_FORMAT = 'scarcies-studio-record';

export interface StudentRecord {
  student: { name: string; group: string };
  done: LearnProgress['done'];
  scores: NonNullable<LearnProgress['scores']>;
  savedAt: string;
}

export function serializeRecord(p: LearnProgress, date: string): string {
  return JSON.stringify({ format: RECORD_FORMAT, formatVersion: 1, student: p.student ?? { name: '', group: '' }, done: p.done, scores: p.scores ?? {}, savedAt: date });
}

export function parseRecord(text: string): StudentRecord {
  const raw = JSON.parse(text);
  if (!raw || raw.format !== RECORD_FORMAT) throw new Error('This file is not a Scarcies Studio student record.');
  const name = typeof raw.student?.name === 'string' ? raw.student.name.slice(0, 80) : '';
  if (!name.trim()) throw new Error('This record has no student name.');
  const done: Record<string, number[]> = {};
  if (raw.done && typeof raw.done === 'object') for (const [k, v] of Object.entries(raw.done)) if (Array.isArray(v)) done[k] = v.filter((x) => Number.isInteger(x) && x >= 0);
  const scores: StudentRecord['scores'] = {};
  if (raw.scores && typeof raw.scores === 'object')
    for (const [k, v] of Object.entries(raw.scores as Record<string, { best?: unknown; at?: unknown; tries?: unknown }>))
      if (v && typeof v.best === 'number')
        scores[k] = { best: Math.max(0, Math.min(100, Math.round(v.best))), at: typeof v.at === 'string' ? v.at : '', tries: typeof v.tries === 'number' ? v.tries : undefined };
  return { student: { name, group: typeof raw.student?.group === 'string' ? raw.student.group.slice(0, 80) : '' }, done, scores, savedAt: typeof raw.savedAt === 'string' ? raw.savedAt : '' };
}

/** A record as progress, to work out its courses. */
export const recordProgress = (r: StudentRecord): LearnProgress => ({ done: r.done, scores: r.scores, mode: 'pro', student: r.student });

/** Add a record to the register: the same student (by name and group) is replaced by the newer record. */
export function addToRegister(reg: StudentRecord[], r: StudentRecord): StudentRecord[] {
  const same = (x: StudentRecord) => norm(x.student.name) === norm(r.student.name) && norm(x.student.group) === norm(r.student.group);
  const old = reg.find(same);
  if (old && old.savedAt > r.savedAt) return reg;
  return [...reg.filter((x) => !same(x)), r].sort((a, b) => a.student.group.localeCompare(b.student.group) || a.student.name.localeCompare(b.student.name));
}

// ---------- teachers' own courses ----------

export const COURSES_FORMAT = 'scarcies-studio-courses';

export function newCourse(title: string, by: string): Course {
  return {
    id: `c-own-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`,
    title: title.trim() || 'My course',
    level: 'Beginner',
    summary: '',
    hours: 6,
    passMark: 75,
    by: by.trim() || 'Teacher',
    custom: true,
    units: [{ id: 'u1', title: 'Unit 1', items: [] }],
  };
}

const known = (it: CourseItem) => (it.kind === 'lesson' ? LESSONS.some((l) => l.id === it.id) : EXERCISES.some((e) => e.id === it.id));

export function serializeCourses(cs: Course[]): string {
  return JSON.stringify({ format: COURSES_FORMAT, formatVersion: 1, courses: cs });
}

export function parseCourses(text: string): Course[] {
  const raw = JSON.parse(text);
  if (!raw || raw.format !== COURSES_FORMAT || !Array.isArray(raw.courses)) throw new Error('This file is not a Scarcies Studio courses file.');
  return (raw.courses as Course[])
    .filter((c) => c && typeof c.title === 'string' && Array.isArray(c.units))
    .map((c) => ({
      id: String(c.id || newCourse('', '').id),
      title: c.title.slice(0, 120),
      level: (['Beginner', 'Intermediate', 'Advanced'] as const).includes(c.level) ? c.level : 'Beginner',
      summary: String(c.summary ?? '').slice(0, 1000),
      hours: Math.max(1, Math.min(500, Number(c.hours) || 6)),
      // 0 is a pass mark a teacher may choose: only a missing or broken one becomes 75
      passMark: c.passMark !== null && c.passMark !== undefined && (c.passMark as unknown) !== '' && Number.isFinite(Number(c.passMark)) ? Math.max(0, Math.min(100, Number(c.passMark))) : 75,
      by: String(c.by ?? 'Teacher').slice(0, 80),
      custom: true,
      units: c.units
        .filter((u) => u && Array.isArray(u.items))
        .map((u, i) => ({
          id: String(u.id || `u${i + 1}`),
          title: String(u.title ?? `Unit ${i + 1}`).slice(0, 120),
          items: u.items.filter((it) => it && (it.kind === 'lesson' || it.kind === 'exercise') && known(it)),
        })),
    }));
}
