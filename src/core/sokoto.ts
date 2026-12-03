// Sokoto: loose drawstring trousers, the trousers of the agbada ensemble.
// Each leg is a front and a back piece (cut as mirrored pairs), joined at the
// outseam and inseam; the two legs join at the front and back crotch seams.
// The waist is a casing for a drawstring: it is not fitted, and in 3D it is
// held at the waist the way the wrapper is. All values in millimetres, y down
// from the waist; x = 0 at centre front (front piece) or centre back (back
// piece), the outseam toward +x.

import { Measurements, bodyValue } from './measurements';
import { Pattern, PatternPiece, Seam } from './pattern';
import { v } from './geometry';
import { GarmentDef, GarmentParams, Handle, ParamInfo, WarpZone } from './garment';
import { cubic } from './iroBuba';

export const SOKOTO_DRAFT_VERSION = 1;

export type SokotoParams = {
  /** waist to hem, finished; 0 = to the ankle */
  length: number;
  /** added to the hip: sokoto are loose and gathered at the waist */
  hipEase: number;
  /** extra depth in the crotch over the body's, for room to move */
  riseEase: number;
  /** leg round at the hem */
  hemWidth: number;
  /** drawstring casing, folded down at the waist */
  casing: number;
  seamAllowance: number;
  hemAllowance: number;
};

export const DEFAULT_SOKOTO: SokotoParams = {
  length: 0,
  hipEase: 260,
  riseEase: 60,
  hemWidth: 380,
  casing: 40,
  seamAllowance: 15,
  hemAllowance: 30,
};

export const SOKOTO_PARAM_INFO: ParamInfo[] = [
  { key: 'length', label: 'Trouser length (waist to hem)', min: 0, max: 1300, step: 5, group: 'design', note: '0 = to the ankle' },
  { key: 'hemWidth', label: 'Leg round at the hem', min: 260, max: 700, step: 5, group: 'design' },
  { key: 'hipEase', label: 'Hip ease (added to body hip)', min: 60, max: 600, step: 5, group: 'ease' },
  { key: 'riseEase', label: 'Crotch ease (extra depth)', min: 0, max: 200, step: 5, group: 'ease' },
  { key: 'casing', label: 'Drawstring casing', min: 20, max: 80, step: 1, group: 'allowance' },
  { key: 'seamAllowance', label: 'Seam allowance', min: 0, max: 30, step: 1, group: 'allowance' },
  { key: 'hemAllowance', label: 'Hem allowance', min: 0, max: 60, step: 1, group: 'allowance' },
];

/** Waist to crotch on the body: the crotch depth measurement (estimated as 0.15 H, as on the avatar). */
export const bodyRise = (m: Measurements) => bodyValue(m, 'rise');
/** Waist to the ankle bone: the trouser length measurement (estimated as 0.56 H). */
export const autoSokotoLength = (m: Measurements) => bodyValue(m, 'trouserLength');

export function draftSokoto(m: Measurements, params: GarmentParams): Pattern {
  const p = { ...DEFAULT_SOKOTO, ...params } as SokotoParams;
  const G = m.hip + p.hipEase; // finished hip round
  const Fw = G / 4 - 15; // front half-leg width at the hip
  const Bw = G / 4 + 15;
  const extF = 0.05 * G; // crotch extensions
  const extB = 0.1 * G;
  const R = bodyRise(m) + p.riseEase;
  const L = Math.max(p.length > 0 ? p.length : autoSokotoLength(m), R + 150);
  const A = p.hemWidth;
  const SA = p.seamAllowance;
  // Hem points chosen so the front and back inseams are the same length, and
  // the outseams too; the hem is centred under the leg.
  const hf = Math.max(60, (A - (Bw - Fw) - (extB - extF)) / 2);
  const legX = (Fw - extF) / 2; // a straight leg hangs under the middle of the thigh
  const hiF = legX - hf / 2;
  const hoF = hiF + hf;
  const hiB = hiF + extF - extB;
  const hoB = hoF + Bw - Fw;

  const leg = (id: 'legFront' | 'legBack', name: string, W: number, ext: number, hi: number, ho: number): PatternPiece => {
    // crotch: straight down the centre, then curving out to the inseam
    const knee = R * 0.55;
    const crotch = [v(-ext, R), ...cubic(v(-ext, R), v(-ext * 0.35, R), v(0, R - ext * 0.6), v(0, knee), 10).slice(1), v(0, 0)];
    const n = id === 'legFront' ? 1 : 2;
    return {
      id,
      name,
      edges: [
        { id: 'waist', kind: 'open', points: [v(0, 0), v(W, 0)], allowance: p.casing + 10 },
        { id: 'outseam', kind: 'seam', points: [v(W, 0), v(ho, L)], allowance: SA },
        { id: 'hem', kind: 'hem', points: [v(ho, L), v(hi, L)], allowance: p.hemAllowance },
        { id: 'inseam', kind: 'seam', points: [v(hi, L), v(-ext, R)], allowance: SA },
        { id: 'crotch', kind: 'seam', points: crotch, allowance: SA },
      ],
      grainline: [v(legX, R + 60), v(legX, L - 120)],
      notches: [
        { edgeId: 'outseam', t: R / L, count: n },
        { edgeId: 'inseam', t: 0.5, count: n },
      ],
      cutQuantity: 1,
      mirror: 'mirror-pair',
      labelAt: v(legX, (R + L) / 2),
    };
  };
  const front = leg('legFront', 'Trouser front', Fw, extF, hiF, hoF);
  const back = leg('legBack', 'Trouser back', Bw, extB, hiB, hoB);
  const pair = (pc: PatternPiece): PatternPiece[] => [
    { ...pc, id: `${pc.id}#R`, name: `${pc.name} (right)` },
    { ...pc, id: `${pc.id}#L`, name: `${pc.name} (left)` },
  ];

  const seams: Seam[] = [];
  const add = (id: string, name: string, a: [string, string], b: [string, string]) =>
    seams.push({ id, name, a: { piece: a[0], edge: a[1], reversed: false }, b: { piece: b[0], edge: b[1], reversed: false }, ease: 0 });
  for (const s of ['R', 'L']) {
    const side = s === 'R' ? 'Right' : 'Left';
    add(`out${s}`, `${side} outseam`, [`legFront#${s}`, 'outseam'], [`legBack#${s}`, 'outseam']);
    add(`in${s}`, `${side} inseam`, [`legFront#${s}`, 'inseam'], [`legBack#${s}`, 'inseam']);
  }
  add('crotchF', 'Front crotch seam', ['legFront#R', 'crotch'], ['legFront#L', 'crotch']);
  add('crotchB', 'Back crotch seam', ['legBack#R', 'crotch'], ['legBack#L', 'crotch']);

  return {
    garment: 'sokoto',
    draftVersion: SOKOTO_DRAFT_VERSION,
    pieces: [...pair(front), ...pair(back)],
    seams,
    anchors: ['legFront#R', 'legFront#L', 'legBack#R', 'legBack#L'].map((piece) => ({ piece, edge: 'waist', note: 'Drawn in with the drawstring' })),
    dimensions: {
      length: L,
      finishedHip: G,
      finishedChest: 0,
      waistRound: 2 * (Fw + Bw),
      rise: R,
      hemRound: A,
      // the solver's sleeve and armhole entries do not apply to trousers
      panelWidth: 0,
      armholeDepth: 0,
      sleevePieceLength: 0,
      cuff: 0,
      sideSlit: 0,
      frontNeckDepth: 0,
      neckOpeningPerimeter: 0,
      trousers: 1,
    },
  };
}

function sokotoHandles(pattern: Pattern): Handle[] {
  const D = pattern.dimensions;
  const front = pattern.pieces.find((p) => p.id === 'legFront#R');
  const hem = front?.edges.find((e) => e.id === 'hem')?.points ?? [v(0, D.length), v(0, D.length)];
  const mid = v((hem[0].x + hem[1].x) / 2, D.length);
  return [
    { id: 'legFront:hem', pieceId: 'legFront#R', at: mid, axis: 'y', param: 'length', factor: 1, label: 'Hem: drag down to lengthen' },
    { id: 'legFront:hemWidth', pieceId: 'legFront#R', at: hem[0], axis: 'x', param: 'hemWidth', factor: 2, label: 'Hem: drag out to widen the leg' },
    { id: 'legFront:hip', pieceId: 'legFront#R', at: v(front?.edges[0].points[1].x ?? 0, 0), axis: 'x', param: 'hipEase', factor: 4, label: 'Waist: drag out for a fuller, more gathered trouser' },
    { id: 'legFront:rise', pieceId: 'legFront#R', at: v(0, D.rise * 0.8), axis: 'y', param: 'riseEase', factor: 1, label: 'Crotch: drag down to drop the crotch' },
  ];
}

function sokotoWarp(_pieceId: string, at: { y: number }, pattern: Pattern): WarpZone | null {
  return at.y < pattern.dimensions.rise ? { param: 'hipEase', factor: 4, name: 'hip' } : { param: 'hemWidth', factor: 2, name: 'leg width' };
}

export const SOKOTO: GarmentDef = {
  id: 'sokoto',
  name: 'Sokoto (trousers)',
  draftVersion: SOKOTO_DRAFT_VERSION,
  defaults: DEFAULT_SOKOTO,
  params: SOKOTO_PARAM_INFO,
  shortLabels: { length: 'Length', hipEase: 'Hip ease', riseEase: 'Crotch ease', hemWidth: 'Leg hem', casing: 'Casing' },
  draft: draftSokoto,
  handles: sokotoHandles,
  warpZone: sokotoWarp,
  autoValues: (m) => ({ length: autoSokotoLength(m) }),
};
