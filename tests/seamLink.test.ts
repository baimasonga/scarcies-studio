import { describe, it, expect } from 'vitest';
import { draftKaftan, DEFAULT_KAFTAN } from '../src/core/kaftan';
import { draftSokoto, DEFAULT_SOKOTO } from '../src/core/sokoto';
import { DEFAULT_MEASUREMENTS } from '../src/core/measurements';
import { diagnose, edgeLength } from '../src/core/pattern';
import { v } from '../src/core/geometry';
import { applyShapes, moveNode, insertNode, seamPartners, ShapeOptions } from '../src/core/shape';

const kaftan = draftKaftan(DEFAULT_MEASUREMENTS, DEFAULT_KAFTAN);
const sokoto = draftSokoto(DEFAULT_MEASUREMENTS, DEFAULT_SOKOTO);
const len = (p: typeof kaftan, pc: string, e: string) => edgeLength(p.pieces.find((x) => x.id === pc)!.edges.find((x) => x.id === e)!);
const LINK: ShapeOptions = { mirror: false, link: true };

describe('matching seams: together or one at a time', () => {
  it('finds the seam partners of every garment from its seams', () => {
    expect([...seamPartners(kaftan, 'front').keys()]).toEqual(['back']);
    expect([...seamPartners(kaftan, 'front').get('back')!].sort()).toEqual(['hem', 'shoulderL', 'shoulderR', 'sideL', 'sideR', 'slitL', 'slitR']);
    expect([...seamPartners(sokoto, 'legFront').keys()]).toEqual(['legBack']);
    expect([...seamPartners(sokoto, 'legFront').get('legBack')!].sort()).toEqual(['hem', 'inseam', 'outseam']);
    expect(seamPartners(kaftan, 'sleeve').size).toBe(0); // the sleeve is trued to the armhole instead
  });

  it('together: a trouser outseam moved on the front moves the back too, so the seam still matches', () => {
    const s = moveNode({}, sokoto, 'legFront', 'hem@0', v(40, 0), LINK);
    const p = applyShapes(sokoto, s);
    expect(len(p, 'legFront#R', 'outseam')).toBeCloseTo(len(p, 'legBack#R', 'outseam'), 6);
    expect(len(p, 'legBack#R', 'outseam')).not.toBeCloseTo(len(sokoto, 'legBack#R', 'outseam'), 1);
    expect(diagnose(p).problems).toEqual([]);
  });

  it('one seam: the same move with that seam set on its own leaves the back alone, and the check says so', () => {
    const s = moveNode({}, sokoto, 'legFront', 'hem@0', v(40, 0), { ...LINK, unlinked: ['outseam', 'hem'] });
    const p = applyShapes(sokoto, s);
    expect(len(p, 'legBack#R', 'outseam')).toBeCloseTo(len(sokoto, 'legBack#R', 'outseam'), 6);
    expect(len(p, 'legFront#R', 'outseam')).not.toBeCloseTo(len(sokoto, 'legFront#R', 'outseam'), 1);
    expect(diagnose(p).problems.join(' ')).toMatch(/outseam/i);
  });

  it('only the seam set on its own is independent; the others still move together', () => {
    const opts = { ...LINK, unlinked: ['sideR'] };
    const side = moveNode({}, kaftan, 'front', 'sideR@0', v(15, 10), opts);
    expect(side.back).toBeUndefined();
    const shoulder = moveNode({}, kaftan, 'front', 'armholeR@0', v(0, 12), opts); // shoulder tip: still linked through the shoulder seam
    expect(shoulder.back?.nodes['armholeR@0']).toEqual({ dx: 0, dy: 12 });
  });

  it('a point added on a linked seam is added to both pieces; on a seam on its own, to one', () => {
    const t = insertNode({}, kaftan, 'front', 'sideR', 0.5, v(0, 0), LINK).shapes;
    expect(t.back?.inserted.length).toBe(1);
    const o = insertNode({}, kaftan, 'front', 'sideR', 0.5, v(0, 0), { ...LINK, unlinked: ['sideR'] }).shapes;
    expect(o.back).toBeUndefined();
  });
});
