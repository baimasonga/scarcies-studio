// A tiny display list in millimetres (y down). Cutting patterns, technical
// sheets and page maps are described once and rendered to PDF, SVG or canvas,
// so every format carries identical geometry.

import { Vec2 } from '../core/geometry';

export type Op =
  | { t: 'path'; pts: Vec2[]; closed?: boolean; stroke?: string; fill?: string; width?: number; dash?: number[] }
  | { t: 'text'; x: number; y: number; size: number; text: string; bold?: boolean; anchor?: 'start' | 'middle' | 'end'; color?: string; rotate?: number }
  | { t: 'image'; x: number; y: number; w: number; h: number; dataUrl: string };

export interface Sheet {
  widthMm: number;
  heightMm: number;
  ops: Op[];
  /** optional clip rectangle in sheet mm, applied to `clipped` ops */
  clip?: { x: number; y: number; w: number; h: number };
  /** ops drawn inside the clip (e.g. pattern content on a tile) */
  clipped?: Op[];
  /** transform applied to clipped ops: sheet = content + offset */
  clippedOffset?: Vec2;
}

export const rect = (x: number, y: number, w: number, h: number): Vec2[] => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
];

/** Helvetica average advance, good enough for centring labels. */
export const textWidth = (text: string, size: number, bold = false) => text.length * size * (bold ? 0.56 : 0.52);

export function translateOps(ops: Op[], dx: number, dy: number): Op[] {
  return ops.map((o) => {
    if (o.t === 'path') return { ...o, pts: o.pts.map((p) => ({ x: p.x + dx, y: p.y + dy })) };
    return { ...o, x: o.x + dx, y: o.y + dy };
  });
}

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const f = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [parseInt(f.slice(0, 2), 16) / 255, parseInt(f.slice(2, 4), 16) / 255, parseInt(f.slice(4, 6), 16) / 255];
}
