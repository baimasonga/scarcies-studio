// The texture layer stack of each pattern piece, like the layers of a photo
// editor: the fabric is the base, and on top of it sit, in an order the
// designer chooses, trims along the edges, motifs and embroidery, and texture
// layers (a second print, a dye or dip-dye colour, topstitching). Every entry
// has its own visibility, opacity and blend mode, and two extra channels that
// only the fitting mirror shows: relief (raised thread and braid catch the
// light) and shine (satin stitch and metallic braid are glossier than cotton).
//
// The order is kept per piece in `layerOrder` (bottom first). Entries missing
// from it (made before this file existed, or by a tool that does not know
// about it) take the old fixed order: trims, then motifs, then texture layers.

import type { Asset, Motif, Trim } from './project';

export type BlendMode = 'normal' | 'multiply' | 'screen' | 'overlay' | 'soft-light' | 'darken' | 'lighten' | 'color';

export const BLEND_MODES: { id: BlendMode; label: string; hint: string }[] = [
  { id: 'normal', label: 'Normal', hint: 'Covers what is under it' },
  { id: 'multiply', label: 'Multiply (dye)', hint: 'Darkens like dye or an overprint: white disappears, the print under it shows through' },
  { id: 'screen', label: 'Screen (bleach)', hint: 'Lightens like a discharge print: black disappears' },
  { id: 'overlay', label: 'Overlay', hint: 'Adds contrast and colour while keeping the print under it' },
  { id: 'soft-light', label: 'Soft light', hint: 'A gentle tint' },
  { id: 'darken', label: 'Darken', hint: 'Keeps the darker of the two' },
  { id: 'lighten', label: 'Lighten', hint: 'Keeps the lighter of the two' },
  { id: 'color', label: 'Colour', hint: 'Recolours what is under it and keeps its light and shade' },
];

/** Canvas 2D composite operation for a blend mode. */
export const compositeOp = (b: BlendMode | undefined): GlobalCompositeOperation => (!b || b === 'normal' ? 'source-over' : b);

export type TextureLayerKind = 'print' | 'colour' | 'stitch';

export const TEXTURE_KINDS: { id: TextureLayerKind; label: string; icon: string; hint: string }[] = [
  { id: 'print', label: 'Print', icon: '▦', hint: 'A second fabric or print over the piece, or only on a band (a border print at the hem)' },
  { id: 'colour', label: 'Colour', icon: '◐', hint: 'A dye, tint or dip-dye fade over the piece or a band of it' },
  { id: 'stitch', label: 'Topstitch', icon: '┅', hint: 'Rows of visible stitching along an edge' },
];

/** A horizontal band of the piece, in piece mm down from the shoulder (y). */
export interface Band {
  top: number;
  bottom: number;
}

export interface TextureLayer {
  id: string;
  name: string;
  /** base piece id ("front", "sleeve") */
  pieceId: string;
  kind: TextureLayerKind;
  visible: boolean;
  /** 0..1 */
  opacity: number;
  blend: BlendMode;
  /** raised height in the mirror, 0..1 */
  relief: number;
  /** gloss in the mirror, 0 (matt cotton) .. 1 (satin) */
  shine: number;
  /** print and colour: only this band of the piece; the whole piece when absent */
  band?: Band;

  // print
  assetId?: string;
  /** real width of one repeat, mm */
  repeatWidthMm?: number;
  rotationDeg?: number;
  offsetXMm?: number;
  offsetYMm?: number;

  // colour (and thread colour of a stitch)
  colour?: string;
  /** colour: a second colour the first fades into, top to bottom (dip-dye) */
  fadeTo?: string;

  // stitch
  /** an edge id, or 'all' for every edge of the piece */
  edgeId?: string;
  /** from the sewing line inward, mm */
  insetMm?: number;
  /** one stitch, mm */
  stitchMm?: number;
  /** 1 or 2 rows (twin-needle) */
  rows?: number;
  /** between rows, mm */
  rowGapMm?: number;
}

/** What a stack can be read from: a project, or one garment of an ensemble. */
export interface Stackable {
  motifs: Motif[];
  trims: Trim[];
  textureLayers?: TextureLayer[];
  /** per base piece id, bottom first */
  layerOrder?: Record<string, string[]>;
  assets?: Record<string, Asset>;
}

export type StackEntry = { kind: 'trim'; id: string; item: Trim } | { kind: 'motif'; id: string; item: Motif } | { kind: 'layer'; id: string; item: TextureLayer };

/** Opacity, blend and channels of any entry, with the defaults for entries made before layers had them. */
export interface EntryLook {
  visible: boolean;
  opacity: number;
  blend: BlendMode;
  relief: number;
  shine: number;
}

export const DEFAULT_RELIEF = { embroidery: 0.6, trim: 0.5, motif: 0, stitch: 0.4 } as const;
export const DEFAULT_SHINE = { embroidery: 0.35, trim: 0.25, motif: 0, stitch: 0.2 } as const;

export function entryLook(e: StackEntry, assets: Record<string, Asset> = {}): EntryLook {
  if (e.kind === 'layer') return { visible: e.item.visible, opacity: e.item.opacity, blend: e.item.blend, relief: e.item.relief, shine: e.item.shine };
  const x = e.item;
  const lib = assets[x.assetId]?.recipe?.library;
  const kind = e.kind === 'trim' ? 'trim' : lib === 'embroidery' ? 'embroidery' : 'motif';
  return {
    visible: !x.hidden,
    opacity: x.opacity ?? 1,
    blend: x.blend ?? 'normal',
    relief: x.relief ?? DEFAULT_RELIEF[kind],
    shine: x.shine ?? DEFAULT_SHINE[kind],
  };
}

const base = (id: string) => id.split('#')[0];

/** Every entry on a piece, bottom first. */
export function pieceStack(s: Stackable, pieceId: string): StackEntry[] {
  const pid = base(pieceId);
  const all: StackEntry[] = [
    ...s.trims.filter((t) => base(t.pieceId) === pid).map((item) => ({ kind: 'trim' as const, id: item.id, item })),
    ...s.motifs.filter((m) => base(m.pieceId) === pid).map((item) => ({ kind: 'motif' as const, id: item.id, item })),
    ...(s.textureLayers ?? []).filter((l) => base(l.pieceId) === pid).map((item) => ({ kind: 'layer' as const, id: item.id, item })),
  ];
  const order = s.layerOrder?.[pid];
  if (!order?.length) return all;
  const rank = new Map(order.map((id, i) => [id, i]));
  // unlisted entries keep their default place relative to the listed ones after them
  const listed = all.filter((e) => rank.has(e.id)).sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
  const out = [...listed];
  for (const e of all) if (!rank.has(e.id)) out.push(e);
  return out;
}

/** Write down the current order of a piece (bottom first), dropping ids that no longer exist. */
function setOrder<T extends Stackable>(s: T, pieceId: string, ids: string[]): T {
  s.layerOrder = { ...(s.layerOrder ?? {}), [base(pieceId)]: ids };
  return s;
}

/** Move an entry one place up (+1, towards the top) or down (-1) its piece's stack. Mutates and returns s. */
export function moveInStack<T extends Stackable>(s: T, pieceId: string, id: string, dir: 1 | -1): T {
  const ids = pieceStack(s, pieceId).map((e) => e.id);
  const i = ids.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= ids.length) return s;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  return setOrder(s, pieceId, ids);
}

/** Move an entry to a place in its stack (0 = bottom, just above the fabric). Mutates and returns s. */
export function placeInStack<T extends Stackable>(s: T, pieceId: string, id: string, at: number): T {
  const ids = pieceStack(s, pieceId).map((e) => e.id).filter((x) => x !== id);
  ids.splice(Math.max(0, Math.min(ids.length, at)), 0, id);
  return setOrder(s, pieceId, ids);
}

/** Drop order entries of things that were deleted. Mutates and returns s. */
export function pruneOrder<T extends Stackable>(s: T): T {
  if (!s.layerOrder) return s;
  const live = new Set([...s.trims.map((x) => x.id), ...s.motifs.map((x) => x.id), ...(s.textureLayers ?? []).map((x) => x.id)]);
  const out: Record<string, string[]> = {};
  for (const [k, ids] of Object.entries(s.layerOrder)) {
    const keep = ids.filter((id) => live.has(id));
    if (keep.length) out[k] = keep;
  }
  s.layerOrder = out;
  return s;
}

/** A new texture layer with sensible settings for its kind. */
export function newTextureLayer(kind: TextureLayerKind, pieceId: string, id: string, opts: { assetId?: string; repeatWidthMm?: number; edgeId?: string; band?: Band } = {}): TextureLayer {
  const common = { id, pieceId: base(pieceId), kind, visible: true, opacity: 1, blend: 'normal' as BlendMode, relief: 0, shine: 0 };
  if (kind === 'print')
    return { ...common, name: 'Print', assetId: opts.assetId, repeatWidthMm: opts.repeatWidthMm ?? 300, rotationDeg: 0, offsetXMm: 0, offsetYMm: 0, band: opts.band };
  if (kind === 'colour') return { ...common, name: 'Dye', blend: 'multiply', opacity: 0.8, colour: '#3b5ba5', band: opts.band };
  return { ...common, name: 'Topstitch', colour: '#f3e7c9', edgeId: opts.edgeId ?? 'all', insetMm: 6, stitchMm: 3, rows: 1, rowGapMm: 6, relief: DEFAULT_RELIEF.stitch, shine: DEFAULT_SHINE.stitch };
}

/** One-line description for the layer list. */
export function describeEntry(e: StackEntry, assets: Record<string, Asset> = {}, edgeName: (id: string) => string = (x) => x): string {
  const look = entryLook(e, assets);
  const pct = look.opacity < 0.995 ? ` · ${Math.round(look.opacity * 100)}%` : '';
  const blend = look.blend !== 'normal' ? ` · ${BLEND_MODES.find((b) => b.id === look.blend)?.label.split(' ')[0]}` : '';
  if (e.kind === 'trim') return `trim on the ${edgeName(e.item.edgeId).toLowerCase()}${pct}${blend}`;
  if (e.kind === 'motif') return `${assets[e.item.assetId]?.recipe?.library === 'embroidery' ? 'embroidery' : 'motif'}${pct}${blend}`;
  const l = e.item;
  if (l.kind === 'print') return `print${l.band ? ' band' : ''}${pct}${blend}`;
  if (l.kind === 'colour') return `${l.fadeTo ? 'fade' : 'colour'}${l.band ? ' band' : ''}${pct}${blend}`;
  return `${l.rows === 2 ? 'twin ' : ''}topstitch, ${l.edgeId === 'all' ? 'all edges' : edgeName(l.edgeId ?? '').toLowerCase()}${pct}`;
}

export const usedLayerAssets = (s: Stackable) => (s.textureLayers ?? []).flatMap((l) => (l.kind === 'print' && l.assetId ? [l.assetId] : []));
