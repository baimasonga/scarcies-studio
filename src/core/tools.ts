// Geometry behind the canvas tools. Pure functions, so the mapping from a
// drag or a click to a pattern change is unit tested, not hidden in the UI.

import { GarmentParams, Handle, WarpZone } from './garment';
import { Pattern, PatternPiece, sewingLoop, edgeLength } from './pattern';
import { Vec2, v, distToSegment, pointInPolygon } from './geometry';

export type ToolId = 'reshape' | 'point' | 'hand' | 'tape' | 'fill' | 'stamp' | 'pen' | 'dart' | 'warp' | 'colourway' | 'draw' | 'scissors' | 'sew';

export interface ToolInfo {
  id: ToolId;
  key: string;
  name: string;
  /** the tool it borrows from in a photo editor */
  like: string;
  /** the workroom tool it stands for */
  workroom: string;
  hint: string;
}

export const TOOLS: ToolInfo[] = [
  { id: 'reshape', key: 'V', name: 'Reshape', like: 'Move / direct select', workroom: 'Pattern master and pencil', hint: 'Drag a round handle to change the pattern: hem, side seam, neck, sleeve end, cuff, flare. Each drag becomes an alteration layer. Drag a dashed motif circle to move it.' },
  { id: 'point', key: 'A', name: 'Direct Select', like: 'Direct Selection', workroom: 'Pattern master: truing a line', hint: 'Drag any point to move it; drag a curve handle to shape the curve; drag a line to move it parallel (Shift: any direction). Click a line or point to type an exact length, angle or position. Arrow keys nudge a point 1 mm (Shift: 10 mm).' },
  { id: 'hand', key: 'H', name: 'Pan', like: 'Hand', workroom: 'Sliding the paper on the table', hint: 'Drag to slide the cutting mat. Scroll to zoom. Hold Space with any tool to pan.' },
  { id: 'tape', key: 'M', name: 'Tape measure', like: 'Ruler', workroom: 'Tape measure', hint: 'Drag between two points for a straight measurement. Click a seam line to read its sewing length.' },
  { id: 'fill', key: 'F', name: 'Fabric Fill', like: 'Paint bucket', workroom: 'Laying fabric on the piece', hint: 'Pick a fabric in the bar above, then click a piece to cut it from that fabric. Alt-click a piece to return it to the main fabric.' },
  { id: 'colourway', key: 'C', name: 'Colourway', like: 'Gradient map / replace colour', workroom: 'Ordering the same print in another colourway', hint: 'Pick a palette in the bar above, then click a piece to recolour the fabric it is cut from. Alt-click a piece to go back to the original colours.' },
  { id: 'stamp', key: 'S', name: 'Motif Stamp', like: 'Stamp', workroom: 'Embroidery hoop placement', hint: 'Pick a motif in the bar above, then click on a piece to place it. Use Reshape to move it afterwards.' },
  { id: 'pen', key: 'P', name: 'Seam Pen', like: 'Pen', workroom: 'Tailor\'s chalk and French curve', hint: 'Click a line to add a point there; keep the button down and drag to pull out a curve. Click an added point to delete it. Alt-click any point to switch it between a sharp corner and a smooth curve.' },
  { id: 'dart', key: 'D', name: 'Dart', like: 'Pen (adding a wedge)', workroom: 'Folding and pinning a dart', hint: 'Click any line to add a dart there, square to the line. Drag the dart\'s point to make it longer or tilt it. Type its exact width, length, angle and place in the inspector. Click inside a piece, away from its lines, for a fish-eye dart: pointed at both ends and widest at the waist, to take in a dress with no waist seam. With Mirror on, the other half gets one too.' },
  { id: 'draw', key: 'B', name: 'Draw Piece', like: 'Pen / shape tools', workroom: 'Tailor\'s chalk on the cloth', hint: 'Draw your own pattern piece on the mat, no library needed. Pen: click points and click the first point to close (drag to pull a curve). Freehand: draw the outline in one stroke. Rectangle and Ellipse: drag. Drag a point of a drawn piece to move it, Alt-click it to make it sharp or smooth, click its line to add a point, drag inside it to move the piece.' },
  { id: 'scissors', key: 'X', name: 'Scissors', like: 'Slice / knife', workroom: 'Cutting along a chalk line', hint: 'Drag across a drawn piece, straight or curved, to cut it in two: a bodice from a skirt, a yoke from a front, a length of fabric into panels. The cut line becomes a new raw edge.' },
  { id: 'sew', key: 'N', name: 'Sew', like: 'Join paths', workroom: 'Pinning two edges to sew', hint: 'Click one line, then the line it sews to: any line of any piece, drawn or drafted. Sewn lines are numbered alike and drape together in the fitting mirror. Flip or unpick a seam in the piece\'s properties.' },
  { id: 'warp', key: 'W', name: 'Fit Warp', like: 'Liquify', workroom: 'Pinning in or letting out at a fitting', hint: 'Drag sideways inside a piece to let out (outwards) or take in (inwards). Upper body changes chest ease, lower body the hem flare, sleeve the cuff.' },
];

export const toolByKey = (key: string) => TOOLS.find((t) => t.key.toLowerCase() === key.toLowerCase());

export const basePieceId = (id: string) => id.split('#')[0];

// ---------- Reshape handles ----------

export type { Handle, WarpZone };

/** Handles sit on the right half of each piece (the left half mirrors it). */
/** Kaftan Reshape handles. Other garments define their own (GarmentDef.handles). */
export function reshapeHandles(pattern: Pattern, design: GarmentParams): Handle[] {
  const D = pattern.dimensions;
  const hw = D.panelWidth / 2;
  const s = design.shoulderSlope;
  const out: Handle[] = [];
  for (const id of ['front', 'back']) {
    const neck = id === 'front' ? 'frontNeckDepth' : 'backNeckDepth';
    out.push(
      { id: `${id}:hem`, pieceId: id, at: v(0, D.length), axis: 'y', param: 'length', factor: 1, label: 'Hem: drag down to lengthen' },
      { id: `${id}:side`, pieceId: id, at: v(hw, s + D.armholeDepth), axis: 'x', param: 'chestEase', factor: 4, label: 'Side seam: drag out to add chest ease' },
      { id: `${id}:flare`, pieceId: id, at: v(hw + design.hemFlare, D.length), axis: 'x', param: 'hemFlare', factor: 1, label: 'Hem corner: drag out to add flare' },
      { id: `${id}:neck`, pieceId: id, at: v(0, id === 'front' ? design.frontNeckDepth : design.backNeckDepth), axis: 'y', param: neck, factor: 1, label: 'Neckline: drag down to deepen' },
      { id: `${id}:neckWidth`, pieceId: id, at: v(design.neckWidth / 2, 0), axis: 'x', param: 'neckWidth', factor: 2, label: 'Neck point: drag out to widen the neck' },
    );
  }
  const sleeve = pattern.pieces.find((p) => p.id === 'sleeve#R');
  if (sleeve) {
    out.push(
      { id: 'sleeve:end', pieceId: 'sleeve#R', at: v(0, D.sleevePieceLength), axis: 'y', param: 'sleeveLength', factor: 1, label: 'Sleeve end: drag down to lengthen' },
      { id: 'sleeve:cuff', pieceId: 'sleeve#R', at: v(D.cuff / 2, D.sleevePieceLength), axis: 'x', param: 'cuffWidth', factor: 2, label: 'Cuff: drag out to widen' },
    );
  }
  return out;
}

/** Parameter change for a drag of `drag` mm (piece coordinates). Rounded to 1 mm. */
export function handleDelta(h: Handle, drag: Vec2): number {
  return Math.round((h.axis === 'x' ? drag.x : drag.y) * h.factor);
}

// ---------- Fit Warp ----------

/** Which part of the garment a warp stroke starting at `p` (piece coordinates) acts on. */
export function warpZone(pieceId: string, p: Vec2, pattern: Pattern, design: GarmentParams): WarpZone | null {
  const D = pattern.dimensions;
  if (basePieceId(pieceId) === 'sleeve') return { param: 'cuffWidth', factor: 2, name: 'sleeve width at the cuff' };
  const underarm = design.shoulderSlope + D.armholeDepth;
  const split = underarm + (D.length - underarm) * 0.35;
  if (p.y < split) return { param: 'chestEase', factor: 4, name: 'chest' };
  return { param: 'hemFlare', factor: 1, name: 'hem' };
}

/** Outward drag lets out, inward takes in, on either side of the centre line. */
export function warpDelta(zone: WarpZone, start: Vec2, now: Vec2): number {
  const side = start.x >= 0 ? 1 : -1;
  return Math.round((now.x - start.x) * side * zone.factor);
}

// ---------- Tape measure ----------

/** The sewing edge under a point, with its length, for the Tape measure. */
export function edgeAt(piece: PatternPiece, p: Vec2, tolerance = 15): { id: string; length: number } | null {
  let best: { id: string; length: number; d: number } | null = null;
  for (const e of piece.edges) {
    for (let i = 1; i < e.points.length; i++) {
      const d = distToSegment(p, e.points[i - 1], e.points[i]);
      if (d <= tolerance && (!best || d < best.d)) best = { id: e.id, length: edgeLength(e), d };
    }
  }
  return best && { id: best.id, length: best.length };
}

export const EDGE_NAMES: Record<string, string> = {
  neckline: 'Neckline',
  necklineL: 'Neckline (left of the placket)',
  necklineR: 'Neckline (right of the placket)',
  neckFrontR: 'Collar edge (right front neck)',
  neckFrontL: 'Collar edge (left front neck)',
  neckBack: 'Collar edge (back neck)',
  top: 'Top edge',
  bottom: 'Bottom edge',
  shoulderR: 'Shoulder seam',
  shoulderL: 'Shoulder seam',
  armholeR: 'Armhole',
  armholeL: 'Armhole',
  sideR: 'Side seam',
  sideL: 'Side seam',
  slitR: 'Slit edge',
  slitL: 'Slit edge',
  hem: 'Hem',
  waist: 'Waist (drawstring casing)',
  outseam: 'Outside leg seam',
  inseam: 'Inside leg seam',
  crotch: 'Crotch seam',
  openingR: 'Arm opening',
  openingL: 'Arm opening',
  waistline: 'Wrapper top (tied at the waist)',
  endR: 'End',
  endL: 'End',
  capFront: 'Sleeve head (front half)',
  capBack: 'Sleeve head (back half)',
  underarmBack: 'Underarm seam',
  underarmFront: 'Underarm seam',
  cuff: 'Sleeve end (cuff)',
};

export function insidePiece(piece: PatternPiece, p: Vec2) {
  return pointInPolygon(p, sewingLoop(piece));
}
