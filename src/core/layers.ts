// Non-destructive editing, borrowed from photo editors.
//
// The kaftan block (project.garment) is the base layer. Alterations are
// adjustment layers on top of it: each one holds signed changes to block
// parameters (for example "length +50 mm"). The pattern is always drafted from
// block + every visible alteration, so a tailor can hide an alteration to
// compare, delete it, or merge it into the block, and the client's
// measurements are never touched by a design change.

import { KAFTAN_PARAM_INFO, KaftanParams } from './kaftan';
import { ShapeEdits, combineShapes, isEmptyShape, shapeSummary } from './shape';

export type AlterationTool = 'reshape' | 'warp' | 'pen' | 'manual' | 'freehand';

export interface Alteration {
  id: string;
  name: string;
  visible: boolean;
  /** which tool made it; only used for the icon and the default name */
  tool: AlterationTool;
  /** signed changes in mm, added to the block */
  deltas: Partial<Record<keyof KaftanParams, number>>;
  /** free-form point and curve edits (Direct Select and Pen tools) */
  shape?: ShapeEdits;
}

/** Free-form edits of every visible layer, combined in layer order. */
export function visibleShapes(alterations: Alteration[] | undefined): ShapeEdits {
  return combineShapes((alterations ?? []).filter((a) => a.visible).map((a) => a.shape));
}

export const hasShape = (a: Alteration) => !isEmptyShape(a.shape);

/** A named fitting: the state of the design at one fitting with the client. */
export interface Fitting {
  id: string;
  name: string;
  at: string;
  measurements: import('./measurements').Measurements;
  garment: KaftanParams;
  alterations: Alteration[];
}

/** Per-piece fabric chosen with the Fabric Fill tool; missing keys use the main fabric. */
export interface PieceFabric {
  assetId: string;
  repeatWidthMm: number;
}

const INFO = new Map(KAFTAN_PARAM_INFO.map((i) => [i.key, i]));

export function clampParam(key: keyof KaftanParams, value: number): number {
  const i = INFO.get(key);
  if (!i) return value;
  return Math.min(i.max, Math.max(i.min, value));
}

/** Block plus every visible alteration, clamped to each parameter's range. */
export function effectiveGarment(block: KaftanParams, alterations: Alteration[] | undefined): KaftanParams {
  const out = { ...block };
  for (const a of alterations ?? []) {
    if (!a.visible) continue;
    for (const [k, d] of Object.entries(a.deltas) as [keyof KaftanParams, number][]) {
      if (!Number.isFinite(d)) continue;
      out[k] = out[k] + d;
    }
  }
  for (const k of Object.keys(out) as (keyof KaftanParams)[]) out[k] = clampParam(k, out[k]);
  return out;
}

/** "Merge down": fold one alteration into the block and drop the layer. */
export function mergeIntoBlock(block: KaftanParams, a: Alteration): KaftanParams {
  const out = { ...block };
  for (const [k, d] of Object.entries(a.deltas) as [keyof KaftanParams, number][]) out[k] = clampParam(k, out[k] + d);
  return out;
}

export const PARAM_LABEL: Record<keyof KaftanParams, string> = Object.fromEntries(KAFTAN_PARAM_INFO.map((i) => [i.key, i.label])) as Record<keyof KaftanParams, string>;

/** Short words for a change, e.g. "Length +5.0 cm". */
export const SHORT_LABEL: Partial<Record<keyof KaftanParams, string>> = {
  length: 'Length',
  chestEase: 'Chest ease',
  hemFlare: 'Hem flare',
  sleeveLength: 'Sleeve length',
  cuffWidth: 'Cuff',
  neckWidth: 'Neck width',
  frontNeckDepth: 'Front neck',
  backNeckDepth: 'Back neck',
  sideSlit: 'Side slit',
  shoulderSlope: 'Shoulder slope',
  armholeDepth: 'Armhole',
};

export function describeDeltas(a: Alteration, fmtSigned: (mm: number) => string): string {
  const parts = (Object.entries(a.deltas) as [keyof KaftanParams, number][])
    .filter(([, d]) => Math.abs(d) >= 0.05)
    .map(([k, d]) => `${SHORT_LABEL[k] ?? PARAM_LABEL[k] ?? k} ${fmtSigned(d)}`);
  if (hasShape(a)) parts.push(shapeSummary(a.shape));
  return parts.length ? parts.join(', ') : 'no change';
}

let counter = 0;
export function newId(prefix: string) {
  counter = (counter + 1) % 1000;
  return `${prefix}${Date.now().toString(36)}${counter}`;
}

// ---------- history ----------

export interface HistoryEntry<T> {
  label: string;
  state: T;
  /** entries with the same key in quick succession merge (a drag is one step) */
  key?: string;
  at: number;
}

export interface History<T> {
  entries: HistoryEntry<T>[];
  index: number;
}

export const HISTORY_LIMIT = 100;
export const MERGE_WINDOW_MS = 1200;

export function historyStart<T>(state: T, label = 'Opened'): History<T> {
  return { entries: [{ label, state, at: Date.now() }], index: 0 };
}

/** Record a new state. Redo steps after the current one are dropped, as in a photo editor. */
export function historyPush<T>(h: History<T>, state: T, label: string, key?: string, now = Date.now()): History<T> {
  const cur = h.entries[h.index];
  if (key && cur.key === key && h.index === h.entries.length - 1 && now - cur.at < MERGE_WINDOW_MS && h.index > 0) {
    const entries = h.entries.slice(0, h.index);
    entries.push({ label, state, key, at: now });
    return { entries, index: h.index };
  }
  let entries = h.entries.slice(0, h.index + 1);
  entries.push({ label, state, key, at: now });
  if (entries.length > HISTORY_LIMIT) entries = entries.slice(entries.length - HISTORY_LIMIT);
  return { entries, index: entries.length - 1 };
}

export const canUndo = <T,>(h: History<T>) => h.index > 0;
export const canRedo = <T,>(h: History<T>) => h.index < h.entries.length - 1;
export const historyGo = <T,>(h: History<T>, index: number): History<T> => ({ ...h, index: Math.max(0, Math.min(h.entries.length - 1, index)) });
