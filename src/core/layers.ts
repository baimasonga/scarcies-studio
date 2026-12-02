// Non-destructive editing, borrowed from photo editors.
//
// The garment block (project.garment) is the base layer. Alterations are
// adjustment layers on top of it: each one holds signed changes to block
// parameters (for example "length +50 mm"). The pattern is always drafted from
// block + every visible alteration, so a tailor can hide an alteration to
// compare, delete it, or merge it into the block, and the client's
// measurements are never touched by a design change.

import { KAFTAN_PARAM_INFO } from './kaftan';
import { GarmentDef, GarmentParams, ParamInfo } from './garment';
import { KAFTAN } from './garments';
import { ShapeEdits, combineShapes, isEmptyShape, shapeSummary } from './shape';

export type AlterationTool = 'reshape' | 'warp' | 'pen' | 'manual' | 'freehand';

export interface Alteration {
  id: string;
  name: string;
  visible: boolean;
  /** which tool made it; only used for the icon and the default name */
  tool: AlterationTool;
  /** signed changes in mm, added to the block */
  deltas: Partial<Record<string, number>>;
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
  garment: GarmentParams;
  alterations: Alteration[];
}

/** Per-piece fabric chosen with the Fabric Fill tool; missing keys use the main fabric. */
export interface PieceFabric {
  assetId: string;
  repeatWidthMm: number;
}

export function clampParam(key: string, value: number, params: ParamInfo[] = KAFTAN_PARAM_INFO): number {
  const i = params.find((x) => x.key === key);
  if (!i) return value;
  return Math.min(i.max, Math.max(i.min, value));
}

/** Block plus every visible alteration, clamped to each parameter's range. */
export function effectiveGarment<T extends GarmentParams>(block: T, alterations: Alteration[] | undefined, params: ParamInfo[] = KAFTAN_PARAM_INFO): T {
  const out: GarmentParams = { ...block };
  for (const a of alterations ?? []) {
    if (!a.visible) continue;
    for (const [k, d] of Object.entries(a.deltas)) {
      if (d === undefined || !Number.isFinite(d) || !(k in out)) continue;
      out[k] = out[k] + d;
    }
  }
  for (const k of Object.keys(out)) out[k] = clampParam(k, out[k], params);
  return out as T;
}

/** "Merge down": fold one alteration into the block and drop the layer. */
export function mergeIntoBlock<T extends GarmentParams>(block: T, a: Alteration, params: ParamInfo[] = KAFTAN_PARAM_INFO): T {
  const out: GarmentParams = { ...block };
  for (const [k, d] of Object.entries(a.deltas)) if (d !== undefined && k in out) out[k] = clampParam(k, out[k] + d, params);
  return out as T;
}

/** Short words for a parameter, e.g. "Length" in "Length +5.0 cm". */
export function paramLabel(key: string, def: GarmentDef = KAFTAN): string {
  return def.shortLabels[key] ?? def.params.find((i) => i.key === key)?.label ?? key;
}

export function describeDeltas(a: Alteration, fmtSigned: (mm: number) => string, def: GarmentDef = KAFTAN): string {
  const parts = Object.entries(a.deltas)
    .filter((e): e is [string, number] => e[1] !== undefined && Math.abs(e[1]) >= 0.05)
    .map(([k, d]) => `${paramLabel(k, def)} ${fmtSigned(d)}`);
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
/**
 * Keys of one pointer gesture (a drag). Every step of a gesture is one undo
 * step however slowly the frames arrive; other keys (nudges, typing) merge
 * only within MERGE_WINDOW_MS.
 */
export const DRAG_KEY_PREFIX = 'drag:';

export function historyStart<T>(state: T, label = 'Opened'): History<T> {
  return { entries: [{ label, state, at: Date.now() }], index: 0 };
}

/** Record a new state. Redo steps after the current one are dropped, as in a photo editor. */
export function historyPush<T>(h: History<T>, state: T, label: string, key?: string, now = Date.now()): History<T> {
  const cur = h.entries[h.index];
  if (key && cur.key === key && h.index === h.entries.length - 1 && (key.startsWith(DRAG_KEY_PREFIX) || now - cur.at < MERGE_WINDOW_MS) && h.index > 0) {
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
