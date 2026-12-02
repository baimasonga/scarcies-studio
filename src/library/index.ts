// Library entry point: search, turning library designs into project assets,
// and colourways. Pure functions (no DOM) so they are unit tested.

import type { Asset } from '../core/project';
import { MATERIALS } from './materials';
import { PALETTES } from './palettes';
import { PRINTS, renderPrint } from './prints';
import { MOTIFS, renderMotif } from './motifs';
import { EMBROIDERY, renderEmbroidery } from './embroidery';
import { TRIMS, renderTrim } from './trims';
import { EmbroideryDesign, Material, MotifDesign, Palette, PrintDesign, TrimDesign, UserLibrary } from './types';

export * from './types';
export { MATERIALS, materialById } from './materials';
export { PALETTES, paletteById, luminance, mix, hexToRgb, rgbToHex, isHexColor } from './palettes';
export { PRINTS, renderPrint, PRINT_GENERATORS } from './prints';
export { MOTIFS, renderMotif, MOTIF_GENERATORS } from './motifs';
export { EMBROIDERY, renderEmbroidery, EMBROIDERY_GENERATORS } from './embroidery';
export { TRIMS, renderTrim, TRIM_GENERATORS } from './trims';

export const LIBRARY_ORIGIN = 'Scarcies Studio design library, drawn in code (src/library)';
export const LIBRARY_LICENSE = 'Project-owned original design; free to use in garments and to redistribute with the app';

export const EMPTY_USER_LIBRARY: UserLibrary = { version: 1, palettes: [], prints: [], motifs: [], trims: [] };

/** Short stable hash of a colour list, so an edited palette gives a new asset id. */
export function colorKey(colors: string[]): string {
  let h = 2166136261;
  for (const ch of colors.join(',').toLowerCase()) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36).slice(0, 6);
}

export const svgDataUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

export function allPalettes(user: UserLibrary = EMPTY_USER_LIBRARY): Palette[] {
  return [...PALETTES, ...user.palettes];
}
export function allPrints(user: UserLibrary = EMPTY_USER_LIBRARY): PrintDesign[] {
  return [...PRINTS, ...user.prints];
}
/** Library trims followed by the user's own trim photos. */
export function allTrims(user: UserLibrary = EMPTY_USER_LIBRARY): TrimDesign[] {
  return [...TRIMS, ...(user.trims ?? [])];
}
export function allMotifs(user: UserLibrary = EMPTY_USER_LIBRARY): MotifDesign[] {
  return [...MOTIFS, ...user.motifs];
}

export function findPalette(id: string | undefined, user: UserLibrary = EMPTY_USER_LIBRARY): Palette | undefined {
  return id ? allPalettes(user).find((p) => p.id === id) : undefined;
}

/** A print in a palette, as a project asset (embedded in the project when used). */
export function printAsset(p: PrintDesign, palette?: Palette, materialId?: string): Asset {
  if (!p.generator) {
    // a user photo: the image itself
    return {
      id: `lib:print:${p.id}`,
      name: p.name,
      kind: 'fabric',
      mime: p.dataUrl!.slice(5, p.dataUrl!.indexOf(';')),
      dataUrl: p.dataUrl!,
      widthPx: p.widthPx ?? 100,
      heightPx: p.heightPx ?? 100,
      origin: 'Added to the library by the user',
      license: 'Provided by the user',
      recipe: { library: 'print', designId: p.id, materialId, repeatMm: p.repeatMm },
    };
  }
  const pal = palette ?? findPalette(p.defaultPalette)!;
  const tile = renderPrint(p, pal.colors);
  return {
    id: `lib:print:${p.id}@${pal.id}~${colorKey(pal.colors)}`,
    name: `${p.name} · ${pal.name}`,
    kind: 'fabric',
    mime: 'image/svg+xml',
    dataUrl: svgDataUrl(tile.svg),
    widthPx: tile.width,
    heightPx: tile.height,
    origin: LIBRARY_ORIGIN,
    license: LIBRARY_LICENSE,
    recipe: { library: 'print', designId: p.id, paletteId: pal.id, paletteName: pal.name, colors: [...pal.colors], materialId, repeatMm: p.repeatMm },
  };
}

export function motifAsset(m: MotifDesign, palette?: Palette): Asset {
  if (!m.generator) {
    return {
      id: `lib:motif:${m.id}`,
      name: m.name,
      kind: 'motif',
      mime: m.dataUrl!.slice(5, m.dataUrl!.indexOf(';')),
      dataUrl: m.dataUrl!,
      widthPx: m.widthPx ?? 100,
      heightPx: m.heightPx ?? 100,
      origin: 'Added to the library by the user',
      license: 'Provided by the user',
      recipe: { library: 'motif', designId: m.id, widthMm: m.widthMm },
    };
  }
  const pal = palette ?? findPalette(m.defaultPalette)!;
  const tile = renderMotif(m, pal.colors);
  return {
    id: `lib:motif:${m.id}@${pal.id}~${colorKey(pal.colors)}`,
    name: `${m.name} · ${pal.name}`,
    kind: 'motif',
    mime: 'image/svg+xml',
    dataUrl: svgDataUrl(tile.svg),
    widthPx: tile.width,
    heightPx: tile.height,
    origin: LIBRARY_ORIGIN,
    license: LIBRARY_LICENSE,
    recipe: { library: 'motif', designId: m.id, paletteId: pal.id, paletteName: pal.name, colors: [...pal.colors], widthMm: m.widthMm },
  };
}

/** An embroidery design in a palette, as a project asset (placed like a motif). */
export function embroideryAsset(e: EmbroideryDesign, palette?: Palette): Asset {
  const pal = palette ?? findPalette(e.defaultPalette)!;
  const tile = renderEmbroidery(e, pal.colors);
  return {
    id: `lib:embroidery:${e.id}@${pal.id}~${colorKey(pal.colors)}`,
    name: `${e.name} · ${pal.name}`,
    kind: 'motif',
    mime: 'image/svg+xml',
    dataUrl: svgDataUrl(tile.svg),
    widthPx: tile.width,
    heightPx: tile.height,
    origin: LIBRARY_ORIGIN,
    license: LIBRARY_LICENSE,
    recipe: { library: 'embroidery', designId: e.id, paletteId: pal.id, paletteName: pal.name, colors: [...pal.colors], widthMm: e.widthMm },
  };
}

/** A trim in a palette, as a project asset (drawn along an edge). */
export function trimAsset(t: TrimDesign, palette?: Palette): Asset {
  if (!t.generator && t.dataUrl) {
    // a user photo of a trim: the image itself, tiled along the edge
    return {
      id: `lib:trim:${t.id}`,
      name: t.name,
      kind: 'trim',
      mime: t.dataUrl.slice(5, t.dataUrl.indexOf(';')),
      dataUrl: t.dataUrl,
      widthPx: t.widthPx ?? 100,
      heightPx: t.heightPx ?? 20,
      origin: 'Added to the library by the user',
      license: 'Provided by the user',
      recipe: { library: 'trim', designId: t.id, widthMm: t.widthMm },
    };
  }
  const pal = palette ?? findPalette(t.defaultPalette)!;
  const tile = renderTrim(t, pal.colors);
  return {
    id: `lib:trim:${t.id}@${pal.id}~${colorKey(pal.colors)}`,
    name: `${t.name} · ${pal.name}`,
    kind: 'trim',
    mime: 'image/svg+xml',
    dataUrl: svgDataUrl(tile.svg),
    widthPx: tile.width,
    heightPx: tile.height,
    origin: LIBRARY_ORIGIN,
    license: LIBRARY_LICENSE,
    recipe: { library: 'trim', designId: t.id, paletteId: pal.id, paletteName: pal.name, colors: [...pal.colors], widthMm: t.widthMm },
  };
}

export const embroideryById = (id: string | undefined) => (id ? EMBROIDERY.find((e) => e.id === id) : undefined);
export const trimById = (id: string | undefined) => (id ? TRIMS.find((t) => t.id === id) : undefined);

/**
 * Colourway for a library design: the same design redrawn in another palette.
 * Returns null for images that were not drawn by the library (photos and the
 * older bundled SVGs); those are recoloured with a gradient map instead
 * (recolour.ts).
 */
export function libraryColourway(asset: Asset, palette: Palette, user: UserLibrary = EMPTY_USER_LIBRARY): Asset | null {
  const r = asset.recipe;
  if (!r?.designId) return null;
  if (r.library === 'embroidery') {
    const e = embroideryById(r.designId);
    return e ? embroideryAsset(e, palette) : null;
  }
  if (r.library === 'trim') {
    const t = trimById(r.designId);
    return t?.generator ? trimAsset(t, palette) : null;
  }
  if (r.library !== 'print' && r.library !== 'motif') return null;
  if (r.library === 'print') {
    const p = allPrints(user).find((x) => x.id === r.designId);
    return p?.generator ? printAsset(p, palette, r.materialId) : null;
  }
  const m = allMotifs(user).find((x) => x.id === r.designId);
  return m?.generator ? motifAsset(m, palette) : null;
}

// ---------- search ----------

export type LibraryItem =
  | { kind: 'material'; item: Material }
  | { kind: 'print'; item: PrintDesign }
  | { kind: 'motif'; item: MotifDesign }
  | { kind: 'palette'; item: Palette }
  | { kind: 'embroidery'; item: EmbroideryDesign }
  | { kind: 'trim'; item: TrimDesign };

function haystack(x: LibraryItem): { name: string; rest: string } {
  const i = x.item as any;
  const rest = [i.family, i.region, i.stitch, ...(i.placement ?? []), i.tradition, i.fibre, i.construction, i.note, ...(i.tags ?? []), ...(i.aka ?? []), ...(i.uses ?? [])].filter(Boolean).join(' ');
  return { name: String(i.name).toLowerCase(), rest: rest.toLowerCase() };
}

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Every word of the query must appear somewhere (name, tags, region, family,
 * also-known-as names, uses or note). Name matches rank first.
 */
export function searchLibrary<T extends LibraryItem>(items: T[], query: string): T[] {
  const words = fold(query).split(/[\s,]+/).filter(Boolean);
  if (!words.length) return items;
  const scored: { x: T; s: number; i: number }[] = [];
  items.forEach((x, i) => {
    const h = haystack(x);
    const name = fold(h.name);
    const rest = fold(h.rest);
    let s = 0;
    for (const w of words) {
      if (name.includes(w)) s += name.startsWith(w) ? 3 : 2;
      else if (rest.includes(w)) s += 1;
      else return;
    }
    scored.push({ x, s, i });
  });
  return scored.sort((a, b) => b.s - a.s || a.i - b.i).map((r) => r.x);
}

export function libraryItems(user: UserLibrary = EMPTY_USER_LIBRARY) {
  return {
    material: MATERIALS.map((item) => ({ kind: 'material' as const, item })),
    print: allPrints(user).map((item) => ({ kind: 'print' as const, item })),
    motif: allMotifs(user).map((item) => ({ kind: 'motif' as const, item })),
    palette: allPalettes(user).map((item) => ({ kind: 'palette' as const, item })),
    embroidery: EMBROIDERY.map((item) => ({ kind: 'embroidery' as const, item })),
    trim: allTrims(user).map((item) => ({ kind: 'trim' as const, item })),
  };
}

// ---------- user library file ----------

export const USER_LIBRARY_FORMAT = 'scarcies-studio-library';

export function serializeUserLibrary(lib: UserLibrary): string {
  return JSON.stringify({ format: USER_LIBRARY_FORMAT, ...lib }, null, 1);
}

/** Reads a library file; ids already in `into` are kept from `into` (no duplicates). */
export function mergeUserLibrary(into: UserLibrary, text: string): { library: UserLibrary; added: number } {
  let raw: any;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('This file is not a Scarcies Studio library (not valid JSON).');
  }
  if (raw?.format !== USER_LIBRARY_FORMAT) throw new Error('This file is not a Scarcies Studio library.');
  const out: UserLibrary = { version: 1, palettes: [...into.palettes], prints: [...into.prints], motifs: [...into.motifs], trims: [...(into.trims ?? [])] };
  let added = 0;
  const addAll = <T extends { id: string }>(list: T[], incoming: unknown, ok: (x: any) => boolean) => {
    if (!Array.isArray(incoming)) return;
    for (const x of incoming) {
      if (!ok(x) || list.some((y) => y.id === x.id)) continue;
      list.push({ ...x, user: true });
      added++;
    }
  };
  addAll(out.palettes, raw.palettes, (x) => typeof x?.id === 'string' && Array.isArray(x.colors) && x.colors.length > 0);
  addAll(out.prints, raw.prints, (x) => typeof x?.id === 'string' && (typeof x.dataUrl === 'string' || typeof x.generator === 'string'));
  addAll(out.motifs, raw.motifs, (x) => typeof x?.id === 'string' && (typeof x.dataUrl === 'string' || typeof x.generator === 'string'));
  addAll(out.trims, raw.trims, (x) => typeof x?.id === 'string' && typeof x.dataUrl === 'string' && typeof x.widthMm === 'number');
  return { library: out, added };
}

export function newUserPalette(name: string, colors: string[], tags: string[] = []): Palette {
  return {
    id: `user-${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`,
    name: name.trim() || 'My palette',
    colors,
    region: 'Pan-African',
    tradition: 'My palette',
    tags: ['mine', ...tags],
    note: 'Added by you.',
    user: true,
  };
}
