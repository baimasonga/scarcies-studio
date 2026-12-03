// Kaftan block: drop-shoulder body with straight armholes and rectangular-ish
// sleeves, the traditional West African kaftan construction. Drafted from body
// measurements plus separate design ease. All values in millimetres, y down,
// y = 0 at the high point of shoulder (HPS), x = 0 at centre front / back.

import { Measurements } from './measurements';
import { Pattern, PatternPiece, PieceEdge, Seam } from './pattern';
import { ParamInfo, roundAtChest } from './garment';
import { Vec2, v, ellipseArc, lerp, dist } from './geometry';

export const KAFTAN_DRAFT_VERSION = 1;

export type KaftanParams = {
  /** HPS to hem, finished */
  length: number;
  /** added to chest girth: finished chest = chest + chestEase */
  chestEase: number;
  /** extra width at the hem, each side */
  hemFlare: number;
  /** from the body's shoulder point to the cuff edge, finished */
  sleeveLength: number;
  /** finished cuff circumference */
  cuffWidth: number;
  /** full neck opening width */
  neckWidth: number;
  frontNeckDepth: number;
  backNeckDepth: number;
  /** side slit height above hem; 0 = none */
  sideSlit: number;
  /** shoulder seam drop from neck point to armhole */
  shoulderSlope: number;
  /** straight armhole depth; 0 = automatic from chest */
  armholeDepth: number;
  seamAllowance: number;
  hemAllowance: number;
  neckAllowance: number;
};

export const DEFAULT_KAFTAN: KaftanParams = {
  length: 1300,
  chestEase: 200,
  hemFlare: 60,
  sleeveLength: 560,
  cuffWidth: 360,
  neckWidth: 200,
  frontNeckDepth: 120,
  backNeckDepth: 30,
  sideSlit: 250,
  shoulderSlope: 25,
  armholeDepth: 0,
  seamAllowance: 15,
  hemAllowance: 30,
  neckAllowance: 10,
};

export type KaftanParamInfo = ParamInfo;

export const KAFTAN_PARAM_INFO: KaftanParamInfo[] = [
  { key: 'length', label: 'Garment length (HPS to hem)', min: 600, max: 1700, step: 5, group: 'design' },
  { key: 'sleeveLength', label: 'Sleeve length (from shoulder point)', min: 150, max: 800, step: 5, group: 'design' },
  { key: 'cuffWidth', label: 'Cuff circumference', min: 200, max: 700, step: 5, group: 'design' },
  { key: 'neckWidth', label: 'Neck opening width', min: 140, max: 320, step: 5, group: 'design' },
  { key: 'frontNeckDepth', label: 'Front neck depth', min: 40, max: 300, step: 5, group: 'design' },
  { key: 'backNeckDepth', label: 'Back neck depth', min: 10, max: 120, step: 5, group: 'design' },
  { key: 'sideSlit', label: 'Side slit height', min: 0, max: 600, step: 5, group: 'design', note: '0 for a closed side seam' },
  { key: 'hemFlare', label: 'Hem flare (each side)', min: 0, max: 250, step: 5, group: 'design' },
  { key: 'shoulderSlope', label: 'Shoulder slope', min: 0, max: 60, step: 1, group: 'design' },
  { key: 'armholeDepth', label: 'Armhole depth', min: 0, max: 400, step: 5, group: 'design', note: '0 = automatic from chest' },
  { key: 'chestEase', label: 'Chest ease (added to body chest)', min: 0, max: 600, step: 5, group: 'ease' },
  { key: 'seamAllowance', label: 'Seam allowance', min: 0, max: 30, step: 1, group: 'allowance' },
  { key: 'hemAllowance', label: 'Hem allowance', min: 0, max: 60, step: 1, group: 'allowance' },
  { key: 'neckAllowance', label: 'Neckline allowance', min: 0, max: 20, step: 1, group: 'allowance' },
];

export function autoArmholeDepth(m: Measurements, p: KaftanParams) {
  return Math.max(180, (m.chest + p.chestEase) / 8 + 70);
}

export function draftKaftan(m: Measurements, p: KaftanParams): Pattern {
  const W = (roundAtChest(m) + p.chestEase) / 2; // full panel width, front and back each (round a big stomach too)
  const hw = W / 2;
  const nw = p.neckWidth / 2;
  const s = p.shoulderSlope;
  const AH = p.armholeDepth > 0 ? p.armholeDepth : autoArmholeDepth(m, p);
  const L = Math.max(p.length, s + AH + 100);
  const flare = p.hemFlare;
  const slit = Math.min(Math.max(p.sideSlit, 0), L - s - AH - 50);
  const SA = p.seamAllowance;

  const body = (id: string, name: string, neckDepth: number): PatternPiece => {
    const NL = v(-nw, 0);
    const NR = v(nw, 0);
    const SR = v(hw, s);
    const SL = v(-hw, s);
    const AR = v(hw, s + AH);
    const AL = v(-hw, s + AH);
    const HR = v(hw + flare, L);
    const HL = v(-hw - flare, L);
    const sideFrac = slit > 5 ? (L - slit - (s + AH)) / (L - (s + AH)) : 1;
    const TR = lerp(AR, HR, sideFrac);
    const TL = lerp(AL, HL, sideFrac);
    const neck = ellipseArc(v(0, 0), nw, neckDepth, Math.PI, 0, 24);
    neck[0] = NL;
    neck[neck.length - 1] = NR;
    const edges: PieceEdge[] = [
      { id: 'neckline', kind: 'neck', points: neck, allowance: p.neckAllowance },
      { id: 'shoulderR', kind: 'seam', points: [NR, SR], allowance: SA },
      { id: 'armholeR', kind: 'seam', points: [SR, AR], allowance: SA },
      { id: 'sideR', kind: 'seam', points: [AR, TR], allowance: SA },
    ];
    if (slit > 5) edges.push({ id: 'slitR', kind: 'open', points: [TR, HR], allowance: SA });
    edges.push({ id: 'hem', kind: 'hem', points: [HR, HL], allowance: p.hemAllowance });
    if (slit > 5) edges.push({ id: 'slitL', kind: 'open', points: [HL, TL], allowance: SA });
    edges.push(
      { id: 'sideL', kind: 'seam', points: [TL, AL], allowance: SA },
      { id: 'armholeL', kind: 'seam', points: [AL, SL], allowance: SA },
      { id: 'shoulderL', kind: 'seam', points: [SL, NL], allowance: SA },
    );
    const n = id === 'front' ? 1 : 2;
    return {
      id,
      name,
      edges,
      grainline: [v(hw * 0.45, L * 0.3), v(hw * 0.45, L * 0.75)],
      notches: [
        { edgeId: 'armholeR', t: 0.5, count: n },
        { edgeId: 'armholeL', t: 0.5, count: n },
        { edgeId: 'sideR', t: 0.5, count: 1 },
        { edgeId: 'sideL', t: 0.5, count: 1 },
      ],
      cutQuantity: 1,
      mirror: 'single',
      labelAt: v(-hw * 0.45, L * 0.5),
    };
  };

  const front = body('front', 'Front', p.frontNeckDepth);
  const back = body('back', 'Back', p.backNeckDepth);

  // Sleeve: top edge spans the whole armhole (front + back), sewn flat.
  const drop = Math.max(0, hw - m.shoulderWidth / 2);
  const Ls = Math.max(80, p.sleeveLength - drop);
  const cuffHalf = Math.min(p.cuffWidth / 2, AH * 1.6);
  const T0 = v(-AH, 0);
  const TM = v(0, 0);
  const T1 = v(AH, 0);
  const C1 = v(cuffHalf, Ls);
  const C0 = v(-cuffHalf, Ls);
  const sleeve: PatternPiece = {
    id: 'sleeve',
    name: 'Sleeve',
    edges: [
      { id: 'capFront', kind: 'seam', points: [T0, TM], allowance: SA },
      { id: 'capBack', kind: 'seam', points: [TM, T1], allowance: SA },
      { id: 'underarmBack', kind: 'seam', points: [T1, C1], allowance: SA },
      { id: 'cuff', kind: 'hem', points: [C1, C0], allowance: p.hemAllowance },
      { id: 'underarmFront', kind: 'seam', points: [C0, T0], allowance: SA },
    ],
    grainline: [v(0, Ls * 0.25), v(0, Ls * 0.8)],
    notches: [
      { edgeId: 'capFront', t: 0.5, count: 1 },
      { edgeId: 'capBack', t: 0.5, count: 2 },
      { edgeId: 'capBack', t: 0, count: 1 },
    ],
    cutQuantity: 2,
    mirror: 'mirror-pair',
    labelAt: v(0, Ls * 0.55),
  };

  const seams: Seam[] = [];
  const add = (id: string, name: string, a: [string, string, boolean], b: [string, string, boolean], ease = 0) =>
    seams.push({ id, name, a: { piece: a[0], edge: a[1], reversed: a[2] }, b: { piece: b[0], edge: b[1], reversed: b[2] }, ease });
  add('shoulderR', 'Right shoulder', ['front', 'shoulderR', false], ['back', 'shoulderR', false]);
  add('shoulderL', 'Left shoulder', ['front', 'shoulderL', false], ['back', 'shoulderL', false]);
  add('sideR', 'Right side seam', ['front', 'sideR', false], ['back', 'sideR', false]);
  add('sideL', 'Left side seam', ['front', 'sideL', false], ['back', 'sideL', false]);
  // Right sleeve (+x). Front armhole runs shoulder->underarm, cap front runs underarm->top.
  add('armFR', 'Right front armhole', ['front', 'armholeR', false], ['sleeve#R', 'capFront', true]);
  add('armBR', 'Right back armhole', ['back', 'armholeR', false], ['sleeve#R', 'capBack', false]);
  add('armFL', 'Left front armhole', ['front', 'armholeL', false], ['sleeve#L', 'capFront', false]);
  add('armBL', 'Left back armhole', ['back', 'armholeL', false], ['sleeve#L', 'capBack', true]);
  add('underR', 'Right underarm seam', ['sleeve#R', 'underarmBack', false], ['sleeve#R', 'underarmFront', true]);
  add('underL', 'Left underarm seam', ['sleeve#L', 'underarmBack', false], ['sleeve#L', 'underarmFront', true]);

  const sleeveR: PatternPiece = { ...sleeve, id: 'sleeve#R', name: 'Sleeve (right)', cutQuantity: 1 };
  const sleeveL: PatternPiece = { ...sleeve, id: 'sleeve#L', name: 'Sleeve (left)', cutQuantity: 1 };

  return {
    garment: 'kaftan',
    draftVersion: KAFTAN_DRAFT_VERSION,
    // Sewing instances: one sleeve per arm. Print layout collapses them into one
    // "Sleeve, cut 2 as a mirrored pair" (see printablePieces).
    pieces: [front, back, sleeveR, sleeveL],
    seams,
    dimensions: {
      length: L,
      finishedChest: 2 * W,
      panelWidth: W,
      hemWidthPerPanel: W + 2 * flare,
      armholeDepth: AH,
      shoulderDrop: drop,
      sleevePieceLength: Ls,
      sleeveFinishedFromShoulder: Ls + drop,
      cuff: 2 * cuffHalf,
      sideSlit: slit > 5 ? slit : 0,
      frontNeckDepth: p.frontNeckDepth,
      neckOpeningPerimeter: neckPerimeter(nw, p.frontNeckDepth) + neckPerimeter(nw, p.backNeckDepth),
    },
  };
}

function neckPerimeter(nw: number, depth: number) {
  const pts = ellipseArc(v(0, 0), nw, depth, Math.PI, 0, 48);
  let sum = 0;
  for (let i = 1; i < pts.length; i++) sum += dist(pts[i - 1], pts[i]);
  return sum;
}

/** Pieces as they are cut: identical sewing instances merged with a cut count. */
export function printablePieces(p: Pattern): PatternPiece[] {
  const out: PatternPiece[] = [];
  const seen = new Set<string>();
  for (const piece of p.pieces) {
    const base = piece.id.split('#')[0];
    if (seen.has(base)) continue;
    seen.add(base);
    const group = p.pieces.filter((x) => x.id.split('#')[0] === base);
    const count = group.reduce((n, x) => n + x.cutQuantity, 0);
    out.push({ ...piece, id: base, name: group.length > 1 ? piece.name.replace(/ \(.*\)$/, '') : piece.name, cutQuantity: count });
  }
  return out;
}

export function pieceLabelLines(piece: PatternPiece, garmentName = 'Kaftan'): string[] {
  const cut =
    piece.mirror === 'mirror-pair'
      ? `Cut ${piece.cutQuantity} (mirrored pair)`
      : `Cut ${piece.cutQuantity}`;
  return [piece.name.toUpperCase(), garmentName, cut];
}

export type { Vec2 };
