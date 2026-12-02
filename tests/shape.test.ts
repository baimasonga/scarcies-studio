import { describe, it, expect } from 'vitest';
import { draftKaftan, DEFAULT_KAFTAN } from '../src/core/kaftan';
import { DEFAULT_MEASUREMENTS } from '../src/core/measurements';
import { diagnose, edgeLength, PatternPiece } from '../src/core/pattern';
import { v } from '../src/core/geometry';
import {
  applyShapes, resolvePiece, moveNode, moveEdge, insertNode, deleteNode, setHandles, toggleSmooth, setEdgeLength, setEdgeAngle, edgeAngle,
  combineShapes, mirrorKey, selfIntersects, ShapeOptions, ShapeEdits,
} from '../src/core/shape';

const base = draftKaftan(DEFAULT_MEASUREMENTS, DEFAULT_KAFTAN);
const piece = (p: typeof base, id: string) => p.pieces.find((x) => x.id === id)!;
const edge = (pc: PatternPiece, id: string) => pc.edges.find((e) => e.id === id)!;
const FREE: ShapeOptions = { mirror: false, link: false };
const SYM: ShapeOptions = { mirror: true, link: true };

describe('free-form points', () => {
  it('no edits leaves the drafted pattern exactly as it was', () => {
    expect(applyShapes(base, {})).toBe(base);
    const nodes = resolvePiece(piece(base, 'front'));
    expect(nodes.flat().map((n) => n.key)).toContain('neckline@mid');
    expect(nodes.flat().filter((n) => n.kind === 'corner').length).toBe(piece(base, 'front').edges.length);
  });

  it('moving the underarm point moves both edges that meet there, and only those', () => {
    const s = moveNode({}, base, 'front', 'sideR@0', v(20, 30), FREE);
    const p = applyShapes(base, s);
    const f = piece(p, 'front');
    const ah = edge(f, 'armholeR').points;
    const side = edge(f, 'sideR').points;
    expect(ah[ah.length - 1]).toEqual(side[0]);
    expect(side[0].x).toBeCloseTo(edge(piece(base, 'front'), 'sideR').points[0].x + 20, 6);
    expect(edge(f, 'hem')).toBe(edge(piece(base, 'front'), 'hem')); // untouched edges keep their drafted points
    expect(edge(f, 'sideL')).toBe(edge(piece(base, 'front'), 'sideL'));
  });

  it('mirror moves the matching point on the other half; link keeps front and back seams equal', () => {
    const s = moveNode({}, base, 'front', 'sideR@0', v(20, 30), SYM);
    const p = applyShapes(base, s);
    const f = piece(p, 'front');
    const b = piece(p, 'back');
    const AR = edge(f, 'sideR').points[0];
    const ALpts = edge(f, 'sideL').points;
    const AL = ALpts[ALpts.length - 1];
    expect(AL.x).toBeCloseTo(-AR.x, 6);
    expect(AL.y).toBeCloseTo(AR.y, 6);
    expect(edgeLength(edge(b, 'sideR'))).toBeCloseTo(edgeLength(edge(f, 'sideR')), 6);
    expect(edgeLength(edge(b, 'armholeL'))).toBeCloseTo(edgeLength(edge(f, 'armholeR')), 6);
    // front and back side seams still match, so the seam check stays clean for them
    const d = diagnose(p);
    expect(d.seams.find((x) => x.seamId === 'sideR')!.ok).toBe(true);
    expect(d.seams.find((x) => x.seamId === 'sideL')!.ok).toBe(true);
  });

  it('mirror keys pair up across the centre line; centre points map to themselves', () => {
    const f = piece(base, 'front');
    expect(mirrorKey(f, 'shoulderR@0')).toBe('neckline@0');
    expect(mirrorKey(f, 'neckline@0')).toBe('shoulderR@0');
    expect(mirrorKey(f, 'hem@0')).toBe('slitL@0');
    expect(mirrorKey(f, 'neckline@mid')).toBe('neckline@mid');
    expect(mirrorKey(piece(base, 'sleeve#R'), 'capBack@0')).toBe('capBack@0');
  });

  it('a centre-front point stays on the centre line when mirrored (deeper neckline)', () => {
    const s = moveNode({}, base, 'front', 'neckline@mid', v(15, 40), SYM);
    const p = applyShapes(base, s);
    expect(p.dimensions.frontNeckDepth).toBeCloseTo(DEFAULT_KAFTAN.frontNeckDepth + 40, 0);
    const neck = edge(piece(p, 'front'), 'neckline').points;
    const lowest = neck.reduce((a, b) => (b.y > a.y ? b : a));
    expect(Math.abs(lowest.x)).toBeLessThan(1);
    // back neckline is not linked to the front
    expect(edge(piece(p, 'back'), 'neckline')).toBe(edge(piece(base, 'back'), 'neckline'));
  });

  it('dragging the hem line parallel lengthens front and back together and re-measures length', () => {
    const s = moveEdge({}, base, 'front', 'hem', v(0, 50), SYM);
    const p = applyShapes(base, s);
    expect(p.dimensions.length).toBeCloseTo(base.dimensions.length + 50, 6);
    const bh = edge(piece(p, 'back'), 'hem').points;
    expect(bh[0].y).toBeCloseTo(base.dimensions.length + 50, 6);
    expect(p.dimensions.sideSlit).toBeCloseTo(base.dimensions.sideSlit + 50, 6);
  });

  it('adding a point and pulling handles makes a curve; deleting the point straightens it again', () => {
    const f = piece(base, 'front');
    const side = edge(f, 'sideR').points;
    const mid = v((side[0].x + side[1].x) / 2 - 25, (side[0].y + side[1].y) / 2);
    const { shapes, key } = insertNode({}, base, 'front', 'sideR', 0.5, mid, SYM);
    let s: ShapeEdits = setHandles(shapes, base, 'front', key, { hin: v(0, -60), hout: v(0, 60) }, SYM);
    const p = applyShapes(base, s);
    const pts = edge(piece(p, 'front'), 'sideR').points;
    expect(pts.length).toBeGreaterThan(10);
    const inner = Math.min(...pts.map((q) => q.x));
    expect(inner).toBeLessThan(mid.x + 1); // shaped in at the waist
    const left = edge(piece(p, 'front'), 'sideL').points;
    expect(Math.max(...left.map((q) => q.x))).toBeCloseTo(-inner, 4); // mirrored
    s = deleteNode(s, base, 'front', key, SYM);
    const p2 = applyShapes(base, s);
    expect(edgeLength(edge(piece(p2, 'front'), 'sideR'))).toBeCloseTo(edgeLength(edge(f, 'sideR')), 6);
    expect(edgeLength(edge(piece(p2, 'back'), 'sideR'))).toBeCloseTo(edgeLength(edge(f, 'sideR')), 6);
  });

  it('a sharp corner can be made smooth and back', () => {
    const lists = resolvePiece(piece(base, 'front'));
    const s = toggleSmooth({}, base, 'front', 'sideR@0', FREE, lists);
    expect(resolvePiece(piece(base, 'front'), s.front).flat().find((n) => n.key === 'sideR@0')!.hout).not.toBeNull();
    const back = toggleSmooth(s, base, 'front', 'sideR@0', FREE, resolvePiece(piece(base, 'front'), s.front));
    expect(resolvePiece(piece(base, 'front'), back.front).flat().find((n) => n.key === 'sideR@0')!.hout).toBeNull();
  });

  it('typing an exact length: a straight shoulder and a curved neckline both land within 0.01 mm', () => {
    const s = setEdgeLength({}, {}, base, 'front', 'shoulderR', 160, 'start', SYM);
    const p = applyShapes(base, s);
    expect(edgeLength(edge(piece(p, 'front'), 'shoulderR'))).toBeCloseTo(160, 2);
    expect(edgeLength(edge(piece(p, 'front'), 'shoulderL'))).toBeCloseTo(160, 2);
    expect(edgeLength(edge(piece(p, 'back'), 'shoulderR'))).toBeCloseTo(160, 2);
    // the neck point (start) stayed put
    expect(edge(piece(p, 'front'), 'shoulderR').points[0]).toEqual(edge(piece(base, 'front'), 'shoulderR').points[0]);
    const curvy = moveNode({}, base, 'front', 'neckline@mid', v(0, 30), SYM);
    const s2 = setEdgeLength({}, curvy, base, 'front', 'sideR', 700, 'start', FREE);
    const p2 = applyShapes(base, combineShapes([curvy, s2]));
    expect(edgeLength(edge(piece(p2, 'front'), 'sideR'))).toBeCloseTo(700, 2);
  });

  it('typing an exact angle turns a straight edge about its fixed end', () => {
    const s = setEdgeAngle({}, {}, base, 'front', 'shoulderR', 12, 'start', FREE);
    const p = applyShapes(base, s);
    expect(edgeAngle(edge(piece(p, 'front'), 'shoulderR').points)).toBeCloseTo(12, 6);
  });

  it('edits ride on the block: a longer draft keeps the reshaped neckline offset', () => {
    const s = moveNode({}, base, 'front', 'neckline@mid', v(0, 40), SYM);
    const longer = draftKaftan(DEFAULT_MEASUREMENTS, { ...DEFAULT_KAFTAN, length: DEFAULT_KAFTAN.length + 100 });
    const p = applyShapes(longer, s);
    expect(p.dimensions.length).toBeCloseTo(DEFAULT_KAFTAN.length + 100, 6);
    expect(p.dimensions.frontNeckDepth).toBeCloseTo(DEFAULT_KAFTAN.frontNeckDepth + 40, 0);
  });

  it('flags a sewing line that crosses itself', () => {
    expect(selfIntersects(piece(base, 'front'))).toBe(false);
    const s = moveNode({}, base, 'front', 'sideR@0', v(-900, 0), FREE);
    expect(selfIntersects(piece(applyShapes(base, s), 'front'))).toBe(true);
  });
});

describe('linked seams', () => {
  it('the sleeve head is trued to the armhole after the underarm point moves', async () => {
    const { trueSleeveToArmholes } = await import('../src/core/shape');
    const moved = moveNode({}, base, 'front', 'sideR@0', v(0, 30), SYM);
    const before = diagnose(applyShapes(base, moved));
    expect(before.seams.find((x) => x.seamId === 'armFR')!.ok).toBe(false);
    const trued = trueSleeveToArmholes(moved, {}, base)!;
    const after = diagnose(applyShapes(base, trued));
    for (const id of ['armFR', 'armBR', 'armFL', 'armBL', 'sideR', 'sideL', 'shoulderR', 'shoulderL', 'underR', 'underL']) expect(after.seams.find((x) => x.seamId === id)!.ok, id).toBe(true);
  });
});
