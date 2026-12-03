// Fit checks: the pattern held against the rounds a tailor takes beyond the
// main ones (round sleeve, wrist, armhole, thigh). Each check runs only when
// that measurement was taken, so an estimate never raises a warning.

import { Measurements, MeasurementKey, isTaken, fmt, Unit } from './measurements';
import { Pattern, PatternPiece, sewingLoop } from './pattern';
import { bounds, polylineLength } from './geometry';

export interface FitNote {
  key: MeasurementKey;
  ok: boolean;
  text: string;
}

/** Least room to move, over the body round: a sleeve round the upper arm, a trouser leg round the thigh. */
export const MIN_EASE = { bicep: 30, thigh: 40, armhole: 20, hand: 50 } as const;

const base = (id: string) => id.split('#')[0];
const isLeft = (id: string) => id.endsWith('#L');
const width = (pc: PatternPiece) => {
  const b = bounds(sewingLoop(pc));
  return b.maxX - b.minX;
};

export function fitChecks(pattern: Pattern, m: Measurements, unit: Unit, garment = ''): FitNote[] {
  const out: FitNote[] = [];
  const f = (mm: number) => fmt(mm, unit);
  const on = garment ? ` (${garment})` : '';
  const pieces = pattern.pieces.filter((p) => !isLeft(p.id));

  const sleeve = pieces.find((p) => base(p.id) === 'sleeve');
  if (sleeve && isTaken(m, 'bicep')) {
    // a flat sleeve is widest at the underarm: that is its round there
    const w = width(sleeve);
    const need = m.bicep! + MIN_EASE.bicep;
    out.push(
      w >= need
        ? { key: 'bicep', ok: true, text: `Sleeve${on} ${f(w)} round at the underarm: room for the round sleeve.` }
        : { key: 'bicep', ok: false, text: `Sleeve${on} is ${f(w)} round at the underarm, tight on a ${f(m.bicep!)} upper arm (needs ${f(need)}). Add sleeve ease or a deeper armhole.` },
    );
  }
  const openEnd = sleeve?.edges.find((e) => e.id === 'cuff' && e.kind === 'hem');
  if (sleeve && openEnd && isTaken(m, 'wrist')) {
    const r = polylineLength(openEnd.points);
    const need = m.wrist! + MIN_EASE.hand;
    // only a sleeve that reaches the wrist; a short sleeve ends round the arm
    const long = bounds(sewingLoop(sleeve)).maxY > 0.75 * (m.armLength ?? 0);
    if (long)
      out.push(
        r >= need
          ? { key: 'wrist', ok: true, text: `Sleeve end${on} ${f(r)} round: the hand passes.` }
          : { key: 'wrist', ok: false, text: `Sleeve end${on} is ${f(r)} round; a hand with a ${f(m.wrist!)} wrist needs about ${f(need)}. Widen the cuff or add an opening.` },
      );
  }
  // a dropped shoulder puts the armhole seam down the arm, where the sleeve round is what counts
  if (isTaken(m, 'armhole') && !((pattern.dimensions.shoulderDrop ?? 0) > 10)) {
    const ah = (id: string) => {
      const e = pieces.find((p) => p.id === id)?.edges.find((x) => x.id === 'armholeR');
      return e ? polylineLength(e.points) : 0;
    };
    const round = ah('front') + ah('back');
    if (round > 0) {
      const need = m.armhole! + MIN_EASE.armhole;
      out.push(
        round >= need
          ? { key: 'armhole', ok: true, text: `Armhole${on} ${f(round)} round: room for a ${f(m.armhole!)} armhole.` }
          : { key: 'armhole', ok: false, text: `Armhole${on} is ${f(round)} round, tight on a ${f(m.armhole!)} armhole (needs ${f(need)}). Make the armhole deeper.` },
      );
    }
  }
  const legF = pieces.find((p) => base(p.id) === 'legFront');
  const legB = pieces.find((p) => base(p.id) === 'legBack');
  if (legF && legB && isTaken(m, 'thigh')) {
    // each half-leg is widest at the crotch line: front and back together go round the thigh
    const w = width(legF) + width(legB);
    const need = m.thigh! + MIN_EASE.thigh;
    out.push(
      w >= need
        ? { key: 'thigh', ok: true, text: `Trouser leg${on} ${f(w)} round at the crotch: room for the thigh.` }
        : { key: 'thigh', ok: false, text: `Trouser leg${on} is ${f(w)} round at the crotch, tight on a ${f(m.thigh!)} thigh (needs ${f(need)}). Add hip ease.` },
    );
  }
  return out;
}
