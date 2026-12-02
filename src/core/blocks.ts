// Workshop blocks: a workshop's own tried and tested starting points.
// A block is a garment design (the block plus every visible alteration, and
// any free-form shape edits) saved under a name, optionally with the client
// it was fitted on. New projects can start from it like a template, and blocks
// can be exported to a file to move them to another computer in the workshop.
// Fabric, prints, motifs and trims are not part of a block: a block is about
// the cut.

import { GarmentType, GarmentParams } from './garment';
import { garmentDef } from './garments';
import { Measurements, DEFAULT_MEASUREMENTS } from './measurements';
import { ShapeEdits, isEmptyShape } from './shape';
import { visibleShapes, newId } from './layers';
import { Asset, BUNDLED_TEMPLATES, Project, designParams, newProjectFromTemplate } from './project';

export interface WorkshopBlock {
  id: string;
  name: string;
  /** the tailor's own note: who it suits, what was changed */
  note: string;
  savedAt: string;
  garmentType: GarmentType;
  /** the drafting version it was saved with (older drafts may differ slightly) */
  draftVersion: number;
  /** the design: block plus visible alterations; 0 = automatic from the body stays 0 */
  garment: GarmentParams;
  /** free-form point and curve edits, if any */
  shape?: ShapeEdits;
  /** the client it was fitted on; absent for a standard (house) block */
  client?: { name: string; measurements: Measurements };
}

export interface BlockLibrary {
  version: 1;
  blocks: WorkshopBlock[];
}

export const BLOCKS_FORMAT = 'scarcies-studio-blocks';
export const EMPTY_BLOCKS: BlockLibrary = { version: 1, blocks: [] };

/** The garment open in a project, saved as a block. */
export function blockFromProject(p: Project, name: string, note = '', keepClient = true): WorkshopBlock {
  const shape = visibleShapes(p.alterations);
  return {
    id: newId('blk'),
    name: name.trim() || `${p.template.name} block`,
    note: note.trim(),
    savedAt: new Date().toISOString(),
    garmentType: p.template.garment,
    draftVersion: garmentDef(p.template.garment).draftVersion,
    garment: structuredClone(designParams(p)),
    ...(isEmptyShape(shape) ? {} : { shape: structuredClone(shape) }),
    ...(keepClient ? { client: { name: p.client.name, measurements: { ...p.client.measurements } } } : {}),
  };
}

/**
 * A new project from a block. The block's design is the new project's block
 * (shape edits come in as one layer named after the block). The body is the
 * block's client when it has one, otherwise the standard measurements; the
 * fabric is the plain fabric of the garment's first template.
 */
export function projectFromBlock(b: WorkshopBlock, assets: Asset[]): Project {
  const base = BUNDLED_TEMPLATES.find((t) => t.garmentType === b.garmentType && !t.parts) ?? BUNDLED_TEMPLATES[0];
  const clientName = b.client?.name ?? 'New client';
  const p = newProjectFromTemplate({ ...base, motifs: [], trims: [] }, assets, clientName);
  p.name = `${b.name}, ${clientName}`;
  p.template = { id: `block:${b.id}`, name: b.name, garment: b.garmentType, draftVersion: garmentDef(b.garmentType).draftVersion };
  p.client.measurements = { ...DEFAULT_MEASUREMENTS, ...(b.client?.measurements ?? {}) };
  p.garment = { ...garmentDef(b.garmentType).defaults, ...structuredClone(b.garment) };
  if (b.shape && !isEmptyShape(b.shape)) p.alterations = [{ id: newId('alt'), name: `Shape from block "${b.name}"`, visible: true, tool: 'pen', deltas: {}, shape: structuredClone(b.shape) }];
  return p;
}

export function serializeBlocks(lib: BlockLibrary): string {
  return JSON.stringify({ format: BLOCKS_FORMAT, ...lib }, null, 1);
}

const isBlock = (x: any): x is WorkshopBlock =>
  typeof x?.id === 'string' && typeof x.name === 'string' && garmentDef(x.garmentType).id === x.garmentType && !!x.garment && typeof x.garment === 'object' && Object.values(x.garment).every((v) => typeof v === 'number' && Number.isFinite(v));

/** Reads a blocks file into `into`; blocks whose id is already there are skipped. */
export function mergeBlocks(into: BlockLibrary, text: string): { library: BlockLibrary; added: number } {
  let raw: any;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('This file is not a Scarcies Studio blocks file (not valid JSON).');
  }
  if (raw?.format !== BLOCKS_FORMAT || !Array.isArray(raw.blocks)) throw new Error('This file is not a Scarcies Studio blocks file.');
  const out: BlockLibrary = { version: 1, blocks: [...into.blocks] };
  let added = 0;
  for (const b of raw.blocks) {
    if (!isBlock(b) || out.blocks.some((x) => x.id === b.id)) continue;
    out.blocks.push({ ...b, note: typeof b.note === 'string' ? b.note : '', savedAt: typeof b.savedAt === 'string' ? b.savedAt : new Date().toISOString() });
    added++;
  }
  return { library: out, added };
}
