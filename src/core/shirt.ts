// Contemporary long-sleeve African shirt: a straight, hip-length shirt with a
// mandarin (stand) collar, a half placket at the centre front, set-in long
// sleeves finished with buttoned cuffs, and side slits at the hem. All values
// in millimetres, y down.
//
// The body uses the same piece and edge names as the other blocks (front,
// back, sleeve; shoulder, armhole, side, slit, hem; capFront, capBack,
// underarm, cuff) so the canvas tools, freehand drafting and seam checks work
// on it unchanged. The front neckline is split at the centre front
// (necklineL, necklineR), where the placket opens and the collar's two ends
// meet.
//
// The collar stand's sewing edge is cut into three parts that match the
// right front, back and left front necklines, so the collar is the neckline's
// length by construction. Each cuff is the finished wrist round; the button
// overlap is added outside its sewing line, and the sleeve end is wider than
// the cuff by the pleats that are folded in when it is set.
//
// The placket strips are sewn flat over the slash at the centre front, so they
// are cut and printed but left out of the 3D drape.

import { Measurements } from './measurements';
import { Pattern, PatternPiece, PieceEdge, Seam } from './pattern';
import { Vec2, v, ellipseArc, polylineLength, splitAtLengths } from './geometry';
import { GarmentDef, GarmentParams, Handle, ParamInfo, WarpZone, bodyDepths, roundAtWaist } from './garment';
import { cubic, mirrorX, smoothThrough } from './iroBuba';

export const SHIRT_DRAFT_VERSION = 1;

export type ShirtParams = {
  /** HPS to hem, finished */
  length: number;
  chestEase: number;
  waistEase: number;
  hipEase: number;
  /** 0 = from the neck measurement */
  neckWidth: number;
  /** 0 = from the neck measurement */
  frontNeckDepth: number;
  backNeckDepth: number;
  shoulderSlope: number;
  /** 0 = automatic from chest */
  armholeDepth: number;
  /** shoulder point to the cuff edge, finished; 0 = from arm length */
  sleeveLength: number;
  /** finished cuff round */
  cuffWidth: number;
  cuffDepth: number;
  /** extra width at the sleeve end, folded into pleats at the cuff */
  cuffPleats: number;
  sleeveEase: number;
  collarHeight: number;
  /** how far the collar ends rise above the straight line, a gentle curve so it hugs the neck */
  collarCurve: number;
  placketLength: number;
  placketWidth: number;
  buttons: number;
  sideSlit: number;
  seamAllowance: number;
  hemAllowance: number;
  neckAllowance: number;
  /** cuff and collar button overlap */
  overlap: number;
};

export const DEFAULT_SHIRT: ShirtParams = {
  length: 760,
  chestEase: 120,
  waistEase: 200,
  hipEase: 120,
  neckWidth: 0,
  frontNeckDepth: 0,
  backNeckDepth: 20,
  shoulderSlope: 45,
  armholeDepth: 0,
  sleeveLength: 0,
  cuffWidth: 240,
  cuffDepth: 60,
  cuffPleats: 40,
  sleeveEase: 20,
  collarHeight: 35,
  collarCurve: 10,
  placketLength: 220,
  placketWidth: 30,
  buttons: 4,
  sideSlit: 100,
  seamAllowance: 15,
  hemAllowance: 25,
  neckAllowance: 10,
  overlap: 20,
};

export const SHIRT_PARAM_INFO: ParamInfo[] = [
  { key: 'length', label: 'Shirt length (HPS to hem)', min: 550, max: 1100, step: 5, group: 'design' },
  { key: 'sleeveLength', label: 'Sleeve length (shoulder point to cuff edge)', min: 0, max: 800, step: 5, group: 'design', note: '0 = from arm length' },
  { key: 'cuffWidth', label: 'Cuff round (finished)', min: 160, max: 360, step: 5, group: 'design' },
  { key: 'cuffDepth', label: 'Cuff depth', min: 30, max: 120, step: 5, group: 'design' },
  { key: 'cuffPleats', label: 'Pleats at the cuff', min: 0, max: 100, step: 5, group: 'design', note: 'Extra sleeve width folded into pleats' },
  { key: 'collarHeight', label: 'Collar stand height', min: 20, max: 60, step: 1, group: 'design' },
  { key: 'collarCurve', label: 'Collar curve', min: 0, max: 25, step: 1, group: 'design', note: 'How far the collar ends rise so it hugs the neck' },
  { key: 'placketLength', label: 'Front placket length', min: 120, max: 400, step: 5, group: 'design' },
  { key: 'placketWidth', label: 'Front placket width', min: 20, max: 50, step: 1, group: 'design' },
  { key: 'buttons', label: 'Placket buttons', min: 2, max: 7, step: 1, group: 'design', note: 'A count, not mm' },
  { key: 'sideSlit', label: 'Side slit height', min: 0, max: 250, step: 5, group: 'design', note: '0 for a closed side seam' },
  { key: 'neckWidth', label: 'Neck opening width', min: 0, max: 260, step: 5, group: 'design', note: '0 = from the neck measurement' },
  { key: 'frontNeckDepth', label: 'Front neck depth', min: 0, max: 150, step: 5, group: 'design', note: '0 = from the neck measurement' },
  { key: 'backNeckDepth', label: 'Back neck depth', min: 10, max: 60, step: 1, group: 'design' },
  { key: 'shoulderSlope', label: 'Shoulder slope', min: 10, max: 70, step: 1, group: 'design' },
  { key: 'armholeDepth', label: 'Armhole depth', min: 0, max: 320, step: 5, group: 'design', note: '0 = automatic from chest' },
  { key: 'chestEase', label: 'Chest ease (added to body chest)', min: 40, max: 300, step: 5, group: 'ease' },
  { key: 'waistEase', label: 'Waist ease (added to body waist)', min: 40, max: 400, step: 5, group: 'ease' },
  { key: 'hipEase', label: 'Hip ease (added to body hip)', min: 40, max: 300, step: 5, group: 'ease' },
  { key: 'sleeveEase', label: 'Sleeve head ease', min: 0, max: 50, step: 1, group: 'ease', note: 'Extra length in the sleeve head, eased into the armhole' },
  { key: 'seamAllowance', label: 'Seam allowance', min: 0, max: 30, step: 1, group: 'allowance' },
  { key: 'hemAllowance', label: 'Hem allowance', min: 0, max: 60, step: 1, group: 'allowance' },
  { key: 'neckAllowance', label: 'Neckline allowance', min: 0, max: 20, step: 1, group: 'allowance' },
  { key: 'overlap', label: 'Button overlap (cuff, collar)', min: 10, max: 40, step: 1, group: 'allowance' },
];

export const shirtNeckHalfWidth = (m: Measurements, p: ShirtParams) => (p.neckWidth > 0 ? p.neckWidth / 2 : m.neck / 6 + 10);
export const shirtFrontNeckDepth = (m: Measurements, p: ShirtParams) => (p.frontNeckDepth > 0 ? p.frontNeckDepth : m.neck / 6 + 15);
export const autoShirtArmhole = (m: Measurements, p: ShirtParams) => Math.max(170, (m.chest + p.chestEase) / 8 + 70);
export const autoShirtSleeve = (m: Measurements) => m.armLength + 30;

/** Split a polyline where it crosses height y (it runs downward). */
export function splitAtY(pts: Vec2[], y: number): [Vec2[], Vec2[]] {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    if (a.y <= y && b.y >= y && b.y > a.y) {
      const t = (y - a.y) / (b.y - a.y);
      const p = v(a.x + (b.x - a.x) * t, y);
      return [[...pts.slice(0, i), p], [p, ...pts.slice(i)]];
    }
  }
  return [pts, [pts[pts.length - 1], pts[pts.length - 1]]];
}

export function draftShirt(m: Measurements, params: GarmentParams): Pattern {
  const p = { ...DEFAULT_SHIRT, ...params } as ShirtParams;
  const D = bodyDepths(m);
  const s = p.shoulderSlope;
  const AH = p.armholeDepth > 0 ? p.armholeDepth : autoShirtArmhole(m, p);
  const yU = s + AH;
  const nw = shirtNeckHalfWidth(m, p);
  const fd = shirtFrontNeckDepth(m, p);
  const sp = Math.max(nw + 50, m.shoulderWidth / 2 + 10); // a shirt shoulder sits just past the bone
  const cw = Math.max(sp + 15, (m.chest + p.chestEase) / 4);
  const yW = Math.max(yU + 40, D.waist);
  const ww = (roundAtWaist(m) + p.waistEase) / 4;
  const yH = Math.max(yW + 60, D.hip);
  const hw = (m.hip + p.hipEase) / 4;
  const L = Math.max(p.length, yU + 120);
  const SA = p.seamAllowance;
  const slit = Math.min(Math.max(p.sideSlit, 0), L - yU - 60);

  const hemW = L <= yW ? cw + (ww - cw) * ((L - yU) / (yW - yU)) : L <= yH ? ww + (hw - ww) * ((L - yW) / (yH - yW)) : hw;
  const knots: Vec2[] = [v(cw, yU)];
  if (yW < L - 20) knots.push(v(ww, yW));
  if (yH < L - 20) knots.push(v(hw, yH));
  knots.push(v(hemW, L));
  const sideFull = smoothThrough(knots);
  const [sideR, slitR] = slit > 5 ? splitAtY(sideFull, L - slit) : [sideFull, null];

  const bodice = (id: 'front' | 'back', name: string): PatternPiece => {
    const NR = v(nw, 0);
    const SR = v(sp, s);
    const U = v(cw, yU);
    const scoop = id === 'front' ? 0.12 : 0.05;
    const armR = cubic(SR, v(sp - AH * scoop, s + AH * 0.5), v(sp + (cw - sp) * (id === 'front' ? 0.15 : 0.35), yU), U);
    const depth = id === 'front' ? fd : p.backNeckDepth;
    const neck = ellipseArc(v(0, 0), nw, depth, Math.PI, 0, 24);
    neck[0] = v(-nw, 0);
    neck[neck.length - 1] = NR;
    neck[12] = v(0, depth);
    const HR = (slitR ?? sideR)[(slitR ?? sideR).length - 1];
    const neckEdges: PieceEdge[] =
      id === 'front'
        ? [
            { id: 'necklineL', kind: 'neck', points: neck.slice(0, 13), allowance: p.neckAllowance },
            { id: 'necklineR', kind: 'neck', points: neck.slice(12), allowance: p.neckAllowance },
          ]
        : [{ id: 'neckline', kind: 'neck', points: neck, allowance: p.neckAllowance }];
    const edges: PieceEdge[] = [
      ...neckEdges,
      { id: 'shoulderR', kind: 'seam', points: [NR, SR], allowance: SA },
      { id: 'armholeR', kind: 'seam', points: armR, allowance: SA },
      { id: 'sideR', kind: 'seam', points: sideR, allowance: SA },
      ...(slitR ? [{ id: 'slitR', kind: 'open' as const, points: slitR, allowance: SA }] : []),
      { id: 'hem', kind: 'hem', points: [HR, v(-HR.x, HR.y)], allowance: p.hemAllowance },
      ...(slitR ? [{ id: 'slitL', kind: 'open' as const, points: mirrorX(slitR), allowance: SA }] : []),
      { id: 'sideL', kind: 'seam', points: mirrorX(sideR), allowance: SA },
      { id: 'armholeL', kind: 'seam', points: mirrorX(armR), allowance: SA },
      { id: 'shoulderL', kind: 'seam', points: [v(-sp, s), v(-nw, 0)], allowance: SA },
    ];
    const n = id === 'front' ? 1 : 2;
    const sideT = Math.min(0.9, (yW - yU) / Math.max(1, L - slit - yU));
    const piece: PatternPiece = {
      id,
      name,
      edges,
      grainline: [v(cw * 0.45, yU), v(cw * 0.45, L * 0.85)],
      notches: [
        { edgeId: 'armholeR', t: 0.6, count: n },
        { edgeId: 'armholeL', t: 0.4, count: n },
        { edgeId: 'sideR', t: sideT, count: 1 },
        { edgeId: 'sideL', t: 1 - sideT, count: 1 },
        ...(id === 'back' ? [{ edgeId: 'neckline', t: 0.5, count: 1 as const }] : []),
      ],
      cutQuantity: 1,
      mirror: 'single',
      labelAt: v(-cw * 0.4, (yU + L) / 2),
    };
    if (id === 'front') piece.marks = [{ kind: 'slash', pts: [v(0, fd), v(0, fd + p.placketLength)], label: 'Placket slash' }];
    return piece;
  };
  const front = bodice('front', 'Shirt front');
  const back = bodice('back', 'Shirt back');
  const armF = polylineLength(front.edges.find((e) => e.id === 'armholeR')!.points);
  const armB = polylineLength(back.edges.find((e) => e.id === 'armholeR')!.points);

  // Sleeve: cap solved to the armhole plus ease, as for the buba; a shirt cap
  // is a little lower so the arm moves.
  const CH = Math.min(AH * 0.75, (armF + armB) * 0.27);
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
  const total = p.sleeveLength > 0 ? p.sleeveLength : autoShirtSleeve(m);
  const SL = Math.max(CH + 100, total - p.cuffDepth);
  const mid = (wB - wF) / 2;
  const c = Math.min((p.cuffWidth + p.cuffPleats) / 2, (wF + wB) / 2);
  const slashX = mid + c * 0.5; // sleeve placket, on the back half in line with the little finger
  const sleeve: PatternPiece = {
    id: 'sleeve',
    name: 'Sleeve',
    edges: [
      { id: 'capFront', kind: 'seam', points: capHalf(wF, -1), allowance: SA },
      { id: 'capBack', kind: 'seam', points: capHalf(wB, 1), allowance: SA },
      { id: 'underarmBack', kind: 'seam', points: [v(wB, CH), v(mid + c, SL)], allowance: SA },
      { id: 'cuff', kind: 'seam', points: [v(mid + c, SL), v(mid - c, SL)], allowance: SA },
      { id: 'underarmFront', kind: 'seam', points: [v(mid - c, SL), v(-wF, CH)], allowance: SA },
    ],
    grainline: [v(0, CH + 10), v(0, SL * 0.85)],
    notches: [
      { edgeId: 'capFront', t: 0.4, count: 1 },
      { edgeId: 'capBack', t: 0.6, count: 2 },
      { edgeId: 'capBack', t: 0, count: 1 },
      // pleat marks either side of the placket, folded toward it
      ...(p.cuffPleats > 0
        ? [
            { edgeId: 'cuff', t: Math.max(0.02, (mid + c - slashX - 30) / (2 * c)), count: 1 as const },
            { edgeId: 'cuff', t: Math.min(0.98, (mid + c - slashX + 30 + p.cuffPleats / 2) / (2 * c)), count: 1 as const },
          ]
        : []),
    ],
    cutQuantity: 2,
    mirror: 'mirror-pair',
    labelAt: v(mid, (CH + SL) / 2),
    marks: [{ kind: 'slash', pts: [v(slashX, SL), v(slashX, SL - Math.min(130, SL * 0.3))], label: 'Sleeve placket' }],
  };

  // Cuff: the sewing line is the finished round; the button overlap is cut
  // beyond the right end.
  const C = p.cuffWidth;
  const CD = p.cuffDepth;
  const cuff: PatternPiece = {
    id: 'cuff',
    name: 'Cuff',
    edges: [
      { id: 'top', kind: 'seam', points: [v(-C / 2, 0), v(C / 2, 0)], allowance: SA },
      { id: 'endR', kind: 'seam', points: [v(C / 2, 0), v(C / 2, CD)], allowance: SA + p.overlap },
      { id: 'bottom', kind: 'open', points: [v(C / 2, CD), v(-C / 2, CD)], allowance: SA },
      { id: 'endL', kind: 'seam', points: [v(-C / 2, CD), v(-C / 2, 0)], allowance: SA },
    ],
    grainline: [v(-C * 0.3, CD / 2), v(C * 0.3, CD / 2)],
    notches: [{ edgeId: 'top', t: 0.5, count: 1 }],
    cutQuantity: 2, // outer and inner
    mirror: 'single',
    labelAt: v(0, CD * 0.3),
    marks: [{ kind: 'button', pts: [v(-C / 2 + 12, CD / 2)], label: 'Button' }],
  };

  // Collar stand: bottom edge as long as the neckline, ends rising by collarCurve.
  const neckFR = polylineLength(front.edges.find((e) => e.id === 'necklineR')!.points);
  const neckFL = polylineLength(front.edges.find((e) => e.id === 'necklineL')!.points);
  const neckB = polylineLength(back.edges.find((e) => e.id === 'neckline')!.points);
  const B = neckFR + neckB + neckFL;
  const H = p.collarHeight;
  const k = p.collarCurve;
  const curve = (hw: number, y0: number, n = 40) => Array.from({ length: n + 1 }, (_, i) => {
    const x = -hw + (2 * hw * i) / n;
    return v(x, y0 - k * (x / hw) ** 2);
  });
  let lo = B / 4, hi = B;
  for (let i = 0; i < 50; i++) {
    const mid2 = (lo + hi) / 2;
    if (polylineLength(curve(mid2, H)) < B) lo = mid2;
    else hi = mid2;
  }
  const bw = (lo + hi) / 2;
  const bottom = curve(bw, H).reverse(); // right end (centre front) to left
  const [cFR, cB, cFL] = splitAtLengths(bottom, [neckFR, neckB]);
  const top = curve(bw, 0);
  const collar: PatternPiece = {
    id: 'collar',
    name: 'Collar stand',
    edges: [
      { id: 'top', kind: 'open', points: top, allowance: SA },
      { id: 'endR', kind: 'open', points: [top[top.length - 1], bottom[0]], allowance: SA },
      { id: 'neckFrontR', kind: 'seam', points: cFR, allowance: p.neckAllowance },
      { id: 'neckBack', kind: 'seam', points: cB, allowance: p.neckAllowance },
      { id: 'neckFrontL', kind: 'seam', points: cFL, allowance: p.neckAllowance },
      { id: 'endL', kind: 'open', points: [bottom[bottom.length - 1], top[0]], allowance: SA },
    ],
    grainline: [v(-bw * 0.4, H * 0.5), v(bw * 0.4, H * 0.5)],
    notches: [
      { edgeId: 'neckBack', t: 0, count: 1 },
      { edgeId: 'neckBack', t: 0.5, count: 1 },
      { edgeId: 'neckBack', t: 1, count: 1 },
    ],
    cutQuantity: 2, // outer and inner
    mirror: 'single',
    labelAt: v(0, H * 0.35),
    marks: [{ kind: 'button', pts: [v(bw - 12, H / 2 - k)], label: 'Button' }],
  };

  // Placket strips: folded in half lengthwise, one each side of the slash.
  const PW = p.placketWidth;
  const PL = p.placketLength;
  const nB = Math.max(2, Math.round(p.buttons));
  const placket: PatternPiece = {
    id: 'placket',
    name: 'Placket strip',
    edges: [
      { id: 'top', kind: 'open', points: [v(-PW, 0), v(PW, 0)], allowance: p.neckAllowance },
      { id: 'endR', kind: 'open', points: [v(PW, 0), v(PW, PL)], allowance: SA },
      { id: 'bottom', kind: 'open', points: [v(PW, PL), v(-PW, PL)], allowance: SA },
      { id: 'endL', kind: 'open', points: [v(-PW, PL), v(-PW, 0)], allowance: SA },
    ],
    grainline: [v(-PW * 0.5, PL * 0.15), v(-PW * 0.5, PL * 0.85)],
    notches: [],
    cutQuantity: 2,
    mirror: 'single',
    labelAt: v(PW * 0.5, PL * 0.2),
    flatOnly: true,
    appliedTo: { piece: 'front', places: [{ dx: 0, dy: fd, sx: 0.5 }] },
    marks: [
      { kind: 'slash', pts: [v(0, 0), v(0, PL)], label: 'Fold' },
      ...Array.from({ length: nB }, (_, i) => ({ kind: 'button' as const, pts: [v(-PW / 2, PL * ((i + 0.5) / nB))] })),
    ],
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
  add('collarFR', 'Collar to right front neck', ['front', 'necklineR', false], ['collar', 'neckFrontR', false]);
  add('collarB', 'Collar to back neck', ['back', 'neckline', true], ['collar', 'neckBack', false]);
  add('collarFL', 'Collar to left front neck', ['front', 'necklineL', false], ['collar', 'neckFrontL', false]);
  add('cuffR', 'Right cuff to sleeve', ['sleeve#R', 'cuff', true], ['cuff#R', 'top', false], p.cuffPleats);
  add('cuffL', 'Left cuff to sleeve', ['sleeve#L', 'cuff', true], ['cuff#L', 'top', false], p.cuffPleats);
  add('cuffCloseR', 'Right cuff buttoned', ['cuff#R', 'endR', false], ['cuff#R', 'endL', true]);
  add('cuffCloseL', 'Left cuff buttoned', ['cuff#L', 'endR', false], ['cuff#L', 'endL', true]);

  // right and left of a pair; `each` is how many to cut for one side
  const pair = (pc: PatternPiece, name: string, each: number): [PatternPiece, PatternPiece] => [
    { ...pc, id: `${pc.id}#R`, name: `${name} (right)`, cutQuantity: each },
    { ...pc, id: `${pc.id}#L`, name: `${name} (left)`, cutQuantity: each },
  ];
  const neckPer = front.edges.filter((e) => e.kind === 'neck').reduce((a, e) => a + polylineLength(e.points), 0) + neckB;

  return {
    garment: 'shirt',
    draftVersion: SHIRT_DRAFT_VERSION,
    pieces: [front, back, ...pair(sleeve, 'Sleeve', 1), ...pair(cuff, 'Cuff', 2), collar, placket],
    seams,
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
      sleeveFinishedFromShoulder: SL + CD,
      cuff: 2 * c,
      cuffBand: C,
      cuffDepth: CD,
      sideSlit: slit > 5 ? slit : 0,
      frontNeckDepth: fd,
      neckOpeningPerimeter: neckPer,
      collarLength: B,
      collarHeight: H,
      placketLength: PL,
      waistDepth: yW,
    },
  };
}

function shirtHandles(pattern: Pattern, p: GarmentParams): Handle[] {
  const D = pattern.dimensions;
  const front = pattern.pieces.find((x) => x.id === 'front');
  const side = front?.edges.find((e) => e.id === 'sideR')?.points ?? [];
  const at = (y: number) => {
    let best = side[0] ?? v(D.panelWidth / 2, y);
    for (const q of side) if (Math.abs(q.y - y) < Math.abs(best.y - y)) best = q;
    return best;
  };
  const out: Handle[] = [];
  for (const id of ['front', 'back']) {
    out.push(
      { id: `${id}:hem`, pieceId: id, at: v(0, D.length), axis: 'y', param: 'length', factor: 1, label: 'Hem: drag down to lengthen the shirt' },
      { id: `${id}:side`, pieceId: id, at: v(D.panelWidth / 2, p.shoulderSlope + D.armholeDepth), axis: 'x', param: 'chestEase', factor: 4, label: 'Underarm: drag out to add chest ease' },
    );
    if (D.finishedWaist > 0) out.push({ id: `${id}:waist`, pieceId: id, at: at(D.waistDepth), axis: 'x', param: 'waistEase', factor: 4, label: 'Waist: drag out to loosen, in to take in' });
  }
  out.push(
    { id: 'front:placket', pieceId: 'front', at: v(0, D.frontNeckDepth + D.placketLength), axis: 'y', param: 'placketLength', factor: 1, label: 'Placket end: drag down to lengthen the opening' },
    { id: 'back:neck', pieceId: 'back', at: v(0, p.backNeckDepth), axis: 'y', param: 'backNeckDepth', factor: 1, label: 'Back neck: drag down to deepen' },
  );
  if (pattern.pieces.some((x) => x.id === 'sleeve#R')) {
    out.push(
      { id: 'sleeve:end', pieceId: 'sleeve#R', at: v(0, D.sleevePieceLength), axis: 'y', param: 'sleeveLength', factor: 1, label: 'Sleeve end: drag down to lengthen' },
      { id: 'sleeve:cuff', pieceId: 'sleeve#R', at: v(D.cuff / 2, D.sleevePieceLength), axis: 'x', param: 'cuffPleats', factor: 2, label: 'Sleeve end: drag out for deeper pleats' },
    );
  }
  if (pattern.pieces.some((x) => x.id === 'cuff#R')) {
    out.push(
      { id: 'cuff:end', pieceId: 'cuff#R', at: v(D.cuffBand / 2, D.cuffDepth / 2), axis: 'x', param: 'cuffWidth', factor: 2, label: 'Cuff end: drag out to loosen the cuff' },
      { id: 'cuff:depth', pieceId: 'cuff#R', at: v(0, D.cuffDepth), axis: 'y', param: 'cuffDepth', factor: 1, label: 'Cuff edge: drag down for a deeper cuff' },
    );
  }
  if (pattern.pieces.some((x) => x.id === 'collar')) {
    out.push({ id: 'collar:height', pieceId: 'collar', at: v(0, D.collarHeight), axis: 'y', param: 'collarHeight', factor: 1, label: 'Collar: drag down for a taller stand' });
  }
  return out;
}

function shirtWarp(pieceId: string, at: Vec2, pattern: Pattern, p: GarmentParams): WarpZone | null {
  const D = pattern.dimensions;
  const base = pieceId.split('#')[0];
  if (base === 'sleeve') return { param: 'cuffPleats', factor: 2, name: 'sleeve width at the cuff' };
  if (base === 'cuff') return { param: 'cuffWidth', factor: 1, name: 'cuff round' };
  if (base === 'collar' || base === 'placket') return null;
  const underarm = p.shoulderSlope + D.armholeDepth;
  if (at.y < (underarm + D.waistDepth) / 2) return { param: 'chestEase', factor: 4, name: 'chest' };
  if (at.y < (D.waistDepth + D.length) / 2 || D.finishedHip === 0) return { param: 'waistEase', factor: 4, name: 'waist' };
  return { param: 'hipEase', factor: 4, name: 'hip' };
}

export const SHIRT: GarmentDef = {
  id: 'shirt',
  name: 'Long-sleeve shirt',
  draftVersion: SHIRT_DRAFT_VERSION,
  defaults: DEFAULT_SHIRT,
  params: SHIRT_PARAM_INFO,
  shortLabels: {
    length: 'Shirt length',
    chestEase: 'Chest ease',
    waistEase: 'Waist ease',
    hipEase: 'Hip ease',
    sleeveLength: 'Sleeve length',
    cuffWidth: 'Cuff',
    cuffDepth: 'Cuff depth',
    cuffPleats: 'Cuff pleats',
    sleeveEase: 'Sleeve ease',
    collarHeight: 'Collar height',
    collarCurve: 'Collar curve',
    placketLength: 'Placket',
    placketWidth: 'Placket width',
    buttons: 'Buttons',
    sideSlit: 'Side slit',
    neckWidth: 'Neck width',
    frontNeckDepth: 'Front neck',
    backNeckDepth: 'Back neck',
    shoulderSlope: 'Shoulder slope',
    armholeDepth: 'Armhole',
  },
  draft: draftShirt,
  handles: shirtHandles,
  warpZone: shirtWarp,
  autoValues: (m, params) => {
    const p = { ...DEFAULT_SHIRT, ...params } as ShirtParams;
    return { neckWidth: 2 * shirtNeckHalfWidth(m, p), frontNeckDepth: shirtFrontNeckDepth(m, p), armholeDepth: autoShirtArmhole(m, p), sleeveLength: autoShirtSleeve(m) };
  },
};
