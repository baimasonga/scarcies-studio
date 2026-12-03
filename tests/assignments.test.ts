import { describe, it, expect } from 'vitest';
import { Project, draftProject, serializeProject, parseProject, designParams } from '../src/core/project';
import { BUNDLED_ASSETS } from '../src/assets/catalog';
import { diagnose } from '../src/core/pattern';
import { addDart } from '../src/core/darts';
import { setEdgeLength, combineShapes, applyShapes } from '../src/core/shape';
import { visibleShapes } from '../src/core/layers';
import { garmentDef } from '../src/core/garments';
import { EXERCISES, grade, gradeCriterion, suggestCriteria, describeCriterion, Assignment } from '../src/learn/assignments';
import { exerciseProject } from '../src/learn/start';
import { learnState } from '../src/learn/state';
import type { LearnState } from '../src/learn/lessons';

function state(p: Project): LearnState {
  const d = diagnose(draftProject(p));
  return learnState(p, { stage: 'design', tool: 'reshape', selection: 'client', seams: d.seams.length, seamProblems: d.problems.length, events: {} });
}

const IN = 25.4;

/** A student's correct answer to each exercise, made with the same edits the app makes. */
const SOLVE: Record<string, (p: Project) => void> = {
  'ex-measure-inches': (p) => {
    p.client.unit = 'in';
    Object.assign(p.client.measurements, { chest: 38 * IN, waist: 32 * IN, hip: 42 * IN, neck: 14 * IN });
  },
  'ex-measurement-book': (p) => {
    Object.assign(p.client.measurements, { chest: 960, shoulderToWaist: 400, waistToHip: 210, bicep: 310, bustPoint: 260, bustSpan: 190, underBust: 820 });
  },
  'ex-ease': (p) => {
    p.garment.chestEase = 240;
    p.garment.length = 1200;
  },
  'ex-voile': (p) => Object.assign(p.garment, { seamAllowance: 10, hemAllowance: 20, neckAllowance: 6 }),
  'ex-short-kaftan': (p) => p.alterations.push({ id: 'a', name: 'Short', visible: true, tool: 'manual', deltas: { length: 750 - p.garment.length, sleeveLength: 250 - p.garment.sleeveLength, sideSlit: 100 - p.garment.sideSlit, hemFlare: 60 - p.garment.hemFlare } }),
  'ex-true-seams': (p) => {
    // move the back's matching point the same way, as "Seams together" would have done
    p.alterations.push({ id: 'true', name: 'Trued', visible: true, tool: 'freehand', deltas: {}, shape: { back: { nodes: { 'slitR@0': { dx: 0, dy: -30 } }, inserted: [], deleted: [] } } });
  },
  'ex-bust-darts': (p) => {
    const { shapes } = addDart({}, 'front', { edgeId: 'sideR', t: 0.15, width: 25, length: 90, angle: 0 }, 'sideL');
    p.alterations.push({ id: 'd', name: 'Darts', visible: true, tool: 'freehand', deltas: {}, shape: shapes });
    // true the back side seams to the darted front ones, as True up does
    const base = garmentDef('iro-buba').draft(p.client.measurements, designParams(p));
    const shaped = applyShapes(base, visibleShapes(p.alterations));
    const d = diagnose(shaped);
    const side = d.seams.find((s) => !s.ok)!;
    const shape = setEdgeLength(undefined, visibleShapes(p.alterations), base, 'back', 'sideR', Math.min(side.lengthA, side.lengthB), 'start', { mirror: true, link: false });
    p.alterations.push({ id: 'true', name: 'Trued', visible: true, tool: 'freehand', deltas: {}, shape });
    p.fittings.push({ id: 'f', name: 'Darts', at: '2026-12-03', measurements: structuredClone(p.client.measurements), garment: structuredClone(p.garment), alterations: [] });
  },
  'ex-contrast': (p) => {
    p.pieceFabrics.sleeve = { assetId: 'fabric:indigo-resist', repeatWidthMm: 220 };
    p.fittings.push({ id: 'f', name: 'Contrast', at: '2026-12-03', measurements: structuredClone(p.client.measurements), garment: structuredClone(p.garment), alterations: [] });
  },
};

describe('practice exercises', () => {
  for (const ex of EXERCISES)
    it(`"${ex.title}": not done at the start, fully marked once solved`, () => {
      const p = exerciseProject(ex, BUNDLED_ASSETS, { name: 'Ama', group: 'Year 1' });
      expect(p.assignment?.id).toBe(ex.id);
      expect(p.assignment?.student?.name).toBe('Ama');
      const g0 = grade(p.assignment!, state(p));
      expect(g0.passed, `${ex.id} is already solved at the start: ${JSON.stringify(g0.results.map((r) => [r.label, r.ok]))}`).toBeLessThan(g0.total);
      const solve = SOLVE[ex.id];
      expect(solve, `no solution for ${ex.id}`).toBeDefined();
      solve(p);
      const g1 = grade(p.assignment!, state(p));
      expect(g1.results.filter((r) => !r.ok).map((r) => `${r.label}: ${r.value}: ${r.feedback}`)).toEqual([]);
      expect(g1.percent).toBe(100);
    });

  it('the broken-seam exercise really starts with a seam problem', () => {
    const p = exerciseProject(EXERCISES.find((e) => e.id === 'ex-true-seams')!, BUNDLED_ASSETS);
    expect(state(p).seamProblems).toBeGreaterThan(0);
  });

  it('explains what is wrong in the student\'s units', () => {
    const p = exerciseProject(EXERCISES.find((e) => e.id === 'ex-ease')!, BUNDLED_ASSETS);
    p.garment.chestEase = 150;
    const r = gradeCriterion({ kind: 'finishedChest', target: 1280, tol: 5 }, state(p));
    expect(r.ok).toBe(false);
    expect(r.value).toBe('119.0 cm');
    expect(r.feedback).toContain('The ease you need is 24.0 cm; you have 15.0 cm');
    p.client.unit = 'in';
    const r2 = gradeCriterion({ kind: 'param', key: 'length', target: 1200, tol: 5 }, state(p));
    expect(r2.feedback).toMatch(/too much/);
    expect(r2.value).toMatch(/ in$/);
  });

  it('the assignment and the student\'s name travel in the project file', () => {
    const p = exerciseProject(EXERCISES[1], BUNDLED_ASSETS, { name: 'Kofi', group: 'Evening class' });
    p.assignment!.submittedAt = '2026-12-03T12:00:00Z';
    const back = parseProject(serializeProject(p)).project;
    expect(back.assignment).toEqual(p.assignment);
    expect(back.formatVersion).toBe(7);
  });
});

describe('teacher\'s assignment from a project', () => {
  it('suggests a check for each changed line, the finished chest, true seams and darts', () => {
    const p = exerciseProject(EXERCISES[2], BUNDLED_ASSETS);
    p.garment.length = 1100;
    const { shapes } = addDart({}, 'front', { edgeId: 'sideR', t: 0.3, width: 30, length: 90, angle: 0 }, 'sideL');
    p.alterations.push({ id: 'd', name: 'Dart', visible: true, tool: 'freehand', deltas: {}, shape: combineShapes([shapes]) });
    const s = state(p);
    const c = suggestCriteria(s, garmentDef('kaftan').defaults, { tol: 10 });
    expect(c).toContainEqual({ kind: 'param', key: 'length', target: 1100, tol: 10 });
    expect(c.some((x) => x.kind === 'finishedChest')).toBe(true);
    expect(c).toContainEqual({ kind: 'darts', min: 2 });
    expect(c).toContainEqual({ kind: 'seamsTrue' });
    const a: Assignment = { id: 'x', title: 'Copy this', brief: '', criteria: c };
    // the project it was made from meets the length, chest and dart checks (its dart is not trued yet)
    const g = grade(a, s);
    expect(g.results.filter((r) => !r.ok).map((r) => r.criterion.kind)).toEqual(['seamsTrue']);
    expect(describeCriterion({ kind: 'param', key: 'length', target: 1100, tol: 10 }, 'kaftan', 'cm')).toBe('Garment length 110.0 cm (± 1.0 cm)');
  });
});

describe('student worksheet', () => {
  it('one A4 page with the student, the brief, each check and its result, measurements, alterations and lessons', async () => {
    const { worksheet, wrapText } = await import('../src/export/worksheet');
    const { buildPdf } = await import('../src/export/pdf');
    const p = exerciseProject(EXERCISES.find((e) => e.id === 'ex-ease')!, BUNDLED_ASSETS, { name: 'Ama', group: 'Year 1' });
    p.alterations.push({ id: 'a', name: 'Length', visible: true, tool: 'reshape', deltas: { length: -100 } });
    const g = grade(p.assignment!, state(p));
    const [sheet, ...more] = worksheet({ project: p, pattern: draftProject(p), grade: g, lessonsDone: ['The block and ease'], student: { name: 'Ama', group: 'Year 1' }, date: '2026-12-03' });
    expect([sheet.widthMm, sheet.heightMm]).toEqual([210, 297]);
    expect(more).toHaveLength(0);
    const texts = sheet.ops.filter((o) => o.t === 'text').map((o) => (o as { text: string }).text);
    expect(texts).toContain('Ama');
    expect(texts).toContain('Year 1');
    expect(texts.find((t) => t.startsWith('CHECKS'))).toBe('CHECKS: 2 OF 3 MET (67%)');
    expect(texts.filter((t) => t === 'Met')).toHaveLength(2);
    expect(texts).toContain('Not yet');
    expect(texts.some((t) => t.startsWith('Length: '))).toBe(true);
    expect(texts).toContain('The block and ease');
    expect(texts.some((t) => t.startsWith('Finished chest'))).toBe(true);
    // everything stays on the page
    for (const o of sheet.ops) if (o.t === 'text') expect(o.y, o.text).toBeLessThanOrEqual(297);
    const pdf = buildPdf([sheet], { title: 'worksheet' });
    expect(new TextDecoder().decode(pdf.subarray(0, 5))).toBe('%PDF-');
    expect(wrapText('one two three four five six', 20, 3.2).length).toBeGreaterThan(1);
  });

  it('runs onto a second page rather than drawing over the teacher\'s box', async () => {
    const { worksheet } = await import('../src/export/worksheet');
    const { LESSONS } = await import('../src/learn/lessons');
    const p = exerciseProject(EXERCISES.find((e) => e.id === 'ex-short-kaftan')!, BUNDLED_ASSETS);
    p.assignment!.brief = 'Make it with care. '.repeat(60);
    for (let i = 0; i < 9; i++) p.alterations.push({ id: `a${i}`, name: `Change ${i}`, visible: true, tool: 'reshape', deltas: { length: -10 } });
    const pages = worksheet({ project: p, pattern: draftProject(p), grade: grade(p.assignment!, state(p)), lessonsDone: LESSONS.map((l) => l.title), student: { name: 'Ama', group: '' }, date: '2026-12-03' });
    expect(pages.length).toBeGreaterThan(1);
    for (const pg of pages) for (const o of pg.ops) if (o.t === 'text') expect(o.y, o.text).toBeLessThanOrEqual(297 - 12 + 0.01);
    const last = pages[pages.length - 1].ops.filter((o) => o.t === 'text') as { y: number; text: string }[];
    const box = last.find((o) => o.text === "Teacher's marking")!;
    expect(box).toBeDefined();
    // nothing else on the page sits inside the box
    const above = last.filter((o) => o.y < box.y - 6);
    const inside = last.filter((o) => o.y >= box.y - 6 && !["Teacher's marking", 'Mark', 'Signed', ''].includes(o.text) && !o.text.startsWith('Handed in'));
    expect(inside.map((o) => o.text)).toEqual([]);
    expect(above.length + inside.length).toBeGreaterThanOrEqual(0);
  });
});
