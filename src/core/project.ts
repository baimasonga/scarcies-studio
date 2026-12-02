// Portable project format. One JSON file holds the template reference, client
// measurements, design settings, fabric placement and every image asset
// (embedded as data URLs), so a project opens on another machine with no
// network and no missing files. The pattern itself is re-drafted from these
// inputs; a snapshot of key dimensions is stored to detect drift.

import { Measurements, DEFAULT_MEASUREMENTS, Unit } from './measurements';
import { DEFAULT_KAFTAN } from './kaftan';
import { DEFAULT_SHIRT } from './shirt';
import { DEFAULT_AGBADA } from './agbada';
import { DEFAULT_SOKOTO } from './sokoto';
import { DEFAULT_IRO_BUBA } from './iroBuba';
import { GarmentDef, GarmentParams, GarmentType, resolveAutoParams } from './garment';
import { garmentDef } from './garments';
import { bounds, round } from './geometry';
import { Pattern, sewingLoop } from './pattern';
import { Alteration, Fitting, PieceFabric, effectiveGarment, visibleShapes } from './layers';
import { applyShapes } from './shape';

export const PROJECT_FORMAT = 'scarcies-studio-project';
// v2 (canvas UI): alteration layers, per-piece fabric fill, named fittings, hidden motifs.
// v3: free-form point and curve edits on alteration layers.
// v4: more than one garment (template.garment names the block: kaftan, iro-buba, shirt, agbada, sokoto).
export const PROJECT_FORMAT_VERSION = 4;
export const APP_VERSION = '0.1.0';

export interface Asset {
  id: string;
  name: string;
  kind: 'fabric' | 'motif' | 'trim';
  mime: string;
  dataUrl: string;
  widthPx: number;
  heightPx: number;
  origin: string;
  license: string;
  /** how a library asset was made, so it can be re-coloured (src/library); optional */
  recipe?: AssetRecipe;
}

export interface AssetRecipe {
  library: 'print' | 'motif' | 'recolour';
  /** library design id (print or motif) */
  designId?: string;
  paletteId?: string;
  paletteName?: string;
  colors?: string[];
  /** colourways of photos keep the original, so colourways never stack */
  sourceAssetId?: string;
  materialId?: string;
  /** suggested real repeat (prints) or placed width (motifs), mm */
  repeatMm?: number;
  widthMm?: number;
}

export interface FabricSettings {
  assetId: string;
  /** real-world width of one repeat of the image, mm */
  repeatWidthMm: number;
  rotationDeg: number;
  offsetXMm: number;
  offsetYMm: number;
  /** 'warp': print runs along the grainline; 'weft': turned 90 degrees */
  direction: 'warp' | 'weft';
  presetId: string;
  /** fabric from the library (src/library/materials.ts), for the tech sheet and the inspector */
  materialId?: string;
}

export interface Motif {
  id: string;
  assetId: string;
  pieceId: string;
  /** centre, piece coordinates (mm) */
  x: number;
  y: number;
  widthMm: number;
  rotationDeg: number;
  /** hidden in the layers panel: not drawn on the fabric or exports */
  hidden?: boolean;
}

export interface Trim {
  id: string;
  assetId: string;
  pieceId: string;
  edgeId: string;
  widthMm: number;
}

export interface Project {
  format: typeof PROJECT_FORMAT;
  formatVersion: number;
  appVersion: string;
  name: string;
  createdAt: string;
  savedAt: string;
  template: { id: string; name: string; garment: GarmentType; draftVersion: number };
  client: { name: string; unit: Unit; measurements: Measurements };
  /** the block (base layer); the pattern is drafted from block + visible alterations */
  garment: GarmentParams;
  alterations: Alteration[];
  fabric: FabricSettings;
  /** Fabric Fill: other fabrics on some pieces, keyed by piece ("front", "back", "sleeve") */
  pieceFabrics: Record<string, PieceFabric>;
  motifs: Motif[];
  trims: Trim[];
  fittings: Fitting[];
  avatar: { armAngleDeg: number };
  assets: Record<string, Asset>;
  patternSnapshot?: PatternSnapshot;
}

export interface PatternSnapshot {
  draftVersion: number;
  dimensions: Record<string, number>;
  pieces: Record<string, { width: number; height: number }>;
}

export interface Template {
  id: string;
  name: string;
  description: string;
  garmentType: GarmentType;
  garment: GarmentParams;
  fabric: FabricSettings;
  motifs: Motif[];
  trims: Trim[];
}

export const BUNDLED_TEMPLATES: Template[] = [
  {
    id: 'kaftan-classic',
    name: 'Classic kaftan',
    description: 'Ankle-length drop-shoulder kaftan with side slits and an embroidered medallion at the front neck.',
    garmentType: 'kaftan',
    garment: { ...DEFAULT_KAFTAN },
    fabric: { assetId: 'fabric:sunburst-wax', repeatWidthMm: 300, rotationDeg: 0, offsetXMm: 0, offsetYMm: 0, direction: 'warp', presetId: 'ankara' },
    motifs: [{ id: 'm1', assetId: 'motif:medallion', pieceId: 'front', x: 0, y: 230, widthMm: 160, rotationDeg: 0 }],
    trims: [
      { id: 't1', assetId: 'trim:gold-braid', pieceId: 'front', edgeId: 'neckline', widthMm: 25 },
      { id: 't2', assetId: 'trim:gold-braid', pieceId: 'back', edgeId: 'neckline', widthMm: 25 },
    ],
  },
  {
    id: 'kaftan-short',
    name: 'Short kaftan top',
    description: 'Hip-length kaftan with short sleeves, no slits.',
    garmentType: 'kaftan',
    garment: { ...DEFAULT_KAFTAN, length: 800, sleeveLength: 300, sideSlit: 120, cuffWidth: 420 },
    fabric: { assetId: 'fabric:indigo-resist', repeatWidthMm: 220, rotationDeg: 0, offsetXMm: 0, offsetYMm: 0, direction: 'warp', presetId: 'linen' },
    motifs: [],
    trims: [],
  },
  {
    id: 'iro-buba',
    name: 'Iro and buba',
    description: 'Fitted hip-length blouse with set-in elbow sleeves, over an ankle-length wrapper tied at the waist.',
    garmentType: 'iro-buba',
    garment: { ...DEFAULT_IRO_BUBA },
    fabric: { assetId: 'fabric:sunburst-wax', repeatWidthMm: 260, rotationDeg: 0, offsetXMm: 0, offsetYMm: 0, direction: 'warp', presetId: 'ankara' },
    motifs: [],
    trims: [{ id: 't1', assetId: 'trim:gold-braid', pieceId: 'front', edgeId: 'neckline', widthMm: 20 }],
  },
  {
    id: 'shirt-classic',
    name: 'Long-sleeve shirt',
    description: 'Hip-length shirt with a stand collar, a buttoned half placket, long sleeves with buttoned cuffs, and side slits.',
    garmentType: 'shirt',
    garment: { ...DEFAULT_SHIRT },
    fabric: { assetId: 'fabric:indigo-resist', repeatWidthMm: 220, rotationDeg: 0, offsetXMm: 0, offsetYMm: 0, direction: 'warp', presetId: 'linen' },
    motifs: [],
    trims: [{ id: 't1', assetId: 'trim:gold-braid', pieceId: 'collar', edgeId: 'top', widthMm: 12 }],
  },
  {
    id: 'agbada',
    name: 'Agbada',
    description: 'Wide flowing robe below the knee, open at the arms, with an embroidered front neck and a chest pocket.',
    garmentType: 'agbada',
    garment: { ...DEFAULT_AGBADA },
    fabric: { assetId: 'fabric:indigo-resist', repeatWidthMm: 260, rotationDeg: 0, offsetXMm: 0, offsetYMm: 0, direction: 'warp', presetId: 'bazin' },
    motifs: [{ id: 'm1', assetId: 'motif:medallion', pieceId: 'front', x: 0, y: 270, widthMm: 220, rotationDeg: 0 }],
    trims: [
      { id: 't1', assetId: 'trim:gold-braid', pieceId: 'front', edgeId: 'neckline', widthMm: 25 },
      { id: 't2', assetId: 'trim:gold-braid', pieceId: 'back', edgeId: 'neckline', widthMm: 25 },
    ],
  },
  {
    id: 'sokoto',
    name: 'Sokoto (trousers)',
    description: 'Loose ankle-length trousers gathered on a drawstring, worn under the agbada or with a buba.',
    garmentType: 'sokoto',
    garment: { ...DEFAULT_SOKOTO },
    fabric: { assetId: 'fabric:indigo-resist', repeatWidthMm: 260, rotationDeg: 0, offsetXMm: 0, offsetYMm: 0, direction: 'warp', presetId: 'soft-cotton' },
    motifs: [],
    trims: [],
  },
];

/** A client variation copies the template, so the template is never modified. */
export function newProjectFromTemplate(t: Template, assets: Asset[], clientName = 'New client'): Project {
  const now = new Date().toISOString();
  const used = new Set([t.fabric.assetId, ...t.motifs.map((m) => m.assetId), ...t.trims.map((x) => x.assetId)]);
  const assetMap: Record<string, Asset> = {};
  for (const a of assets) if (used.has(a.id)) assetMap[a.id] = a;
  return {
    format: PROJECT_FORMAT,
    formatVersion: PROJECT_FORMAT_VERSION,
    appVersion: APP_VERSION,
    name: `${t.name}, ${clientName}`,
    createdAt: now,
    savedAt: now,
    template: { id: t.id, name: t.name, garment: t.garmentType, draftVersion: garmentDef(t.garmentType).draftVersion },
    client: { name: clientName, unit: 'cm', measurements: { ...DEFAULT_MEASUREMENTS } },
    garment: structuredClone(t.garment),
    alterations: [],
    fabric: structuredClone(t.fabric),
    pieceFabrics: {},
    motifs: structuredClone(t.motifs),
    trims: structuredClone(t.trims),
    fittings: [],
    avatar: { armAngleDeg: 22 },
    assets: structuredClone(assetMap),
  };
}

/** The garment block this project drafts. */
export function projectGarment(p: Project): GarmentDef {
  return garmentDef(p.template?.garment);
}

/** The design actually drafted: block plus visible alteration layers. */
export function designParams(p: Project): GarmentParams {
  const def = projectGarment(p);
  return effectiveGarment(resolveAutoParams(def, p.client.measurements, p.garment, p.alterations), p.alterations, def.params);
}

export function draftProject(p: Project): Pattern {
  return applyShapes(projectGarment(p).draft(p.client.measurements, designParams(p)), visibleShapes(p.alterations));
}

/** Fabric for one piece: the Fabric Fill choice for that piece, else the main fabric. */
export function fabricFor(p: Project, pieceId: string): FabricSettings {
  const f = p.pieceFabrics?.[pieceId.split('#')[0]];
  return f ? { ...p.fabric, assetId: f.assetId, repeatWidthMm: f.repeatWidthMm } : p.fabric;
}

export function usedAssetIds(p: Project): string[] {
  return [p.fabric.assetId, ...Object.values(p.pieceFabrics ?? {}).map((f) => f.assetId), ...p.motifs.map((m) => m.assetId), ...p.trims.map((t) => t.assetId)];
}

export function snapshot(pattern: Pattern): PatternSnapshot {
  const pieces: PatternSnapshot['pieces'] = {};
  for (const piece of pattern.pieces) {
    const b = bounds(sewingLoop(piece));
    pieces[piece.id] = { width: round(b.maxX - b.minX, 2), height: round(b.maxY - b.minY, 2) };
  }
  const dimensions: Record<string, number> = {};
  for (const [k, val] of Object.entries(pattern.dimensions)) dimensions[k] = round(val, 2);
  return { draftVersion: pattern.draftVersion, dimensions, pieces };
}

/** Drop assets nobody references, add any referenced bundled asset that is missing. */
export function collectAssets(p: Project, library: Asset[]): Record<string, Asset> {
  const used = new Set(usedAssetIds(p));
  const out: Record<string, Asset> = {};
  for (const id of used) {
    const a = p.assets[id] ?? library.find((x) => x.id === id);
    if (a) out[id] = a;
  }
  // a colourway of a photo keeps its original, so it can be recoloured again or reset
  for (const a of Object.values(out)) {
    const src = a.recipe?.sourceAssetId;
    if (src && !out[src]) {
      const s = p.assets[src] ?? library.find((x) => x.id === src);
      if (s) out[src] = s;
    }
  }
  return out;
}

export function serializeProject(p: Project, library: Asset[] = []): string {
  const out: Project = {
    ...p,
    format: PROJECT_FORMAT,
    formatVersion: PROJECT_FORMAT_VERSION,
    appVersion: APP_VERSION,
    savedAt: new Date().toISOString(),
    assets: collectAssets(p, library),
    patternSnapshot: snapshot(draftProject(p)),
  };
  return JSON.stringify(out, null, 1);
}

export interface LoadResult {
  project: Project;
  warnings: string[];
}

export function parseProject(text: string): LoadResult {
  let raw: any;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('This file is damaged or is not a Scarcies Studio project (not valid JSON).');
  }
  if (raw?.format !== PROJECT_FORMAT) throw new Error('This file is not a Scarcies Studio project.');
  if (typeof raw.formatVersion !== 'number') throw new Error('Project has no format version.');
  if (raw.formatVersion > PROJECT_FORMAT_VERSION)
    throw new Error(`Project format ${raw.formatVersion} is newer than this app supports (${PROJECT_FORMAT_VERSION}). Update Scarcies Studio.`);
  const warnings: string[] = [];
  const p = migrate(raw);
  for (const id of usedAssetIds(p))
    if (!p.assets[id]) warnings.push(`Asset ${id} is missing from the project file.`);
  if (p.patternSnapshot) {
    const now = snapshot(draftProject(p));
    if (p.patternSnapshot.draftVersion !== now.draftVersion)
      warnings.push(`Pattern was drafted with ${projectGarment(p).name.toLowerCase()} draft v${p.patternSnapshot.draftVersion}; this app uses v${now.draftVersion}. Check dimensions before cutting.`);
    for (const [k, val] of Object.entries(p.patternSnapshot.dimensions)) {
      const cur = now.dimensions[k];
      if (cur !== undefined && Math.abs(cur - val) > 0.05)
        warnings.push(`Saved ${k} was ${val} mm, re-drafted value is ${cur} mm.`);
    }
  }
  return { project: p, warnings };
}

function migrate(raw: any): Project {
  // Each version transforms `raw` step by step. v1 -> v2 adds empty layer data.
  const p = raw as Project;
  p.alterations ??= [];
  p.pieceFabrics ??= {};
  p.fittings ??= [];
  p.formatVersion = PROJECT_FORMAT_VERSION;
  p.template ??= { id: 'kaftan-classic', name: 'Classic kaftan', garment: 'kaftan', draftVersion: 1 };
  p.template.garment ??= 'kaftan'; // v1 to v3 projects are all kaftans
  p.garment = { ...garmentDef(p.template.garment).defaults, ...p.garment };
  p.client.measurements = { ...DEFAULT_MEASUREMENTS, ...p.client.measurements };
  p.motifs ??= [];
  p.trims ??= [];
  p.assets ??= {};
  p.avatar ??= { armAngleDeg: 22 };
  return p;
}
