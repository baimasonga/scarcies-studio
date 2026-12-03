import { describe, it, expect } from 'vitest';
import { BUNDLED_TEMPLATES, newProjectFromTemplate, Project, draftProject } from '../src/core/project';
import { BUNDLED_ASSETS } from '../src/assets/catalog';
import { diagnose } from '../src/core/pattern';
import { addDart } from '../src/core/darts';
import { LESSONS, LearnState, parseBody, currentStep, markStep, resetLesson, lessonDone, parseProgress, EMPTY_PROGRESS } from '../src/learn/lessons';
import { learnState, Workspace } from '../src/learn/state';
import { GLOSSARY, findTerm, searchGlossary, termById } from '../src/learn/glossary';
import { KAFTAN_PARAM_INFO } from '../src/core/kaftan';
import { MEASUREMENT_INFO } from '../src/core/measurements';

const kaftan = () => newProjectFromTemplate(BUNDLED_TEMPLATES.find((t) => t.id === 'kaftan-classic')!, BUNDLED_ASSETS, 'Student');
const ws0: Workspace = { stage: 'design', tool: 'hand', selection: 'client', seams: 0, seamProblems: 0, events: {} };

function state(p: Project, ws: Partial<Workspace> = {}): LearnState {
  const d = diagnose(draftProject(p));
  return learnState(p, { ...ws0, seams: d.seams.length, seamProblems: d.problems.length, ...ws });
}

const alter = (p: Project, deltas: Record<string, number>, visible = true) => {
  p.alterations.push({ id: `a${p.alterations.length}`, name: 'Change', visible, tool: 'reshape', deltas });
  return p;
};

/**
 * What a student does for each step that has a check, as a change to the
 * project and the workspace. Every checked step of every lesson must be here.
 */
const DO: Record<string, (p: Project, ws: Workspace) => [Project, Partial<Workspace>]> = {
  'measure:0': (p) => [p, { stage: 'measure' }],
  'measure:1': (p) => ((p.client.measurements.chest = 940), [p, {}]),
  'measure:2': (p) => ((p.client.measurements.waist = 800), (p.client.measurements.hip = 1020), [p, {}]),
  'measure:3': (p) => ((p.client.measurements.height = 1700), [p, {}]),
  'measure:4': (p) => ((p.client.measurements.bicep = 320), [p, {}]),
  'measure:5': (p) => ((p.client.unit = 'in'), [p, {}]),
  'ease:0': (p) => [p, { selection: 'block' }],
  'ease:1': (p) => ((p.garment.chestEase = 120), [p, {}]),
  'ease:2': (p) => ((p.garment.chestEase = 300), [p, {}]),
  'reshape:0': (p) => [p, { tool: 'reshape' }],
  'reshape:1': (p) => [alter(p, { length: 50 }), {}],
  'reshape:2': (p) => ((p.alterations[0].visible = false), [p, {}]),
  'reshape:3': (p) => ((p.alterations[0].visible = true), [p, {}]),
  'reshape:4': (p) => [alter(p, { sleeveLength: 450 - p.garment.sleeveLength }), {}],
  'allowances:0': (p) => [p, { selection: 'block' }],
  'allowances:1': (p) => ((p.garment.seamAllowance = 10), [p, {}]),
  'allowances:2': (p) => ((p.garment.hemAllowance = 20), [p, {}]),
  'seams:0': (p, ws) => [p, { events: { ...ws.events, 'seams:open': 1 } }],
  'seams:1': (p) => [p, { tool: 'tape' }],
  'seams:2': (p) => {
    p.alterations.push({ id: 'free', name: 'Freehand', visible: true, tool: 'freehand', deltas: {}, shape: { front: { nodes: { 'sideR:0': { dx: 5, dy: 0 } }, inserted: [], deleted: [] } } });
    return [p, {}];
  },
  'seams:3': (p) => [p, {}],
  'darts:0': (p) => [p, { tool: 'dart' }],
  'darts:1': (p) => {
    const { shapes } = addDart({}, 'front', { edgeId: 'sideR', t: 0.3, width: 30, length: 90, angle: 0 }, 'sideL');
    p.alterations.push({ id: 'd', name: 'Dart', visible: true, tool: 'freehand', deltas: {}, shape: shapes });
    return [p, {}];
  },
  'darts:2': (p) => [p, { selection: 'dart' }],
  'darts:3': (p) => [p, { stage: 'fit' }],
  'fabric:0': (p) => [p, { selection: 'fabric' }],
  'fabric:2': (p) => ((p.pieceFabrics.sleeve = { assetId: 'fabric:indigo-resist', repeatWidthMm: 220 }), [p, {}]),
  'fabric:3': (p, ws) => [p, { events: { ...ws.events, 'library:open': 1 } }],
  'fit:0': (p) => [p, { stage: 'fit' }],
  'fit:1': (p, ws) => [p, { events: { ...ws.events, 'mirror:view': 1 } }],
  'fit:2': (p) => [alter(p, { chestEase: 40 }), {}],
  'fit:3': (p) => (p.fittings.push({ id: 'f', name: 'First fitting', at: '2026-12-03', measurements: structuredClone(p.client.measurements), garment: structuredClone(p.garment), alterations: [] }), [p, {}]),
  'print:0': (p) => [p, { stage: 'print' }],
  'print:2': (p, ws) => [p, { events: { ...ws.events, 'print:pattern': 1 } }],
  'print:3': (p, ws) => [p, { events: { ...ws.events, 'print:techsheet': 1 } }],
  'parts:0': (p, ws) => [p, { events: { ...ws.events, 'parts:open': 1 } }],
  'parts:1': (p, ws) => [p, { events: { ...ws.events, 'parts:snap': 1 } }],
  'parts:2': (p, ws) => [p, { events: { ...ws.events, 'parts:outfit': 1 } }],
};

describe('lessons', () => {
  it('every lesson has steps, unique ids, and glossary links that exist', () => {
    expect(new Set(LESSONS.map((l) => l.id)).size).toBe(LESSONS.length);
    for (const l of LESSONS) {
      expect(l.steps.length).toBeGreaterThan(2);
      for (const s of l.steps)
        for (const c of parseBody(s.body)) if ('term' in c) expect(termById(c.term), `${l.id}: [[${c.term}]]`).toBeDefined();
    }
  });

  // walk each lesson on a fresh kaftan, the way a student would: the check is
  // not yet passed when the step starts, and passes after the student's edit
  for (const lesson of LESSONS)
    it(`"${lesson.title}": each check passes only after the student does the step`, () => {
      let p = kaftan();
      let ws: Workspace = { ...ws0, events: {} };
      lesson.steps.forEach((step, i) => {
        if (!step.check) return;
        const key = `${lesson.id}:${i}`;
        const doIt = DO[key];
        expect(doIt, `no student action for ${key}`).toBeDefined();
        const base = state(p, ws);
        // a step that only asks for a state already true (no problems left) may pass at once
        if (key !== 'seams:3') expect(step.check(base, base), `${key} passes before the student does anything`).toBe(false);
        const [np, change] = doIt(structuredClone(p), ws);
        p = np;
        ws = { ...ws, ...change, events: change.events ?? ws.events };
        const after = state(p, ws);
        expect(step.check(after, base), `${key} does not pass after the student's edit`).toBe(true);
      });
    });

  it('hints describe where the student is', () => {
    const ease = LESSONS.find((l) => l.id === 'ease')!;
    const s = state(kaftan());
    expect(ease.steps[1].hint!(s, s)).toBe('Chest ease is 20 cm now.');
  });

  it('parses glossary links in lesson text', () => {
    expect(parseBody('a [[block]] and [[ease|chest ease]].')).toEqual([{ text: 'a ' }, { term: 'block', text: 'block' }, { text: ' and ' }, { term: 'ease', text: 'chest ease' }, { text: '.' }]);
    expect(parseBody('[[seam-allowance]]')).toEqual([{ term: 'seam-allowance', text: 'seam allowance' }]);
  });

  it('keeps progress per lesson, and survives bad saved data', () => {
    const l = LESSONS[0];
    let p = { ...EMPTY_PROGRESS };
    expect(currentStep(l, p)).toBe(0);
    p = markStep(p, l.id, 0);
    p = markStep(p, l.id, 1);
    expect(currentStep(l, p)).toBe(2);
    for (let i = 0; i < l.steps.length; i++) p = markStep(p, l.id, i);
    expect(lessonDone(l, p)).toBe(true);
    expect(currentStep(l, resetLesson(p, l.id))).toBe(0);
    const back = parseProgress(JSON.stringify({ ...p, mode: 'beginner' }));
    expect(back.done[l.id]).toEqual(p.done[l.id]);
    expect(back.mode).toBe('beginner');
    expect(parseProgress('{not json')).toEqual(EMPTY_PROGRESS);
    expect(parseProgress(JSON.stringify({ done: { x: ['a', 1, -1] }, mode: 'boss' }))).toEqual({ done: { x: [1] }, mode: 'pro', seen: false });
  });
});

describe('glossary', () => {
  it('has unique ids and related terms that exist', () => {
    expect(new Set(GLOSSARY.map((t) => t.id)).size).toBe(GLOSSARY.length);
    for (const t of GLOSSARY) for (const r of t.related ?? []) expect(termById(r), `${t.id} -> ${r}`).toBeDefined();
  });

  it('finds the tailoring term in a field label, as a whole word, longest name first', () => {
    const at = (s: string) => {
      const h = findTerm(s);
      return h && { id: h.id, word: s.slice(h.start, h.end) };
    };
    expect(at('Chest ease (added to body chest)')).toEqual({ id: 'ease', word: 'Chest ease' });
    expect(at('Seam allowance')).toEqual({ id: 'seam-allowance', word: 'Seam allowance' });
    expect(at('Hem allowance')).toEqual({ id: 'hem-allowance', word: 'Hem allowance' });
    expect(at('Hem flare (each side)')).toEqual({ id: 'flare', word: 'Hem flare' });
    expect(at('Garment length (HPS to hem)')).toEqual({ id: 'hps', word: 'HPS' });
    expect(at('Armhole depth')).toEqual({ id: 'armscye', word: 'Armhole depth' });
    expect(at('Release')).toBeNull(); // "ease" inside a word is not the term
    expect(at('Client name')).toBeNull();
  });

  it('links most kaftan block fields to a term', () => {
    const linked = KAFTAN_PARAM_INFO.filter((p) => findTerm(p.label));
    expect(linked.length).toBeGreaterThanOrEqual(10);
    // measurement help texts use words the glossary explains
    expect(MEASUREMENT_INFO.some((m) => findTerm(m.how)?.id === 'shoulder-point')).toBe(true);
  });

  it('searches by name first, then by meaning', () => {
    expect(searchGlossary('dart')[0].id).toBe('dart');
    expect(searchGlossary('sloper')[0].id).toBe('block');
    expect(searchGlossary('selvage')[0].id).toBe('selvedge');
    expect(searchGlossary('stretches').map((t) => t.id)).toContain('bias');
    expect(searchGlossary('')).toHaveLength(GLOSSARY.length);
  });
});
