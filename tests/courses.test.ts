import { describe, it, expect } from 'vitest';
import {
  COURSES,
  addToRegister,
  awardFor,
  certificateCode,
  checkCertificate,
  courseStatus,
  itemTitle,
  makeCertificate,
  newCourse,
  parseCourses,
  parseRecord,
  recordScore,
  serializeCourses,
  serializeRecord,
} from '../src/learn/courses';
import { EMPTY_PROGRESS, LESSONS, LearnProgress, parseProgress } from '../src/learn/lessons';
import { EXERCISES } from '../src/learn/assignments';
import { registerSheets } from '../src/export/certificate';

const allLessons = (p: LearnProgress, ids: string[]): LearnProgress => ({
  ...p,
  done: { ...p.done, ...Object.fromEntries(ids.map((id) => [id, LESSONS.find((l) => l.id === id)!.steps.map((_, i) => i)])) },
});
const F = COURSES.find((c) => c.id === 'c-foundations')!;
const lessonsOf = (c = F) => c.units.flatMap((u) => u.items.filter((i) => i.kind === 'lesson').map((i) => i.id));
const exercisesOf = (c = F) => c.units.flatMap((u) => u.items.filter((i) => i.kind === 'exercise').map((i) => i.id));

describe('courses', () => {
  it('only use lessons and exercises that exist', () => {
    for (const c of COURSES)
      for (const u of c.units) for (const it of u.items) expect(it.kind === 'lesson' ? LESSONS.some((l) => l.id === it.id) : EXERCISES.some((e) => e.id === it.id), `${c.id} ${it.id}`).toBe(true);
    expect(itemTitle({ kind: 'lesson', id: 'measure' })).toMatch(/measurements/);
  });

  it('a new student has nothing done', () => {
    const s = courseStatus(F, { ...EMPTY_PROGRESS, done: {} });
    expect(s.done).toBe(0);
    expect(s.passed).toBe(false);
    expect(s.total).toBe(lessonsOf().length + exercisesOf().length);
  });

  it('keeps the best mark of each exercise', () => {
    let p: LearnProgress = { ...EMPTY_PROGRESS, done: {} };
    p = recordScore(p, 'ex-ease', 50, '2026-12-01');
    p = recordScore(p, 'ex-ease', 100, '2026-12-02');
    p = recordScore(p, 'ex-ease', 25, '2026-12-03');
    expect(p.scores!['ex-ease']).toEqual({ best: 100, at: '2026-12-02', tries: 3 });
    // and the scores survive a save to this computer
    expect(parseProgress(JSON.stringify(p)).scores!['ex-ease'].best).toBe(100);
  });

  it('passes with every lesson done and every exercise at the pass mark, with an award by the average', () => {
    let p = allLessons({ ...EMPTY_PROGRESS, done: {} }, lessonsOf());
    const ex = exercisesOf();
    ex.forEach((id, i) => (p = recordScore(p, id, i === 0 ? 70 : 100, `2026-12-0${i + 1}`)));
    let s = courseStatus(F, p);
    expect(s.passed).toBe(false); // one exercise under 75
    p = recordScore(p, ex[0], 80, '2026-12-09');
    s = courseStatus(F, p);
    expect(s.passed).toBe(true);
    expect(s.percent).toBe(100);
    expect(s.award).toBe('Distinction');
    expect(s.finishedAt).toBe('2026-12-09');
  });

  it('awards by the average mark', () => {
    expect(awardFor(70, 75)).toBeUndefined();
    expect(awardFor(76, 75)).toBe('Pass');
    expect(awardFor(84, 75)).toBe('Merit');
    expect(awardFor(95, 75)).toBe('Distinction');
    expect(awardFor(null, 75)).toBe('Distinction');
  });

  it('prints a certificate only when passed, with a check code that catches a changed name or award', () => {
    let p = allLessons({ ...EMPTY_PROGRESS, done: {} }, lessonsOf());
    for (const id of exercisesOf()) p = recordScore(p, id, 85, '2026-12-05');
    const s = courseStatus(F, p);
    expect(makeCertificate(courseStatus(F, { ...EMPTY_PROGRESS, done: {} }), { name: 'Fatmata Kamara', group: 'Year 1' }, '2026-12-05')).toBeNull();
    expect(makeCertificate(s, { name: ' ', group: '' }, '2026-12-05')).toBeNull();
    const cert = makeCertificate(s, { name: 'Fatmata Kamara', group: 'Year 1' }, '2026-12-05', { school: 'Freetown Tailoring School' })!;
    expect(cert.award).toBe('Merit');
    expect(cert.code).toMatch(/^SC-[A-Z2-9]{5}-[A-Z2-9]{5}$/);
    expect(checkCertificate(cert.code, 'fatmata  kamara', F.id, 'Merit', '2026-12-05')).toBe(true);
    expect(checkCertificate(cert.code, 'Fatmata Kamara', F.id, 'Distinction', '2026-12-05')).toBe(false);
    expect(certificateCode('A', F.id, 'Pass', '2026-12-05')).not.toBe(certificateCode('B', F.id, 'Pass', '2026-12-05'));
  });

  it('a student record goes to the teacher, newest kept per student', () => {
    let p = recordScore({ ...EMPTY_PROGRESS, done: { measure: [0, 1] }, student: { name: 'Ibrahim Sesay', group: 'Year 1' } }, 'ex-ease', 60, '2026-12-01');
    const r1 = parseRecord(serializeRecord(p, '2026-12-01'));
    p = recordScore(p, 'ex-ease', 90, '2026-12-04');
    const r2 = parseRecord(serializeRecord(p, '2026-12-04'));
    let reg = addToRegister([], r1);
    reg = addToRegister(reg, r2);
    reg = addToRegister(reg, r1);
    expect(reg).toHaveLength(1);
    expect(reg[0].scores['ex-ease'].best).toBe(90);
    // two records saved the same day: the later one is kept whichever is added last
    const am = parseRecord(serializeRecord(recordScore(p, 'ex-ease', 25, '2026-12-05'), '2026-12-05T09:00:00.000Z'));
    const pm = parseRecord(serializeRecord(recordScore(p, 'ex-ease', 100, '2026-12-05'), '2026-12-05T16:00:00.000Z'));
    expect(addToRegister(addToRegister([], pm), am)[0].scores['ex-ease'].best).toBe(100);
    expect(() => parseRecord('{"format":"x"}')).toThrow();
  });

  it("keeps a teacher's own course, dropping items that do not exist", () => {
    const c = newCourse('Kaftan in a week', 'Mrs Bangura');
    c.units[0].items = [
      { kind: 'lesson', id: 'measure' },
      { kind: 'exercise', id: 'ex-short-kaftan' },
      { kind: 'lesson', id: 'nope' },
    ];
    const back = parseCourses(serializeCourses([c]));
    expect(back[0].title).toBe('Kaftan in a week');
    expect(back[0].custom).toBe(true);
    expect(back[0].units[0].items).toHaveLength(2);
    // a pass mark of 0 stays 0; a missing one becomes 75
    expect(parseCourses(serializeCourses([{ ...c, passMark: 0 }]))[0].passMark).toBe(0);
    expect(parseCourses(serializeCourses([{ ...c, passMark: undefined as unknown as number }]))[0].passMark).toBe(75);
  });

  it('prints the whole register, 40 students a page', () => {
    const st = courseStatus(COURSES[0], EMPTY_PROGRESS);
    const rows = Array.from({ length: 95 }, (_, i) => ({ name: `Student ${i + 1}`, group: 'Year 1', status: st }));
    const pages = registerSheets(rows, COURSES[0].title, '2026-12-05');
    expect(pages).toHaveLength(3);
    const names = pages.flatMap((pg) => pg.ops.filter((o) => o.t === 'text' && /^Student \d+$/.test(o.text)));
    expect(names).toHaveLength(95);
  });
});
