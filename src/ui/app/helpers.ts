// Small helpers and constants the studio screens share.
import { useEffect, useState } from 'react';
import { Project, designParams, projectGarment } from '../../core/project';
import { resolveAutoParams } from '../../core/garment';
import { ToolId, basePieceId, EDGE_NAMES } from '../../core/tools';
import type { Pattern } from '../../core/pattern';

export const PROJECT_FILTER = { name: 'Scarcies Studio project', extensions: ['scarcies'] };
export const BLOCKS_FILTER = { name: 'Scarcies Studio workshop blocks', extensions: ['scarcies-blocks'] };

/** The value, once it has stopped changing for `ms` milliseconds. */
export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** a number remembered on this computer (panel sizes), or the fallback */
export function storedNum(key: string, fallback: number): number {
  try {
    const v = Number(localStorage.getItem(key));
    return Number.isFinite(v) && v > 0 ? v : fallback;
  } catch {
    return fallback;
  }
}

/** Copy for a history step. Assets (possibly large photos) are shared, never edited in place. */
export function cloneProject(p: Project): Project {
  // assets and sketch pictures are never changed in place, so history steps share them
  const { assets, sketches, ...rest } = p;
  return { ...structuredClone(rest), assets: { ...assets }, ...(sketches ? { sketches } : {}) } as Project;
}

/** A parameter's value as a drag on it starts: an automatic (0) value counts as what the draft uses. */
export function startValue(p: Project, param: string): number {
  const d = projectGarment(p);
  return resolveAutoParams(d, p.client.measurements, designParams(p), [{ visible: true, deltas: { [param]: 1 } }])[param];
}

export const PIECE_NAMES: Record<string, string> = { front: 'Front', back: 'Back', sleeve: 'Sleeve', wrapper: 'Wrapper', cuff: 'Cuff', collar: 'Collar stand', placket: 'Placket strip', pocket: 'Chest pocket', legFront: 'Trouser front', legBack: 'Trouser back', skirtFront: 'Skirt front', skirtBack: 'Skirt back', yoke: 'Applied yoke', hipPocket: 'Hip pocket', peplumFront: 'Peplum front', peplumBack: 'Peplum back', ruffleFront: 'Hem ruffle front', ruffleBack: 'Hem ruffle back', sleeveRuffle: 'Sleeve ruffle', gele: 'Gele', filaBand: 'Fila band', filaCrown: 'Fila crown', gobiFront: 'Gobi front', gobiBack: 'Gobi back', abetiR: 'Abeti aja right side', abetiL: 'Abeti aja left side', sideFrontR: 'Side front (right)', sideFrontL: 'Side front (left)', sideBackR: 'Side back (right)', sideBackL: 'Side back (left)' };
/** a right and left pair (sleeve#R, sleeve#L) is drawn and edited once, as its right piece */
export const isLeftTwin = (id: string) => id.endsWith('#L');
/** Tools a beginner does not see until they ask for more: free point editing, the pen, warping and recolouring. */
export const BEGINNER_HIDDEN: ToolId[] = ['point', 'pen', 'warp', 'colourway'];

export type TrimSpot = { pid: string; edges: string[]; where: string };

/**
 * Where trims can go: every neckline, hem and open edge of the pieces worn
 * in 3D (R and L edges of one opening are one spot), not the drawstring casing.
 */
export function trimSpotsOf(pattern: Pattern): TrimSpot[] {
  const out: TrimSpot[] = [];
  for (const pc of pattern.pieces) {
    if (isLeftTwin(pc.id) || pc.flatOnly) continue;
    const pid = basePieceId(pc.id);
    const groups = new Map<string, string[]>();
    for (const e of pc.edges) {
      if (e.kind === 'seam' || e.id === 'waist' || (pid === 'collar' && e.id !== 'top')) continue;
      const g = /^(slit|opening|end|neckline)[RL]$/.test(e.id) ? e.id.slice(0, -1) : e.id;
      groups.set(g, [...(groups.get(g) ?? []), e.id]);
    }
    const SPOT: Record<string, string> = { neckline: 'neckline', hem: 'hem', cuff: 'end', slit: 'slits', opening: 'arm openings', end: 'ends', top: 'top edge', bottom: 'bottom edge', waistline: 'top' };
    for (const [g, ids] of groups) out.push({ pid, edges: ids, where: `${PIECE_NAMES[pid] ?? pc.name} ${SPOT[g] ?? (EDGE_NAMES[ids[0]] ?? g).toLowerCase()}` });
  }
  return out;
}

export type EmbroideryPlaces = { neck: { x: number; y: number } | null; pocket: { x: number; y: number; w: number; h: number } | null };

/** where one-click embroidery can go on the open garment */
export function embroideryPlacesOf(pattern: Pattern): EmbroideryPlaces {
  const front = pattern.pieces.find((x) => basePieceId(x.id) === 'front' && !x.flatOnly);
  const neckPts = front?.edges.filter((e) => e.kind === 'neck').flatMap((e) => e.points) ?? [];
  const neck = neckPts.length ? { x: 0, y: Math.max(...neckPts.filter((q) => Math.abs(q.x) < 60).map((q) => q.y), ...(neckPts.some((q) => Math.abs(q.x) < 60) ? [] : neckPts.map((q) => q.y))) } : null;
  const mark = front?.marks?.find((m) => m.kind === 'placement' && /pocket/i.test(m.label ?? 'pocket'));
  const pocket = mark ? (() => {
    const xs = mark.pts.map((q) => q.x), ys = mark.pts.map((q) => q.y);
    return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2, w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  })() : null;
  return { neck, pocket };
}

/** The message bar under the menus. */
export type Notice = { kind: 'info' | 'warn' | 'error'; text: string; action?: { label: string; run(): void } };
