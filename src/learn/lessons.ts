// Guided lessons for students. Each lesson is a short series of steps; a
// step either explains something (the student reads it and moves on) or asks
// them to do something in the app, and checks their real work to tick itself
// off. The checks are pure functions of a LearnState, a summary of the
// project and the workspace, so every lesson is unit tested against the
// edits it asks for.

import type { GarmentType, GarmentParams } from '../core/garment';
import type { Measurements, Unit } from '../core/measurements';
import { MEASUREMENT_INFO } from '../core/measurements';
import type { ToolId } from '../core/tools';

export type StageName = 'measure' | 'design' | 'fit' | 'print';

/** Things a student did that leave no trace in the project (opened a panel, printed). */
export type LearnEvent =
  | 'seams:open'
  | 'library:open'
  | 'parts:open'
  | 'parts:snap'
  | 'parts:outfit'
  | 'mirror:view'
  | 'print:pattern'
  | 'print:techsheet'
  | 'glossary:open'
  | 'drawn:edit'
  | 'sketch:draw';

export interface LearnState {
  garment: GarmentType;
  unit: Unit;
  measurements: Measurements;
  /** block + visible alterations: what the pattern is drafted from */
  design: GarmentParams;
  alterations: number;
  hiddenAlterations: number;
  /** moved, added or deleted points on visible layers, as a fingerprint that changes with any point edit */
  shapeSig: string;
  darts: number;
  pieceFabrics: number;
  motifs: number;
  fittings: number;
  seams: number;
  seamProblems: number;
  stage: StageName;
  tool: ToolId;
  selection: string;
  /** events so far this session, with a count each */
  events: Partial<Record<LearnEvent, number>>;
}

/** What the app does for "Show me": go to a stage, pick a tool, select a layer or open a panel. */
export type LearnAction =
  | `stage:${StageName}`
  | `tool:${ToolId}`
  | 'select:client'
  | 'select:block'
  | 'select:fabric'
  | 'open:parts'
  | 'open:outfits'
  | 'open:library'
  | 'open:seams'
  | `focus:${keyof Measurements}`;

export interface LessonStep {
  title: string;
  /** the explanation; [[term-id]] or [[term-id|words]] links a glossary term */
  body: string;
  /** what the student should do, in one line; absent for a step that only explains */
  task?: string;
  show?: LearnAction;
  showLabel?: string;
  /** true when the task is done; `base` is the state when this step began */
  check?(s: LearnState, base: LearnState): boolean;
  /** a nudge when the check fails, from what the student has done so far */
  hint?(s: LearnState, base: LearnState): string | null;
}

export interface Lesson {
  id: string;
  title: string;
  level: 'Beginner' | 'Intermediate';
  minutes: number;
  summary: string;
  /** the lesson's steps use this garment's lines (a kaftan's chest ease); offer a practice project otherwise */
  needs?: GarmentType;
  steps: LessonStep[];
}

const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
const ev = (s: LearnState, base: LearnState, e: LearnEvent) => (s.events[e] ?? 0) > (base.events[e] ?? 0);
const cm = (mm: number) => `${(mm / 10).toFixed(1).replace(/\.0$/, '')} cm`;

export const LESSONS: Lesson[] = [
  {
    id: 'measure',
    title: 'Take your client\'s measurements',
    level: 'Beginner',
    minutes: 10,
    summary: 'Where to put the tape, and how the whole pattern follows the body.',
    steps: [
      {
        title: 'Measurements come first',
        body: 'Every pattern starts from the person who will wear it. You take [[measurement|body measurements]] with a tape, close to the body and level all round, never pulled tight. They are never changed to make a garment looser: that is the job of [[ease]], which is added later on the pattern.',
        task: 'Open the Measure stage.',
        show: 'stage:measure',
        check: (s) => s.stage === 'measure',
      },
      {
        title: 'Chest or bust',
        body: 'Stand behind your client. Take the tape round the fullest part of the chest or bust, under the arms, and keep it level across the back. Slip one finger under the tape and let them breathe normally.',
        task: 'Type a chest measurement (yours, or a classmate\'s).',
        show: 'focus:chest',
        showLabel: 'Go to Chest',
        check: (s, b) => s.measurements.chest !== b.measurements.chest,
      },
      {
        title: 'Waist and hip',
        body: 'The [[natural-waist|natural waist]] is the narrowest part, just above the navel; ask your client to bend to the side and the crease shows you where. The hip is the fullest part of the seat, with the feet together. Keep the tape level: check it in a mirror.',
        task: 'Enter the waist and the hip.',
        show: 'focus:waist',
        showLabel: 'Go to Waist',
        check: (s, b) => s.measurements.waist !== b.measurements.waist && s.measurements.hip !== b.measurements.hip,
        hint: (s, b) => (s.measurements.waist !== b.measurements.waist ? 'Waist done. Now the hip.' : s.measurements.hip !== b.measurements.hip ? 'Hip done. Now the waist.' : null),
      },
      {
        title: 'Lengths: height and arm',
        body: 'Height is taken barefoot against a wall. Arm length runs from the [[shoulder-point|shoulder point]] over a slightly bent elbow to the wrist bone: a straight arm gives a sleeve that is too short when the arm bends. Watch the avatar in the fitting mirror grow or shrink as you type.',
        task: 'Change the height or the arm length.',
        show: 'focus:height',
        showLabel: 'Go to Height',
        check: (s, b) => s.measurements.height !== b.measurements.height || s.measurements.armLength !== b.measurements.armLength,
      },
      {
        title: 'The rest of the measurement book',
        body: 'A tailor takes more than these. Open Body lengths, Rounds and Bust (women) under the main measurements: shoulder to waist, crotch depth, [[round-sleeve|round sleeve]], wrist, thigh, [[bust-point|bust point]] and the others in a [[measurement-book|measurement book]]. A box you leave empty is estimated from the height, chest or hip (the grey number). Type the real one and the pattern and the avatar use it, and the app checks the sleeves, armholes and trouser legs are big enough for this body.',
        task: 'Type one of the extra measurements, for example the round sleeve.',
        show: 'focus:bicep',
        showLabel: 'Go to Round sleeve',
        check: (s, b) => MEASUREMENT_INFO.some((i) => i.group !== 'main' && (s.measurements[i.key] ?? 0) !== (b.measurements[i.key] ?? 0)),
      },
      {
        title: 'Centimetres or inches',
        body: 'Use the unit your workroom uses. The app keeps every size in millimetres inside, so switching never changes the pattern, only how numbers are shown.',
        task: 'Switch the unit between cm and in.',
        show: 'stage:measure',
        check: (s, b) => s.unit !== b.unit,
      },
      {
        title: 'The pattern followed the body',
        body: 'Look at the cutting mat: every piece was redrafted from your numbers. Because your design changes are kept apart from the measurements, the same design can be cut for another client just by typing their measurements. Tailors call making a pattern another size [[grading]].',
      },
    ],
  },
  {
    id: 'ease',
    title: 'The block and ease',
    level: 'Beginner',
    minutes: 8,
    summary: 'Why a kaftan is bigger than the body, and by how much.',
    needs: 'kaftan',
    steps: [
      {
        title: 'What a block is',
        body: 'A [[block]] is a plain pattern drafted from the measurements, with no style yet. Tailors keep a block for each garment and trace it for every new design. Here the kaftan block is the bottom layer in the Layers panel; your changes go on layers above it.',
        task: 'Select the Kaftan block layer.',
        show: 'select:block',
        check: (s) => s.selection === 'block',
      },
      {
        title: 'A closer fit',
        body: '[[ease|Chest ease]] is the room added to the body\'s chest: finished chest = body chest + ease. About 8 to 12 cm is enough to breathe and move in a shirt. Watch the finished chest in the dimensions box as you change it.',
        task: 'Set the chest ease to 12 cm.',
        show: 'select:block',
        check: (s) => near(s.design.chestEase, 120, 5),
        hint: (s) => `Chest ease is ${cm(s.design.chestEase)} now.`,
      },
      {
        title: 'A flowing kaftan',
        body: 'Kaftans, boubous and agbadas are worn loose: the cloth should fall from the shoulders, not hug the chest. That takes much more ease. Look at the fitting mirror after each change: with little ease the cloth pulls at the chest; with a lot it hangs in folds.',
        task: 'Set the chest ease to 30 cm and compare the drape.',
        show: 'stage:fit',
        showLabel: 'Open the mirror',
        check: (s) => near(s.design.chestEase, 300, 5),
        hint: (s) => `Chest ease is ${cm(s.design.chestEase)} now. Select the Kaftan block layer to type it.`,
      },
      {
        title: 'Ease is a design choice',
        body: 'There is no single right amount of ease. A fitted iro and buba blouse may have 6 cm; a grand boubou 60 cm or more. Write down the ease you chose on the tech sheet, so the garment can be made again the same way. Body measurements stay the same whichever you choose.',
      },
    ],
  },
  {
    id: 'reshape',
    title: 'Change lengths with Reshape',
    level: 'Beginner',
    minutes: 8,
    summary: 'Lengthen a hem, shorten a sleeve, and compare with the block.',
    needs: 'kaftan',
    steps: [
      {
        title: 'The Reshape tool',
        body: 'Reshape works like a tailor\'s pattern master and pencil: round handles sit on the hem, side seam, neckline, sleeve end and cuff. Drag one and the pattern is redrawn with matching seams.',
        task: 'Pick the Reshape tool (V).',
        show: 'tool:reshape',
        check: (s) => s.tool === 'reshape',
      },
      {
        title: 'Lengthen the hem',
        body: 'Drag the round handle at the bottom middle of the front piece downwards. The garment length is measured from the [[hps|high point of shoulder]] to the [[hem]], and the back follows because the side seams sew together.',
        task: 'Drag the hem down by at least 3 cm.',
        show: 'tool:reshape',
        check: (s, b) => s.design.length - b.design.length >= 30,
        hint: (s, b) => (s.design.length !== b.design.length ? `The length changed by ${cm(s.design.length - b.design.length)}. Drag down for longer.` : null),
      },
      {
        title: 'Your change is a layer',
        body: 'The drag made an [[alteration]] layer in the Layers panel, such as "Length +5 cm". The block underneath is untouched. Hide the layer with its eye to compare the design with the block, like an adjustment layer in a photo editor.',
        task: 'Hide an alteration layer.',
        check: (s) => s.hiddenAlterations > 0,
      },
      {
        title: 'Show it again',
        body: 'The blue dotted outline on the mat is the block; the solid piece is the block plus every visible alteration. Hidden layers stay in the file, so you can try ideas without losing them.',
        task: 'Show the hidden layer again.',
        check: (s, b) => s.hiddenAlterations < b.hiddenAlterations,
      },
      {
        title: 'A three-quarter sleeve',
        body: 'Sleeve length is measured from the shoulder point to the end of the sleeve. A three-quarter sleeve stops between the elbow and the wrist. Drag the handle at the end of the sleeve piece upwards.',
        task: 'Make the sleeve between 40 and 50 cm long.',
        show: 'tool:reshape',
        check: (s) => s.design.sleeveLength >= 400 && s.design.sleeveLength <= 500,
        hint: (s) => `The sleeve is ${cm(s.design.sleeveLength)} now.`,
      },
    ],
  },
  {
    id: 'allowances',
    title: 'Seam and hem allowances',
    level: 'Beginner',
    minutes: 6,
    summary: 'The extra cloth outside the sewing line, and how much each edge needs.',
    needs: 'kaftan',
    steps: [
      {
        title: 'Two lines on every piece',
        body: 'Each piece has a dashed [[sewing-line|sewing line]], where the stitches go, and a solid [[cutting-line|cutting line]] outside it, where the scissors go. The strip between them is the [[seam-allowance|seam allowance]]. The finished garment is the size of its sewing lines.',
        task: 'Select the Kaftan block layer to see the allowances.',
        show: 'select:block',
        check: (s) => s.selection === 'block',
      },
      {
        title: 'Side and shoulder seams',
        body: '1.5 cm is the usual allowance for straight seams. Many tailors use 1 cm on lightweight cloth, and up to 2.5 cm on a side seam they may let out after a fitting.',
        task: 'Set the seam allowance to 1 cm.',
        show: 'select:block',
        check: (s) => s.design.seamAllowance === 10,
        hint: (s) => `Seam allowance is ${cm(s.design.seamAllowance)} now.`,
      },
      {
        title: 'The hem',
        body: 'The [[hem-allowance|hem allowance]] is turned up inside. A straight hem can take 3 to 5 cm, but this kaftan\'s hem flares, and a deep turn-up on a curve will not lie flat. Use a narrower one.',
        task: 'Set the hem allowance to 2 cm.',
        show: 'select:block',
        check: (s) => s.design.hemAllowance === 20,
        hint: (s) => `Hem allowance is ${cm(s.design.hemAllowance)} now.`,
      },
      {
        title: 'Curves get less',
        body: 'Necklines are finished with a [[facing]] or binding, and their allowance is trimmed and clipped so the curve turns smoothly. That is why the neckline allowance is only about 1 cm. Print your pattern later and you will see every allowance drawn on it.',
      },
    ],
  },
  {
    id: 'seams',
    title: 'Seams that sew together',
    level: 'Intermediate',
    minutes: 10,
    summary: 'Walk the seams, move a point, and keep matching seams the same length.',
    needs: 'kaftan',
    steps: [
      {
        title: 'The seam check',
        body: 'Two edges that are sewn together must be the same length on their sewing lines, or one side puckers. Checking this is called [[true-up|truing]]. The app checks every seam for you all the time.',
        task: 'Open the seam check in the status bar at the bottom.',
        show: 'open:seams',
        check: (s, b) => ev(s, b, 'seams:open'),
      },
      {
        title: 'Measure a seam',
        body: 'Tailors walk one seam against the other with a tape. The Tape measure tool does the same: click on a line and it shows its sewing length.',
        task: 'Pick the Tape measure (M) and click the side seam.',
        show: 'tool:tape',
        check: (s) => s.tool === 'tape',
      },
      {
        title: 'Move a point',
        body: 'Direct Select moves any point of any line. With "Seams together" on (the chain in the tool bar), the matching point on the back moves too, so the seams stay the same length.',
        task: 'Pick Direct Select (A) and drag a point on the side seam.',
        show: 'tool:point',
        check: (s, b) => s.shapeSig !== b.shapeSig,
      },
      {
        title: 'Still matching',
        body: 'Look at the seam check again. If a seam is shown in red, select one of its lines and press True up, and the app adds the difference back to the shorter edge. On paper you would mark [[notch|notches]] where the two edges must meet.',
        task: 'Make sure there are no seam problems.',
        show: 'open:seams',
        check: (s) => s.seamProblems === 0,
        hint: (s) => `${s.seamProblems} seam problem${s.seamProblems === 1 ? '' : 's'} left.`,
      },
    ],
  },
  {
    id: 'darts',
    title: 'Shape with a dart',
    level: 'Intermediate',
    minutes: 10,
    summary: 'Turn flat cloth into a shape round the body.',
    steps: [
      {
        title: 'What a dart does',
        body: 'A [[dart]] is a wedge of cloth folded and sewn to a point. It takes up cloth at the seam and lets the piece curve round the body: over the bust, into the waist. Bust darts aim at the [[bust-point|bust point]] and stop 2 to 3 cm short of it.',
        task: 'Pick the Dart tool (D).',
        show: 'tool:dart',
        check: (s) => s.tool === 'dart',
      },
      {
        title: 'Add a dart',
        body: 'Click a side seam a little below the armhole. A dart appears square to the line. With Mirror on, the other side gets one too.',
        task: 'Click a line to add a dart.',
        show: 'tool:dart',
        check: (s, b) => s.darts > b.darts,
      },
      {
        title: 'Width and length',
        body: 'Select the dart to see its width (the cloth it takes up) and its length. Drag the diamond at its point to make it longer or tilt it towards the bust point. 2 to 3 cm wide and 8 to 10 cm long is a usual bust dart.',
        task: 'Select the dart.',
        check: (s) => s.selection === 'dart',
      },
      {
        title: 'Sewn in 3D',
        body: 'Open the Fit stage: the fitting mirror sews the dart shut, and the cloth takes the shape. A dart takes up length from its seam, so the seam check reminds you to [[true-up|true]] the seam it sits in.',
        task: 'Open the Fit stage.',
        show: 'stage:fit',
        check: (s) => s.stage === 'fit',
      },
    ],
  },
  {
    id: 'fabric',
    title: 'Fabric, grain and prints',
    level: 'Beginner',
    minutes: 8,
    summary: 'Lay the pattern on cloth the right way, and use a contrast fabric.',
    steps: [
      {
        title: 'The fabric layer',
        body: 'Every piece is cut from the main fabric unless you choose another. The fabric layer holds the print and its [[repeat]], so the print on the mat is the real size.',
        task: 'Select the Fabric layer.',
        show: 'select:fabric',
        check: (s) => s.selection === 'fabric',
      },
      {
        title: 'Grain',
        body: 'Woven cloth has [[warp-weft|warp and weft]] threads. The [[grainline]] arrow on each piece must lie parallel to the [[selvedge]], so the garment hangs straight. Cut on the [[bias]] (the diagonal) it would stretch and drape softly, which is useful for bindings but not for a kaftan body.',
      },
      {
        title: 'A contrast piece',
        body: 'Fabric Fill lays another fabric on one piece, the way you would cut contrast sleeves or a yoke from a second cloth.',
        task: 'Pick Fabric Fill (F) and click a piece.',
        show: 'tool:fill',
        check: (s, b) => s.pieceFabrics > b.pieceFabrics,
      },
      {
        title: 'The library',
        body: 'The Library has African fabrics with their fibre, weight, width, uses and care, and how they [[drape]]. Look at a few: a stiff brocade and a soft chiffon need different styles.',
        task: 'Open the Library.',
        show: 'open:library',
        check: (s, b) => ev(s, b, 'library:open'),
      },
    ],
  },
  {
    id: 'fit',
    title: 'Fit it on the avatar',
    level: 'Intermediate',
    minutes: 10,
    summary: 'Read the drape, pin in or let out, and save the fitting.',
    steps: [
      {
        title: 'The fitting mirror',
        body: 'The avatar is built from the measurements, and the pieces are sewn together and settled on it as cloth. This is a quick [[fitting]] before you cut: look for cloth pulling (too tight) or pooling (too much).',
        task: 'Open the Fit stage.',
        show: 'stage:fit',
        check: (s) => s.stage === 'fit',
      },
      {
        title: 'Look all round',
        body: 'A client sees the front; a tailor checks the side and the back too. Is the hem level? Does the side seam hang straight down?',
        task: 'Turn the mirror to the side or the back view.',
        check: (s, b) => ev(s, b, 'mirror:view'),
      },
      {
        title: 'Pin in or let out',
        body: 'Fit Warp works like pinning at a fitting: drag sideways inside a piece to let out (outwards) or take in (inwards). On the upper body it changes the chest ease; lower down, the hem flare.',
        task: 'Pick Fit Warp (W) and drag inside a piece.',
        show: 'tool:warp',
        check: (s, b) => s.alterations > b.alterations || s.design.chestEase !== b.design.chestEase || (s.design.hemFlare ?? 0) !== (b.design.hemFlare ?? 0),
      },
      {
        title: 'Save the fitting',
        body: 'Save each fitting with a name, such as "First fitting, 3 Dec". It keeps the measurements and every alteration, so you can go back to it, the way a tailor keeps notes on the client\'s card.',
        task: 'Save a fitting in the History panel.',
        check: (s, b) => s.fittings > b.fittings,
      },
    ],
  },
  {
    id: 'print',
    title: 'Cut and print the pattern',
    level: 'Beginner',
    minutes: 8,
    summary: 'Print at full size, check the scale, and read the tech sheet.',
    steps: [
      {
        title: 'The print desk',
        body: 'Cut & print prepares the pattern at full size: tiled on A4 sheets that you tape together, or one sheet for a plotter. Every [[pattern-piece|piece]] is labelled with its name, how many to cut and its [[grainline]].',
        task: 'Open Cut & print.',
        show: 'stage:print',
        check: (s) => s.stage === 'print',
      },
      {
        title: 'Check the scale',
        body: 'The first page has a 100 mm square. Print at 100% or "Actual size", never "Fit to page", and measure the square with a ruler before you cut anything. If it is not 100 mm, the whole pattern is wrong by the same amount.',
      },
      {
        title: 'Print the pattern',
        body: 'Tape the sheets together by matching the registration marks in the overlaps. Cut along the solid [[cutting-line|cutting line]]. Pieces marked [[fold|on fold]] go on folded cloth.',
        task: 'Save the tiled A4 PDF (or the plotter PDF or SVG).',
        show: 'stage:print',
        check: (s, b) => ev(s, b, 'print:pattern'),
      },
      {
        title: 'The tech sheet',
        body: 'The technical sheet is what you hand to the workroom: a flat drawing, the measurements, the ease, the allowances, the fabric, trims and embroidery. A teacher marking your work will want it too.',
        task: 'Save the tech sheet.',
        show: 'stage:print',
        check: (s, b) => ev(s, b, 'print:techsheet'),
      },
    ],
  },
  {
    id: 'parts',
    title: 'Design from garment parts',
    level: 'Beginner',
    minutes: 8,
    summary: 'Build a West African garment from a neckline, sleeves, a skirt and more.',
    steps: [
      {
        title: 'The parts library',
        body: 'Most garments are put together from a few parts: a body, a [[neckline]], sleeves, maybe a [[collar]], a skirt or a [[yoke]]. The parts library has West African versions of each, drafted from the measurements with matching seams.',
        task: 'Open Parts.',
        show: 'open:parts',
        check: (s, b) => ev(s, b, 'parts:open'),
      },
      {
        title: 'Snap on a part',
        body: 'Pick a neckline or a sleeve. Every card shows the part drawn on your garment before you choose it.',
        task: 'Add any part.',
        show: 'open:parts',
        check: (s, b) => ev(s, b, 'parts:snap') || ev(s, b, 'parts:outfit'),
      },
      {
        title: 'A whole outfit',
        body: 'Outfits put together a senator, a dashiki, a grand boubou, a kaba and slit and more in one click. Study how each is built from parts, then change one part at a time to make it your own.',
        task: 'Try an outfit.',
        show: 'open:outfits',
        check: (s, b) => ev(s, b, 'parts:outfit'),
      },
    ],
  },
];

export const lessonById = (id: string) => LESSONS.find((l) => l.id === id);

// ---------- body text with glossary links ----------

export type BodyChunk = { text: string } | { term: string; text: string };

/** Splits "a [[block]] and [[ease|chest ease]]" into text and glossary links. */
export function parseBody(body: string): BodyChunk[] {
  const out: BodyChunk[] = [];
  const re = /\[\[([a-z0-9-]+)(?:\|([^\]]+))?\]\]/g;
  let at = 0;
  for (let m = re.exec(body); m; m = re.exec(body)) {
    if (m.index > at) out.push({ text: body.slice(at, m.index) });
    out.push({ term: m[1], text: m[2] ?? m[1].replace(/-/g, ' ') });
    at = m.index + m[0].length;
  }
  if (at < body.length) out.push({ text: body.slice(at) });
  return out;
}

// ---------- progress ----------

export interface LearnProgress {
  /** steps finished, per lesson */
  done: Record<string, number[]>;
  mode: 'beginner' | 'pro';
  /** the student has seen the Learn panel (the strip stops pointing at it) */
  seen?: boolean;
  /** the student's name and class, filled in once for worksheets and assignments */
  student?: { name: string; group: string };
  /** each practice exercise's best mark (0 to 100), when it was made, and how many checks so far */
  scores?: Record<string, { best: number; at: string; tries?: number }>;
}

export const EMPTY_PROGRESS: LearnProgress = { done: {}, mode: 'pro' };

/** The step a student is on: the first one not done (or the number of steps when all are). */
export function currentStep(lesson: Lesson, p: LearnProgress): number {
  const done = new Set(p.done[lesson.id] ?? []);
  const i = lesson.steps.findIndex((_, k) => !done.has(k));
  return i < 0 ? lesson.steps.length : i;
}

export function markStep(p: LearnProgress, lessonId: string, step: number): LearnProgress {
  const cur = new Set(p.done[lessonId] ?? []);
  cur.add(step);
  return { ...p, done: { ...p.done, [lessonId]: [...cur].sort((a, b) => a - b) } };
}

export function resetLesson(p: LearnProgress, lessonId: string): LearnProgress {
  const done = { ...p.done };
  delete done[lessonId];
  return { ...p, done };
}

export function lessonDone(lesson: Lesson, p: LearnProgress): boolean {
  return currentStep(lesson, p) >= lesson.steps.length;
}

export function parseProgress(text: string | null): LearnProgress {
  if (!text) return { ...EMPTY_PROGRESS };
  try {
    const raw = JSON.parse(text);
    const done: Record<string, number[]> = {};
    if (raw && typeof raw.done === 'object')
      for (const [k, v] of Object.entries(raw.done)) if (Array.isArray(v)) done[k] = v.filter((x) => Number.isInteger(x) && x >= 0);
    const st = raw?.student;
    const student = st && typeof st.name === 'string' ? { name: String(st.name).slice(0, 80), group: typeof st.group === 'string' ? st.group.slice(0, 80) : '' } : undefined;
    const scores: NonNullable<LearnProgress['scores']> = {};
    if (raw?.scores && typeof raw.scores === 'object')
      for (const [k, v] of Object.entries(raw.scores as Record<string, { best?: unknown; at?: unknown; tries?: unknown }>))
        if (v && typeof v.best === 'number') scores[k] = { best: Math.max(0, Math.min(100, Math.round(v.best))), at: typeof v.at === 'string' ? v.at : '', ...(typeof v.tries === 'number' ? { tries: v.tries } : {}) };
    return { done, mode: raw?.mode === 'beginner' ? 'beginner' : 'pro', seen: !!raw?.seen, ...(student ? { student } : {}), ...(Object.keys(scores).length ? { scores } : {}) };
  } catch {
    return { ...EMPTY_PROGRESS };
  }
}
