import { describe, it, expect } from 'vitest';
import { draftKaftan, DEFAULT_KAFTAN } from '../src/core/kaftan';
import { draftSokoto, DEFAULT_SOKOTO } from '../src/core/sokoto';
import { DEFAULT_MEASUREMENTS } from '../src/core/measurements';
import { edgeLength, cuttingLoop, sewingLoop, diagnose } from '../src/core/pattern';
import { polylineLength, pointInPolygon } from '../src/core/geometry';
import { applyShapes, combineShapes, isEmptyShape } from '../src/core/shape';
import { addDart, updateDart, removeDart, splitDarts, dartsOf, addFishEye, closeFishEyes, isFishEye } from '../src/core/darts';
import { bounds } from '../src/core/geometry';
import { buildClothMesh } from '../src/sim/clothMesh';

const kaftan = draftKaftan(DEFAULT_MEASUREMENTS, DEFAULT_KAFTAN);
const sokoto = draftSokoto(DEFAULT_MEASUREMENTS, DEFAULT_SOKOTO);
const piece = (p: typeof kaftan, id: string) => p.pieces.find((x) => x.id === id)!;
const edge = (p: typeof kaftan, pc: string, e: string) => piece(p, pc).edges.find((x) => x.id === e)!;

describe('darts', () => {
  const bust = { edgeId: 'sideR', t: 0.3, width: 30, length: 90, angle: 0 };

  it('cuts a wedge into the sewing line; the sewn length loses the dart width; the cutting line bridges it', () => {
    const { shapes } = addDart({}, 'front', bust);
    expect(isEmptyShape(shapes)).toBe(false);
    const p = applyShapes(kaftan, shapes);
    const e = edge(p, 'front', 'sideR');
    expect(e.darts).toHaveLength(1);
    const apex = e.points[e.darts![0]];
    // the point is 90 mm inside the front
    expect(pointInPolygon(apex, sewingLoop(piece(kaftan, 'front')))).toBe(true);
    expect(edgeLength(e)).toBeCloseTo(edgeLength(edge(kaftan, 'front', 'sideR')) - 30, 0);
    // the cutting line does not dip into the dart
    const cut = cuttingLoop(piece(p, 'front'));
    expect(cut.some((q) => Math.hypot(q.x - apex.x, q.y - apex.y) < 60)).toBe(false);
    // the front side seam is now 30 mm shorter than the back: flagged, so the tailor can true it up
    expect(diagnose(p).problems.some((m) => /side/i.test(m))).toBe(true);
    // finished sizes are taken before the dart
    expect(p.dimensions.finishedChest).toBeCloseTo(kaftan.dimensions.finishedChest, 6);
  });

  it('mirror adds the twin on the other side seam, and edits and deletes move both', () => {
    const { shapes, id } = addDart({}, 'front', bust, 'sideL');
    expect(dartsOf(shapes, 'front').map((d) => d.edgeId)).toEqual(['sideR', 'sideL']);
    expect(dartsOf(shapes, 'front')[1].t).toBeCloseTo(0.7, 6);
    const wider = updateDart(shapes, 'front', id, { width: 40, t: 0.25, angle: 10 });
    const [a, b] = dartsOf(wider, 'front');
    expect([a.width, b.width]).toEqual([40, 40]);
    expect(b.t).toBeCloseTo(0.75, 6);
    expect(b.angle).toBe(-10);
    const p = applyShapes(kaftan, wider);
    expect(edgeLength(edge(p, 'front', 'sideR'))).toBeCloseTo(edgeLength(edge(p, 'front', 'sideL')), 3);
    expect(dartsOf(removeDart(wider, 'front', id), 'front')).toEqual([]);
  });

  it('darts on layers combine, and a later layer edits the same dart', () => {
    const { shapes, id } = addDart({}, 'front', bust);
    const later = updateDart(shapes, 'front', id, { length: 120 });
    const all = combineShapes([shapes, later]);
    expect(dartsOf(all, 'front')).toHaveLength(1);
    expect(dartsOf(all, 'front')[0].length).toBe(120);
  });

  it('3D: the edge splits at the dart, its legs are sewn together, and the back side seam is split to match', () => {
    const p = applyShapes(kaftan, addDart({}, 'front', bust).shapes);
    const s = splitDarts(p);
    const legs = s.seams.find((x) => x.name === 'Dart')!;
    expect(legs.a).toMatchObject({ piece: 'front', edge: 'sideR/d1a' });
    expect(legs.b).toMatchObject({ piece: 'front', edge: 'sideR/d1b', reversed: true });
    const side = s.seams.filter((x) => x.a.edge.startsWith('sideR') && x.b.edge.startsWith('sideR') && x.name !== 'Dart');
    expect(side).toHaveLength(2);
    // the back is cut where the dart sits along the seam: the parts are in the same proportion
    const fr = side.map((x) => polylineLength(edge(s, x.a.piece, x.a.edge).points));
    const bk = side.map((x) => polylineLength(edge(s, x.b.piece, x.b.edge).points));
    expect(fr[0] / (fr[0] + fr[1])).toBeCloseTo(bk[0] / (bk[0] + bk[1]), 3);
    // and the cloth mesh builds: every seam pairs one to one
    const mesh = buildClothMesh(p);
    expect(mesh.seamPairs.length).toBeGreaterThan(0);
  });

  it('works on any garment: a waist dart on the trouser back', () => {
    const { shapes } = addDart({}, 'legBack', { edgeId: 'waist', t: 0.5, width: 20, length: 80, angle: 0 });
    const p = applyShapes(sokoto, shapes);
    const e = edge(p, 'legBack#R', 'waist');
    expect(e.darts).toHaveLength(1);
    expect(() => buildClothMesh(p)).not.toThrow();
  });

  describe('fish-eye darts', () => {
    const size = { width: 30, length: 120, down: 140 };
    const at = { u: 0.32, v: 0.45 };

    it('sits inside the piece, with its twin mirrored across the centre; the sewing line is untouched', () => {
      const { shapes, id } = addFishEye({}, 'front', at, size, true);
      expect(dartsOf(shapes, 'front').filter(isFishEye)).toHaveLength(2);
      const p = applyShapes(kaftan, shapes);
      const f = piece(p, 'front');
      expect(f.fishEyes).toHaveLength(2);
      const [a, b] = f.fishEyes!;
      expect(a.bottom.y - a.top.y).toBeCloseTo(260, 6);
      expect(a.right.x - a.left.x).toBeCloseTo(30, 6);
      const bb = bounds(sewingLoop(piece(kaftan, 'front')));
      // mirrored about the middle of the piece
      expect(a.centre.x - bb.minX).toBeCloseTo(bb.maxX - b.centre.x, 6);
      for (const q of [a.top, a.bottom, a.left, a.right]) expect(pointInPolygon(q, sewingLoop(f))).toBe(true);
      // no edge length changes, so seams still match
      expect(edgeLength(edge(p, 'front', 'sideR'))).toBeCloseTo(edgeLength(edge(kaftan, 'front', 'sideR')), 6);
      // moving one moves its twin the other way
      const moved = applyShapes(kaftan, updateDart(shapes, 'front', id, { u: 0.3 }));
      const [c, d] = piece(moved, 'front').fishEyes!;
      expect(c.centre.x - bb.minX).toBeCloseTo(bb.maxX - d.centre.x, 6);
      expect(c.centre.x).toBeLessThan(a.centre.x);
      expect(piece(applyShapes(kaftan, removeDart(shapes, 'front', id)), 'front').fishEyes).toBeUndefined();
    });

    it('closed for the drape: the piece is a dart width narrower at the centre line and unchanged above and below', () => {
      const { shapes } = addFishEye({}, 'front', at, size, true);
      const p = applyShapes(kaftan, shapes);
      const f = piece(p, 'front');
      const fe = f.fishEyes![0];
      const closed = piece(closeFishEyes(p), 'front');
      const widthAt = (pc: typeof f, y: number) => {
        const xs: number[] = [];
        const loop = sewingLoop(pc);
        loop.forEach((q, i) => {
          const r = loop[(i + 1) % loop.length];
          if ((q.y - y) * (r.y - y) <= 0 && q.y !== r.y) xs.push(q.x + ((y - q.y) / (r.y - q.y)) * (r.x - q.x));
        });
        return Math.max(...xs) - Math.min(...xs);
      };
      expect(widthAt(f, fe.centre.y) - widthAt(closed, fe.centre.y)).toBeCloseTo(60, 0);
      expect(widthAt(closed, fe.top.y - 20)).toBeCloseTo(widthAt(f, fe.top.y - 20), 0);
      expect(widthAt(closed, fe.bottom.y + 20)).toBeCloseTo(widthAt(f, fe.bottom.y + 20), 0);
      expect(buildClothMesh(p).seamPairs.length).toBeGreaterThan(0);
    });
  });
});
