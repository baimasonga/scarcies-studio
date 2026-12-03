import { describe, expect, it } from 'vitest';
import raw from '../src/assets/mannequins/mannequins.json';
import { decodeMannequins, fitFigure, fittedGirth, mannequinBody, resolveFigure } from '../src/sim/mannequin';
import { buildBody, collide, ensureSdf } from '../src/sim/body';
import { sampleSdf } from '../src/sim/sdf';
import { DEFAULT_MEASUREMENTS, Measurements } from '../src/core/measurements';
import { KAFTAN } from '../src/core/garments';
import { buildClothMesh } from '../src/sim/clothMesh';
import { ClothSolver, initialPlacement, presetById } from '../src/sim/solver';

const data = decodeMannequins(raw as never);

const fitted = (id: string, m: Measurements) => {
  const fig = data.figures.find((f) => f.id === id)!;
  const b = buildBody(m, 22);
  const fit = fitFigure(data, fig, b, m);
  return { fit, body: mannequinBody(b, fit, data, m), analytic: b };
};

describe('realistic mannequins', () => {
  it('has nine African body types, women and men, with hair styles', () => {
    expect(data.figures.map((f) => f.id)).toEqual(['f-slim', 'f-average', 'f-curvy', 'f-full', 'f-mature', 'm-slim', 'm-athletic', 'm-average', 'm-big']);
    expect(data.hair.styles.map((s) => s.id).sort()).toEqual(['afro', 'bun', 'cornrows', 'lowcut', 'puff', 'shaved']);
    expect(data.triangles.length % 3).toBe(0);
  });

  it('a tape round the fitted figure reads the client measurements, at any body type', () => {
    const client = { ...DEFAULT_MEASUREMENTS, height: 1650, chest: 1040, waist: 900, hip: 1180, shoulderWidth: 410, neck: 360 };
    for (const f of data.figures) {
      for (const m of [client, f.typical]) {
        const { fit, analytic } = fitted(f.id, m);
        const L = analytic.landmarks;
        expect(fittedGirth(data, fit.positions, L.hipY) / m.hip).toBeCloseTo(1, 2);
        expect(fittedGirth(data, fit.positions, L.waistY) / m.waist).toBeCloseTo(1, 2);
        expect(fittedGirth(data, fit.positions, L.chestY) / m.chest).toBeCloseTo(1, 2);
        let top = 0, bottom = Infinity;
        for (let i = 1; i < fit.positions.length; i += 3) (top = Math.max(top, fit.positions[i])), (bottom = Math.min(bottom, fit.positions[i]));
        expect(Math.abs(top - m.height)).toBeLessThan(3);
        expect(Math.abs(bottom)).toBeLessThan(15);
      }
    }
  });


  it('the collision surface is the figure: inside is negative, a point pushed out lands on it', () => {
    const m = DEFAULT_MEASUREMENTS;
    const { body } = fitted('f-curvy', m);
    ensureSdf(body);
    const sdf = body.sdf!;
    const L = body.landmarks;
    expect(sampleSdf(sdf, 0, L.waistY, 0)).toBeLessThan(-50);
    expect(sampleSdf(sdf, 0, L.waistY, 400)).toBeGreaterThan(200);
    // a point just inside the seat, behind the hips, is pushed back out to the cloth thickness
    let zBack = 0;
    for (let z = -50; z > -400; z -= 1) if (sampleSdf(sdf, 60, L.hipY, z) > 0) { zBack = z; break; }
    expect(zBack).toBeLessThan(-80);
    const p = new Float32Array([60, L.hipY, zBack + 8]);
    const pen = collide(body, p, 0, 4);
    expect(pen).toBeGreaterThan(5);
    expect(sampleSdf(sdf, p[0], p[1], p[2])).toBeGreaterThan(3);
  });

  it('caps sit on the crown: the head sphere reaches the top of the fitted head', () => {
    for (const id of ['m-average', 'f-curvy']) {
      const { fit, body } = fitted(id, DEFAULT_MEASUREMENTS);
      let top = -Infinity;
      for (let i = 0; i < data.vertexCount; i++) if (data.segIndex[2 * i] === 1) top = Math.max(top, fit.positions[3 * i + 1]);
      expect(Math.abs(body.head.c[1] + body.head.r - top)).toBeLessThan(3);
    }
  });

  it('picks a woman for women\'s garments when set to automatic', () => {
    expect(resolveFigure({}, 'iro-buba')).toBe('f-average');
    expect(resolveFigure({}, 'agbada')).toBe('m-average');
    expect(resolveFigure({ figure: 'simple' }, 'iro-buba')).toBe('simple');
    expect(resolveFigure({ figure: 'm-big' }, 'iro-buba')).toBe('m-big');
  });

  it('a kaftan drapes over a curvy figure: sewn, settled and outside the body', () => {
    const m = DEFAULT_MEASUREMENTS;
    const { body } = fitted('f-curvy', m);
    const pat = KAFTAN.draft(m, KAFTAN.defaults);
    const mesh = buildClothMesh(pat, 30);
    const s = new ClothSolver(mesh, initialPlacement(pat, mesh, body), body, presetById('ankara'));
    for (let f = 0; f < 60 * 4; f++) s.step(1 / 60);
    const st = s.stats();
    expect(st.maxSeamGap).toBeLessThan(3);
    expect(st.maxPenetration).toBeLessThan(1);
    // the front rests on the bust: the cloth reaches further forward than the simple avatar's chest
    let front = 0;
    for (let i = 0; i < mesh.vertexCount; i++) if (Math.abs(s.x[3 * i + 1] - body.landmarks.chestY) < 40) front = Math.max(front, s.x[3 * i + 2]);
    expect(front).toBeGreaterThan(body.torso.find((t) => t.y >= body.landmarks.chestY)!.r + 10);
  }, 120000);
});
