// Iro and buba: a fitted blouse (buba) with set-in sleeves, worn over a
// wrapper (iro) tied at the waist. All values in millimetres, y down. The
// blouse uses the kaftan's piece and edge names (front, back, sleeve; neckline,
// shoulder, armhole, side, hem; capFront, capBack, underarm, cuff) so the
// canvas tools, freehand drafting and seam checks work on it unchanged.
//
// Blouse: front and back are drafted on the same side seam, shaped from the
// chest at the underarm to the waist and the hip (body + ease at each), so the
// side seams match by construction. The fit comes from the side seams; there
// are no darts in this version. The sleeve head is solved so each half is the
// length of its armhole plus a little ease, the way a tailor walks the
// sleeve head against the armhole.
//
// Wrapper: one rectangle of cloth, hemmed all round. It is not sewn: in 3D its
// top edge is held round the waist, as if tied, and the rest hangs.

import { Measurements } from './measurements';
import { Pattern, PatternPiece, PieceEdge, Seam } from './pattern';
import { Vec2, v, ellipseArc, polylineLength } from './geometry';
import { GarmentDef, GarmentParams, Handle, ParamInfo, WarpZone, bodyDepths, roundAtWaist } from './garment';

export const IRO_BUBA_DRAFT_VERSION = 1;

export type IroBubaParams = {
  /** blouse, HPS to hem, finished */
  length: number;
  chestEase: number;
  waistEase: number;
  hipEase: number;
  neckWidth: number;
  frontNeckDepth: number;
  backNeckDepth: number;
  shoulderSlope: number;
  /** 0 = automatic from chest */
  armholeDepth: number;
  /** from the shoulder point to the sleeve hem, finished */
  sleeveLength: number;
  cuffWidth: number;
  /** extra length in the sleeve head over the armhole, eased in */
  sleeveEase: number;
  wrapperWidth: number;
  wrapperLength: number;
  seamAllowance: number;
  hemAllowance: number;
  neckAllowance: number;
};

export const DEFAULT_IRO_BUBA: IroBubaParams = {
  length: 600,
  chestEase: 80,
  // the blouse is worn over the wrapper, so waist and hip ease include it
  waistEase: 120,
  hipEase: 160,
  neckWidth: 180,
  frontNeckDepth: 110,
  backNeckDepth: 25,
  shoulderSlope: 45,
  armholeDepth: 0,
  sleeveLength: 300,
  cuffWidth: 320,
  sleeveEase: 20,
  wrapperWidth: 1800,
  wrapperLength: 1000,
  seamAllowance: 15,
  hemAllowance: 25,
  neckAllowance: 10,
};

export const IRO_BUBA_PARAM_INFO: ParamInfo[] = [
  { key: 'length', label: 'Blouse length (HPS to hem)', min: 380, max: 900, step: 5, group: 'design' },
  { key: 'sleeveLength', label: 'Sleeve length (from shoulder point)', min: 120, max: 700, step: 5, group: 'design' },
  { key: 'cuffWidth', label: 'Sleeve hem circumference', min: 200, max: 600, step: 5, group: 'design' },
  { key: 'neckWidth', label: 'Neck opening width', min: 130, max: 300, step: 5, group: 'design' },
  { key: 'frontNeckDepth', label: 'Front neck depth', min: 40, max: 250, step: 5, group: 'design' },
  { key: 'backNeckDepth', label: 'Back neck depth', min: 10, max: 150, step: 5, group: 'design' },
  { key: 'shoulderSlope', label: 'Shoulder slope', min: 10, max: 70, step: 1, group: 'design' },
  { key: 'armholeDepth', label: 'Armhole depth', min: 0, max: 300, step: 5, group: 'design', note: '0 = automatic from chest' },
  { key: 'wrapperWidth', label: 'Wrapper width (round the body)', min: 1200, max: 2600, step: 10, group: 'design' },
  { key: 'wrapperLength', label: 'Wrapper length (waist to hem)', min: 500, max: 1300, step: 5, group: 'design' },
  { key: 'chestEase', label: 'Chest ease (added to body chest)', min: 0, max: 300, step: 5, group: 'ease' },
  { key: 'waistEase', label: 'Waist ease (added to body waist)', min: 0, max: 300, step: 5, group: 'ease' },
  { key: 'hipEase', label: 'Hip ease (added to body hip)', min: 0, max: 300, step: 5, group: 'ease' },
  { key: 'sleeveEase', label: 'Sleeve head ease', min: 0, max: 50, step: 1, group: 'ease', note: 'Extra length in the sleeve head, eased into the armhole' },
  { key: 'seamAllowance', label: 'Seam allowance', min: 0, max: 30, step: 1, group: 'allowance' },
  { key: 'hemAllowance', label: 'Hem allowance', min: 0, max: 60, step: 1, group: 'allowance' },
  { key: 'neckAllowance', label: 'Neckline allowance', min: 0, max: 20, step: 1, group: 'allowance' },
];

export function autoBubaArmhole(m: Measurements, p: IroBubaParams) {
  return Math.max(150, (m.chest + p.chestEase) / 8 + 60);
}

export function cubic(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, steps = 16): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
    out.push(v(a * p0.x + b * p1.x + c * p2.x + d * p3.x, a * p0.y + b * p1.y + c * p2.y + d * p3.y));
  }
  return out;
}

/** Smooth curve through the points (Catmull-Rom), sampled `per` times per span. */
export function smoothThrough(pts: Vec2[], per = 6): Vec2[] {
  if (pts.length < 3) return pts;
  const out: Vec2[] = [pts[0]];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let k = 1; k <= per; k++) {
      const t = k / per, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push(v(f(p0.x, p1.x, p2.x, p3.x), f(p0.y, p1.y, p2.y, p3.y)));
    }
  }
  return out;
}

export const mirrorX = (pts: Vec2[]) => pts.map((p) => v(-p.x, p.y)).reverse();

export function draftIroBuba(m: Measurements, params: GarmentParams): Pattern {
  const p = { ...DEFAULT_IRO_BUBA, ...params } as IroBubaParams;
  const D = bodyDepths(m);
  const s = p.shoulderSlope;
  const AH = p.armholeDepth > 0 ? p.armholeDepth : autoBubaArmhole(m, p);
  const yU = s + AH; // underarm
  const nw = p.neckWidth / 2;
  const sp = Math.max(nw + 40, m.shoulderWidth / 2); // shoulder point x
  const cw = Math.max(sp + 15, (m.chest + p.chestEase) / 4); // quarter chest at the underarm
  const yW = Math.max(yU + 40, D.waist);
  const ww = (roundAtWaist(m) + p.waistEase) / 4;
  const yH = Math.max(yW + 60, D.hip);
  const hw = (m.hip + p.hipEase) / 4;
  const L = Math.max(p.length, yU + 80);
  const SA = p.seamAllowance;

  // half-width of the side seam at the hem
  const hemW = L <= yW ? cw + (ww - cw) * ((L - yU) / (yW - yU)) : L <= yH ? ww + (hw - ww) * ((L - yW) / (yH - yW)) : hw;
  const sideKnots: Vec2[] = [v(cw, yU)];
  if (yW < L - 20) sideKnots.push(v(ww, yW));
  if (yH < L - 20) sideKnots.push(v(hw, yH));
  sideKnots.push(v(hemW, L));
  const sideR = smoothThrough(sideKnots);

  const bodice = (id: 'front' | 'back', name: string, neckDepth: number): PatternPiece => {
    const NR = v(nw, 0);
    const SR = v(sp, s);
    const U = v(cw, yU);
    // armhole: drops nearly straight from the shoulder point, then turns out
    // to the underarm; the front scoops deeper than the back
    const scoop = id === 'front' ? 0.12 : 0.05;
    const armR = cubic(SR, v(sp - AH * scoop, s + AH * 0.5), v(sp + (cw - sp) * (id === 'front' ? 0.15 : 0.35), yU), U);
    const neck = ellipseArc(v(0, 0), nw, neckDepth, Math.PI, 0, 24);
    neck[0] = v(-nw, 0);
    neck[neck.length - 1] = NR;
    const HR = sideR[sideR.length - 1];
    const edges: PieceEdge[] = [
      { id: 'neckline', kind: 'neck', points: neck, allowance: p.neckAllowance },
      { id: 'shoulderR', kind: 'seam', points: [NR, SR], allowance: SA },
      { id: 'armholeR', kind: 'seam', points: armR, allowance: SA },
      { id: 'sideR', kind: 'seam', points: sideR, allowance: SA },
      { id: 'hem', kind: 'hem', points: [HR, v(-HR.x, HR.y)], allowance: p.hemAllowance },
      { id: 'sideL', kind: 'seam', points: mirrorX(sideR), allowance: SA },
      { id: 'armholeL', kind: 'seam', points: mirrorX(armR), allowance: SA },
      { id: 'shoulderL', kind: 'seam', points: [v(-sp, s), v(-nw, 0)], allowance: SA },
    ];
    const n = id === 'front' ? 1 : 2;
    return {
      id,
      name,
      edges,
      grainline: [v(cw * 0.45, yU), v(cw * 0.45, L * 0.85)],
      notches: [
        { edgeId: 'armholeR', t: 0.6, count: n },
        { edgeId: 'armholeL', t: 0.4, count: n },
        { edgeId: 'sideR', t: Math.min(0.9, (yW - yU) / Math.max(1, L - yU)), count: 1 },
        { edgeId: 'sideL', t: 1 - Math.min(0.9, (yW - yU) / Math.max(1, L - yU)), count: 1 },
      ],
      cutQuantity: 1,
      mirror: 'single',
      labelAt: v(-cw * 0.4, (yU + L) / 2),
    };
  };
  const front = bodice('front', 'Blouse front', p.frontNeckDepth);
  const back = bodice('back', 'Blouse back', p.backNeckDepth);
  const armF = polylineLength(front.edges.find((e) => e.id === 'armholeR')!.points);
  const armB = polylineLength(back.edges.find((e) => e.id === 'armholeR')!.points);

  // Sleeve head: cap height about a third of the armhole round; each half's
  // width is solved so its curve is the armhole half plus half the ease.
  const CH = Math.min(AH * 0.85, (armF + armB) * 0.3);
  const capHalf = (w: number, side: -1 | 1) =>
    side < 0 ? cubic(v(-w, CH), v(-w * 0.55, CH), v(-w * 0.4, 0), v(0, 0)) : cubic(v(0, 0), v(w * 0.4, 0), v(w * 0.55, CH), v(w, CH));
  const solveW = (target: number, side: -1 | 1) => {
    let lo = 10, hi = 600;
    for (let i = 0; i < 50; i++) {
      const mid = (lo + hi) / 2;
      if (polylineLength(capHalf(mid, side)) < target) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  };
  const ease = p.sleeveEase / 2;
  const wF = solveW(armF + ease, -1);
  const wB = solveW(armB + ease, 1);
  const SL = Math.max(CH + 60, p.sleeveLength);
  const mid = (wB - wF) / 2;
  const c = Math.min(p.cuffWidth / 2, (wF + wB) / 2);
  const capF = capHalf(wF, -1);
  const capB = capHalf(wB, 1);
  const sleeve: PatternPiece = {
    id: 'sleeve',
    name: 'Sleeve',
    edges: [
      { id: 'capFront', kind: 'seam', points: capF, allowance: SA },
      { id: 'capBack', kind: 'seam', points: capB, allowance: SA },
      { id: 'underarmBack', kind: 'seam', points: [v(wB, CH), v(mid + c, SL)], allowance: SA },
      { id: 'cuff', kind: 'hem', points: [v(mid + c, SL), v(mid - c, SL)], allowance: p.hemAllowance },
      { id: 'underarmFront', kind: 'seam', points: [v(mid - c, SL), v(-wF, CH)], allowance: SA },
    ],
    grainline: [v(0, CH + 10), v(0, SL * 0.85)],
    notches: [
      { edgeId: 'capFront', t: 0.4, count: 1 },
      { edgeId: 'capBack', t: 0.6, count: 2 },
      { edgeId: 'capBack', t: 0, count: 1 },
    ],
    cutQuantity: 2,
    mirror: 'mirror-pair',
    labelAt: v(mid, (CH + SL) / 2),
  };

  // Wrapper
  const WW = p.wrapperWidth / 2;
  const WL = p.wrapperLength;
  const H = p.hemAllowance;
  const wrapper: PatternPiece = {
    id: 'wrapper',
    name: 'Wrapper (iro)',
    edges: [
      { id: 'waistline', kind: 'open', points: [v(-WW, 0), v(WW, 0)], allowance: H },
      { id: 'endR', kind: 'open', points: [v(WW, 0), v(WW, WL)], allowance: H },
      { id: 'hem', kind: 'hem', points: [v(WW, WL), v(-WW, WL)], allowance: H },
      { id: 'endL', kind: 'open', points: [v(-WW, WL), v(-WW, 0)], allowance: H },
    ],
    grainline: [v(0, WL * 0.2), v(0, WL * 0.8)],
    notches: [{ edgeId: 'waistline', t: 0.5, count: 1 }],
    cutQuantity: 1,
    mirror: 'single',
    labelAt: v(0, WL * 0.45),
  };

  const seams: Seam[] = [];
  const add = (id: string, name: string, a: [string, string, boolean], b: [string, string, boolean], ease = 0) =>
    seams.push({ id, name, a: { piece: a[0], edge: a[1], reversed: a[2] }, b: { piece: b[0], edge: b[1], reversed: b[2] }, ease });
  add('shoulderR', 'Right shoulder', ['front', 'shoulderR', false], ['back', 'shoulderR', false]);
  add('shoulderL', 'Left shoulder', ['front', 'shoulderL', false], ['back', 'shoulderL', false]);
  add('sideR', 'Right side seam', ['front', 'sideR', false], ['back', 'sideR', false]);
  add('sideL', 'Left side seam', ['front', 'sideL', false], ['back', 'sideL', false]);
  add('armFR', 'Right front armhole', ['front', 'armholeR', false], ['sleeve#R', 'capFront', true], ease);
  add('armBR', 'Right back armhole', ['back', 'armholeR', false], ['sleeve#R', 'capBack', false], ease);
  add('armFL', 'Left front armhole', ['front', 'armholeL', false], ['sleeve#L', 'capFront', false], ease);
  add('armBL', 'Left back armhole', ['back', 'armholeL', false], ['sleeve#L', 'capBack', true], ease);
  add('underR', 'Right underarm seam', ['sleeve#R', 'underarmBack', false], ['sleeve#R', 'underarmFront', true]);
  add('underL', 'Left underarm seam', ['sleeve#L', 'underarmBack', false], ['sleeve#L', 'underarmFront', true]);

  const sleeveR: PatternPiece = { ...sleeve, id: 'sleeve#R', name: 'Sleeve (right)', cutQuantity: 1 };
  const sleeveL: PatternPiece = { ...sleeve, id: 'sleeve#L', name: 'Sleeve (left)', cutQuantity: 1 };
  const neckPer = (d: number) => polylineLength(ellipseArc(v(0, 0), nw, d, Math.PI, 0, 48));

  return {
    garment: 'iro-buba',
    draftVersion: IRO_BUBA_DRAFT_VERSION,
    pieces: [front, back, sleeveR, sleeveL, wrapper],
    seams,
    anchors: [{ piece: 'wrapper', edge: 'waistline', note: 'Tied round the waist' }],
    dimensions: {
      length: L,
      finishedChest: 4 * cw,
      finishedWaist: L > yW ? 4 * ww : 0,
      finishedHip: L > yH ? 4 * hw : 0,
      panelWidth: 2 * cw,
      hemWidthPerPanel: 2 * hemW,
      armholeDepth: AH,
      shoulderDrop: 0,
      sleeveAttachHalf: sp,
      sleeveHalfWidth: (wF + wB) / 2,
      capHeight: CH,
      sleevePieceLength: SL,
      sleeveFinishedFromShoulder: SL,
      cuff: 2 * c,
      frontNeckDepth: p.frontNeckDepth,
      neckOpeningPerimeter: neckPer(p.frontNeckDepth) + neckPer(p.backNeckDepth),
      wrapperWidth: p.wrapperWidth,
      wrapperLength: WL,
      waistDepth: yW,
    },
  };
}

function bubaHandles(pattern: Pattern, p: GarmentParams): Handle[] {
  const D = pattern.dimensions;
  const front = pattern.pieces.find((x) => x.id === 'front');
  const side = front?.edges.find((e) => e.id === 'sideR')?.points ?? [];
  const at = (y: number) => {
    // side seam x at height y
    let best = side[0] ?? v(D.panelWidth / 2, y);
    for (const q of side) if (Math.abs(q.y - y) < Math.abs(best.y - y)) best = q;
    return best;
  };
  const out: Handle[] = [];
  for (const id of ['front', 'back']) {
    const neck = id === 'front' ? 'frontNeckDepth' : 'backNeckDepth';
    out.push(
      { id: `${id}:hem`, pieceId: id, at: v(0, D.length), axis: 'y', param: 'length', factor: 1, label: 'Hem: drag down to lengthen the blouse' },
      { id: `${id}:side`, pieceId: id, at: v(D.panelWidth / 2, p.shoulderSlope + D.armholeDepth), axis: 'x', param: 'chestEase', factor: 4, label: 'Underarm: drag out to add chest ease' },
      { id: `${id}:neck`, pieceId: id, at: v(0, p[neck]), axis: 'y', param: neck, factor: 1, label: 'Neckline: drag down to deepen' },
      { id: `${id}:neckWidth`, pieceId: id, at: v(p.neckWidth / 2, 0), axis: 'x', param: 'neckWidth', factor: 2, label: 'Neck point: drag out to widen the neck' },
    );
    if (D.finishedWaist > 0) out.push({ id: `${id}:waist`, pieceId: id, at: at(D.waistDepth), axis: 'x', param: 'waistEase', factor: 4, label: 'Waist: drag out to loosen, in to take in' });
    if (D.finishedHip > 0) out.push({ id: `${id}:hip`, pieceId: id, at: side[side.length - 1] ?? v(0, D.length), axis: 'x', param: 'hipEase', factor: 4, label: 'Hip: drag out to loosen, in to take in' });
  }
  if (pattern.pieces.some((x) => x.id === 'sleeve#R')) {
    out.push(
      { id: 'sleeve:end', pieceId: 'sleeve#R', at: v(0, D.sleevePieceLength), axis: 'y', param: 'sleeveLength', factor: 1, label: 'Sleeve end: drag down to lengthen' },
      { id: 'sleeve:cuff', pieceId: 'sleeve#R', at: v(D.cuff / 2, D.sleevePieceLength), axis: 'x', param: 'cuffWidth', factor: 2, label: 'Sleeve hem: drag out to widen' },
    );
  }
  if (pattern.pieces.some((x) => x.id === 'wrapper')) {
    out.push(
      { id: 'wrapper:hem', pieceId: 'wrapper', at: v(0, D.wrapperLength), axis: 'y', param: 'wrapperLength', factor: 1, label: 'Wrapper hem: drag down to lengthen' },
      { id: 'wrapper:end', pieceId: 'wrapper', at: v(D.wrapperWidth / 2, D.wrapperLength / 2), axis: 'x', param: 'wrapperWidth', factor: 2, label: 'Wrapper end: drag out for more wrap' },
    );
  }
  return out;
}

function bubaWarp(pieceId: string, at: Vec2, pattern: Pattern, p: GarmentParams): WarpZone | null {
  const D = pattern.dimensions;
  const base = pieceId.split('#')[0];
  if (base === 'sleeve') return { param: 'cuffWidth', factor: 2, name: 'sleeve width at the hem' };
  if (base === 'wrapper') return { param: 'wrapperWidth', factor: 2, name: 'wrapper width' };
  const underarm = p.shoulderSlope + D.armholeDepth;
  if (at.y < (underarm + D.waistDepth) / 2) return { param: 'chestEase', factor: 4, name: 'chest' };
  if (at.y < (D.waistDepth + D.length) / 2 || D.finishedHip === 0) return { param: 'waistEase', factor: 4, name: 'waist' };
  return { param: 'hipEase', factor: 4, name: 'hip' };
}

export const IRO_BUBA: GarmentDef = {
  id: 'iro-buba',
  name: 'Iro and buba',
  draftVersion: IRO_BUBA_DRAFT_VERSION,
  defaults: DEFAULT_IRO_BUBA,
  params: IRO_BUBA_PARAM_INFO,
  shortLabels: {
    length: 'Blouse length',
    chestEase: 'Chest ease',
    waistEase: 'Waist ease',
    hipEase: 'Hip ease',
    sleeveLength: 'Sleeve length',
    cuffWidth: 'Sleeve hem',
    sleeveEase: 'Sleeve ease',
    neckWidth: 'Neck width',
    frontNeckDepth: 'Front neck',
    backNeckDepth: 'Back neck',
    shoulderSlope: 'Shoulder slope',
    armholeDepth: 'Armhole',
    wrapperWidth: 'Wrapper width',
    wrapperLength: 'Wrapper length',
  },
  draft: draftIroBuba,
  handles: bubaHandles,
  warpZone: bubaWarp,
  autoValues: (m, p) => ({ armholeDepth: autoBubaArmhole(m, { ...DEFAULT_IRO_BUBA, ...p } as IroBubaParams) }),
};

