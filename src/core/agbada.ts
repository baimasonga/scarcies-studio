// Agbada: the wide outer robe of the agbada ensemble. Front and back are each
// one broad panel, about as wide as the arms spread, falling to below the
// knee. The top edge runs from the neck out over the arms as one long shoulder
// seam; down each outer edge the top part is left open for the arm, and the
// rest is sewn to the hem. There are no sleeves: the panel width, folded over
// the arms, is the sleeve. All values in millimetres, y down.
//
// It uses the shared piece and edge names (front, back; neckline, shoulderR/L,
// sideR/L, hem) so freehand drafting, seam checks and mirroring work on it.
// The arm openings are openingR and openingL. The large chest pocket is cut
// as its own piece and sewn flat, so it is printed but not draped in 3D.

import { Measurements } from './measurements';
import { Pattern, PatternPiece, PieceEdge, Seam } from './pattern';
import { Vec2, v, ellipseArc, polylineLength } from './geometry';
import { GarmentDef, GarmentParams, Handle, ParamInfo, WarpZone } from './garment';

export const AGBADA_DRAFT_VERSION = 1;

export type AgbadaParams = {
  /** HPS to hem, finished */
  length: number;
  /** full panel width across the arms; 0 = from shoulder width and arm length */
  width: number;
  /** arm opening down the outer edge, from the shoulder corner; 0 = automatic */
  armOpening: number;
  /** how far the shoulder seam drops from the neck to the outer corner */
  shoulderSlope: number;
  neckWidth: number;
  frontNeckDepth: number;
  backNeckDepth: number;
  /** extra width at the hem each side; agbada are usually straight */
  hemFlare: number;
  pocketWidth: number;
  pocketDepth: number;
  /** pocket top below HPS */
  pocketTop: number;
  seamAllowance: number;
  hemAllowance: number;
  neckAllowance: number;
};

export const DEFAULT_AGBADA: AgbadaParams = {
  length: 1350,
  width: 0,
  armOpening: 0,
  shoulderSlope: 60,
  neckWidth: 230,
  frontNeckDepth: 160,
  backNeckDepth: 30,
  hemFlare: 0,
  pocketWidth: 220,
  pocketDepth: 260,
  pocketTop: 260,
  seamAllowance: 15,
  hemAllowance: 30,
  neckAllowance: 10,
};

export const AGBADA_PARAM_INFO: ParamInfo[] = [
  { key: 'length', label: 'Agbada length (HPS to hem)', min: 900, max: 1700, step: 5, group: 'design' },
  { key: 'width', label: 'Panel width (across the arms)', min: 0, max: 2200, step: 10, group: 'design', note: '0 = from shoulder width and arm length' },
  { key: 'armOpening', label: 'Arm opening (down the outer edge)', min: 0, max: 900, step: 5, group: 'design', note: '0 = automatic' },
  { key: 'shoulderSlope', label: 'Shoulder slope (neck to outer corner)', min: 0, max: 200, step: 5, group: 'design' },
  { key: 'neckWidth', label: 'Neck opening width', min: 160, max: 320, step: 5, group: 'design' },
  { key: 'frontNeckDepth', label: 'Front neck depth', min: 60, max: 300, step: 5, group: 'design' },
  { key: 'backNeckDepth', label: 'Back neck depth', min: 10, max: 100, step: 5, group: 'design' },
  { key: 'hemFlare', label: 'Hem flare (each side)', min: 0, max: 200, step: 5, group: 'design' },
  { key: 'pocketWidth', label: 'Chest pocket width', min: 0, max: 350, step: 5, group: 'design', note: '0 for no pocket' },
  { key: 'pocketDepth', label: 'Chest pocket depth', min: 100, max: 400, step: 5, group: 'design' },
  { key: 'pocketTop', label: 'Chest pocket top (below HPS)', min: 150, max: 500, step: 5, group: 'design' },
  { key: 'seamAllowance', label: 'Seam allowance', min: 0, max: 30, step: 1, group: 'allowance' },
  { key: 'hemAllowance', label: 'Hem allowance (hem and arm openings)', min: 0, max: 60, step: 1, group: 'allowance' },
  { key: 'neckAllowance', label: 'Neckline allowance', min: 0, max: 20, step: 1, group: 'allowance' },
];

/** About wrist to wrist with the arms out, less a hand's width each side. */
export const autoAgbadaWidth = (m: Measurements) => m.shoulderWidth + 2 * m.armLength * 0.85;
/** Room for the arm to come through, plus a generous drop: a third of the length, at least 450. */
export const autoArmOpening = (m: Measurements, p: AgbadaParams) => Math.max(450, Math.min(0.4 * p.length, m.armLength * 0.9));

export function draftAgbada(m: Measurements, params: GarmentParams): Pattern {
  const p = { ...DEFAULT_AGBADA, ...params } as AgbadaParams;
  const W = p.width > 0 ? p.width : autoAgbadaWidth(m);
  const hw = W / 2;
  const nw = p.neckWidth / 2;
  const s = p.shoulderSlope;
  const L = Math.max(p.length, 600);
  const AO = Math.min(p.armOpening > 0 ? p.armOpening : autoArmOpening(m, p), L - s - 200);
  const flare = p.hemFlare;
  const SA = p.seamAllowance;

  const panel = (id: 'front' | 'back', name: string, neckDepth: number): PatternPiece => {
    const NR = v(nw, 0);
    const CR = v(hw, s); // outer shoulder corner
    const OR = v(hw, s + AO); // bottom of the arm opening
    const HR = v(hw + flare, L);
    const neck = ellipseArc(v(0, 0), nw, neckDepth, Math.PI, 0, 24);
    neck[0] = v(-nw, 0);
    neck[neck.length - 1] = NR;
    const mx = (q: Vec2) => v(-q.x, q.y);
    const edges: PieceEdge[] = [
      { id: 'neckline', kind: 'neck', points: neck, allowance: p.neckAllowance },
      { id: 'shoulderR', kind: 'seam', points: [NR, CR], allowance: SA },
      { id: 'openingR', kind: 'open', points: [CR, OR], allowance: p.hemAllowance },
      { id: 'sideR', kind: 'seam', points: [OR, HR], allowance: SA },
      { id: 'hem', kind: 'hem', points: [HR, mx(HR)], allowance: p.hemAllowance },
      { id: 'sideL', kind: 'seam', points: [mx(HR), mx(OR)], allowance: SA },
      { id: 'openingL', kind: 'open', points: [mx(OR), mx(CR)], allowance: p.hemAllowance },
      { id: 'shoulderL', kind: 'seam', points: [mx(CR), v(-nw, 0)], allowance: SA },
    ];
    const n = id === 'front' ? 1 : 2;
    const piece: PatternPiece = {
      id,
      name,
      edges,
      grainline: [v(hw * 0.3, L * 0.3), v(hw * 0.3, L * 0.75)],
      notches: [
        { edgeId: 'shoulderR', t: 0.35, count: n },
        { edgeId: 'shoulderL', t: 0.65, count: n },
        { edgeId: 'sideR', t: 0, count: 1 },
        { edgeId: 'sideL', t: 1, count: 1 },
      ],
      cutQuantity: 1,
      mirror: 'single',
      labelAt: v(-hw * 0.45, L * 0.55),
    };
    if (id === 'front' && p.pocketWidth > 0) {
      // the pocket sits on the wearer's left chest (the right of the flat front, seen from outside)
      const x0 = Math.max(nw + 30, 150), x1 = x0 + p.pocketWidth, y0 = p.pocketTop, y1 = p.pocketTop + p.pocketDepth;
      piece.marks = [{ kind: 'placement', pts: [v(x0, y0), v(x1, y0), v(x1, y1), v(x0, y1), v(x0, y0)], label: 'Pocket placement' }];
    }
    return piece;
  };
  const front = panel('front', 'Agbada front', p.frontNeckDepth);
  const back = panel('back', 'Agbada back', p.backNeckDepth);

  const pieces: PatternPiece[] = [front, back];
  if (p.pocketWidth > 0) {
    const PW = p.pocketWidth, PD = p.pocketDepth;
    pieces.push({
      id: 'pocket',
      name: 'Chest pocket',
      edges: [
        { id: 'top', kind: 'open', points: [v(-PW / 2, 0), v(PW / 2, 0)], allowance: p.hemAllowance },
        { id: 'endR', kind: 'open', points: [v(PW / 2, 0), v(PW / 2, PD)], allowance: SA },
        { id: 'bottom', kind: 'open', points: [v(PW / 2, PD), v(-PW / 2, PD)], allowance: SA },
        { id: 'endL', kind: 'open', points: [v(-PW / 2, PD), v(-PW / 2, 0)], allowance: SA },
      ],
      grainline: [v(-PW * 0.25, PD * 0.2), v(-PW * 0.25, PD * 0.8)],
      notches: [],
      cutQuantity: 1,
      mirror: 'single',
      labelAt: v(PW * 0.1, PD * 0.45),
      flatOnly: true,
      appliedTo: { piece: 'front', places: [{ dx: Math.max(nw + 30, 150) + PW / 2, dy: p.pocketTop }] },
    });
  }

  const seams: Seam[] = [];
  const add = (id: string, name: string, a: string, b = a) =>
    seams.push({ id, name, a: { piece: 'front', edge: a, reversed: false }, b: { piece: 'back', edge: b, reversed: false }, ease: 0 });
  add('shoulderR', 'Right shoulder', 'shoulderR');
  add('shoulderL', 'Left shoulder', 'shoulderL');
  add('sideR', 'Right side seam', 'sideR');
  add('sideL', 'Left side seam', 'sideL');

  const neckPer = polylineLength(front.edges[0].points) + polylineLength(back.edges[0].points);
  return {
    garment: 'agbada',
    draftVersion: AGBADA_DRAFT_VERSION,
    pieces,
    seams,
    dimensions: {
      length: L,
      finishedChest: 2 * W,
      panelWidth: W,
      hemWidthPerPanel: W + 2 * flare,
      armOpening: AO,
      // the outer edge is where an arm comes through: the solver lays no sleeves
      armholeDepth: AO,
      shoulderDrop: 0,
      sleevePieceLength: 0,
      sleeveFinishedFromShoulder: 0,
      cuff: 0,
      frontNeckDepth: p.frontNeckDepth,
      neckOpeningPerimeter: neckPer,
      pocketWidth: p.pocketWidth,
      sideSlit: 0,
    },
  };
}

function agbadaHandles(pattern: Pattern, p: GarmentParams): Handle[] {
  const D = pattern.dimensions;
  const out: Handle[] = [];
  for (const id of ['front', 'back']) {
    const neck = id === 'front' ? 'frontNeckDepth' : 'backNeckDepth';
    out.push(
      { id: `${id}:hem`, pieceId: id, at: v(0, D.length), axis: 'y', param: 'length', factor: 1, label: 'Hem: drag down to lengthen the agbada' },
      { id: `${id}:edge`, pieceId: id, at: v(D.panelWidth / 2, p.shoulderSlope + D.armOpening / 2), axis: 'x', param: 'width', factor: 2, label: 'Outer edge: drag out to widen across the arms' },
      { id: `${id}:opening`, pieceId: id, at: v(D.panelWidth / 2, p.shoulderSlope + D.armOpening), axis: 'y', param: 'armOpening', factor: 1, label: 'Arm opening: drag down to open further' },
      { id: `${id}:neck`, pieceId: id, at: v(0, p[neck]), axis: 'y', param: neck, factor: 1, label: 'Neckline: drag down to deepen' },
      { id: `${id}:neckWidth`, pieceId: id, at: v(p.neckWidth / 2, 0), axis: 'x', param: 'neckWidth', factor: 2, label: 'Neck point: drag out to widen the neck' },
    );
  }
  return out;
}

function agbadaWarp(pieceId: string): WarpZone | null {
  if (pieceId === 'pocket') return { param: 'pocketWidth', factor: 1, name: 'pocket width' };
  return { param: 'width', factor: 2, name: 'width across the arms' };
}

export const AGBADA: GarmentDef = {
  id: 'agbada',
  name: 'Agbada',
  draftVersion: AGBADA_DRAFT_VERSION,
  defaults: DEFAULT_AGBADA,
  params: AGBADA_PARAM_INFO,
  shortLabels: {
    length: 'Length',
    width: 'Width',
    armOpening: 'Arm opening',
    shoulderSlope: 'Shoulder slope',
    neckWidth: 'Neck width',
    frontNeckDepth: 'Front neck',
    backNeckDepth: 'Back neck',
    hemFlare: 'Hem flare',
    pocketWidth: 'Pocket width',
    pocketDepth: 'Pocket depth',
    pocketTop: 'Pocket height',
  },
  draft: draftAgbada,
  handles: agbadaHandles,
  warpZone: agbadaWarp,
  autoValues: (m, params) => {
    const p = { ...DEFAULT_AGBADA, ...params } as AgbadaParams;
    return { width: autoAgbadaWidth(m), armOpening: autoArmOpening(m, p) };
  },
};
