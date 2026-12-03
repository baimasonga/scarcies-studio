// Assignments and practice exercises. An assignment is a brief plus a list of
// checks, kept in the project file, so a teacher can hand out a project and
// mark the one that comes back. The built-in practice exercises are
// assignments too. Checks are data (not code), so they travel in the file,
// and grading is a pure function of a LearnState.

import type { GarmentParams, GarmentType } from '../core/garment';
import { garmentDef } from '../core/garments';
import { MEASUREMENT_INFO, Measurements, MeasurementKey, Unit, fmt } from '../core/measurements';
import type { LearnState } from './lessons';

export type Criterion =
  /** a block line (block + visible alterations), e.g. length 1200 ± 10 */
  | { kind: 'param'; key: string; target: number; tol: number }
  /** finished chest: body chest + chest ease */
  | { kind: 'finishedChest'; target: number; tol: number }
  /** a body measurement typed in, e.g. from a measuring exercise */
  | { kind: 'measurement'; key: MeasurementKey; target: number; tol: number }
  | { kind: 'unit'; unit: Unit }
  /** every seam that sews together is the same length */
  | { kind: 'seamsTrue' }
  | { kind: 'darts'; min: number }
  /** pieces cut from a second fabric */
  | { kind: 'contrast'; min: number }
  | { kind: 'fittings'; min: number }
  | { kind: 'garment'; garment: GarmentType };

export interface Assignment {
  id: string;
  title: string;
  brief: string;
  /** who set it: a teacher's name, or "Scarcies Studio" for the built-in exercises */
  setBy?: string;
  level?: 'Beginner' | 'Intermediate';
  criteria: Criterion[];
  /** filled in by the student */
  student?: { name: string; group: string };
  /** when the student handed it in */
  submittedAt?: string;
}

export interface CriterionResult {
  criterion: Criterion;
  /** what is asked, in words */
  label: string;
  ok: boolean;
  /** what the student has now */
  value: string;
  /** a teacher's comment: what is wrong and how to fix it, or a word of praise */
  feedback: string;
}

const mmTxt = (mm: number, unit: Unit) => fmt(mm, unit);
const diffTxt = (d: number, unit: Unit, more: string, less: string) => `${mmTxt(Math.abs(d), unit)} ${d > 0 ? more : less}`;

function paramName(garment: GarmentType, key: string): string {
  const info = garmentDef(garment).params.find((p) => p.key === key);
  return info ? info.label.replace(/\s*\(.*\)\s*$/, '').toLowerCase() : key;
}

export function describeCriterion(c: Criterion, garment: GarmentType, unit: Unit): string {
  switch (c.kind) {
    case 'param':
      return `${cap(paramName(garment, c.key))} ${mmTxt(c.target, unit)} (± ${mmTxt(c.tol, unit)})`;
    case 'finishedChest':
      return `Finished chest ${mmTxt(c.target, unit)} (± ${mmTxt(c.tol, unit)})`;
    case 'measurement':
      return `${MEASUREMENT_INFO.find((m) => m.key === c.key)?.label ?? c.key} measured as ${mmTxt(c.target, unit)}`;
    case 'unit':
      return `Measurements shown in ${c.unit === 'in' ? 'inches' : 'centimetres'}`;
    case 'seamsTrue':
      return 'Every seam trued: matching seams the same length';
    case 'darts':
      return `At least ${c.min} dart${c.min === 1 ? '' : 's'}`;
    case 'contrast':
      return `At least ${c.min} piece${c.min === 1 ? '' : 's'} cut from a contrast fabric`;
    case 'fittings':
      return `At least ${c.min} fitting${c.min === 1 ? '' : 's'} saved`;
    case 'garment':
      return `The garment is a ${garmentDef(c.garment).name.toLowerCase()}`;
  }
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function gradeCriterion(c: Criterion, s: LearnState): CriterionResult {
  const u = s.unit;
  const label = describeCriterion(c, s.garment, u);
  const res = (ok: boolean, value: string, feedback: string): CriterionResult => ({ criterion: c, label, ok, value, feedback });
  switch (c.kind) {
    case 'param': {
      const have = s.design[c.key];
      if (have === undefined) return res(false, 'not on this garment', `This garment has no ${paramName(s.garment, c.key)}. Check you are working on the right garment.`);
      const d = have - c.target;
      const name = paramName(s.garment, c.key);
      if (Math.abs(d) <= c.tol) return res(true, mmTxt(have, u), `Good: the ${name} is right.`);
      return res(false, mmTxt(have, u), `The ${name} is ${diffTxt(d, u, 'too much', 'too little')}. Change it on the block layer or with Reshape.`);
    }
    case 'finishedChest': {
      const ease = s.design.chestEase;
      if (ease === undefined) return res(false, 'no chest ease', 'This garment has no chest ease line. Check you are working on the right garment.');
      const have = s.measurements.chest + ease;
      const d = have - c.target;
      if (Math.abs(d) <= c.tol) return res(true, mmTxt(have, u), `Good: body chest ${mmTxt(s.measurements.chest, u)} + ease ${mmTxt(ease, u)}.`);
      return res(false, mmTxt(have, u), `Finished chest = body chest + chest ease. The ease you need is ${mmTxt(c.target - s.measurements.chest, u)}; you have ${mmTxt(ease, u)}. Do not change the body measurement to get there.`);
    }
    case 'measurement': {
      const have = s.measurements[c.key] ?? 0;
      const d = have - c.target;
      if (Math.abs(d) <= c.tol) return res(true, mmTxt(have, u), 'Good.');
      return res(false, mmTxt(have, u), `Not what the brief gives: ${diffTxt(d, u, 'too big', 'too small')}. Check the unit (cm or inches) you typed in.`);
    }
    case 'unit':
      return s.unit === c.unit ? res(true, u, 'Good.') : res(false, u, `Switch the unit to ${c.unit} on the Measure stage.`);
    case 'seamsTrue':
      return s.seamProblems === 0
        ? res(true, `${s.seams} seams match`, 'Good: every seam sews to its partner.')
        : res(false, `${s.seamProblems} seam problem${s.seamProblems === 1 ? '' : 's'}`, 'Open the seam check in the status bar, select a red seam\'s line and press True up, or move the points back.');
    case 'darts':
      return s.darts >= c.min ? res(true, `${s.darts}`, 'Good.') : res(false, `${s.darts}`, `Add ${c.min - s.darts} more with the Dart tool (D). With Mirror on, one click adds a pair.`);
    case 'contrast':
      return s.pieceFabrics >= c.min ? res(true, `${s.pieceFabrics}`, 'Good.') : res(false, `${s.pieceFabrics}`, 'Pick Fabric Fill (F), choose a fabric in the bar and click a piece.');
    case 'fittings':
      return s.fittings >= c.min ? res(true, `${s.fittings}`, 'Good.') : res(false, `${s.fittings}`, 'Save a fitting with a name in the History panel.');
    case 'garment':
      return s.garment === c.garment ? res(true, garmentDef(s.garment).name, 'Good.') : res(false, garmentDef(s.garment).name, `Start from a ${garmentDef(c.garment).name.toLowerCase()} (File > New).`);
  }
}

export interface Grade {
  results: CriterionResult[];
  passed: number;
  total: number;
  /** 0 to 100 */
  percent: number;
}

export function grade(a: Assignment, s: LearnState): Grade {
  const results = a.criteria.map((c) => gradeCriterion(c, s));
  const passed = results.filter((r) => r.ok).length;
  return { results, passed, total: results.length, percent: results.length ? Math.round((100 * passed) / results.length) : 0 };
}

// ---------- built-in practice exercises ----------

export interface Exercise extends Assignment {
  /** what to start from: a bundled template, a client, and design changes to make first */
  start: { template: string; client: { name: string; unit: Unit; measurements: Partial<Measurements> }; garment?: Partial<GarmentParams>; brokenSeam?: boolean };
  minutes: number;
}

const IN = 25.4;

export const EXERCISES: Exercise[] = [
  {
    id: 'ex-measure-inches',
    title: 'Take down a client\'s measurements',
    level: 'Beginner',
    minutes: 5,
    brief: 'Mrs Sesay\'s measurements were taken in inches: chest 38 in, waist 32 in, hip 42 in, neck 14 in. Enter them exactly, and leave the app showing inches so the workroom can read them.',
    setBy: 'Scarcies Studio',
    start: { template: 'kaftan-classic', client: { name: 'Mrs Sesay', unit: 'cm', measurements: {} } },
    criteria: [
      { kind: 'unit', unit: 'in' },
      { kind: 'measurement', key: 'chest', target: 38 * IN, tol: 3 },
      { kind: 'measurement', key: 'waist', target: 32 * IN, tol: 3 },
      { kind: 'measurement', key: 'hip', target: 42 * IN, tol: 3 },
      { kind: 'measurement', key: 'neck', target: 14 * IN, tol: 3 },
    ],
  },
  {
    id: 'ex-measurement-book',
    title: 'Copy a measurement book',
    level: 'Beginner',
    minutes: 10,
    brief: 'Mrs Conteh wants a fitted buba. Her page in the measurement book reads: bust 96, shoulder to waist 40, waist to hip 21, round sleeve 31, shoulder to bust point 26, nipple to nipple 19, under bust 82 (all cm). Enter every one. The extra ones are under Body lengths, Rounds and Bust (women) on the Measure stage.',
    setBy: 'Scarcies Studio',
    start: { template: 'iro-buba', client: { name: 'Mrs Conteh', unit: 'cm', measurements: {} } },
    criteria: [
      { kind: 'measurement', key: 'chest', target: 960, tol: 3 },
      { kind: 'measurement', key: 'shoulderToWaist', target: 400, tol: 3 },
      { kind: 'measurement', key: 'waistToHip', target: 210, tol: 3 },
      { kind: 'measurement', key: 'bicep', target: 310, tol: 3 },
      { kind: 'measurement', key: 'bustPoint', target: 260, tol: 3 },
      { kind: 'measurement', key: 'bustSpan', target: 190, tol: 3 },
      { kind: 'measurement', key: 'underBust', target: 820, tol: 3 },
    ],
  },
  {
    id: 'ex-ease',
    title: 'Work out the ease',
    level: 'Beginner',
    minutes: 5,
    brief: 'Mr Kamara has a 104 cm chest. He wants a kaftan with a finished chest of 128 cm and a length of 120 cm from the high point of shoulder. Work out the chest ease he needs and set the pattern. Do not change his body measurements.',
    setBy: 'Scarcies Studio',
    start: { template: 'kaftan-classic', client: { name: 'Mr Kamara', unit: 'cm', measurements: { chest: 1040 } } },
    criteria: [
      { kind: 'measurement', key: 'chest', target: 1040, tol: 1 },
      { kind: 'finishedChest', target: 1280, tol: 5 },
      { kind: 'param', key: 'length', target: 1200, tol: 5 },
    ],
  },
  {
    id: 'ex-voile',
    title: 'Allowances for a fine voile',
    level: 'Beginner',
    minutes: 5,
    brief: 'This kaftan will be made in a fine voile lace. Narrow allowances sew neater on sheer cloth: set 1 cm seams, a 2 cm hem and a 0.6 cm neckline allowance.',
    setBy: 'Scarcies Studio',
    start: { template: 'kaftan-classic', client: { name: 'Practice client', unit: 'cm', measurements: {} } },
    criteria: [
      { kind: 'param', key: 'seamAllowance', target: 10, tol: 0.5 },
      { kind: 'param', key: 'hemAllowance', target: 20, tol: 0.5 },
      { kind: 'param', key: 'neckAllowance', target: 6, tol: 0.5 },
    ],
  },
  {
    id: 'ex-short-kaftan',
    title: 'From long kaftan to short top',
    level: 'Beginner',
    minutes: 8,
    brief: 'Turn the ankle-length kaftan into a hip-length top for a hot day: 75 cm long, short sleeves of 25 cm, side slits of 10 cm and only 6 cm of flare at the hem on each side.',
    setBy: 'Scarcies Studio',
    start: { template: 'kaftan-classic', client: { name: 'Practice client', unit: 'cm', measurements: {} } },
    criteria: [
      { kind: 'param', key: 'length', target: 750, tol: 10 },
      { kind: 'param', key: 'sleeveLength', target: 250, tol: 10 },
      { kind: 'param', key: 'sideSlit', target: 100, tol: 10 },
      { kind: 'param', key: 'hemFlare', target: 60, tol: 5 },
    ],
  },
  {
    id: 'ex-true-seams',
    title: 'True the side seams',
    level: 'Intermediate',
    minutes: 8,
    brief: 'Someone moved a point on the front side seam on its own, and now the front and back side seams are not the same length, so they would pucker when sewn. Find the problem with the seam check and true the seams.',
    setBy: 'Scarcies Studio',
    start: { template: 'kaftan-classic', client: { name: 'Practice client', unit: 'cm', measurements: {} }, brokenSeam: true },
    criteria: [{ kind: 'seamsTrue' }],
  },
  {
    id: 'ex-bust-darts',
    title: 'Bust darts on a buba',
    level: 'Intermediate',
    minutes: 10,
    brief: 'Give the iro and buba blouse a closer fit over the bust: a dart in each side seam (one pair), pointing at the bust point. Keep every seam true, and save a fitting called "Darts" when you are happy with the drape.',
    setBy: 'Scarcies Studio',
    start: { template: 'iro-buba', client: { name: 'Practice client', unit: 'cm', measurements: { chest: 940, waist: 760, hip: 1000 } } },
    criteria: [
      { kind: 'garment', garment: 'iro-buba' },
      { kind: 'darts', min: 2 },
      { kind: 'seamsTrue' },
      { kind: 'fittings', min: 1 },
    ],
  },
  {
    id: 'ex-contrast',
    title: 'Contrast sleeves',
    level: 'Beginner',
    minutes: 5,
    brief: 'Cut the sleeves from a contrast fabric (any fabric from the library), keep the body in the main print, and save a fitting so the client can see it.',
    setBy: 'Scarcies Studio',
    start: { template: 'kaftan-classic', client: { name: 'Practice client', unit: 'cm', measurements: {} } },
    criteria: [
      { kind: 'contrast', min: 1 },
      { kind: 'fittings', min: 1 },
    ],
  },
];

/** The checks a teacher can set from the project as it is now: each line that differs from the block, and so on. */
export function suggestCriteria(s: LearnState, defaults: GarmentParams, opts: { tol: number }): Criterion[] {
  const out: Criterion[] = [{ kind: 'garment', garment: s.garment }];
  for (const [k, val] of Object.entries(s.design)) {
    if (k === 'chestEase') continue;
    if (defaults[k] !== undefined && Math.abs(defaults[k] - val) > 0.5) out.push({ kind: 'param', key: k, target: val, tol: /allowance/i.test(k) ? 0.5 : opts.tol });
  }
  if (s.design.chestEase !== undefined) out.push({ kind: 'finishedChest', target: s.measurements.chest + s.design.chestEase, tol: opts.tol });
  out.push({ kind: 'seamsTrue' });
  if (s.darts) out.push({ kind: 'darts', min: s.darts });
  if (s.pieceFabrics) out.push({ kind: 'contrast', min: s.pieceFabrics });
  return out;
}
