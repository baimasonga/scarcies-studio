// The sketchbook: fashion illustrations and flats, drawn by hand over a
// croquis (a fashion figure) or a flat template. Each page is a stack of
// picture layers (PNG data URLs) the size of the page; the figure underneath is
// drawn in code (ui/sketch/croquis.ts), so it is never saved into the picture.

export type FigureId = 'woman' | 'man' | 'client' | 'flat-top' | 'flat-dress' | 'flat-trousers' | 'none';

export const FIGURES: { id: FigureId; name: string; note: string }[] = [
  { id: 'woman', name: 'Woman, fashion figure', note: 'Nine heads tall, the usual fashion croquis' },
  { id: 'man', name: 'Man, fashion figure', note: 'Nine heads tall, broad shoulders' },
  { id: 'client', name: "Client's own figure", note: 'True to the measurements on the Measure stage' },
  { id: 'flat-top', name: 'Flat: top or kaftan', note: 'Front and back outline for a technical flat' },
  { id: 'flat-dress', name: 'Flat: dress', note: 'Front and back, shoulder to ankle' },
  { id: 'flat-trousers', name: 'Flat: trousers or sokoto', note: 'Front and back, waist to ankle' },
  { id: 'none', name: 'Blank paper', note: 'No figure' },
];

export const PAGE_W = 1200;
export const PAGE_H = 1700;

export interface SketchLayer {
  id: string;
  name: string;
  visible: boolean;
  /** 0..1 */
  opacity: number;
  /** 'multiply' lets marker colour sit under the pencil lines */
  blend: 'normal' | 'multiply';
  /** the picture, a PNG data URL; absent while empty */
  png?: string;
}

export interface SketchPage {
  id: string;
  name: string;
  figure: FigureId;
  /** 0..1, how strongly the figure shows */
  figureOpacity: number;
  paper: string;
  layers: SketchLayer[];
}

export interface SketchBook {
  pages: SketchPage[];
}

let n = 0;
export const sketchId = (p: string) => `${p}${Date.now().toString(36).slice(-5)}${(++n).toString(36)}`;

export function newLayer(name: string, blend: SketchLayer['blend'] = 'normal'): SketchLayer {
  return { id: sketchId('l'), name, visible: true, opacity: 1, blend };
}

export function newPage(name: string, figure: FigureId = 'woman'): SketchPage {
  // the way an illustrator works: colour under the lines, a rough sketch over the figure
  return {
    id: sketchId('pg'),
    name,
    figure,
    figureOpacity: 0.45,
    paper: '#fbf8f1',
    layers: [newLayer('Colour', 'multiply'), newLayer('Lines'), newLayer('Rough sketch')],
  };
}

export const emptyBook = (): SketchBook => ({ pages: [newPage('Sketch 1')] });

/** A brush the sketchbook offers: how it lays down colour. */
export type BrushId = 'pencil' | 'ink' | 'marker' | 'brush' | 'eraser' | 'fill' | 'line' | 'picker';

export const BRUSHES: { id: BrushId; key: string; name: string; hint: string; size: number }[] = [
  { id: 'pencil', key: 'P', name: 'Pencil', hint: 'Light grey lines for a rough sketch. Press harder (pen tablet) for darker lines.', size: 3 },
  { id: 'ink', key: 'I', name: 'Fine liner', hint: 'Clean, smooth ink lines that thin at the ends: the final outline.', size: 4 },
  { id: 'marker', key: 'M', name: 'Marker', hint: 'Flat, see-through colour like an alcohol marker. Overlaps darken; lines stay visible on a Colour layer.', size: 26 },
  { id: 'brush', key: 'B', name: 'Soft brush', hint: 'Soft, watery colour for shading and folds. Builds up as you go over it.', size: 34 },
  { id: 'eraser', key: 'E', name: 'Eraser', hint: 'Rubs out on the layer you are on.', size: 24 },
  { id: 'fill', key: 'G', name: 'Fill', hint: 'Fills an area closed by lines on any layer: with colour, or with a fabric print at its real scale.', size: 0 },
  { id: 'line', key: 'L', name: 'Straight line', hint: 'Drag a straight line: seams, hems, a centre front.', size: 3 },
  { id: 'picker', key: 'K', name: 'Colour picker', hint: 'Click the drawing to pick up a colour.', size: 0 },
];

/** Colours an African fashion designer reaches for first, plus skin tones for the figure. */
export const SKETCH_COLOURS = [
  '#1b1b1b', '#5b5b5b', '#ffffff', '#b22222', '#e85d04', '#f4c542', '#2b9348', '#0b6e4f',
  '#1d3557', '#3a86ff', '#6a4c93', '#d4a373', '#7f4f24', '#c9184a', '#ffb703', '#40916c',
];
export const SKIN_TONES = ['#4a2c1d', '#5c3a21', '#7a4a2a', '#8d5524', '#a8693f', '#c68642', '#e0ac69', '#f1c27d'];
