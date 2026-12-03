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
  // ---- the rest of a tailor's measurement book. Optional: missing or 0 means
  // "not taken", and the app uses an estimate from the measurements above
  // (the same proportions it always used, so older projects draft the same).
  /** high point of shoulder straight down to the natural waist */
  shoulderToWaist?: number;
  /** natural waist down to the fullest part of the hip */
  waistToHip?: number;
  /** high point of shoulder to the bust point (nipple) */
  bustPoint?: number;
  /** bust point to bust point */
  bustSpan?: number;
  /** round the ribcage just under the bust */
  underBust?: number;
  /** round the tummy at the navel ("stomach" in a tailor's book) */
  stomach?: number;
  /** round the fullest part of the upper arm ("round sleeve") */
  bicep?: number;
  /** round the wrist bone */
  wrist?: number;
  /** round the arm at the armpit, over the shoulder point */
  armhole?: number;
  /** round the fullest part of the thigh */
  thigh?: number;
  /** waist to the seat of a hard chair, sitting straight ("crotch depth" / rise) */
  rise?: number;
  /** waist down the side of the leg to the knee */
  waistToKnee?: number;
  /** waist down the side of the leg to the ankle bone ("trouser length") */
  trouserLength?: number;
}

export type MeasurementKey = keyof Measurements;

/** How the measurement list is grouped on the Measure stage. */
export type MeasurementGroup = 'main' | 'length' | 'round' | 'bust';

export const MEASUREMENT_GROUPS: { id: MeasurementGroup; label: string; note: string }[] = [
  { id: 'main', label: 'Main measurements', note: '' },
  { id: 'length', label: 'Body lengths', note: 'Taken down the body. Leave a box empty and the app estimates it from the height.' },
  { id: 'round', label: 'Rounds', note: 'Taken round the body, the tape level and not pulled tight. Empty boxes are estimated or not used.' },
  { id: 'bust', label: 'Bust (women)', note: 'For fitted bodices and darts. Leave empty for men.' },
];

export interface MeasurementInfo {
  key: MeasurementKey;
  label: string;
  /** the short name tailors write in a measurement book */
  book: string;
  group: MeasurementGroup;
  how: string;
  min: number;
  max: number;
  /** what the 3D avatar does with it */
  avatarUse: string;
  /** what the pattern does with it */
  patternUse: string;
  /** for an optional measurement: the value used when it is not taken; absent = not used until taken */
  estimate?: (m: Measurements) => number;
}

const ring = (r: number) => 2 * Math.PI * r;

export const MEASUREMENT_INFO: MeasurementInfo[] = [
  { key: 'height', label: 'Height', book: 'Height', group: 'main', how: 'Stand barefoot against a wall, feet together. Measure from the floor to the top of the head.', min: 1400, max: 2100, avatarUse: 'Scales all body heights (neck, shoulder, chest, waist, hip, knee).', patternUse: 'Estimates any body length you have not taken.' },
  { key: 'chest', label: 'Chest / bust', book: 'Chest', group: 'main', how: 'Tape around the fullest part of the chest or bust, under the arms, level all round. One finger under the tape, breathe normally.', min: 700, max: 1600, avatarUse: 'A tape round the mannequin\'s chest reads this girth (the simple avatar estimates depth as 25% of girth).', patternUse: 'Finished chest = chest + chest ease. Sets the armhole depth when it is automatic.' },
  { key: 'waist', label: 'Waist', book: 'Waist', group: 'main', how: 'Tape around the natural waist, the narrowest part above the navel. Do not pull in.', min: 550, max: 1500, avatarUse: 'Sets waist cross-section girth.', patternUse: 'Waist width of fitted bodices and skirts.' },
  { key: 'hip', label: 'Hip', book: 'Hip / seat', group: 'main', how: 'Tape around the fullest part of the seat, feet together, level all round.', min: 750, max: 1700, avatarUse: 'Sets hip cross-section girth and thigh size.', patternUse: 'Hip width of bodices, skirts and trousers.' },
  { key: 'neck', label: 'Neck', book: 'Neck', group: 'main', how: 'Tape around the base of the neck where a collar would sit.', min: 300, max: 550, avatarUse: 'Sets neck radius.', patternUse: 'Shirt neckline and collar when they are automatic.' },
  { key: 'shoulderWidth', label: 'Shoulder width', book: 'Shoulder', group: 'main', how: 'Across the back, from the tip of one shoulder bone to the other, following the curve.', min: 320, max: 560, avatarUse: 'Sets shoulder width and where the arms join.', patternUse: 'Where set-in sleeves join; the drop of a kaftan shoulder.' },
  { key: 'armLength', label: 'Arm length', book: 'Sleeve (long)', group: 'main', how: 'From the shoulder tip, over a slightly bent elbow, to the wrist bone.', min: 450, max: 800, avatarUse: 'Sets arm length to the wrist.', patternUse: 'Long sleeve length when it is automatic; the agbada width.' },
  { key: 'head', label: 'Head', book: 'Cap', group: 'main', how: 'Tape round the head across the forehead, just above the ears, where a cap sits.', min: 460, max: 660, avatarUse: 'Sizes the mannequin\'s head (the simple avatar\'s head is a fixed proportion of height) and the fila cap.', patternUse: 'Fila cap round.' },

  { key: 'shoulderToWaist', label: 'Shoulder to waist', book: 'Shoulder to waist', group: 'length', how: 'From the high point of the shoulder, where the neck meets the shoulder, straight down the back to a tape tied round the natural waist.', min: 250, max: 560, estimate: (m) => (0.818 - 0.62) * m.height, avatarUse: 'Sets how far below the shoulder the waist is.', patternUse: 'Where the waist line falls on blouses, shirts and fitted bodices.' },
  { key: 'waistToHip', label: 'Waist to hip', book: 'Hip depth', group: 'length', how: 'Down the side of the body from the waist tape to the fullest part of the hip.', min: 100, max: 320, estimate: (m) => (0.62 - 0.52) * m.height, avatarUse: 'Sets how far below the waist the hip is.', patternUse: 'Where the hip line falls on bodices, peplums and skirts.' },
  { key: 'rise', label: 'Crotch depth (rise)', book: 'Crotch / rise', group: 'length', how: 'Sit straight on a hard chair. Down the side of the body from the waist tape to the seat of the chair.', min: 180, max: 400, estimate: (m) => (0.62 - 0.47) * m.height, avatarUse: 'Sets where the legs join the body.', patternUse: 'Crotch depth of trousers (sokoto), before the crotch ease.' },
  { key: 'waistToKnee', label: 'Waist to knee', book: 'Knee length', group: 'length', how: 'Down the side of the leg from the waist tape to the middle of the knee.', min: 400, max: 750, estimate: (m) => (0.62 - 0.285) * m.height, avatarUse: 'Sets the knee height.', patternUse: 'Knee line of trousers and skirt lengths given "to the knee".' },
  { key: 'trouserLength', label: 'Trouser length', book: 'Trouser length', group: 'length', how: 'Down the side of the leg from the waist tape to the ankle bone.', min: 750, max: 1250, estimate: (m) => (0.62 - 0.06) * m.height, avatarUse: 'Sets the ankle height.', patternUse: 'Sokoto length when it is automatic.' },

  { key: 'stomach', label: 'Stomach', book: 'Stomach / tummy', group: 'round', how: 'Round the tummy at the navel, the tape level, standing relaxed. Most useful for men, where it can be more than the chest.', min: 550, max: 1700, avatarUse: 'Rounds out the tummy below the waist.', patternUse: 'Kaftans, shirts and blouses are widened to pass round it with the ease when it is more than the chest or waist.' },
  { key: 'bicep', label: 'Round sleeve', book: 'Round sleeve', group: 'round', how: 'Round the fullest part of the upper arm, arm relaxed by the side.', min: 180, max: 600, estimate: (m) => ring(0.052 * m.chest), avatarUse: 'Sets the upper-arm thickness.', patternUse: 'Checks every sleeve is wide enough to move in.' },
  { key: 'wrist', label: 'Wrist', book: 'Wrist / cuff', group: 'round', how: 'Round the wrist bone.', min: 120, max: 260, estimate: (m) => ring(0.027 * m.chest), avatarUse: 'Sets the wrist thickness.', patternUse: 'Checks an open sleeve end lets the hand through.' },
  { key: 'armhole', label: 'Armhole', book: 'Armhole', group: 'round', how: 'Round the arm at the armpit and over the shoulder point, not tight.', min: 300, max: 700, avatarUse: 'Not used by the avatar.', patternUse: 'Checks the armhole seams are long enough.' },
  { key: 'thigh', label: 'Thigh', book: 'Thigh', group: 'round', how: 'Round the fullest part of one thigh, just below the crotch, feet slightly apart.', min: 350, max: 950, estimate: (m) => ring(0.092 * m.hip), avatarUse: 'Sets the thigh thickness.', patternUse: 'Checks each trouser leg is wide enough at the crotch.' },

  { key: 'bustPoint', label: 'Shoulder to bust point', book: 'Bust point', group: 'bust', how: 'From the high point of the shoulder down over the bust to the bust point (the nipple).', min: 150, max: 400, avatarUse: 'Not used by the avatar.', patternUse: 'Darts you add on a front point at the bust.' },
  { key: 'bustSpan', label: 'Bust point to bust point', book: 'Nipple to nipple', group: 'bust', how: 'Straight across from one bust point to the other.', min: 120, max: 300, estimate: (m) => 0.19 * m.chest, avatarUse: 'Not used by the avatar.', patternUse: 'Darts you add on a front point at the bust.' },
  { key: 'underBust', label: 'Under bust', book: 'Under bust', group: 'bust', how: 'Round the ribcage just under the bust, the tape level all round.', min: 550, max: 1500, avatarUse: 'Shapes the body under the bust.', patternUse: 'Checked against the bust; used by the avatar for a fitted drape.' },
];

export const MEASUREMENT_BY_KEY = Object.fromEntries(MEASUREMENT_INFO.map((i) => [i.key, i])) as Record<MeasurementKey, MeasurementInfo>;

/** The measurements always taken; the rest are optional. */
export const MAIN_KEYS = MEASUREMENT_INFO.filter((i) => i.group === 'main').map((i) => i.key);

/** Whether a measurement was taken (main ones always are). */
export function isTaken(m: Measurements, key: MeasurementKey): boolean {
  const val = m[key];
  return typeof val === 'number' && Number.isFinite(val) && val > 0;
}

/**
 * The value the app works with: the taken measurement, else its estimate,
 * else 0 (not taken and not estimated: the feature that needs it is skipped).
 */
export function bodyValue(m: Measurements, key: MeasurementKey): number {
  if (isTaken(m, key)) return m[key] as number;
  return MEASUREMENT_BY_KEY[key].estimate?.(m) ?? 0;
}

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
    if (info.group !== 'main' && (val === undefined || val === 0)) continue;
    if (!Number.isFinite(val)) problems.push(`${info.label} is missing.`);
    else if ((val as number) < info.min || (val as number) > info.max)
      problems.push(`${info.label} ${fmt(val as number, 'cm')} is outside the supported range ${fmt(info.min, 'cm')} to ${fmt(info.max, 'cm')}.`);
  }
  // measurements that cannot all be right together: usually a typing slip
  const has = (k: MeasurementKey) => isTaken(m, k);
  if (has('underBust') && m.underBust! >= m.chest) problems.push('Under bust should be less than the bust. Check both.');
  if (has('bustSpan') && m.bustSpan! > m.chest / 3) problems.push('Bust point to bust point looks too wide for the bust. Check it.');
  if (has('bicep') && has('wrist') && m.wrist! >= m.bicep!) problems.push('Wrist should be less than the round sleeve. Check both.');
  if (has('thigh') && m.thigh! >= m.hip) problems.push('Thigh should be less than the hip. Check both.');
  if (has('waistToKnee') && bodyValue(m, 'waistToKnee') <= bodyValue(m, 'rise')) problems.push('Waist to knee should be more than the crotch depth. Check both.');
  if (bodyValue(m, 'trouserLength') <= bodyValue(m, 'waistToKnee') + 100 && (has('trouserLength') || has('waistToKnee'))) problems.push('Trouser length should be well past the knee. Check both.');
  if (bodyValue(m, 'shoulderToWaist') + bodyValue(m, 'waistToHip') + bodyValue(m, 'trouserLength') > m.height * 0.9 && (has('shoulderToWaist') || has('waistToHip') || has('trouserLength')))
    problems.push('Shoulder to waist, waist to hip and trouser length together are too long for the height. Check them.');
  return problems;
}
