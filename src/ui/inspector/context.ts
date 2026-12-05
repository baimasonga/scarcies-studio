// What the Properties panel needs from the studio: the open garment, its drafted
// pattern, and the actions that edit them. App builds one of these each render.
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import type { Project, Asset, Motif } from '../../core/project';
import type { GarmentDef, GarmentParams } from '../../core/garment';
import type { Alteration } from '../../core/layers';
import type { Diagnostics, Pattern } from '../../core/pattern';
import type { ResolvedNode, ShapeEdits, ShapeOptions } from '../../core/shape';
import type { MeasurementGroup, Unit } from '../../core/measurements';
import type { FitNote } from '../../core/fitCheck';
import type { BlockLibrary } from '../../core/blocks';
import type { MannequinData } from '../../sim/mannequin';
import type { FABRIC_PRESETS } from '../../sim/solver';
import type { Selection, ShapeFn } from '../Canvas';
import type { LibTab } from '../LibraryBrowser';
import type { Notice, TrimSpot } from '../app/helpers';
import type { TextureActions } from '../app/textureActions';

export interface InspectorCtx {
  project: Project;
  garment: GarmentDef;
  /** the block's parameters with the visible alterations added */
  design: GarmentParams;
  pattern: Pattern;
  /** the pattern before freehand shape edits */
  basePattern: Pattern;
  shapesAll: ShapeEdits;
  nodes: Record<string, ResolvedNode[][]>;
  diagnostics: Diagnostics;
  mProblems: string[];
  /** notes on how the pattern sits on the body (ease at chest, sleeve length...) */
  fitNotes: FitNote[];
  /** the optional measurement group opened by hand or by the command palette */
  openMeasure: MeasurementGroup | null;
  setOpenMeasure: (g: MeasurementGroup | null) => void;
  mannequins: MannequinData | null;
  fabricPhysics: (typeof FABRIC_PRESETS)[number];
  fabricAssets: Asset[];
  trimSpots: TrimSpot[];
  trimChoice: { asset: Asset; widthMm: number };
  hiddenPieces: Set<string>;
  blocks: BlockLibrary;
  blockForm: { name: string; note: string; keepClient: boolean } | null;
  shapeOpts: ShapeOptions;
  edgeAnchor: 'start' | 'end';
  unit: Unit;
  /** a length in the client's units */
  f: (mm: number) => string;
  /** a signed length (+1.5 cm) in the client's units */
  fs: (mm: number) => string;

  update: (fn: (p: Project) => Project, label?: string, key?: string) => void;
  setSelection: (s: Selection) => void;
  setNotice: (n: Notice | null) => void;
  setLibTab: (t: LibTab | null) => void;
  setPartsTab: (t: 'build' | 'outfits' | null) => void;
  setBlockForm: (f: { name: string; note: string; keepClient: boolean } | null) => void;
  setShapeOpts: (o: ShapeOptions) => void;
  setEdgeAnchor: Dispatch<SetStateAction<'start' | 'end'>>;
  changeBlocks: (lib: BlockLibrary) => void;
  /** the client book: the card this project's client is linked to, and its actions */
  clientBook: { linkedName?: string; open(): void; save(): void; quote(): void };
  newProject: (templateId: string) => void;
  importFabric: () => void;
  findAsset: (id: string) => Asset | undefined;
  paletteSelect: (value: string, onPick: (id: string) => void, testId?: string) => ReactNode;
  recolourMain: (palId: string) => void;
  recolourMotif: (motifId: string, palId: string) => void;
  onFill: (pieceId: string, reset: boolean) => void;
  togglePiece: (id: string) => void;
  toggleAlteration: (id: string) => void;
  setAlteration: (id: string, fn: (a: Alteration) => void, label: string, key?: string) => void;
  setMotif: (id: string, fn: (m: Motif) => void, label?: string, key?: string) => void;
  deleteSelected: () => void;
  /** the texture layer stacks: add, change, reorder, delete */
  tex: TextureActions;
  shapeOnce: (label: string, fn: ShapeFn, key?: string) => void;
  editDart: (base: string, id: string, label: string, fn: (s: ShapeEdits | undefined) => ShapeEdits, key?: string) => void;
  addDartOn: (base: string, edgeId: string, t?: number) => void;
}
