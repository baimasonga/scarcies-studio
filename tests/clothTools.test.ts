import { describe, it, expect } from 'vitest';
import { draftKaftan, DEFAULT_KAFTAN, KaftanParams } from '../src/core/kaftan';
import { DEFAULT_MEASUREMENTS } from '../src/core/measurements';
import { buildClothMesh } from '../src/sim/clothMesh';
import { buildBody, collide } from '../src/sim/body';
import { ClothSolver, initialPlacement, presetById } from '../src/sim/solver';
import { vertexEase, vertexStretch, mapColor, EASE_CAP } from '../src/sim/fitMap';
import { diagnose } from '../src/core/pattern';
import { seamMatches } from '../src/ui/SeamLengths';

function drape(g: KaftanParams) {
  const pat = draftKaftan(DEFAULT_MEASUREMENTS, g);
  const mesh = buildClothMesh(pat, 30);
  const body = buildBody(DEFAULT_MEASUREMENTS);
  const s = new ClothSolver(mesh, initialPlacement(pat, mesh, body), body, presetById('ankara'));
  for (let f = 0; f < 330; f++) s.step();
  return { s, mesh, body, pat };
}
const median = (a: Float32Array) => Array.from(a).sort((x, y) => x - y)[Math.floor(a.length / 2)];

describe('fit maps and pulling the cloth', () => {
  const base = drape(DEFAULT_KAFTAN);

  it('a closer-fitting kaftan reads tighter on both maps', () => {
    const tight = drape({ ...DEFAULT_KAFTAN, chestEase: 0 });
    const n0 = base.mesh.vertexCount, n1 = tight.mesh.vertexCount;
    const e0 = median(vertexEase(base.body, base.s.x, n0)), e1 = median(vertexEase(tight.body, tight.s.x, n1));
    const s0 = Array.from(vertexStretch(base.mesh, base.s.x)).filter((v) => v > 0.03).length / n0;
    const s1 = Array.from(vertexStretch(tight.mesh, tight.s.x)).filter((v) => v > 0.03).length / n1;
    expect(e1).toBeLessThan(e0 - 5);
    expect(s1).toBeGreaterThan(s0);
    for (const v of vertexEase(base.body, base.s.x, n0)) expect(v).toBeGreaterThanOrEqual(0), expect(v).toBeLessThanOrEqual(EASE_CAP);
  });

  it('map colours run from blue (relaxed) to red (pulling)', () => {
    const lo = [0, 0, 0], hi = [0, 0, 0];
    mapColor('stretch', 0, lo);
    mapColor('stretch', 0.2, hi);
    expect(lo[2]).toBeGreaterThan(lo[0]);
    expect(hi[0]).toBeGreaterThan(hi[2]);
    mapColor('ease', 0, lo);
    expect(lo[0]).toBeGreaterThan(lo[2]);
  });

  it('pulling the hem moves it to the hand, and letting go leaves it resting on the body', () => {
    const { s, mesh, body } = base;
    const front = mesh.pieces.find((p) => p.id === 'front')!;
    // the lowest front vertex near the centre line
    let v = -1;
    for (let i = front.start; i < front.start + front.count; i++) if (Math.abs(s.x[3 * i]) < 60 && (v < 0 || s.x[3 * i + 1] < s.x[3 * v + 1])) v = i;
    const from = [s.x[3 * v], s.x[3 * v + 1], s.x[3 * v + 2]];
    const target = [from[0] + 150, from[1] + 120, from[2] + 120];
    s.startGrab(v, from);
    expect(s.grab!.verts.length).toBeGreaterThan(3);
    for (let k = 1; k <= 30; k++) {
      s.moveGrab(from.map((c, j) => c + ((target[j] - c) * k) / 30));
      s.step();
    }
    for (let f = 0; f < 20; f++) s.step();
    const d = Math.hypot(s.x[3 * v] - target[0], s.x[3 * v + 1] - target[1], s.x[3 * v + 2] - target[2]);
    expect(d).toBeLessThan(15);
    expect(s.phase).toBe('settling');
    s.release();
    expect(s.grab).toBeNull();
    for (let f = 0; f < 300; f++) s.step();
    const st = s.stats();
    expect(st.phase).toBe('settled');
    expect(st.maxSeamGap).toBeLessThan(3);
    const tmp = new Float32Array(3);
    let inside = 0;
    for (let i = 0; i < mesh.vertexCount; i++) {
      tmp.set(s.x.subarray(3 * i, 3 * i + 3));
      if (collide(body, tmp, 0, 0) > 2) inside++;
    }
    expect(inside).toBe(0);
  });

  it('the cloth cannot be taken hold of while it is still being sewn', () => {
    const pat = draftKaftan(DEFAULT_MEASUREMENTS, DEFAULT_KAFTAN);
    const mesh = buildClothMesh(pat, 30);
    const body = buildBody(DEFAULT_MEASUREMENTS);
    const s = new ClothSolver(mesh, initialPlacement(pat, mesh, body), body, presetById('ankara'));
    s.startGrab(0, [0, 0, 0]);
    expect(s.grab).toBeNull();
  });

  it('seam length labels pair every seam edge with its partner', () => {
    const m = seamMatches(diagnose(base.pat), base.pat);
    for (const sm of base.pat.seams) {
      expect(m.get(`${sm.a.piece}.${sm.a.edge}`)).toBeTruthy();
      expect(m.get(`${sm.b.piece}.${sm.b.edge}`)).toBeTruthy();
    }
    expect([...m.values()].every((x) => x.ok)).toBe(true);
  });
}, 180000);
