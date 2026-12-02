// What every garment block provides. A garment is drafted from the client's
// body measurements plus its own design parameters (all mm); the rest of the
// app (layers, canvas tools, 3D, print) works on the Pattern it returns.

import { Measurements } from './measurements';
import { Pattern } from './pattern';
import { Vec2 } from './geometry';

export type GarmentType = 'kaftan' | 'iro-buba' | 'shirt';

/** Design parameters of a block, by key (mm, or a count where noted). */
export type GarmentParams = Record<string, number>;

export interface ParamInfo {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  group: 'design' | 'ease' | 'allowance';
  note?: string;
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
  /** "Kaftan", "Iro and buba", "Long-sleeve shirt" */
  name: string;
  draftVersion: number;
  defaults: GarmentParams;
  params: ParamInfo[];
  /** short words for a change, e.g. "Length" in "Length +5.0 cm" */
  shortLabels: Record<string, string>;
  draft(m: Measurements, p: GarmentParams): Pattern;
  handles(pattern: Pattern, p: GarmentParams): Handle[];
  warpZone(pieceId: string, at: Vec2, pattern: Pattern, p: GarmentParams): WarpZone | null;
}

/** Body lengths below the high point of shoulder, matching the avatar (sim/body.ts). */
export function bodyDepths(m: Measurements) {
  // the avatar puts HPS at 0.818 H, waist at 0.62 H and hip at 0.52 H
  return { waist: (0.818 - 0.62) * m.height, hip: (0.818 - 0.52) * m.height };
}
