// What every garment block provides. A garment is drafted from the client's
// body measurements plus its own design parameters (all mm); the rest of the
// app (layers, canvas tools, 3D, print) works on the Pattern it returns.

import { Measurements, bodyValue, isTaken } from './measurements';
import { Pattern } from './pattern';
import { Vec2 } from './geometry';

export type GarmentType = 'kaftan' | 'iro-buba' | 'shirt' | 'agbada' | 'sokoto' | 'parts';

/** Design parameters of a block, by key (mm, or a count where noted). */
export type GarmentParams = Record<string, number>;

export interface ParamInfo {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  /** 'style': which part is used (a choice, see `choices`), not a length */
  group: 'design' | 'ease' | 'allowance' | 'style';
  note?: string;
  /** for a 'style' parameter: the name of each value 0, 1, 2… */
  choices?: string[];
}

/** Reshape tool: a draggable point that changes one block parameter. */
export interface Handle {
  id: string;
  pieceId: string;
  /** piece coordinates, mm */
  at: Vec2;
  axis: 'x' | 'y';
  param: string;
  /** parameter change per mm of drag along the axis */
  factor: number;
  label: string;
}

/** Fit Warp: which parameter a stroke in one area lets out or takes in. */
export interface WarpZone {
  param: string;
  factor: number;
  name: string;
}

export interface GarmentDef {
  id: GarmentType;
  /** "Kaftan", "Iro and buba", "Long-sleeve shirt", "Agbada" */
  name: string;
  draftVersion: number;
  defaults: GarmentParams;
  params: ParamInfo[];
  /** short words for a change, e.g. "Length" in "Length +5.0 cm" */
  shortLabels: Record<string, string>;
  draft(m: Measurements, p: GarmentParams): Pattern;
  handles(pattern: Pattern, p: GarmentParams): Handle[];
  warpZone(pieceId: string, at: Vec2, pattern: Pattern, p: GarmentParams): WarpZone | null;
  /**
   * The values the draft uses for parameters where 0 means "automatic" (from
   * the measurements). A Reshape drag or alteration on such a parameter starts
   * from this value, not from 0.
   */
  autoValues?(m: Measurements, p: GarmentParams): GarmentParams;
  /** whether a parameter matters for this design (a skirt length only when there is a skirt); all are shown when absent */
  paramShown?(key: string, p: GarmentParams): boolean;
}

/**
 * The block with "automatic" (0) parameters filled in wherever an alteration
 * changes them, so "+5 cm" means 5 cm more than the automatic value.
 */
export function resolveAutoParams(def: GarmentDef, m: Measurements, block: GarmentParams, alterations: { visible: boolean; deltas: Record<string, number | undefined> }[] | undefined): GarmentParams {
  if (!def.autoValues) return block;
  const changed = new Set<string>();
  for (const a of alterations ?? []) if (a.visible) for (const [k, d] of Object.entries(a.deltas)) if (d) changed.add(k);
  const need = Object.keys(block).filter((k) => block[k] === 0 && changed.has(k));
  if (!need.length) return block;
  const auto = def.autoValues(m, { ...def.defaults, ...block });
  const out = { ...block };
  for (const k of need) if (Number.isFinite(auto[k]) && auto[k] > 0) out[k] = auto[k];
  return out;
}

/**
 * Body lengths below the high point of shoulder, matching the avatar
 * (sim/body.ts): the shoulder-to-waist and waist-to-hip measurements, or
 * their estimates (waist at 0.62 H and hip at 0.52 H, HPS at 0.818 H).
 */
export function bodyDepths(m: Measurements) {
  const waist = bodyValue(m, 'shoulderToWaist');
  // written as before when neither is taken, so older projects draft to the last digit
  const hip = isTaken(m, 'shoulderToWaist') || isTaken(m, 'waistToHip') ? waist + bodyValue(m, 'waistToHip') : (0.818 - 0.52) * m.height;
  return { waist, hip };
}

/**
 * A girth a loose body must pass round at the waist: the waist, or the
 * stomach (tummy at the navel) when it was taken and is bigger.
 */
export const roundAtWaist = (m: Measurements) => Math.max(m.waist, bodyValue(m, 'stomach'));
/** A girth the top of a straight garment must pass round: chest, or a bigger stomach. */
export const roundAtChest = (m: Measurements) => Math.max(m.chest, bodyValue(m, 'stomach'));
