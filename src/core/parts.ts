// Garment from parts: a garment a tailor puts together from standard West
// African garment parts instead of one fixed block. Each part is a choice
// (a "style" parameter: which body, neckline, collar, opening, sleeve, cuff,
// skirt, yoke, embroidery panel and pockets) plus the lengths and ease that
// part uses, so the whole garment is still one set of numbers: it saves,
// alters, grades to a new client, becomes a workshop block and drapes in 3D
// like every other block. The part catalogue the tailor picks from is in
// partsLibrary.ts.
//
// Pieces use the names the rest of the studio knows (front, back, sleeve#R/L,
// cuff#R/L, collar, placket, pocket, wrapper; neckline, shoulder, armhole,
// side, slit, hem; capFront, capBack, underarm, cuff) so the canvas tools,
// freehand drafting, darts, trims and seam checks work on it unchanged. A
// skirt joined at the waist adds skirtFront and skirtBack, drafted in the
// same frame as the bodice (y from the high point of shoulder), so they hang
// below it on the avatar; a peplum (peplumFront, peplumBack) and a hem ruffle
// (ruffleFront, ruffleBack) are drafted the same way. The applied yoke and
// pockets are sewn flat onto the front: they are not simulated, the 3D view
// lays them onto the draped front (appliedTo, render/applied.ts). Headwear is
// not simulated either: the fila sits on the head and the gele is shown tied.
//
// All values in millimetres, y down, y = 0 at the high point of shoulder,
// x = 0 at centre front or back.

import { splitPiece } from './princess';
import { Measurements, isTaken } from './measurements';
import { Pattern, PatternPiece, PieceEdge, PieceMark, Seam, sewingLoop } from './pattern';
import { Vec2, v, ellipseArc, pointAt, pointInPolygon, polylineLength, resample, splitAtLengths } from './geometry';
import { GarmentDef, GarmentParams, Handle, ParamInfo, WarpZone, bodyDepths, roundAtChest, roundAtWaist } from './garment';
import { cubic, mirrorX, smoothThrough } from './iroBuba';
import { splitAtY } from './shirt';

export const PARTS_DRAFT_VERSION = 1;

// The name of each value of each style parameter (0, 1, 2…).
export const BODY_STYLES = ['None', 'Drop shoulder (kaftan cut)', 'Fitted bodice (set-in sleeve)'];
export const NECKLINES = ['Round', 'V-neck', 'Square', 'Sweetheart', 'Keyhole'];
export const COLLARS = ['None', 'Mandarin stand collar', 'Shawl collar (rolled, on a V neck)'];
export const PLACKETS = ['None', 'Front placket, buttoned'];
export const SLEEVES = ['None (sleeveless)', 'Plain sleeve', 'Gathered (puff) sleeve'];
export const CUFFS = ['Hemmed', 'Cuff band'];
export const SKIRTS = ['None', 'Straight or A-line skirt', 'Gathered skirt', 'Mermaid skirt', 'Wrapper (tied, not sewn)'];
export const YOKES = ['None', 'Applied front yoke'];
export const PANELS = ['None', 'Neck embroidery panel', 'Front bib panel', 'Hem band'];
export const POCKETS = ['None', 'Chest pocket', 'Two hip pockets', 'Chest and hip pockets'];
export const PEPLUMS = ['None', 'Flared peplum', 'Gathered peplum'];
export const RUFFLES = ['None', 'Hem ruffle', 'Sleeve ruffles', 'Hem and sleeve ruffles'];
export const PRINCESS = ['None', 'Armhole princess seams', 'Shoulder princess seams'];
export const HEADWEAR = ['None', 'Gele (head tie)', 'Fila: round cap (kufi)', 'Fila: gobi (tall, folded)', 'Fila: abeti aja (dog-ear)'];

export type PartsParams = {
  body: number;
  neckline: number;
  collar: number;
  placket: number;
  sleeve: number;
  cuff: number;
  skirt: number;
  yoke: number;
  panel: number;
  pockets: number;
  peplum: number;
  ruffle: number;
  headwear: number;
  /** princess seams on a fitted bodice: 0 none, 1 from the armhole, 2 from the shoulder */
  princess: number;
  /** top, HPS to hem at the side seam, finished (not used when a skirt is joined at the waist) */
  length: number;
  chestEase: number;
  waistEase: number;
  hipEase: number;
  /** extra width at the top's hem, each side */
  hemFlare: number;
  sideSlit: number;
  /** how far the hem drops below the side at centre front and centre back (a curved or high-low hem) */
  hemCurveFront: number;
  hemCurveBack: number;
  shoulderSlope: number;
  /** 0 = automatic from chest */
  armholeDepth: number;
  neckWidth: number;
  frontNeckDepth: number;
  backNeckDepth: number;
  /** from the shoulder point to the end of the sleeve (cuff included), finished */
  sleeveLength: number;
  /** sleeve hem circumference (a bell sleeve is wide here) */
  cuffWidth: number;
  sleeveEase: number;
  /** extra width in a gathered sleeve head, gathered into the armhole */
  sleeveGather: number;
  /** finished cuff band round and depth */
  bandWidth: number;
  cuffDepth: number;
  collarHeight: number;
  placketLength: number;
  placketWidth: number;
  buttons: number;
  /** skirt, waist to hem */
  skirtLength: number;
  /** extra width at the skirt hem, each side */
  skirtFlare: number;
  /** extra width at the top of a gathered skirt, all round */
  skirtGather: number;
  skirtSlit: number;
  /** mermaid skirt: waist to where the flare starts */
  flareFrom: number;
  wrapperWidth: number;
  wrapperLength: number;
  yokeDepth: number;
  pocketWidth: number;
  pocketDepth: number;
  /** peplum, waist to hem */
  peplumLength: number;
  /** extra width at the peplum hem, each side (a flared peplum is cut as part of a ring) */
  peplumFlare: number;
  /** extra width at the top of a gathered peplum, all round */
  peplumGather: number;
  /** hem ruffle depth */
  ruffleDepth: number;
  sleeveRuffleDepth: number;
  /** ruffle fullness: how much longer the ruffle is than the edge it is gathered onto, % */
  ruffleFullness: number;
  /** fila: band height (round cap) or finished height (gobi) */
  filaHeight: number;
  /** fila: ease over the head measurement */
  filaEase: number;
  geleLength: number;
  geleWidth: number;
  seamAllowance: number;
  hemAllowance: number;
  neckAllowance: number;
};

export const DEFAULT_PARTS: PartsParams = {
  body: 1,
  neckline: 0,
  collar: 0,
  placket: 0,
  sleeve: 1,
  cuff: 0,
  skirt: 0,
  yoke: 0,
  panel: 0,
  pockets: 0,
  length: 800,
  chestEase: 160,
  waistEase: 100,
  hipEase: 120,
  hemFlare: 30,
  sideSlit: 120,
  hemCurveFront: 0,
  hemCurveBack: 0,
  shoulderSlope: 35,
  armholeDepth: 0,
  neckWidth: 190,
  frontNeckDepth: 100,
  backNeckDepth: 25,
  sleeveLength: 300,
  cuffWidth: 360,
  sleeveEase: 20,
  sleeveGather: 120,
  bandWidth: 260,
  cuffDepth: 50,
  collarHeight: 35,
  placketLength: 220,
  placketWidth: 30,
  buttons: 4,
  skirtLength: 950,
  skirtFlare: 60,
  skirtGather: 500,
  skirtSlit: 250,
  flareFrom: 550,
  wrapperWidth: 1800,
  wrapperLength: 1000,
  yokeDepth: 200,
  pocketWidth: 150,
  pocketDepth: 170,
  peplum: 0,
  ruffle: 0,
  headwear: 0,
  princess: 0,
  peplumLength: 200,
  peplumFlare: 160,
  peplumGather: 300,
  ruffleDepth: 150,
  sleeveRuffleDepth: 80,
  ruffleFullness: 80,
  filaHeight: 100,
  filaEase: 15,
  geleLength: 1900,
  geleWidth: 460,
  seamAllowance: 15,
  hemAllowance: 25,
  neckAllowance: 10,
};

const style = (key: string, label: string, choices: string[]): ParamInfo => ({ key, label, min: 0, max: choices.length - 1, step: 1, group: 'style', choices });

export const PARTS_PARAM_INFO: ParamInfo[] = [
  style('body', 'Body', BODY_STYLES),
  style('neckline', 'Neckline', NECKLINES),
  style('collar', 'Collar', COLLARS),
  style('placket', 'Front opening', PLACKETS),
  style('sleeve', 'Sleeve', SLEEVES),
  style('cuff', 'Sleeve finish', CUFFS),
  style('skirt', 'Skirt or wrapper', SKIRTS),
  style('yoke', 'Yoke', YOKES),
  style('panel', 'Embroidery panel', PANELS),
  style('pockets', 'Pockets', POCKETS),
  style('peplum', 'Peplum', PEPLUMS),
  style('ruffle', 'Ruffles', RUFFLES),
  style('headwear', 'Headwear', HEADWEAR),
  style('princess', 'Princess seams (fitted bodice)', PRINCESS),
  { key: 'length', label: 'Top length (HPS to hem at the side)', min: 380, max: 1700, step: 5, group: 'design', note: 'Not used when a skirt is sewn on at the waist' },
  { key: 'hemCurveFront', label: 'Hem drop at centre front', min: 0, max: 300, step: 5, group: 'design', note: '0 for a straight hem; more for a curved (shirt-tail) hem' },
  { key: 'hemCurveBack', label: 'Hem drop at centre back', min: 0, max: 400, step: 5, group: 'design', note: 'More than the front for a high-low hem' },
  { key: 'sideSlit', label: 'Side slit height', min: 0, max: 600, step: 5, group: 'design', note: '0 for a closed side seam' },
  { key: 'hemFlare', label: 'Hem flare (each side)', min: 0, max: 400, step: 5, group: 'design' },
  { key: 'neckWidth', label: 'Neck opening width', min: 130, max: 340, step: 5, group: 'design' },
  { key: 'frontNeckDepth', label: 'Front neck depth', min: 30, max: 320, step: 5, group: 'design' },
  { key: 'backNeckDepth', label: 'Back neck depth', min: 10, max: 200, step: 5, group: 'design' },
  { key: 'shoulderSlope', label: 'Shoulder slope', min: 0, max: 70, step: 1, group: 'design' },
  { key: 'armholeDepth', label: 'Armhole depth', min: 0, max: 450, step: 5, group: 'design', note: '0 = automatic from chest' },
  { key: 'sleeveLength', label: 'Sleeve length (from shoulder point)', min: 100, max: 800, step: 5, group: 'design' },
  { key: 'cuffWidth', label: 'Sleeve hem circumference', min: 200, max: 1000, step: 5, group: 'design', note: 'Wide for a bell sleeve' },
  { key: 'sleeveGather', label: 'Sleeve head gathers (puff sleeve)', min: 0, max: 300, step: 5, group: 'design' },
  { key: 'bandWidth', label: 'Cuff band round', min: 160, max: 400, step: 5, group: 'design' },
  { key: 'cuffDepth', label: 'Cuff band depth', min: 25, max: 120, step: 1, group: 'design' },
  { key: 'collarHeight', label: 'Collar height (shawl: width at the back)', min: 20, max: 140, step: 1, group: 'design' },
  { key: 'placketLength', label: 'Front opening length', min: 100, max: 450, step: 5, group: 'design' },
  { key: 'placketWidth', label: 'Front placket width', min: 20, max: 60, step: 1, group: 'design' },
  { key: 'buttons', label: 'Buttons on the placket', min: 2, max: 10, step: 1, group: 'design' },
  { key: 'skirtLength', label: 'Skirt length (waist to hem)', min: 300, max: 1300, step: 5, group: 'design' },
  { key: 'skirtFlare', label: 'Skirt hem flare (each side)', min: 0, max: 600, step: 5, group: 'design' },
  { key: 'skirtGather', label: 'Skirt gathers at the waist (all round)', min: 0, max: 1500, step: 10, group: 'design' },
  { key: 'skirtSlit', label: 'Skirt slit height', min: 0, max: 600, step: 5, group: 'design', note: 'Straight skirt only; 0 for none' },
  { key: 'flareFrom', label: 'Mermaid flare starts (below waist)', min: 300, max: 900, step: 5, group: 'design' },
  { key: 'wrapperWidth', label: 'Wrapper width (round the body)', min: 1200, max: 2600, step: 10, group: 'design' },
  { key: 'wrapperLength', label: 'Wrapper length (waist to hem)', min: 400, max: 1300, step: 5, group: 'design' },
  { key: 'yokeDepth', label: 'Yoke depth (below HPS)', min: 100, max: 400, step: 5, group: 'design' },
  { key: 'pocketWidth', label: 'Pocket width', min: 80, max: 300, step: 5, group: 'design' },
  { key: 'pocketDepth', label: 'Pocket depth', min: 80, max: 320, step: 5, group: 'design' },
  { key: 'peplumLength', label: 'Peplum length (waist to hem)', min: 80, max: 450, step: 5, group: 'design' },
  { key: 'peplumFlare', label: 'Peplum flare (each side)', min: 0, max: 600, step: 5, group: 'design', note: 'A flared peplum is cut as part of a ring; at most a full circle' },
  { key: 'peplumGather', label: 'Peplum gathers at the waist (all round)', min: 0, max: 1200, step: 10, group: 'design' },
  { key: 'ruffleDepth', label: 'Hem ruffle depth', min: 40, max: 450, step: 5, group: 'design' },
  { key: 'sleeveRuffleDepth', label: 'Sleeve ruffle depth', min: 30, max: 250, step: 5, group: 'design' },
  { key: 'ruffleFullness', label: 'Ruffle fullness (% longer than the edge)', min: 20, max: 200, step: 5, group: 'design', note: '50 for a soft ruffle, 100 for a full one' },
  { key: 'filaHeight', label: 'Cap height', min: 60, max: 350, step: 5, group: 'design', note: 'Round cap: the band. Gobi: the whole cap, before it is folded over' },
  { key: 'filaEase', label: 'Cap ease (over the head round)', min: 0, max: 40, step: 1, group: 'ease' },
  { key: 'geleLength', label: 'Gele length', min: 1200, max: 2700, step: 10, group: 'design' },
  { key: 'geleWidth', label: 'Gele width', min: 300, max: 700, step: 5, group: 'design' },
  { key: 'chestEase', label: 'Chest ease (added to body chest)', min: 0, max: 1200, step: 5, group: 'ease', note: 'Very large for a boubou or grand boubou' },
  { key: 'waistEase', label: 'Waist ease (added to body waist)', min: 0, max: 400, step: 5, group: 'ease' },
  { key: 'hipEase', label: 'Hip ease (added to body hip)', min: 0, max: 400, step: 5, group: 'ease' },
  { key: 'sleeveEase', label: 'Sleeve head ease', min: 0, max: 50, step: 1, group: 'ease' },
  { key: 'seamAllowance', label: 'Seam allowance', min: 0, max: 30, step: 1, group: 'allowance' },
  { key: 'hemAllowance', label: 'Hem allowance', min: 0, max: 60, step: 1, group: 'allowance' },
  { key: 'neckAllowance', label: 'Neckline allowance', min: 0, max: 20, step: 1, group: 'allowance' },
];

const pick = (x: number, n: number) => Math.max(0, Math.min(n - 1, Math.round(Number.isFinite(x) ? x : 0)));

/** Which part of each kind the design uses. */
export function partChoices(params: GarmentParams) {
  const p = { ...DEFAULT_PARTS, ...params };
  return {
    body: pick(p.body, BODY_STYLES.length),
    neckline: pick(p.neckline, NECKLINES.length),
    collar: pick(p.collar, COLLARS.length),
    placket: pick(p.placket, PLACKETS.length),
    sleeve: pick(p.sleeve, SLEEVES.length),
    cuff: pick(p.cuff, CUFFS.length),
    skirt: pick(p.skirt, SKIRTS.length),
    yoke: pick(p.yoke, YOKES.length),
    panel: pick(p.panel, PANELS.length),
    pockets: pick(p.pockets, POCKETS.length),
    peplum: pick(p.peplum, PEPLUMS.length),
    ruffle: pick(p.ruffle, RUFFLES.length),
    headwear: pick(p.headwear, HEADWEAR.length),
    princess: pick(p.princess, PRINCESS.length),
  };
}

export function autoPartsArmhole(m: Measurements, p: GarmentParams) {
  const q = { ...DEFAULT_PARTS, ...p };
  const fitted = pick(q.body, BODY_STYLES.length) === 2;
  return Math.max(fitted ? 150 : 180, (m.chest + q.chestEase) / 8 + (fitted ? 60 : 70));
}

/** A front neckline of 25 points, left neck point to right, index 12 at centre front. */
export function necklineShape(styleId: number, nw: number, depth: number): Vec2[] {
  let left: Vec2[];
  if (styleId === 1) left = [v(-nw, 0), v(0, depth)];
  else if (styleId === 2) left = [v(-nw, 0), v(-nw * 0.8, depth), v(0, depth)];
  else if (styleId === 3) left = smoothThrough([v(-nw, 0), v(-nw * 0.92, depth * 0.6), v(-nw * 0.5, depth), v(-nw * 0.12, depth * 0.84), v(0, depth * 0.7)], 8);
  else {
    const arc = ellipseArc(v(0, 0), nw, depth, Math.PI, Math.PI / 2, 48);
    arc[0] = v(-nw, 0);
    arc[arc.length - 1] = v(0, depth);
    left = arc;
  }
  const l = resample(left, 12);
  return [...l, ...l.slice(0, 12).reverse().map((q) => v(-q.x, q.y))];
}

const rect = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [v(x0, y0), v(x1, y0), v(x1, y1), v(x0, y1), v(x0, y0)];

/** x of a polyline (running down) at height y. */
function xAtY(pts: Vec2[], y: number): number {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    if ((a.y <= y && b.y >= y) || (a.y >= y && b.y <= y)) return b.y === a.y ? b.x : a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y);
  }
  return pts[pts.length - 1].x;
}

function patchPiece(id: string, name: string, W: number, H: number, cut: number, SA: number, hemA: number): PatternPiece {
  return {
    id,
    name,
    edges: [
      { id: 'top', kind: 'open', points: [v(-W / 2, 0), v(W / 2, 0)], allowance: hemA },
      { id: 'endR', kind: 'open', points: [v(W / 2, 0), v(W / 2, H)], allowance: SA },
      { id: 'bottom', kind: 'open', points: [v(W / 2, H), v(-W / 2, H)], allowance: SA },
      { id: 'endL', kind: 'open', points: [v(-W / 2, H), v(-W / 2, 0)], allowance: SA },
    ],
    grainline: [v(-W * 0.25, H * 0.2), v(-W * 0.25, H * 0.8)],
    notches: [],
    cutQuantity: cut,
    mirror: 'single',
    labelAt: v(0, H * 0.45),
    flatOnly: true,
  };
}

export function draftParts(m: Measurements, params: GarmentParams): Pattern {
  const p = { ...DEFAULT_PARTS, ...params } as PartsParams;
  const c = partChoices(p);
  const D = bodyDepths(m);
  const SA = p.seamAllowance;
  const pieces: PatternPiece[] = [];
  const seams: Seam[] = [];
  const anchors: NonNullable<Pattern['anchors']> = [];
  const dims: Record<string, number> = {};
  const add = (id: string, name: string, a: [string, string, boolean], b: [string, string, boolean], ease = 0) =>
    seams.push({ id, name, a: { piece: a[0], edge: a[1], reversed: a[2] }, b: { piece: b[0], edge: b[1], reversed: b[2] }, ease });

  const hasBody = c.body > 0;
  const drop = c.body === 1;
  const joined = c.skirt >= 1 && c.skirt <= 3;
  // a peplum is sewn to a top that stops at the waist (a skirt sewn on takes its place)
  const peplumOn = hasBody && c.peplum > 0 && !joined;
  const atWaist = joined || peplumOn;
  const hemRuffle = c.ruffle === 1 || c.ruffle === 3;
  const sleeveRuffle = hasBody && c.sleeve > 0 && c.cuff === 0 && (c.ruffle === 2 || c.ruffle === 3);
  const s = p.shoulderSlope;
  const chestQ = ((drop ? roundAtChest(m) : m.chest) + p.chestEase) / 4;
  const AH = p.armholeDepth > 0 ? p.armholeDepth : autoPartsArmhole(m, p);
  const yU = s + AH;
  const nw = p.neckWidth / 2;
  const sp = drop ? Math.max(nw + 40, chestQ) : Math.max(nw + 40, m.shoulderWidth / 2);
  const cw = drop ? sp : Math.max(sp + 15, chestQ);
  const yW = hasBody ? Math.max(yU + 40, D.waist) : D.waist;
  const yH = Math.max(yW + 60, D.hip);
  const ww = drop ? cw : (roundAtWaist(m) + p.waistEase) / 4;
  const hipQ = (m.hip + p.hipEase) / 4;
  const yE = atWaist ? yW : Math.max(p.length, yU + 80);
  const fd = p.frontNeckDepth;
  const frontMarks: PieceMark[] = [];
  let lowerMarks: PieceMark[] | null = null; // hip pockets and hem band on the skirt, when there is one
  let peplumHem: { y: number; half: number; band: Vec2[] } | null = null;

  // ---------- body (front and back) ----------
  let front: PatternPiece | undefined;
  let back: PatternPiece | undefined;
  let hemHalf = 0;
  if (hasBody) {
    const flare = atWaist ? 0 : p.hemFlare;
    let side: Vec2[];
    if (drop) side = [v(cw, yU), v(cw + flare, yE)];
    else {
      const hemW = yE <= yW ? cw + (ww - cw) * ((yE - yU) / (yW - yU)) : yE <= yH ? ww + (hipQ - ww) * ((yE - yW) / (yH - yW)) : hipQ;
      const knots: Vec2[] = [v(cw, yU)];
      if (yW < yE - 20) knots.push(v(ww, yW));
      if (yH < yE - 20) knots.push(v(hipQ, yH));
      knots.push(v(hemW + flare, yE));
      side = smoothThrough(knots);
    }
    const slit = atWaist || hemRuffle ? 0 : Math.min(Math.max(p.sideSlit, 0), yE - yU - 60);
    const [sideR, slitR] = slit > 5 ? splitAtY(side, yE - slit) : [side, null];
    const HR = side[side.length - 1];
    hemHalf = HR.x;

    const bodyPiece = (id: 'front' | 'back'): PatternPiece => {
      const isF = id === 'front';
      const depth = isF ? fd : p.backNeckDepth;
      const neck = necklineShape(isF ? c.neckline : 0, nw, depth);
      const NR = v(nw, 0);
      const SR = v(sp, s);
      const armR = drop ? [SR, v(sp, yU)] : cubic(SR, v(sp - AH * (isF ? 0.12 : 0.05), s + AH * 0.5), v(sp + (cw - sp) * (isF ? 0.15 : 0.35), yU), v(cw, yU));
      const armKind = c.sleeve > 0 ? 'seam' : 'open';
      const curve = isF ? p.hemCurveFront : p.hemCurveBack;
      const hemHalfPts = cubic(HR, v(HR.x * 0.6, HR.y + curve), v(HR.x * 0.25, HR.y + curve), v(0, HR.y + curve), 12);
      const hemPts = curve >= 1 ? [...hemHalfPts, ...mirrorX(hemHalfPts).slice(1)] : [HR, v(-HR.x, HR.y)];
      const edges: PieceEdge[] = [
        ...(isF && c.collar
          ? [
              { id: 'necklineL', kind: 'neck' as const, points: neck.slice(0, 13), allowance: p.neckAllowance },
              { id: 'necklineR', kind: 'neck' as const, points: neck.slice(12), allowance: p.neckAllowance },
            ]
          : [{ id: 'neckline', kind: 'neck' as const, points: neck, allowance: p.neckAllowance }]),
        { id: 'shoulderR', kind: 'seam', points: [NR, SR], allowance: SA },
        { id: 'armholeR', kind: armKind, points: armR, allowance: SA },
        { id: 'sideR', kind: 'seam', points: sideR, allowance: SA },
        ...(slitR ? [{ id: 'slitR', kind: 'open' as const, points: slitR, allowance: SA }] : []),
        atWaist ? { id: 'waist', kind: 'seam', points: [v(ww, yW), v(-ww, yW)], allowance: SA } : { id: 'hem', kind: 'hem', points: hemPts, allowance: p.hemAllowance },
        ...(slitR ? [{ id: 'slitL', kind: 'open' as const, points: mirrorX(slitR), allowance: SA }] : []),
        { id: 'sideL', kind: 'seam', points: mirrorX(sideR), allowance: SA },
        { id: 'armholeL', kind: armKind, points: mirrorX(armR), allowance: SA },
        { id: 'shoulderL', kind: 'seam', points: [v(-sp, s), v(-nw, 0)], allowance: SA },
      ];
      const n = isF ? 1 : 2;
      const sideT = drop ? 0.5 : Math.min(0.9, (yW - yU) / Math.max(1, yE - slit - yU));
      return {
        id,
        name: isF ? 'Front' : 'Back',
        edges,
        grainline: [v(cw * 0.45, yU), v(cw * 0.45, yU + (yE - yU) * 0.8)],
        notches: [
          ...(c.sleeve > 0
            ? [
                { edgeId: 'armholeR', t: drop ? 0.5 : 0.6, count: n as 1 | 2 },
                { edgeId: 'armholeL', t: drop ? 0.5 : 0.4, count: n as 1 | 2 },
              ]
            : []),
          { edgeId: 'sideR', t: sideT, count: 1 },
          { edgeId: 'sideL', t: 1 - sideT, count: 1 },
          ...(atWaist ? [{ edgeId: 'waist', t: 0.5, count: 1 as const }] : []),
        ],
        cutQuantity: 1,
        mirror: 'single',
        labelAt: v(-cw * 0.45, (yU + yE) / 2),
      };
    };
    front = bodyPiece('front');
    back = bodyPiece('back');
    pieces.push(front, back);
    add('shoulderR', 'Right shoulder', ['front', 'shoulderR', false], ['back', 'shoulderR', false]);
    add('shoulderL', 'Left shoulder', ['front', 'shoulderL', false], ['back', 'shoulderL', false]);
    add('sideR', 'Right side seam', ['front', 'sideR', false], ['back', 'sideR', false]);
    add('sideL', 'Left side seam', ['front', 'sideL', false], ['back', 'sideL', false]);
    Object.assign(dims, {
      length: yE,
      finishedChest: 4 * cw,
      finishedWaist: atWaist || yE > yW ? 4 * ww : 0,
      finishedHip: !atWaist && yE > yH ? 4 * (drop ? cw : hipQ) : 0,
      panelWidth: 2 * cw,
      hemWidthPerPanel: 2 * hemHalf,
      armholeDepth: AH,
      shoulderDrop: drop ? Math.max(0, cw - m.shoulderWidth / 2) : 0,
      sleeveAttachHalf: sp,
      frontNeckDepth: fd,
      backNeckDepth: p.backNeckDepth,
      neckOpeningPerimeter: polylineLength(necklineShape(c.neckline, nw, fd)) + polylineLength(necklineShape(0, nw, p.backNeckDepth)),
      sideSlit: slit > 5 ? slit : 0,
      waistDepth: yW,
    });

    // ---------- sleeves ----------
    if (c.sleeve > 0) {
      const gather = c.sleeve === 2 ? p.sleeveGather : 0;
      const band = c.cuff === 1;
      const C = p.bandWidth;
      let sleeve: PatternPiece;
      let ease: number;
      let SL: number;
      let half: number;
      let mid: number;
      if (drop) {
        // a kaftan sleeve: its top spans the straight armhole, front and back
        const T = AH + gather / 2;
        const dropBy = Math.max(0, cw - m.shoulderWidth / 2);
        SL = Math.max(80, p.sleeveLength - dropBy - (band ? p.cuffDepth : 0));
        half = Math.min(Math.max(p.cuffWidth / 2, band ? C / 2 : 0), T * 1.8);
        mid = 0;
        ease = gather / 2;
        sleeve = {
          id: 'sleeve',
          name: 'Sleeve',
          edges: [
            { id: 'capFront', kind: 'seam', points: [v(-T, 0), v(0, 0)], allowance: SA },
            { id: 'capBack', kind: 'seam', points: [v(0, 0), v(T, 0)], allowance: SA },
            { id: 'underarmBack', kind: 'seam', points: [v(T, 0), v(half, SL)], allowance: SA },
            { id: 'cuff', kind: band || sleeveRuffle ? 'seam' : 'hem', points: [v(half, SL), v(-half, SL)], allowance: band || sleeveRuffle ? SA : p.hemAllowance },
            { id: 'underarmFront', kind: 'seam', points: [v(-half, SL), v(-T, 0)], allowance: SA },
          ],
          grainline: [v(0, SL * 0.25), v(0, SL * 0.8)],
          notches: [
            { edgeId: 'capFront', t: 0.5, count: 1 },
            { edgeId: 'capBack', t: 0.5, count: 2 },
            { edgeId: 'capBack', t: 0, count: 1 },
          ],
          cutQuantity: 2,
          mirror: 'mirror-pair',
          labelAt: v(0, SL * 0.55),
        };
        dims.sleeveHalfWidth = T;
        dims.sleeveFinishedFromShoulder = SL + dropBy + (band ? p.cuffDepth : 0);
      } else {
        // a set-in sleeve: each half of the head is solved to its armhole plus ease (and gathers)
        const armF = polylineLength(front.edges.find((e) => e.id === 'armholeR')!.points);
        const armB = polylineLength(back.edges.find((e) => e.id === 'armholeR')!.points);
        const CH = Math.min(AH * 0.85, (armF + armB) * 0.3) * (gather > 0 ? 1.2 : 1);
        const capHalf = (w: number, sd: -1 | 1) =>
          sd < 0 ? cubic(v(-w, CH), v(-w * 0.55, CH), v(-w * 0.4, 0), v(0, 0)) : cubic(v(0, 0), v(w * 0.4, 0), v(w * 0.55, CH), v(w, CH));
        const solveW = (target: number, sd: -1 | 1) => {
          let lo = 10, hi = 900;
          for (let i = 0; i < 50; i++) {
            const md = (lo + hi) / 2;
            if (polylineLength(capHalf(md, sd)) < target) lo = md;
            else hi = md;
          }
          return (lo + hi) / 2;
        };
        ease = (p.sleeveEase + gather) / 2;
        const wF = solveW(armF + ease, -1);
        const wB = solveW(armB + ease, 1);
        SL = Math.max(CH + 60, p.sleeveLength - (band ? p.cuffDepth : 0));
        mid = (wB - wF) / 2;
        half = Math.max(p.cuffWidth / 2, band ? C / 2 : 0, 40);
        sleeve = {
          id: 'sleeve',
          name: 'Sleeve',
          edges: [
            { id: 'capFront', kind: 'seam', points: capHalf(wF, -1), allowance: SA },
            { id: 'capBack', kind: 'seam', points: capHalf(wB, 1), allowance: SA },
            { id: 'underarmBack', kind: 'seam', points: [v(wB, CH), v(mid + half, SL)], allowance: SA },
            { id: 'cuff', kind: band || sleeveRuffle ? 'seam' : 'hem', points: [v(mid + half, SL), v(mid - half, SL)], allowance: band || sleeveRuffle ? SA : p.hemAllowance },
            { id: 'underarmFront', kind: 'seam', points: [v(mid - half, SL), v(-wF, CH)], allowance: SA },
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
        dims.sleeveHalfWidth = (wF + wB) / 2;
        dims.capHeight = CH;
        dims.sleeveFinishedFromShoulder = SL + (band ? p.cuffDepth : 0);
      }
      if (gather > 0) sleeve.marks = [{ kind: 'slash', pts: sleeve.edges[0].points.concat(sleeve.edges[1].points.slice(1)).map((q) => v(q.x, q.y + 12)), label: 'Gathering stitches' }];
      pieces.push({ ...sleeve, id: 'sleeve#R', name: 'Sleeve (right)', cutQuantity: 1 }, { ...sleeve, id: 'sleeve#L', name: 'Sleeve (left)', cutQuantity: 1 });
      add('armFR', 'Right front armhole', ['front', 'armholeR', false], ['sleeve#R', 'capFront', true], ease);
      add('armBR', 'Right back armhole', ['back', 'armholeR', false], ['sleeve#R', 'capBack', false], ease);
      add('armFL', 'Left front armhole', ['front', 'armholeL', false], ['sleeve#L', 'capFront', false], ease);
      add('armBL', 'Left back armhole', ['back', 'armholeL', false], ['sleeve#L', 'capBack', true], ease);
      add('underR', 'Right underarm seam', ['sleeve#R', 'underarmBack', false], ['sleeve#R', 'underarmFront', true]);
      add('underL', 'Left underarm seam', ['sleeve#L', 'underarmBack', false], ['sleeve#L', 'underarmFront', true]);
      dims.sleevePieceLength = SL;
      dims.cuff = 2 * half;
      if (band) {
        const CD = p.cuffDepth;
        const overlap = 20;
        const cuffPiece: PatternPiece = {
          id: 'cuff',
          name: 'Cuff',
          edges: [
            { id: 'top', kind: 'seam', points: [v(-C / 2, 0), v(C / 2, 0)], allowance: SA },
            { id: 'endR', kind: 'seam', points: [v(C / 2, 0), v(C / 2, CD)], allowance: SA + overlap },
            { id: 'bottom', kind: 'open', points: [v(C / 2, CD), v(-C / 2, CD)], allowance: SA },
            { id: 'endL', kind: 'seam', points: [v(-C / 2, CD), v(-C / 2, 0)], allowance: SA },
          ],
          grainline: [v(-C * 0.3, CD / 2), v(C * 0.3, CD / 2)],
          notches: [{ edgeId: 'top', t: 0.5, count: 1 }],
          cutQuantity: 2,
          mirror: 'single',
          labelAt: v(0, CD * 0.3),
          marks: [{ kind: 'button', pts: [v(-C / 2 + 12, CD / 2)], label: 'Button' }],
        };
        pieces.push({ ...cuffPiece, id: 'cuff#R', name: 'Cuff (right)' }, { ...cuffPiece, id: 'cuff#L', name: 'Cuff (left)' });
        const extra = Math.max(0, 2 * half - C);
        add('cuffR', 'Right cuff to sleeve', ['sleeve#R', 'cuff', true], ['cuff#R', 'top', false], extra);
        add('cuffL', 'Left cuff to sleeve', ['sleeve#L', 'cuff', true], ['cuff#L', 'top', false], extra);
        add('cuffCloseR', 'Right cuff buttoned', ['cuff#R', 'endR', false], ['cuff#R', 'endL', true]);
        add('cuffCloseL', 'Left cuff buttoned', ['cuff#L', 'endR', false], ['cuff#L', 'endL', true]);
        dims.cuffBand = C;
        dims.cuffDepth = CD;
      }
      if (sleeveRuffle) {
        const Lc = 2 * half;
        const RW = Lc * (1 + p.ruffleFullness / 100);
        const RD = p.sleeveRuffleDepth;
        const ruffle: PatternPiece = {
          id: 'sleeveRuffle',
          name: 'Sleeve ruffle',
          edges: [
            { id: 'top', kind: 'seam', points: [v(-RW / 2, 0), v(RW / 2, 0)], allowance: SA },
            { id: 'endR', kind: 'seam', points: [v(RW / 2, 0), v(RW / 2, RD)], allowance: SA },
            { id: 'bottom', kind: 'hem', points: [v(RW / 2, RD), v(-RW / 2, RD)], allowance: Math.min(p.hemAllowance, 10) },
            { id: 'endL', kind: 'seam', points: [v(-RW / 2, RD), v(-RW / 2, 0)], allowance: SA },
          ],
          grainline: [v(-RW * 0.3, RD * 0.2), v(-RW * 0.3, RD * 0.8)],
          notches: [{ edgeId: 'top', t: 0.5, count: 1 }],
          cutQuantity: 1,
          mirror: 'single',
          labelAt: v(0, RD * 0.5),
          marks: [{ kind: 'slash', pts: [v(-RW / 2 + 10, 12), v(RW / 2 - 10, 12)], label: 'Gathering stitches' }],
        };
        pieces.push({ ...ruffle, id: 'sleeveRuffle#R', name: 'Sleeve ruffle (right)' }, { ...ruffle, id: 'sleeveRuffle#L', name: 'Sleeve ruffle (left)' });
        add('sleeveRuffleR', 'Right sleeve ruffle', ['sleeve#R', 'cuff', false], ['sleeveRuffle#R', 'top', true], RW - Lc);
        add('sleeveRuffleL', 'Left sleeve ruffle', ['sleeve#L', 'cuff', false], ['sleeveRuffle#L', 'top', true], RW - Lc);
        add('sleeveRuffleCloseR', 'Right sleeve ruffle closed', ['sleeveRuffle#R', 'endR', false], ['sleeveRuffle#R', 'endL', true]);
        add('sleeveRuffleCloseL', 'Left sleeve ruffle closed', ['sleeveRuffle#L', 'endR', false], ['sleeveRuffle#L', 'endL', true]);
        dims.sleeveRuffle = RW;
        dims.sleeveRuffleDepth = RD;
      }
    } else {
      dims.sleevePieceLength = 0;
      dims.cuff = 0;
    }

    // ---------- collar ----------
    if (c.collar >= 1) {
      const neckFR = polylineLength(front.edges.find((e) => e.id === 'necklineR')!.points);
      const neckFL = polylineLength(front.edges.find((e) => e.id === 'necklineL')!.points);
      const neckB = polylineLength(back.edges.find((e) => e.id === 'neckline')!.points);
      const B = neckFR + neckB + neckFL;
      const H = p.collarHeight;
      const k = 8;
      const curve = (hw: number, y0: number, n = 40) => Array.from({ length: n + 1 }, (_, i) => {
        const x = -hw + (2 * hw * i) / n;
        return v(x, y0 - k * (x / hw) ** 2);
      });
      let lo = B / 4, hi = B;
      for (let i = 0; i < 50; i++) {
        const md = (lo + hi) / 2;
        if (polylineLength(curve(md, H)) < B) lo = md;
        else hi = md;
      }
      const bw = (lo + hi) / 2;
      const bottom = curve(bw, H).reverse();
      const [cFR, cB, cFL] = splitAtLengths(bottom, [neckFR, neckB]);
      const shawl = c.collar === 2;
      // a shawl collar: widest at the back, narrowing to the V where its ends lap; its outer
      // edge is cut longer than the neck edge so it rolls over and lies flat on the chest
      const roll = shawl ? 0.09 : 0;
      const top = shawl
        ? curve(bw, H).map((q) => {
            const f = q.x / bw;
            const w = H * (0.42 + 0.58 * Math.cos((f * Math.PI) / 2) ** 0.7);
            return v(q.x * (1 + roll), q.y - w);
          })
        : curve(bw, 0);
      pieces.push({
        id: 'collar',
        name: shawl ? 'Shawl collar' : 'Collar stand',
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
        cutQuantity: 2,
        mirror: 'single',
        labelAt: v(0, H * 0.35),
        ...(shawl ? { marks: [{ kind: 'placement' as const, pts: [v(-bw * 0.5, H * 0.75), v(bw * 0.5, H * 0.75)], label: 'Cut one in cloth, one facing; the ends lap at the V, right over left' }] } : {}),
      });
      add('collarFR', 'Collar to right front neck', ['front', 'necklineR', false], ['collar', 'neckFrontR', false]);
      add('collarB', 'Collar to back neck', ['back', 'neckline', true], ['collar', 'neckBack', false]);
      add('collarFL', 'Collar to left front neck', ['front', 'necklineL', false], ['collar', 'neckFrontL', false]);
      dims.collarLength = B;
      dims.collarHeight = H;
      // the 3D drape starts a shawl collar turned over onto the chest
      if (shawl) dims.collarRoll = 1;
    }

    // ---------- front opening: placket or keyhole ----------
    const openDepth = (c.neckline === 3 ? fd * 0.7 : fd);
    if (c.placket === 1) {
      const PL = Math.min(p.placketLength, yE - openDepth - 80);
      const PW = p.placketWidth;
      const nB = Math.max(2, Math.round(p.buttons));
      frontMarks.push({ kind: 'slash', pts: [v(0, openDepth), v(0, openDepth + PL)], label: 'Placket slash' });
      pieces.push({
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
        // folded in half and overlapped at the slash, the two strips show as one band PW wide
        appliedTo: { piece: 'front', places: [{ dx: 0, dy: openDepth, sx: 0.5 }] },
        marks: [
          { kind: 'slash', pts: [v(0, 0), v(0, PL)], label: 'Fold' },
          ...Array.from({ length: nB }, (_, i) => ({ kind: 'button' as const, pts: [v(-PW / 2, PL * ((i + 0.5) / nB))] })),
        ],
      });
      dims.placketLength = PL;
    } else if (c.neckline === 4) {
      const KL = Math.min(p.placketLength, 160);
      frontMarks.push({ kind: 'slash', pts: [v(0, fd), v(0, fd + KL)], label: 'Keyhole: slash, face, loop and button at the neck' });
      dims.placketLength = KL;
    }

    // ---------- applied yoke ----------
    const yd = Math.min(Math.max(p.yokeDepth, fd + 40), yU - 30);
    if (c.yoke === 1 && yd > fd + 30) {
      const neck = necklineShape(c.neckline, nw, fd);
      const armR = front.edges.find((e) => e.id === 'armholeR')!.points;
      const [armTop] = splitAtY(armR, yd);
      const xr = xAtY(armR, yd);
      pieces.push({
        id: 'yoke',
        name: 'Applied front yoke',
        edges: [
          { id: 'neckline', kind: 'neck', points: neck, allowance: p.neckAllowance },
          { id: 'shoulderR', kind: 'open', points: [v(nw, 0), v(sp, s)], allowance: SA },
          { id: 'armholeR', kind: 'open', points: armTop, allowance: SA },
          { id: 'bottom', kind: 'open', points: [v(xr, yd), v(-xr, yd)], allowance: SA },
          { id: 'armholeL', kind: 'open', points: mirrorX(armTop), allowance: SA },
          { id: 'shoulderL', kind: 'open', points: [v(-sp, s), v(-nw, 0)], allowance: SA },
        ],
        grainline: [v(-sp * 0.5, s + 10), v(-sp * 0.5, yd - 10)],
        notches: [],
        cutQuantity: 1,
        mirror: 'single',
        labelAt: v(sp * 0.45, (fd + yd) / 2),
        flatOnly: true,
        appliedTo: { piece: 'front', places: [{ dx: 0, dy: 0 }] },
      });
      frontMarks.push({ kind: 'placement', pts: [v(-xr, yd), v(xr, yd)], label: 'Yoke line' });
      dims.yokeDepth = yd;
    }

    // ---------- embroidery panel ----------
    if (c.panel === 1) frontMarks.push({ kind: 'placement', pts: rect(-(nw + 60), 25, nw + 60, Math.min(fd + 130, yE - 60)), label: 'Neck embroidery panel' });
    if (c.panel === 2) frontMarks.push({ kind: 'placement', pts: rect(-80, fd + 10, 80, Math.min(fd + 460, (joined ? yW : yE) - 60)), label: 'Front bib embroidery panel' });

    // ---------- chest pocket ----------
    if (c.pockets === 1 || c.pockets === 3) {
      const x0 = nw + 25;
      const W = Math.min(p.pocketWidth, cw - x0 - 30);
      const y0 = s + AH * 0.35;
      if (W >= 60) {
        frontMarks.push({ kind: 'placement', pts: rect(x0, y0, x0 + W, y0 + p.pocketDepth), label: 'Chest pocket' });
        pieces.push({ ...patchPiece('pocket', 'Chest pocket', W, p.pocketDepth, 1, SA, p.hemAllowance), appliedTo: { piece: 'front', places: [{ dx: x0 + W / 2, dy: y0 }] } });
      }
    }
  }

  // ---------- skirt sewn on at the waist ----------
  let skirtHem = 0;
  if (joined) {
    const top = hasBody ? ww : (m.waist + p.waistEase) / 4;
    const tw = top + (c.skirt === 2 ? p.skirtGather / 4 : 0);
    const yS = yW;
    const yHem = yS + p.skirtLength;
    const hipX = Math.max(hipQ, tw);
    let knots: Vec2[];
    if (c.skirt === 2) knots = [v(tw, yS), v(tw + p.skirtFlare, yHem)];
    else if (c.skirt === 3) {
      const yK = yS + Math.min(Math.max(p.flareFrom, yH - yS + 100), p.skirtLength - 150);
      knots = [v(tw, yS), v(hipX, yH), v(hipX - 20, yK), v(hipX + p.skirtFlare, yHem)];
    } else knots = yH < yHem - 40 ? [v(tw, yS), v(hipX, yH), v(hipX + p.skirtFlare, yHem)] : [v(tw, yS), v(tw + p.skirtFlare, yHem)];
    const side = knots.length > 2 ? smoothThrough(knots) : knots;
    const slit = c.skirt === 1 && !hemRuffle ? Math.min(Math.max(p.skirtSlit, 0), p.skirtLength - (yH - yS) - 60) : 0;
    const [sideR, slitR] = slit > 5 ? splitAtY(side, yHem - slit) : [side, null];
    const HR = side[side.length - 1];
    skirtHem = HR.x;
    const skirtPiece = (id: 'skirtFront' | 'skirtBack'): PatternPiece => ({
      id,
      name: id === 'skirtFront' ? 'Skirt front' : 'Skirt back',
      edges: [
        { id: 'waist', kind: hasBody ? 'seam' : 'open', points: [v(-tw, yS), v(tw, yS)], allowance: hasBody ? SA : 35 },
        { id: 'sideR', kind: 'seam', points: sideR, allowance: SA },
        ...(slitR ? [{ id: 'slitR', kind: 'open' as const, points: slitR, allowance: SA }] : []),
        { id: 'hem', kind: 'hem', points: [HR, v(-HR.x, HR.y)], allowance: p.hemAllowance },
        ...(slitR ? [{ id: 'slitL', kind: 'open' as const, points: mirrorX(slitR), allowance: SA }] : []),
        { id: 'sideL', kind: 'seam', points: mirrorX(sideR), allowance: SA },
      ],
      grainline: [v(tw * 0.4, yS + 60), v(tw * 0.4, yHem - 80)],
      notches: [
        { edgeId: 'waist', t: 0.5, count: id === 'skirtFront' ? 1 : 2 },
        { edgeId: 'sideR', t: 0.5, count: 1 },
        { edgeId: 'sideL', t: 0.5, count: 1 },
      ],
      cutQuantity: 1,
      mirror: 'single',
      labelAt: v(-tw * 0.4, (yS + yHem) / 2),
    });
    const sf = skirtPiece('skirtFront');
    const sb = skirtPiece('skirtBack');
    pieces.push(sf, sb);
    lowerMarks = [];
    sf.marks = lowerMarks;
    add('skirtSideR', 'Right skirt side seam', ['skirtFront', 'sideR', false], ['skirtBack', 'sideR', false]);
    add('skirtSideL', 'Left skirt side seam', ['skirtFront', 'sideL', false], ['skirtBack', 'sideL', false]);
    if (hasBody) {
      const gathers = c.skirt === 2 ? p.skirtGather / 2 : 0;
      add('waistF', 'Front waist seam', ['front', 'waist', false], ['skirtFront', 'waist', true], gathers);
      add('waistB', 'Back waist seam', ['back', 'waist', false], ['skirtBack', 'waist', true], gathers);
      if (c.skirt === 2) for (const pc of [sf, sb]) (pc.marks ??= []).push({ kind: 'slash', pts: [v(-tw + 10, yS + 12), v(tw - 10, yS + 12)], label: 'Gathering stitches' });
      (back!.marks ??= []).push({ kind: 'slash', pts: [v(0, p.backNeckDepth + 40), v(0, yW)], label: 'Invisible zip (centre back)' });
    } else {
      anchors.push({ piece: 'skirtFront', edge: 'waist', note: 'Elastic or drawstring waist' }, { piece: 'skirtBack', edge: 'waist', note: 'Elastic or drawstring waist' });
    }
    Object.assign(dims, {
      skirtLength: p.skirtLength,
      skirtHemWidth: 4 * HR.x,
      totalLength: yHem,
      waistDepth: yW,
      finishedWaist: dims.finishedWaist || 4 * top,
      finishedHip: 4 * hipX,
      skirtSlit: slit > 5 ? slit : 0,
    });
    if (!hasBody) Object.assign(dims, { length: yHem, panelWidth: 2 * tw, armholeDepth: 0, sleevePieceLength: 0, cuff: 0, hemWidthPerPanel: 2 * HR.x });
  }

  // ---------- peplum: a short skirt sewn on at the waist of a top ----------
  if (peplumOn) {
    const gathered = c.peplum === 2;
    const PL = p.peplumLength;
    const tw = ww + (gathered ? p.peplumGather / 4 : 0);
    const yS = yW;
    let waistPts: Vec2[];
    let sideR: Vec2[];
    let hemPts: Vec2[];
    // the hem embroidery band: 40 to 120 mm above the hem (less on a short peplum)
    const b0 = Math.min(40, PL * 0.2), b1 = Math.min(120, PL * 0.6);
    let band: Vec2[];
    // a flared peplum is cut as part of a ring, so it flares without gathers:
    // the waist is an arc as long as the bodice waist, the hem a longer arc
    const theta = gathered ? 0 : Math.min(p.peplumFlare / PL, Math.PI / 2);
    if (theta > 0.01) {
      const r1 = tw / theta;
      const r2 = r1 + PL;
      const apexY = yS - r1;
      const arc = (r: number, from: number, to: number, n = 24) => Array.from({ length: n + 1 }, (_, i) => {
        const a = from + ((to - from) * i) / n;
        return v(r * Math.sin(a), apexY + r * Math.cos(a));
      });
      waistPts = arc(r1, -theta, theta);
      sideR = [v(r1 * Math.sin(theta), apexY + r1 * Math.cos(theta)), v(r2 * Math.sin(theta), apexY + r2 * Math.cos(theta))];
      hemPts = arc(r2, theta, -theta, 36);
      const inner = arc(r2 - b1, -theta * 0.95, theta * 0.95, 24);
      const outer = arc(r2 - b0, theta * 0.95, -theta * 0.95, 24);
      band = [...inner, ...outer, inner[0]];
    } else {
      const hw = tw + (gathered ? p.peplumFlare : 0);
      waistPts = [v(-tw, yS), v(tw, yS)];
      sideR = [v(tw, yS), v(hw, yS + PL)];
      hemPts = [v(hw, yS + PL), v(-hw, yS + PL)];
      band = rect(-(hw - 25), yS + PL - b1, hw - 25, yS + PL - b0);
    }
    const peplumPiece = (id: 'peplumFront' | 'peplumBack'): PatternPiece => ({
      id,
      name: id === 'peplumFront' ? 'Peplum front' : 'Peplum back',
      edges: [
        { id: 'waist', kind: 'seam', points: waistPts, allowance: SA },
        { id: 'sideR', kind: 'seam', points: sideR, allowance: SA },
        { id: 'hem', kind: 'hem', points: hemPts, allowance: p.hemAllowance },
        { id: 'sideL', kind: 'seam', points: mirrorX(sideR), allowance: SA },
      ],
      grainline: [v(0, yS + PL * 0.15), v(0, yS + PL * 0.85)],
      notches: [{ edgeId: 'waist', t: 0.5, count: id === 'peplumFront' ? 1 : 2 }],
      cutQuantity: 1,
      mirror: 'single',
      labelAt: v(-tw * 0.4, yS + PL * 0.5),
      ...(gathered ? { marks: [{ kind: 'slash' as const, pts: [v(-tw + 10, yS + 12), v(tw - 10, yS + 12)], label: 'Gathering stitches' }] } : {}),
    });
    pieces.push(peplumPiece('peplumFront'), peplumPiece('peplumBack'));
    add('peplumSideR', 'Right peplum side seam', ['peplumFront', 'sideR', false], ['peplumBack', 'sideR', false]);
    add('peplumSideL', 'Left peplum side seam', ['peplumFront', 'sideL', false], ['peplumBack', 'sideL', false]);
    const gathers = gathered ? p.peplumGather / 2 : 0;
    add('waistF', 'Front waist seam', ['front', 'waist', false], ['peplumFront', 'waist', true], gathers);
    add('waistB', 'Back waist seam', ['back', 'waist', false], ['peplumBack', 'waist', true], gathers);
    if (c.body === 2) (back!.marks ??= []).push({ kind: 'slash', pts: [v(0, p.backNeckDepth + 40), v(0, yW)], label: 'Invisible zip (centre back)' });
    const hemHalfW = hemPts[0].x;
    Object.assign(dims, { peplumLength: PL, peplumHemWidth: 2 * polylineLength(hemPts), totalLength: yS + PL, waistDepth: yW, finishedWaist: 4 * ww });
    peplumHem = { y: Math.max(...hemPts.map((q) => q.y)), half: hemHalfW, band };
  }

  // ---------- hip pockets and hem band, on the skirt when there is one ----------
  const lowY = joined ? yW + p.skirtLength : yE;
  const lowHalf = joined ? skirtHem : hemHalf;
  if ((c.pockets === 2 || c.pockets === 3) && (joined || (hasBody && yE > yH + 120))) {
    const target = lowerMarks ?? frontMarks;
    const xc = (joined ? Math.max(hipQ, ww) : drop ? cw : hipQ) * 0.55;
    const W = p.pocketWidth;
    const y0 = yH - 40;
    target.push({ kind: 'placement', pts: rect(xc - W / 2, y0, xc + W / 2, y0 + p.pocketDepth), label: 'Hip pocket' }, { kind: 'placement', pts: rect(-xc - W / 2, y0, -xc + W / 2, y0 + p.pocketDepth), label: 'Hip pocket' });
    pieces.push({ ...patchPiece('hipPocket', 'Hip pocket', W, p.pocketDepth, 2, SA, p.hemAllowance), appliedTo: { piece: lowerMarks ? 'skirtFront' : 'front', places: [{ dx: xc, dy: y0 }, { dx: -xc, dy: y0 }] } });
  }
  if (c.panel === 3 && peplumHem) {
    const mark: PieceMark = { kind: 'placement', pts: peplumHem.band, label: 'Hem embroidery band' };
    for (const pc of pieces) if (pc.id === 'peplumFront' || pc.id === 'peplumBack') (pc.marks ??= []).push(mark);
  } else if (c.panel === 3 && (hasBody || joined)) {
    const mark: PieceMark = { kind: 'placement', pts: rect(-(lowHalf - 25), lowY - 120, lowHalf - 25, lowY - 40), label: 'Hem embroidery band' };
    if (joined) for (const pc of pieces) if (pc.id === 'skirtFront' || pc.id === 'skirtBack') (pc.marks ??= []).push(mark);
    if (!joined) {
      frontMarks.push(mark);
      (back!.marks ??= []).push(mark);
    }
  }
  if (front && frontMarks.length) front.marks = [...(front.marks ?? []), ...frontMarks];

  // ---------- ruffles: a gathered strip sewn to the lowest hem, or to the sleeve ends ----------
  const fullness = 1 + p.ruffleFullness / 100;
  if (hemRuffle) {
    const pair: [string, string] | null = joined ? ['skirtFront', 'skirtBack'] : peplumOn ? ['peplumFront', 'peplumBack'] : hasBody ? ['front', 'back'] : null;
    if (pair) {
      const RD = p.ruffleDepth;
      pair.forEach((pid, k) => {
        const pc = pieces.find((x) => x.id === pid)!;
        const hem = pc.edges.find((e) => e.id === 'hem')!;
        hem.kind = 'seam';
        hem.allowance = SA;
        const Lh = polylineLength(hem.points);
        const W = (Lh * fullness) / 2;
        const y0 = hem.points[0].y;
        const rid = k === 0 ? 'ruffleFront' : 'ruffleBack';
        pieces.push({
          id: rid,
          name: k === 0 ? 'Hem ruffle front' : 'Hem ruffle back',
          edges: [
            { id: 'top', kind: 'seam', points: [v(-W, y0), v(W, y0)], allowance: SA },
            { id: 'sideR', kind: 'seam', points: [v(W, y0), v(W, y0 + RD)], allowance: SA },
            { id: 'hem', kind: 'hem', points: [v(W, y0 + RD), v(-W, y0 + RD)], allowance: Math.min(p.hemAllowance, 10) },
            { id: 'sideL', kind: 'seam', points: [v(-W, y0 + RD), v(-W, y0)], allowance: SA },
          ],
          grainline: [v(-W * 0.5, y0 + RD * 0.2), v(-W * 0.5, y0 + RD * 0.8)],
          notches: [{ edgeId: 'top', t: 0.5, count: k === 0 ? 1 : 2 }],
          cutQuantity: 1,
          mirror: 'single',
          labelAt: v(0, y0 + RD * 0.5),
          marks: [{ kind: 'slash', pts: [v(-W + 10, y0 + 12), v(W - 10, y0 + 12)], label: 'Gathering stitches' }],
        });
        add(k === 0 ? 'ruffleF' : 'ruffleB', k === 0 ? 'Front hem ruffle' : 'Back hem ruffle', [pid, 'hem', false], [rid, 'top', true], 2 * W - Lh);
      });
      add('ruffleSideR', 'Right ruffle side seam', ['ruffleFront', 'sideR', false], ['ruffleBack', 'sideR', false]);
      add('ruffleSideL', 'Left ruffle side seam', ['ruffleFront', 'sideL', false], ['ruffleBack', 'sideL', false]);
      dims.ruffleDepth = RD;
      dims.totalLength = (dims.totalLength || dims.length || 0) + RD;
    }
  }

  // ---------- wrapper ----------
  if (c.skirt === 4) {
    const WW = p.wrapperWidth / 2;
    const WL = p.wrapperLength;
    const H = p.hemAllowance;
    pieces.push({
      id: 'wrapper',
      name: 'Wrapper',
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
    });
    anchors.push({ piece: 'wrapper', edge: 'waistline', note: 'Tied round the waist' });
    Object.assign(dims, { wrapperWidth: p.wrapperWidth, wrapperLength: WL, waistDepth: yW, wrapperFrontHalf: hipQ + 30 });
    if (!hasBody) Object.assign(dims, { length: WL, panelWidth: 0, armholeDepth: 0, sleevePieceLength: 0, cuff: 0, hemWidthPerPanel: 0 });
  }

  // ---------- headwear: cut and printed, tied or worn on the head, not draped ----------
  if (c.headwear === 1) {
    const GL = p.geleLength, GW = p.geleWidth;
    pieces.push({
      id: 'gele',
      name: 'Gele (head tie)',
      edges: [
        { id: 'top', kind: 'hem', points: [v(-GL / 2, 0), v(GL / 2, 0)], allowance: 10 },
        { id: 'endR', kind: 'hem', points: [v(GL / 2, 0), v(GL / 2, GW)], allowance: 10 },
        { id: 'bottom', kind: 'hem', points: [v(GL / 2, GW), v(-GL / 2, GW)], allowance: 10 },
        { id: 'endL', kind: 'hem', points: [v(-GL / 2, GW), v(-GL / 2, 0)], allowance: 10 },
      ],
      grainline: [v(-GL * 0.3, GW / 2), v(GL * 0.3, GW / 2)],
      notches: [{ edgeId: 'top', t: 0.5, count: 1 }, { edgeId: 'bottom', t: 0.5, count: 1 }],
      cutQuantity: 1,
      mirror: 'single',
      labelAt: v(-GL * 0.2, GW * 0.45),
      flatOnly: true,
      marks: [{ kind: 'slash', pts: [v(0, 0), v(0, GW)], label: 'Centre: on the forehead, then tied at the back' }],
    });
    Object.assign(dims, { geleLength: GL, geleWidth: GW });
  } else if (c.headwear === 2) {
    // a round cap: a band sewn into a ring, closed by a round crown
    const C = m.head + p.filaEase;
    const H = p.filaHeight;
    const rc = C / (2 * Math.PI);
    const half = (from: number) => Array.from({ length: 25 }, (_, i) => {
      const a = from + (Math.PI * i) / 24;
      return v(rc * Math.cos(a), rc * Math.sin(a));
    });
    pieces.push(
      {
        id: 'filaBand',
        name: 'Fila band',
        edges: [
          { id: 'topL', kind: 'seam', points: [v(-C / 2, 0), v(0, 0)], allowance: SA },
          { id: 'topR', kind: 'seam', points: [v(0, 0), v(C / 2, 0)], allowance: SA },
          { id: 'endR', kind: 'seam', points: [v(C / 2, 0), v(C / 2, H)], allowance: SA },
          { id: 'bottom', kind: 'hem', points: [v(C / 2, H), v(-C / 2, H)], allowance: p.hemAllowance },
          { id: 'endL', kind: 'seam', points: [v(-C / 2, H), v(-C / 2, 0)], allowance: SA },
        ],
        grainline: [v(-C * 0.3, H * 0.5), v(C * 0.3, H * 0.5)],
        notches: [{ edgeId: 'topR', t: 0, count: 1 }],
        cutQuantity: 2,
        mirror: 'single',
        labelAt: v(-C * 0.2, H * 0.45),
        flatOnly: true,
        marks: [{ kind: 'placement', pts: [v(-C / 2, H * 0.5), v(C / 2, H * 0.5)], label: 'Cut one in cloth, one in lining; interface the cloth' }],
      },
      {
        id: 'filaCrown',
        name: 'Fila crown',
        edges: [
          { id: 'halfL', kind: 'seam', points: half(Math.PI), allowance: SA },
          { id: 'halfR', kind: 'seam', points: half(0), allowance: SA },
        ],
        grainline: [v(0, -rc * 0.6), v(0, rc * 0.6)],
        notches: [{ edgeId: 'halfL', t: 0, count: 1 }, { edgeId: 'halfR', t: 0, count: 1 }],
        cutQuantity: 2,
        mirror: 'single',
        labelAt: v(0, 0),
        flatOnly: true,
      },
    );
    add('filaCrownL', 'Crown to band (left)', ['filaBand', 'topL', false], ['filaCrown', 'halfL', false]);
    add('filaCrownR', 'Crown to band (right)', ['filaBand', 'topR', false], ['filaCrown', 'halfR', false]);
    add('filaBack', 'Band closed at the back', ['filaBand', 'endR', false], ['filaBand', 'endL', true]);
    Object.assign(dims, { headRound: C, filaHeight: H, filaCrownDiameter: 2 * rc });
  } else if (c.headwear === 3) {
    // a gobi: a tall tube closed flat across the top, worn folded over to one side
    const C = m.head + p.filaEase;
    const H = p.filaHeight;
    const gobi = (id: 'gobiFront' | 'gobiBack'): PatternPiece => ({
      id,
      name: id === 'gobiFront' ? 'Gobi front' : 'Gobi back',
      edges: [
        { id: 'top', kind: 'seam', points: [v(-C / 4, 0), v(C / 4, 0)], allowance: SA },
        { id: 'sideR', kind: 'seam', points: [v(C / 4, 0), v(C / 4, H)], allowance: SA },
        { id: 'bottom', kind: 'hem', points: [v(C / 4, H), v(-C / 4, H)], allowance: p.hemAllowance },
        { id: 'sideL', kind: 'seam', points: [v(-C / 4, H), v(-C / 4, 0)], allowance: SA },
      ],
      grainline: [v(0, H * 0.2), v(0, H * 0.8)],
      notches: [],
      cutQuantity: 1,
      mirror: 'single',
      labelAt: v(0, H * 0.45),
      flatOnly: true,
    });
    pieces.push(gobi('gobiFront'), gobi('gobiBack'));
    add('gobiTop', 'Gobi top', ['gobiFront', 'top', false], ['gobiBack', 'top', false]);
    add('gobiSideR', 'Gobi right side', ['gobiFront', 'sideR', false], ['gobiBack', 'sideR', false]);
    add('gobiSideL', 'Gobi left side', ['gobiFront', 'sideL', false], ['gobiBack', 'sideL', false]);
    Object.assign(dims, { headRound: C, filaHeight: H });
  } else if (c.headwear === 4) {
    // abeti aja ("like a dog's ears"): two side panels sewn at centre front, centre back
    // and along a ridge over the top, with an ear flap on each side worn turned up
    const C = m.head + p.filaEase;
    const H = p.filaHeight;
    const q = C / 4; // half a panel's headline: the panel runs centre front (-q) to centre back (+q)
    const ends = H * 0.42; // the ridge drops to here at the front and back
    const ear = Math.min(95, Math.max(50, H * 0.45));
    // the ridge, from the back over the top to the front: highest in the middle
    const ridge = Array.from({ length: 17 }, (_, i) => {
      const t = i / 16;
      return v(q * 0.96 * (1 - 2 * t), ends * (2 * t - 1) ** 2);
    });
    // the hem along the headline, front to back, round the ear flap over the ear
    const e0 = -q * 0.3;
    const ew = q * 0.6;
    const hem = [v(-q, H), v(e0, H), v(e0 + ew * 0.1, H + ear * 0.7), v(e0 + ew * 0.35, H + ear), v(e0 + ew * 0.65, H + ear), v(e0 + ew * 0.9, H + ear * 0.7), v(e0 + ew, H), v(q, H)];
    const panel = (id: 'abetiR' | 'abetiL'): PatternPiece => ({
      id,
      name: id === 'abetiR' ? 'Abeti aja right side' : 'Abeti aja left side',
      edges: [
        { id: 'ridge', kind: 'seam', points: ridge, allowance: SA },
        { id: 'front', kind: 'seam', points: [ridge[ridge.length - 1], v(-q, H)], allowance: SA },
        { id: 'hem', kind: 'hem', points: hem, allowance: p.hemAllowance },
        { id: 'back', kind: 'seam', points: [v(q, H), ridge[0]], allowance: SA },
      ],
      grainline: [v(0, H * 0.35), v(0, H * 0.9)],
      notches: [{ edgeId: 'ridge', t: 0.5, count: 1 }],
      cutQuantity: 2,
      mirror: 'single',
      labelAt: v(0, H * 0.6),
      flatOnly: true,
      marks: [
        { kind: 'slash', pts: [v(e0, H), v(e0 + ew, H)], label: 'Ear flap: turned up along here when worn' },
        { kind: 'placement', pts: [v(-q * 0.8, H * 0.8), v(q * 0.8, H * 0.8)], label: 'Cut a pair in cloth and a pair in lining; interface the cloth' },
      ],
    });
    pieces.push(panel('abetiR'), panel('abetiL'));
    add('abetiRidge', 'Abeti aja ridge (over the top)', ['abetiR', 'ridge', false], ['abetiL', 'ridge', false]);
    add('abetiFront', 'Abeti aja centre front', ['abetiR', 'front', false], ['abetiL', 'front', false]);
    add('abetiBack', 'Abeti aja centre back', ['abetiR', 'back', false], ['abetiL', 'back', false]);
    Object.assign(dims, { headRound: C, filaHeight: H, abetiEar: ear });
  }

  if (!hasBody && !joined && c.skirt !== 4) Object.assign(dims, { length: 0, panelWidth: 0, armholeDepth: 0, sleevePieceLength: 0, cuff: 0, hemWidthPerPanel: 0 });

  const out: Pattern = {
    garment: 'parts',
    draftVersion: PARTS_DRAFT_VERSION,
    pieces,
    seams,
    dimensions: dims,
    ...(anchors.length ? { anchors } : {}),
  };
  if (hasBody && c.body === 2 && c.princess > 0) return princessSeams(out, m, c.princess, { s, yU, yW, yH, yE, cw, ww, hipQ, SA });
  return out;
}

/**
 * Princess seams: the fitted front and back cut into a centre panel and a side
 * panel each side, along a line from the armhole (or the middle of the shoulder)
 * over the bust point and down through the waist to the hem. The front side
 * seams bow out over the bust so the panels shape the cloth round it (from the
 * bust measurements when taken). The seams they cross are split to match.
 */
function princessSeams(pat: Pattern, m: Measurements, style: number, g: { s: number; yU: number; yW: number; yH: number; yE: number; cw: number; ww: number; hipQ: number; SA: number }): Pattern {
  let out = pat;
  const bustSpan = isTaken(m, 'bustSpan') ? m.bustSpan! : 0;
  const bustPoint = isTaken(m, 'bustPoint') ? m.bustPoint! : 0;
  const underBust = isTaken(m, 'underBust') ? m.underBust! : 0;
  for (const id of ['front', 'back'] as const) {
    const pc = out.pieces.find((x) => x.id === id);
    if (!pc) continue;
    const isF = id === 'front';
    // an edge, or its two parts when the other piece's princess seam already cut it to match
    const edge = (e: string) => {
      const whole = pc.edges.find((x) => x.id === e)?.points;
      if (whole) return whole;
      const a = pc.edges.find((x) => x.id === `${e}~1`)?.points;
      const b = pc.edges.find((x) => x.id === `${e}~2`)?.points;
      return a && b ? [...a, ...b.slice(1)] : undefined;
    };
    const junction = (e: string) => pc.edges.find((x) => x.id === `${e}~1`)?.points.at(-1);
    const arm = edge('armholeR');
    const sh = edge('shoulderR');
    const bottom = edge('hem') ?? edge('waist');
    if (!arm || !sh || !bottom) continue;
    // shoulder princess: the back starts where the front's seam meets the shoulder
    const start = style === 2 ? (junction('shoulderR') ?? pointAt(sh, 0.5).p) : pointAt(arm, 0.45).p;
    // the bust point (front) or shoulder blade (back), then the waist, the hip and the hem
    const xb = isF ? Math.min(g.cw * 0.62, Math.max(65, bustSpan ? bustSpan / 2 : g.cw * 0.42)) : g.cw * 0.48;
    const yb = isF ? Math.min(g.yW - 40, Math.max(g.yU - 20, bustPoint ? Math.sqrt(Math.max(0, bustPoint ** 2 - (xb - 0) ** 2)) * 0.98 : g.yU + 25)) : g.yU - 30;
    const xw = Math.min(g.ww * 0.55, xb);
    const yBottom = Math.max(...bottom.map((q) => q.y));
    const xe = g.yE <= g.yW + 5 ? xw : Math.min(xw + (g.hipQ * 0.5 - xw) * Math.min(1, (g.yE - g.yW) / Math.max(1, g.yH - g.yW)), Math.max(...bottom.map((q) => Math.abs(q.x))) * 0.7);
    const knots = [start, v(xb + (start.x - xb) * 0.35, start.y + (yb - start.y) * 0.6), v(xb, yb)];
    if (g.yW < yBottom - 30) knots.push(v(xw, g.yW));
    if (g.yH < yBottom - 30) knots.push(v(xe, g.yH));
    // end on the hem (or waist) where it is at that width: a curved hem is lower at the centre
    let yEnd = yBottom;
    for (let k = 1; k < bottom.length; k++) {
      const a = bottom[k - 1], b = bottom[k];
      if ((a.x - xe) * (b.x - xe) <= 0 && a.x !== b.x) yEnd = a.y + ((b.y - a.y) * (xe - a.x)) / (b.x - a.x);
    }
    knots.push(v(xe, yEnd));
    const line = smoothThrough(knots, 10);
    // bust shaping, front only: most at the bust point, none at the armhole and below the waist
    const bowMm = isF ? Math.max(4, Math.min(16, underBust ? (m.chest - underBust) * 0.07 : (m.chest - m.waist) * 0.035)) : 0;
    const weight = (_t: number, q: Vec2) => (q.y <= yb ? Math.sin((Math.PI / 2) * Math.max(0, Math.min(1, (q.y - start.y) / Math.max(1, yb - start.y)))) : Math.max(0, 1 - (q.y - yb) / Math.max(1, g.yW - yb)));
    const name = isF ? 'front' : 'back';
    const sideId = isF ? 'sideFront' : 'sideBack';
    const label = isF ? 'Side front' : 'Side back';
    for (const side of ['R', 'L'] as const) {
      const ln = side === 'R' ? line : line.map((q) => v(-q.x, q.y));
      out = splitPiece(out, id, {
        line: ln,
        keepAt: v(0, (g.yU + g.yW) / 2),
        keepName: isF ? 'Centre front' : 'Centre back',
        other: { id: `${sideId}#${side}`, name: `${label} (${side === 'R' ? 'right' : 'left'})` },
        edgeId: `princess${side}`,
        seamId: `princess${isF ? 'F' : 'B'}${side}`,
        seamName: `${side === 'R' ? 'Right' : 'Left'} ${name} princess seam`,
        seamAllowance: g.SA,
        bow: bowMm > 0 ? { mm: bowMm, weight } : undefined,
        zone: isF ? 'front' : 'back',
      });
    }
  }
  return { ...out, dimensions: { ...out.dimensions, princess: style } };
}

function partsHandles(pattern: Pattern, p: GarmentParams): Handle[] {
  const q = { ...DEFAULT_PARTS, ...p } as PartsParams;
  const D = pattern.dimensions;
  const out: Handle[] = [];
  const piece = (id: string) => pattern.pieces.find((x) => x.id === id);
  for (const id of ['front', 'back'] as const) {
    const pc = piece(id);
    if (!pc) continue;
    const neck = id === 'front' ? 'frontNeckDepth' : 'backNeckDepth';
    const hem = pc.edges.find((e) => e.id === 'hem');
    out.push(
      { id: `${id}:side`, pieceId: id, at: v(D.panelWidth / 2, q.shoulderSlope + D.armholeDepth), axis: 'x', param: 'chestEase', factor: 4, label: 'Underarm: drag out to add chest ease' },
      { id: `${id}:neck`, pieceId: id, at: v(0, q[neck]), axis: 'y', param: neck, factor: 1, label: 'Neckline: drag down to deepen' },
      { id: `${id}:neckWidth`, pieceId: id, at: v(q.neckWidth / 2, 0), axis: 'x', param: 'neckWidth', factor: 2, label: 'Neck point: drag out to widen the neck' },
    );
    if (hem) {
      const corner = hem.points[0];
      const curveKey = id === 'front' ? 'hemCurveFront' : 'hemCurveBack';
      out.push(
        { id: `${id}:hem`, pieceId: id, at: corner, axis: 'y', param: 'length', factor: 1, label: 'Hem at the side: drag down to lengthen' },
        { id: `${id}:hemCurve`, pieceId: id, at: v(0, corner.y + q[curveKey]), axis: 'y', param: curveKey, factor: 1, label: 'Hem centre: drag down to curve the hem (high-low when the back drops more)' },
        { id: `${id}:flare`, pieceId: id, at: v(corner.x - 1, corner.y), axis: 'x', param: 'hemFlare', factor: 1, label: 'Hem corner: drag out to flare the hem' },
      );
    }
    if (q.body === 2 && D.finishedWaist > 0 && pc.edges.some((e) => e.id === 'waist')) {
      out.push({ id: `${id}:waist`, pieceId: id, at: v(D.finishedWaist / 4, D.waistDepth), axis: 'x', param: 'waistEase', factor: 4, label: 'Waist: drag out to loosen, in to take in' });
    }
  }
  if (piece('sleeve#R')) {
    out.push(
      { id: 'sleeve:end', pieceId: 'sleeve#R', at: v(0, D.sleevePieceLength), axis: 'y', param: 'sleeveLength', factor: 1, label: 'Sleeve end: drag down to lengthen' },
      { id: 'sleeve:cuff', pieceId: 'sleeve#R', at: v(D.cuff / 2, D.sleevePieceLength), axis: 'x', param: 'cuffWidth', factor: 2, label: 'Sleeve hem: drag out for a wider (bell) sleeve' },
    );
  }
  for (const id of ['peplumFront', 'peplumBack']) {
    const pc = piece(id);
    const hem = pc?.edges.find((e) => e.id === 'hem');
    if (!pc || !hem) continue;
    const mid = hem.points[Math.floor(hem.points.length / 2)];
    out.push(
      { id: `${id}:hem`, pieceId: id, at: mid, axis: 'y', param: 'peplumLength', factor: 1, label: 'Peplum hem: drag down to lengthen' },
      { id: `${id}:flare`, pieceId: id, at: hem.points[0], axis: 'x', param: 'peplumFlare', factor: 1, label: 'Peplum hem corner: drag out to flare' },
    );
  }
  for (const id of ['skirtFront', 'skirtBack']) {
    const pc = piece(id);
    const hem = pc?.edges.find((e) => e.id === 'hem');
    if (!pc || !hem) continue;
    out.push(
      { id: `${id}:hem`, pieceId: id, at: v(0, hem.points[0].y), axis: 'y', param: 'skirtLength', factor: 1, label: 'Skirt hem: drag down to lengthen' },
      { id: `${id}:flare`, pieceId: id, at: hem.points[0], axis: 'x', param: 'skirtFlare', factor: 1, label: 'Skirt hem corner: drag out to flare' },
    );
  }
  if (piece('wrapper')) {
    out.push(
      { id: 'wrapper:hem', pieceId: 'wrapper', at: v(0, D.wrapperLength), axis: 'y', param: 'wrapperLength', factor: 1, label: 'Wrapper hem: drag down to lengthen' },
      { id: 'wrapper:end', pieceId: 'wrapper', at: v(D.wrapperWidth / 2, D.wrapperLength / 2), axis: 'x', param: 'wrapperWidth', factor: 2, label: 'Wrapper end: drag out for more wrap' },
    );
  }
  // with princess seams a handle at the side sits on the side panel (same frame as the centre panel)
  if (D.princess) {
    for (const h of out) {
      if (h.pieceId !== 'front' && h.pieceId !== 'back') continue;
      const mine = piece(h.pieceId);
      if (mine && pointInPolygon(h.at, sewingLoop(mine))) continue;
      const side = h.pieceId === 'front' ? 'sideFront' : 'sideBack';
      const other = [`${side}#R`, `${side}#L`].map(piece).find((pc) => pc && pointInPolygon(h.at, sewingLoop(pc)));
      if (other) h.pieceId = other.id;
    }
  }
  return out;
}

function partsWarp(pieceId: string, at: Vec2, pattern: Pattern, p: GarmentParams): WarpZone | null {
  const D = pattern.dimensions;
  const base = pieceId.split('#')[0];
  if (base === 'sleeve') return { param: 'cuffWidth', factor: 2, name: 'sleeve width at the hem' };
  if (base === 'wrapper') return { param: 'wrapperWidth', factor: 2, name: 'wrapper width' };
  if (base === 'skirtFront' || base === 'skirtBack') return { param: 'skirtFlare', factor: 1, name: 'skirt flare' };
  if (base === 'peplumFront' || base === 'peplumBack') return { param: 'peplumFlare', factor: 1, name: 'peplum flare' };
  if (base !== 'front' && base !== 'back') return null;
  const q = { ...DEFAULT_PARTS, ...p };
  const underarm = q.shoulderSlope + D.armholeDepth;
  if (q.body !== 2) return at.y < (underarm + D.length) / 2 ? { param: 'chestEase', factor: 4, name: 'chest' } : { param: 'hemFlare', factor: 1, name: 'hem flare' };
  if (at.y < (underarm + D.waistDepth) / 2) return { param: 'chestEase', factor: 4, name: 'chest' };
  if (at.y < (D.waistDepth + D.length) / 2 || !D.finishedHip) return { param: 'waistEase', factor: 4, name: 'waist' };
  return { param: 'hipEase', factor: 4, name: 'hip' };
}

/** Whether a length or ease matters for the parts chosen (the inspector hides the rest). */
export function partsParamShown(key: string, params: GarmentParams): boolean {
  const c = partChoices(params);
  const body = c.body > 0;
  const joined = c.skirt >= 1 && c.skirt <= 3;
  const top = body && !joined && c.peplum === 0;
  const sleeve = body && c.sleeve > 0;
  const show: Record<string, boolean> = {
    length: top, hemCurveFront: top, hemCurveBack: top, sideSlit: top, hemFlare: top,
    neckWidth: body, frontNeckDepth: body, backNeckDepth: body, shoulderSlope: body, armholeDepth: body, chestEase: body, neckAllowance: body,
    waistEase: (body && c.body === 2) || joined, hipEase: (body && c.body === 2) || joined,
    sleeveLength: sleeve, cuffWidth: sleeve, sleeveEase: sleeve && c.body === 2, sleeveGather: sleeve && c.sleeve === 2,
    bandWidth: sleeve && c.cuff === 1, cuffDepth: sleeve && c.cuff === 1,
    collarHeight: body && c.collar >= 1,
    princess: body && c.body === 2,
    placketLength: body && (c.placket === 1 || c.neckline === 4), placketWidth: body && c.placket === 1, buttons: body && c.placket === 1,
    skirtLength: joined, skirtFlare: joined, skirtGather: c.skirt === 2, skirtSlit: c.skirt === 1, flareFrom: c.skirt === 3,
    wrapperWidth: c.skirt === 4, wrapperLength: c.skirt === 4,
    yokeDepth: body && c.yoke === 1,
    pocketWidth: body && c.pockets > 0, pocketDepth: body && c.pockets > 0,
    peplumLength: body && !joined && c.peplum > 0, peplumFlare: body && !joined && c.peplum > 0, peplumGather: body && !joined && c.peplum === 2,
    ruffleDepth: (c.ruffle === 1 || c.ruffle === 3) && (body || joined),
    sleeveRuffleDepth: sleeve && c.cuff === 0 && (c.ruffle === 2 || c.ruffle === 3),
    ruffleFullness: c.ruffle > 0,
    filaHeight: c.headwear >= 2, filaEase: c.headwear >= 2,
    geleLength: c.headwear === 1, geleWidth: c.headwear === 1,
  };
  return show[key] ?? true;
}

export const PARTS: GarmentDef = {
  id: 'parts',
  name: 'Garment from parts',
  draftVersion: PARTS_DRAFT_VERSION,
  defaults: DEFAULT_PARTS,
  params: PARTS_PARAM_INFO,
  shortLabels: {
    length: 'Length',
    chestEase: 'Chest ease',
    waistEase: 'Waist ease',
    hipEase: 'Hip ease',
    hemFlare: 'Hem flare',
    hemCurveFront: 'Front hem drop',
    hemCurveBack: 'Back hem drop',
    sideSlit: 'Side slit',
    sleeveLength: 'Sleeve length',
    cuffWidth: 'Sleeve hem',
    neckWidth: 'Neck width',
    frontNeckDepth: 'Front neck',
    backNeckDepth: 'Back neck',
    shoulderSlope: 'Shoulder slope',
    armholeDepth: 'Armhole',
    skirtLength: 'Skirt length',
    skirtFlare: 'Skirt flare',
    skirtGather: 'Skirt gathers',
    wrapperWidth: 'Wrapper width',
    wrapperLength: 'Wrapper length',
    peplumLength: 'Peplum length',
    peplumFlare: 'Peplum flare',
    ruffleDepth: 'Ruffle depth',
    filaHeight: 'Cap height',
    geleLength: 'Gele length',
  },
  draft: draftParts,
  handles: partsHandles,
  warpZone: partsWarp,
  autoValues: (m, p) => ({ armholeDepth: autoPartsArmhole(m, p) }),
  paramShown: partsParamShown,
};
