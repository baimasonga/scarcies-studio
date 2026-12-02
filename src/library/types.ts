// The built-in design library: fabrics (materials), print designs, motifs and
// colour palettes. Every print and motif is drawn by code in this folder from
// a palette, so any of them can be re-coloured ("colourways") and nothing is
// copied from a manufacturer's catalogue. Users can add their own palettes,
// fabric photos and motif images; those live in the user library on this
// computer and are embedded into a project file when used.

export type Region = 'West Africa' | 'Central Africa' | 'East Africa' | 'Southern Africa' | 'North Africa' | 'Pan-African';

export interface Palette {
  id: string;
  name: string;
  /** first colour is the ground; the rest are used in order by the generators */
  colors: string[];
  region: Region;
  tradition: string;
  tags: string[];
  note: string;
  user?: boolean;
}

/** An SVG tile drawn from a palette. Tiles repeat seamlessly in both directions. */
export interface Tile {
  svg: string;
  width: number;
  height: number;
}

export type PrintGenerator = (colors: string[], seed: number) => Tile;
export type MotifGenerator = (colors: string[], seed: number) => Tile;
export type TrimGenerator = (colors: string[], seed: number) => Tile;

export interface PrintDesign {
  id: string;
  name: string;
  /** design family, e.g. "Wax print", "Strip weave", "Resist dye" */
  family: string;
  region: Region;
  /** generator key in prints.ts; absent for user photos */
  generator?: string;
  seed: number;
  defaultPalette: string;
  /** real width of one tile on the cloth, mm */
  repeatMm: number;
  tags: string[];
  note: string;
  /** user prints: the photo itself */
  dataUrl?: string;
  widthPx?: number;
  heightPx?: number;
  user?: boolean;
}

export interface MotifDesign {
  id: string;
  name: string;
  family: string;
  region: Region;
  generator?: string;
  seed: number;
  defaultPalette: string;
  /** suggested placed width, mm */
  widthMm: number;
  tags: string[];
  note: string;
  dataUrl?: string;
  widthPx?: number;
  heightPx?: number;
  user?: boolean;
}

/** Embroidery: a motif worked in thread, with how it is stitched and where it usually goes. */
export interface EmbroideryDesign extends MotifDesign {
  /** stitches used, in words, for the tech sheet */
  stitch: string;
  /** where it usually goes; 'neck' designs hang below the front neckline, 'pocket' sits on a pocket mark */
  placement: ('neck' | 'chest' | 'pocket' | 'back' | 'sleeve' | 'hem')[];
}

/** A trim sewn along an edge, drawn as a strip that repeats along its length. */
export interface TrimDesign {
  id: string;
  name: string;
  /** Braid, Cord, Lace, Fringe, Beading, Woven band, Printed tape, Embroidered band */
  family: string;
  region: Region;
  generator?: string;
  seed: number;
  defaultPalette: string;
  /** usual width on the garment, mm */
  widthMm: number;
  tags: string[];
  note: string;
  /** user trims: a photo of the trim lying flat, running left to right */
  dataUrl?: string;
  widthPx?: number;
  heightPx?: number;
  user?: boolean;
}

export interface Material {
  id: string;
  name: string;
  aka: string[];
  region: Region;
  fibre: string;
  construction: string;
  /** typical weight, grams per square metre */
  weightGsm: [number, number];
  /** typical bolt / strip width, cm */
  widthCm: [number, number];
  /** cloth-simulation preset id (sim/solver.ts) */
  drapeId: string;
  /** print design shown for this material by default */
  printId: string;
  uses: string[];
  care: string;
  tags: string[];
  note: string;
}

export interface UserLibrary {
  version: 1;
  palettes: Palette[];
  prints: PrintDesign[];
  motifs: MotifDesign[];
  /** photos of trims the tailor buys (braid, lace, ribbon from the market) */
  trims: TrimDesign[];
}
