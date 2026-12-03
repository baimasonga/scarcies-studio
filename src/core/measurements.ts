// Client body measurements. Stored in millimetres; shown in cm or inches.
// Body dimensions are kept separate from design ease and seam allowance.

export type Unit = 'cm' | 'in';

export interface Measurements {
  height: number;
  chest: number;
  waist: number;
  hip: number;
  neck: number;
  shoulderWidth: number;
  armLength: number;
  /** round the head, for caps and head ties */
  head: number;
}

export type MeasurementKey = keyof Measurements;

export interface MeasurementInfo {
  key: MeasurementKey;
  label: string;
  how: string;
  min: number;
  max: number;
  /** what the 3D avatar does with it */
  avatarUse: string;
}

export const MEASUREMENT_INFO: MeasurementInfo[] = [
  { key: 'height', label: 'Height', how: 'Stand barefoot against a wall, feet together. Measure from the floor to the top of the head.', min: 1400, max: 2100, avatarUse: 'Scales all body heights (neck, shoulder, chest, waist, hip, knee).' },
  { key: 'chest', label: 'Chest / bust', how: 'Tape around the fullest part of the chest or bust, under the arms, level all round. One finger under the tape, breathe normally.', min: 700, max: 1600, avatarUse: 'A tape round the mannequin\'s chest reads this girth (the simple avatar estimates depth as 25% of girth).' },
  { key: 'waist', label: 'Waist', how: 'Tape around the natural waist, the narrowest part above the navel. Do not pull in.', min: 550, max: 1500, avatarUse: 'Sets waist cross-section girth.' },
  { key: 'hip', label: 'Hip', how: 'Tape around the fullest part of the seat, feet together, level all round.', min: 750, max: 1700, avatarUse: 'Sets hip cross-section girth and thigh size.' },
  { key: 'neck', label: 'Neck', how: 'Tape around the base of the neck where a collar would sit.', min: 300, max: 550, avatarUse: 'Sets neck radius.' },
  { key: 'shoulderWidth', label: 'Shoulder width', how: 'Across the back, from the tip of one shoulder bone to the other, following the curve.', min: 320, max: 560, avatarUse: 'Sets shoulder width and where the arms join.' },
  { key: 'armLength', label: 'Arm length', how: 'From the shoulder tip, over a slightly bent elbow, to the wrist bone.', min: 450, max: 800, avatarUse: 'Sets arm length to the wrist.' },
  { key: 'head', label: 'Head', how: 'Tape round the head across the forehead, just above the ears, where a cap sits.', min: 460, max: 660, avatarUse: 'Sizes the mannequin\'s head (the simple avatar\'s head is a fixed proportion of height) and the fila cap.' },
];

export const DEFAULT_MEASUREMENTS: Measurements = {
  height: 1760,
  chest: 1000,
  waist: 880,
  hip: 1000,
  neck: 400,
  shoulderWidth: 460,
  armLength: 620,
  head: 570,
};

export const toDisplay = (mm: number, unit: Unit) => (unit === 'cm' ? mm / 10 : mm / 25.4);
export const fromDisplay = (val: number, unit: Unit) => (unit === 'cm' ? val * 10 : val * 25.4);
export const fmt = (mm: number, unit: Unit) =>
  unit === 'cm' ? `${(mm / 10).toFixed(1)} cm` : `${(mm / 25.4).toFixed(2)} in`;

export function validateMeasurements(m: Measurements): string[] {
  const problems: string[] = [];
  for (const info of MEASUREMENT_INFO) {
    const val = m[info.key];
    if (!Number.isFinite(val)) problems.push(`${info.label} is missing.`);
    else if (val < info.min || val > info.max)
      problems.push(`${info.label} ${fmt(val, 'cm')} is outside the supported range ${fmt(info.min, 'cm')} to ${fmt(info.max, 'cm')}.`);
  }
  return problems;
}
