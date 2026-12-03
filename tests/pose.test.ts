import { describe, expect, it } from 'vitest';
import raw from '../src/assets/mannequins/mannequins.json';
import { decodeMannequins, fitFigure, mannequinBody } from '../src/sim/mannequin';
import { buildBody } from '../src/sim/body';
import { DEFAULT_MEASUREMENTS } from '../src/core/measurements';
import { KAFTAN } from '../src/core/garments';
import { buildClothMesh } from '../src/sim/clothMesh';
import { ClothSolver, initialPlacement, presetById } from '../src/sim/solver';
import { POSES, poseById, solvePose, transformPoints, vertexMatrices } from '../src/sim/pose';
import { PoseDriver } from '../src/sim/posing';

const data = decodeMannequins(raw as never);
const fitted = (id: string) => {
  const m = DEFAULT_MEASUREMENTS;
  const b = buildBody(m, 22);
  const fit = fitFigure(data, data.figures.find((f) => f.id === id)!, b, m);
  return { fit, body: mannequinBody(b, fit, data, m) };
};
const segOf = (i: number) => data.segIndex[2 * i];
const posed = (id: string, pose: string) => {
  const { fit, body } = fitted(id);
  const P = solvePose(body.rig!, fit.positions, poseById(pose));
  return { fit, body, P, pos: transformPoints(vertexMatrices(body.rig!, P), fit.positions) };
};

describe('mannequin poses', () => {
  it('offers hands down, hands on hips, arms forward and raised, walking and a wide stance', () => {
    expect(POSES.map((p) => p.id)).toEqual(['fitting', 'down', 'hips', 'forward', 'raised', 'walk', 'wide']);
    expect(poseById('nonsense').id).toBe('fitting');
  });

  it('the fitting pose leaves the figure as fitted', () => {
    const { fit, pos } = posed('m-average', 'fitting');
    let d = 0;
    for (let i = 0; i < pos.length; i++) d = Math.max(d, Math.abs(pos[i] - fit.positions[i]));
    expect(d).toBeLessThan(0.01);
  });

  it('every pose keeps the bones their length and the feet on the floor', () => {
    for (const id of ['f-curvy', 'm-big']) {
      for (const p of POSES) {
        const { fit, pos } = posed(id, p.id);
        // a forearm vertex keeps its distance to a hand vertex rigidly attached... use two firmly forearm vertices
        const fore = [...Array(data.vertexCount).keys()].filter((i) => segOf(i) === 4 && data.segWeight[i] === 255);
        const a = fore[0], b = fore[fore.length - 1];
        const dist = (P: Float32Array) => Math.hypot(P[3 * a] - P[3 * b], P[3 * a + 1] - P[3 * b + 1], P[3 * a + 2] - P[3 * b + 2]);
        expect(Math.abs(dist(pos) - dist(fit.positions))).toBeLessThan(0.5);
        let low = Infinity;
        for (let i = 1; i < pos.length; i += 3) low = Math.min(low, pos[i]);
        expect(Math.abs(low)).toBeLessThan(15);
      }
    }
  });

  it('hands down: the hands hang below the hips, clear of the body', () => {
    for (const id of ['f-full', 'm-big', 'm-slim']) {
      const { pos, body } = posed(id, 'down');
      let handY = -Infinity, handX = Infinity, hipX = 0;
      for (let i = 0; i < data.vertexCount; i++) {
        const s = segOf(i);
        if (s === 6 && data.segWeight[i] === 255) (handY = Math.max(handY, pos[3 * i + 1])), (handX = Math.min(handX, pos[3 * i]));
        if (s === 0 && Math.abs(pos[3 * i + 1] - body.landmarks.hipY) < 20) hipX = Math.max(hipX, pos[3 * i]);
      }
      expect(handY).toBeLessThan(body.landmarks.hipY);
      expect(handX).toBeGreaterThan(hipX - 40);
    }
  });

  it('a kaftan follows the figure into hands down: sleeves hang, seams closed, cloth outside the body', () => {
    const { body } = fitted('m-average');
    const pat = KAFTAN.draft(DEFAULT_MEASUREMENTS, KAFTAN.defaults);
    const mesh = buildClothMesh(pat, 30);
    const s = new ClothSolver(mesh, initialPlacement(pat, mesh, body), body, presetById('ankara'));
    const d = new PoseDriver(body);
    d.setTarget('down');
    let moved = 0;
    for (let f = 0; f < 60 * 10; f++) {
      if (d.beforeStep(s)) moved++;
      s.step(1 / 60);
      if (!d.busy && s.phase === 'settled') break;
    }
    expect(moved).toBeGreaterThan(3);
    expect(s.phase).toBe('settled');
    const st = s.stats();
    expect(st.maxSeamGap).toBeLessThan(10);
    expect(st.maxPenetration).toBeLessThan(3);
    // the sleeve ends now hang near the hips, not out at shoulder height
    const sl = mesh.pieces.find((p) => p.id.startsWith('sleeve'))!;
    let low = Infinity, wide = 0;
    for (let i = sl.start; i < sl.start + sl.count; i++) (low = Math.min(low, s.x[3 * i + 1])), (wide = Math.max(wide, Math.abs(s.x[3 * i])));
    expect(low).toBeLessThan(body.landmarks.waistY);
    expect(wide).toBeLessThan(DEFAULT_MEASUREMENTS.shoulderWidth / 2 + 200);
  }, 180000);
});
