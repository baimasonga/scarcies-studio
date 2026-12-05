// Portable project format. One JSON file holds the template reference, client
// measurements, design settings, fabric placement and every image asset
// (embedded as data URLs), so a project opens on another machine with no
// network and no missing files. The pattern itself is re-drafted from these
// inputs; a snapshot of key dimensions is stored to detect drift.

import { Measurements, DEFAULT_MEASUREMENTS, Unit } from './measurements';
import { FitNote, fitChecks } from './fitCheck';
import { DEFAULT_KAFTAN } from './kaftan';
import { DEFAULT_SHIRT } from './shirt';
import { DEFAULT_AGBADA } from './agbada';
import { DEFAULT_SOKOTO } from './sokoto';
import { DEFAULT_IRO_BUBA } from './iroBuba';
import { DEFAULT_PARTS } from './parts';
import { Outfit, outfitDesign } from './partsLibrary';
import { GarmentDef, GarmentParams, GarmentType, resolveAutoParams } from './garment';
import { garmentDef } from './garments';
import { bounds, round } from './geometry';
import { Pattern, sewingLoop } from './pattern';
import { Alteration, Fitting, PieceFabric, effectiveGarment, visibleShapes } from './layers';
import { applyShapes } from './shape';
import { BlendMode, TextureLayer, usedLayerAssets } from './textureLayers';
import { DrawnPattern, withDrawn } from './drawn';
import type { SketchBook } from './sketch';
import type { Assignment } from '../learn/assignments';

export const PROJECT_FORMAT = 'scarcies-studio-project';
// v2 (canvas UI): alteration layers, per-piece fabric fill, named fittings, hidden motifs.
// v3: free-form point and curve edits on alteration layers.
// v4: more than one garment (template.garment names the block: kaftan, iro-buba, shirt, agbada, sokoto).
// v5: an ensemble: `parts` holds garments worn under the main one, each with its own design.
// v6: the "parts" garment (built from the garment parts library), and the blank canvas.
// v7: `assignment`, a brief and its checks for a student (optional; nothing else changes).
export const PROJECT_FORMAT_VERSION = 7;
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
  library: 'print' | 'motif' | 'recolour' | 'embroidery' | 'trim';
  /** library design id (print or motif) */
  designId?: string;
  paletteId?: string;
  paletteName?: string;
  colors?: string[];
  /** colourways of photos keep the original, so colourways never stack */
  sourceAssetId?: string;
  materialId?: string;
  /** suggested real repeat (prints) or placed width (motifs, embroidery) or trim width, mm */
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
  /** texture layer look (src/core/textureLayers.ts); defaults when absent */
  opacity?: number;
  blend?: BlendMode;
  relief?: number;
  shine?: number;
}

export interface Trim {
  id: string;
  assetId: string;
  pieceId: string;
  edgeId: string;
  widthMm: number;
  /** hidden in the layers panel: not drawn on the fabric or exports */
  hidden?: boolean;
  /** texture layer look (src/core/textureLayers.ts); defaults when absent */
  opacity?: number;
  blend?: BlendMode;
  relief?: number;
  shine?: number;
}

export interface Project {
  format: typeof PROJECT_FORMAT;
  formatVersion: number;
  appVersion: string;
  name: string;
  createdAt: string;
  savedAt: string;
  template: { id: string; name: string; garment: GarmentType; draftVersion: number };
  /** bookId: the client's card in the client book on this computer (optional; older apps drop it) */
  client: { name: string; unit: Unit; measurements: Measurements; bookId?: string };
  /** the block (base layer); the pattern is drafted from block + visible alterations */
  garment: GarmentParams;
  alterations: Alteration[];
  fabric: FabricSettings;
  /** Fabric Fill: other fabrics on some pieces, keyed by piece ("front", "back", "sleeve") */
  pieceFabrics: Record<string, PieceFabric>;
  motifs: Motif[];
  trims: Trim[];
  /** texture layers: prints, dyes and topstitching over pieces (src/core/textureLayers.ts) */
  textureLayers?: TextureLayer[];
  /** stacking order of each piece's trims, motifs and texture layers, bottom first */
  layerOrder?: Record<string, string[]>;
  fittings: Fitting[];
  /**
   * The fitting mannequin: arm angle, and its look (src/sim/mannequin.ts).
   * figure: 'auto' (default, by garment), 'simple' (the rounded-section avatar) or a body type id.
   * pose: the realistic mannequin's pose in the mirror (src/sim/pose.ts), 'fitting' when absent.
   */
  avatar: { armAngleDeg: number; figure?: string; skin?: string; hair?: string; hairColour?: string; pose?: string };
  assets: Record<string, Asset>;
  patternSnapshot?: PatternSnapshot;
  /**
   * Garments worn under the main one (an agbada's buba and sokoto), innermost
   * first. Each is designed and altered on its own; the main garment is the
   * project's own template, block, layers, fabric and embellishments.
   */
  parts?: EnsemblePart[];
  /** a class assignment or practice exercise: the brief, its checks, and who handed it in */
  assignment?: Assignment;
  /**
   * Pattern pieces the tailor drew freehand on the mat, and how they are sewn
   * (core/drawn.ts). They belong to the main garment. Optional: older apps drop them.
   */
  drawn?: DrawnPattern;
  /** fashion sketches and flats drawn in the Sketch workspace (core/sketch.ts). Optional. */
  sketches?: SketchBook;
}

/** One garment of an ensemble, other than the main one. */
export interface EnsemblePart {
  id: string;
  name: string;
  garmentType: GarmentType;
  garment: GarmentParams;
  alterations: Alteration[];
  fabric: FabricSettings;
  pieceFabrics: Record<string, PieceFabric>;
  motifs: Motif[];
  trims: Trim[];
  /** texture layers: prints, dyes and topstitching over pieces (src/core/textureLayers.ts) */
  textureLayers?: TextureLayer[];
  /** stacking order of each piece's trims, motifs and texture layers, bottom first */
  layerOrder?: Record<string, string[]>;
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
  /** an ensemble's undergarments, innermost first */
  parts?: { id: string; name: string; garmentType: GarmentType; garment: GarmentParams; fabric: FabricSettings; motifs?: Motif[]; trims?: Trim[] }[];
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
    id: 'agbada-ensemble',
    name: 'Agbada ensemble',
    description: 'Agbada robe over a long-sleeve buba and sokoto trousers, all in one fabric. Each garment is designed on its own.',
    garmentType: 'agbada',
    garment: { ...DEFAULT_AGBADA },
    parts: [
      { id: 'sokoto', name: 'Sokoto', garmentType: 'sokoto', garment: { ...DEFAULT_SOKOTO }, fabric: { assetId: 'fabric:indigo-resist', repeatWidthMm: 260, rotationDeg: 0, offsetXMm: 0, offsetYMm: 0, direction: 'warp', presetId: 'soft-cotton' } },
      {
        id: 'buba',
        name: 'Buba',
        garmentType: 'kaftan',
        garment: { ...DEFAULT_KAFTAN, length: 800, chestEase: 160, hemFlare: 20, sleeveLength: 560, cuffWidth: 300, sideSlit: 120, neckWidth: 190, frontNeckDepth: 90 },
        fabric: { assetId: 'fabric:indigo-resist', repeatWidthMm: 260, rotationDeg: 0, offsetXMm: 0, offsetYMm: 0, direction: 'warp', presetId: 'soft-cotton' },
      },
    ],
    fabric: { assetId: 'fabric:indigo-resist', repeatWidthMm: 260, rotationDeg: 0, offsetXMm: 0, offsetYMm: 0, direction: 'warp', presetId: 'bazin' },
    motifs: [{ id: 'm1', assetId: 'motif:medallion', pieceId: 'front', x: 0, y: 270, widthMm: 220, rotationDeg: 0 }],
    trims: [
      { id: 't1', assetId: 'trim:gold-braid', pieceId: 'front', edgeId: 'neckline', widthMm: 25 },
      { id: 't2', assetId: 'trim:gold-braid', pieceId: 'back', edgeId: 'neckline', widthMm: 25 },
    ],
  },
  {
    id: 'blank',
    name: 'Blank canvas',
    description: 'An empty cutting mat for a design of your own: snap on a body, neckline, sleeves, skirt and the rest from the parts library, then shape every line freehand.',
    garmentType: 'parts',
    garment: { ...DEFAULT_PARTS, body: 0, sleeve: 0, skirt: 0 },
    fabric: { assetId: 'fabric:indigo-resist', repeatWidthMm: 240, rotationDeg: 0, offsetXMm: 0, offsetYMm: 0, direction: 'warp', presetId: 'soft-cotton' },
    motifs: [],
    trims: [],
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
  const used = new Set([t.fabric.assetId, ...t.motifs.map((m) => m.assetId), ...t.trims.map((x) => x.assetId), ...(t.parts ?? []).flatMap((x) => [x.fabric.assetId, ...(x.motifs ?? []).map((m) => m.assetId), ...(x.trims ?? []).map((m) => m.assetId)])]);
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
    ...(t.parts?.length
      ? {
          parts: t.parts.map((x) => ({
            id: x.id,
            name: x.name,
            garmentType: x.garmentType,
            garment: structuredClone(x.garment),
            alterations: [],
            fabric: structuredClone(x.fabric),
            pieceFabrics: {},
            motifs: structuredClone(x.motifs ?? []),
            trims: structuredClone(x.trims ?? []),
          })),
        }
      : {}),
  };
}

/** A new project from an outfit in the parts library: a garment from parts, with what is worn with it. */
export function newProjectFromOutfit(o: Outfit, assets: Asset[], clientName = 'New client'): Project {
  const blank = BUNDLED_TEMPLATES.find((t) => t.id === 'blank')!;
  let p = newProjectFromTemplate({ ...blank, id: `outfit:${o.id}`, name: o.name, garment: outfitDesign(DEFAULT_PARTS, o) }, assets, clientName);
  for (const type of o.wearWith ?? []) p = addPart(p, type).project;
  return p;
}

/**
 * Keep trims on the edges that are still there after a change of parts: a
 * neckline split for a collar (necklineL, necklineR) takes the trim of the
 * whole neckline, and the other way round. Trims on edges that are gone are
 * dropped.
 */
export function retargetTrims(trims: Trim[], pattern: Pattern): Trim[] {
  const has = (pid: string, eid: string) => pattern.pieces.some((pc) => (pc.id === pid || pc.id.split('#')[0] === pid) && pc.edges.some((e) => e.id === eid));
  const out: Trim[] = [];
  const seen = new Set<string>();
  const push = (t: Trim, edgeId: string, suffix = '') => {
    const k = `${t.pieceId}|${edgeId}|${t.assetId}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ ...t, id: t.id + suffix, edgeId });
  };
  for (const t of trims) {
    if (has(t.pieceId, t.edgeId)) push(t, t.edgeId);
    else if (t.edgeId === 'neckline' && has(t.pieceId, 'necklineL')) (push(t, 'necklineL', 'L'), push(t, 'necklineR', 'R'));
    else if (/^neckline[LR]$/.test(t.edgeId) && has(t.pieceId, 'neckline')) push(t, 'neckline');
  }
  return out;
}

/** Lengths a block shares with the parts garment, carried over when a garment is switched to parts. */
const SHARED_KEYS = ['length', 'chestEase', 'waistEase', 'hipEase', 'hemFlare', 'sideSlit', 'shoulderSlope', 'neckWidth', 'frontNeckDepth', 'backNeckDepth', 'sleeveLength', 'cuffWidth', 'sleeveEase', 'collarHeight', 'placketLength', 'placketWidth', 'buttons', 'wrapperWidth', 'wrapperLength', 'seamAllowance', 'hemAllowance', 'neckAllowance'];
const PART_STYLE_FOR: Record<string, GarmentParams> = {
  kaftan: { body: 1, sleeve: 1 },
  'iro-buba': { body: 2, sleeve: 1, skirt: 4 },
  shirt: { body: 2, sleeve: 1, collar: 1, placket: 1, cuff: 1, hemCurveFront: 40, hemCurveBack: 40 },
  agbada: { body: 1, sleeve: 0, chestEase: 950, armholeDepth: 380, pockets: 1 },
  sokoto: { body: 0, sleeve: 0, skirt: 0 },
};

/**
 * The open garment as a garment from parts, so parts can be snapped onto it:
 * the parts closest to the block, with the lengths they share. Alteration
 * layers are merged in (the design carries over as the new block); free-form
 * edits and trims on edges that no longer exist are dropped.
 */
export function convertToParts(p: Project): Project {
  if (p.template.garment === 'parts') return p;
  const design = designParams(p);
  const garment: GarmentParams = { ...DEFAULT_PARTS, ...(PART_STYLE_FOR[p.template.garment] ?? {}) };
  for (const k of SHARED_KEYS) if (Number.isFinite(design[k]) && design[k] > 0 && !(k in (PART_STYLE_FOR[p.template.garment] ?? {}))) garment[k] = design[k];
  const out: Project = {
    ...p,
    template: { id: `${p.template.id}:parts`, name: `${p.template.name} (from parts)`, garment: 'parts', draftVersion: garmentDef('parts').draftVersion },
    garment,
    alterations: [],
  };
  const pattern = draftProject(out);
  out.trims = retargetTrims(p.trims, pattern);
  out.motifs = p.motifs.filter((m) => pattern.pieces.some((pc) => pc.id.split('#')[0] === m.pieceId.split('#')[0]));
  return out;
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
  return applyShapes(withDrawn(projectGarment(p).draft(p.client.measurements, designParams(p)), p.drawn), visibleShapes(p.alterations));
}

/** Fabric for one piece: the Fabric Fill choice for that piece, else the main fabric. */
export function fabricFor(p: Project, pieceId: string): FabricSettings {
  const f = p.pieceFabrics?.[pieceId.split('#')[0]];
  return f ? { ...p.fabric, assetId: f.assetId, repeatWidthMm: f.repeatWidthMm } : p.fabric;
}

export function usedAssetIds(p: Project): string[] {
  const one = (x: { fabric: FabricSettings; pieceFabrics?: Record<string, PieceFabric>; motifs: Motif[]; trims: Trim[]; textureLayers?: TextureLayer[] }) => [
    x.fabric.assetId,
    ...Object.values(x.pieceFabrics ?? {}).map((f) => f.assetId),
    ...x.motifs.map((m) => m.assetId),
    ...x.trims.map((t) => t.assetId),
    ...usedLayerAssets(x),
  ];
  return [...one(p), ...(p.parts ?? []).flatMap(one)];
}

// ---------- ensembles ----------

/** The project as seen when designing one garment of it: index 0 is the main garment, 1.. its parts. */
export function partView(p: Project, index: number): Project {
  const part = index > 0 ? p.parts?.[index - 1] : undefined;
  if (!part) return p;
  return {
    ...p,
    template: { ...p.template, garment: part.garmentType, draftVersion: garmentDef(part.garmentType).draftVersion },
    garment: part.garment,
    alterations: part.alterations,
    fabric: part.fabric,
    pieceFabrics: part.pieceFabrics,
    motifs: part.motifs,
    trims: part.trims,
    textureLayers: part.textureLayers ?? [],
    layerOrder: part.layerOrder ?? {},
    // drawn pieces belong to the main garment
    drawn: undefined,
  };
}

/** Put an edited view (from partView) back into the full project. */
export function writePartView(full: Project, index: number, view: Project): Project {
  const part = index > 0 ? full.parts?.[index - 1] : undefined;
  if (!part) return view;
  const parts = [...(view.parts ?? full.parts ?? [])];
  const at = parts.findIndex((x) => x.id === part.id);
  if (at >= 0)
    parts[at] = { ...parts[at], garmentType: view.template.garment, garment: view.garment, alterations: view.alterations, fabric: view.fabric, pieceFabrics: view.pieceFabrics, motifs: view.motifs, trims: view.trims, textureLayers: view.textureLayers, layerOrder: view.layerOrder };
  return {
    ...view,
    template: full.template,
    garment: full.garment,
    alterations: full.alterations,
    fabric: full.fabric,
    pieceFabrics: full.pieceFabrics,
    motifs: full.motifs,
    trims: full.trims,
    textureLayers: full.textureLayers,
    layerOrder: full.layerOrder,
    drawn: full.drawn,
    parts,
  };
}

/** Garments that can be worn with the main one, with the name each gets in the ensemble. */
export const PART_CHOICES: { type: GarmentType; name: string }[] = [
  { type: 'sokoto', name: 'Sokoto' },
  { type: 'kaftan', name: 'Buba' },
  { type: 'shirt', name: 'Shirt' },
  { type: 'iro-buba', name: 'Iro and buba' },
  { type: 'agbada', name: 'Agbada' },
  { type: 'parts', name: 'Garment from parts' },
];

/**
 * Add a garment to the ensemble, worn under the main one. Trousers go
 * innermost, a shirt goes under any buba or blouse already worn (its narrow
 * sleeves inside their wide ones: worn the other way round the sleeves could
 * only tangle); anything else goes just under the main garment. It starts from
 * its block's defaults in the main garment's fabric. Returns the new
 * project and the part's index for partView.
 */
export function addPart(p: Project, type: GarmentType): { project: Project; index: number } {
  const def = garmentDef(type);
  const base = PART_CHOICES.find((x) => x.type === type)?.name ?? def.name;
  const parts = [...(p.parts ?? [])];
  let id = type as string;
  for (let k = 2; parts.some((x) => x.id === id); k++) id = `${type}${k}`;
  const same = parts.filter((x) => x.garmentType === type).length;
  const part: EnsemblePart = {
    id,
    name: same ? `${base} ${same + 1}` : base,
    garmentType: type,
    garment: structuredClone(def.defaults),
    alterations: [],
    fabric: { ...p.fabric, presetId: type === 'agbada' ? p.fabric.presetId : 'soft-cotton' },
    pieceFabrics: {},
    motifs: [],
    trims: [],
  };
  const top = parts.findIndex((x) => x.garmentType !== 'sokoto' && x.garmentType !== 'shirt');
  const at = type === 'sokoto' ? 0 : type === 'shirt' && top >= 0 ? top : parts.length;
  parts.splice(at, 0, part);
  return { project: { ...p, parts }, index: at + 1 };
}

/** Take a garment out of the ensemble (never the main one). */
export function removePart(p: Project, id: string): Project {
  const parts = (p.parts ?? []).filter((x) => x.id !== id);
  const out: Project = { ...p, parts };
  if (!parts.length) delete out.parts;
  return out;
}

/** Every garment worn, innermost first, each as its own view, with the id prefix its pieces get in 3D. */
export function wornGarments(p: Project): { index: number; prefix: string; name: string; view: Project }[] {
  const parts = p.parts ?? [];
  return [
    ...parts.map((x, i) => ({ index: i + 1, prefix: `${x.id}:`, name: x.name, view: partView(p, i + 1) })),
    { index: 0, prefix: '', name: projectGarment(p).name, view: p },
  ];
}

/** Every garment worn, held against the extra rounds taken (round sleeve, wrist, armhole, thigh). */
export function projectFitChecks(p: Project): FitNote[] {
  const worn = wornGarments(p);
  return worn.flatMap((g) => fitChecks(draftProject(g.view), p.client.measurements, p.client.unit, worn.length > 1 ? g.name.toLowerCase() : ''));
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
  // measurements added later (shoulder to waist, round sleeve…) stay absent: the app estimates them
  p.motifs ??= [];
  p.trims ??= [];
  p.assets ??= {};
  p.avatar ??= { armAngleDeg: 22 };
  for (const x of p.parts ?? []) {
    x.alterations ??= [];
    x.pieceFabrics ??= {};
    x.motifs ??= [];
    x.trims ??= [];
    x.garment = { ...garmentDef(x.garmentType).defaults, ...x.garment };
  }
  return p;
}
