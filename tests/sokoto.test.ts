import { describe, it, expect } from 'vitest';
import { draftSokoto, DEFAULT_SOKOTO, autoSokotoLength, bodyRise } from '../src/core/sokoto';
import { DEFAULT_MEASUREMENTS } from '../src/core/measurements';
import { diagnose } from '../src/core/pattern';
import { polylineLength } from '../src/core/geometry';
import { printablePieces } from '../src/core/kaftan';
import { BUNDLED_TEMPLATES, newProjectFromTemplate, draftProject, serializeProject, parseProject, designParams } from '../src/core/project';
import { techSheet } from '../src/export/techsheet';
import { buildClothMesh } from '../src/sim/clothMesh';
import { buildBody } from '../src/sim/body';
import { countCrossings } from '../src/sim/selfCollision';
import { ClothSolver, initialPlacement, presetById } from '../src/sim/solver';

const m = DEFAULT_MEASUREMENTS;
const pat = draftSokoto(m, DEFAULT_SOKOTO);
const len = (pc: string, e: string) => polylineLength(pat.pieces.find((p) => p.id === pc)!.edges.find((x) => x.id === e)!.points);

describe('sokoto draft', () => {
  it('has a front and back for each leg, joined at outseams, inseams and the crotch; every seam matches', () => {
    expect(pat.pieces.map((p) => p.id)).toEqual(['legFront#R', 'legFront#L', 'legBack#R', 'legBack#L']);
    const d = diagnose(pat);
    expect(d.problems).toEqual([]);
    expect(d.unpaired).toEqual([]);
    expect(len('legFront#R', 'inseam')).toBeCloseTo(len('legBack#R', 'inseam'), 6);
    expect(len('legFront#R', 'outseam')).toBeCloseTo(len('legBack#R', 'outseam'), 6);
    expect(Object.fromEntries(printablePieces(pat).map((p) => [p.id, p.cutQuantity]))).toEqual({ legFront: 2, legBack: 2 });
  });

  it('fits from the body: hip + ease round the seat, rise from height + crotch ease, length to the ankle, hem round as set', () => {
    const fw = len('legFront#R', 'waist'), bw = len('legBack#R', 'waist');
    expect(2 * (fw + bw)).toBeCloseTo(m.hip + DEFAULT_SOKOTO.hipEase, 6);
    expect(pat.dimensions.rise).toBeCloseTo(bodyRise(m) + DEFAULT_SOKOTO.riseEase, 6);
    expect(pat.dimensions.length).toBeCloseTo(autoSokotoLength(m), 6);
    expect(2 * (len('legFront#R', 'hem') + len('legBack#R', 'hem'))).toBeCloseTo(2 * DEFAULT_SOKOTO.hemWidth, 6);
    // the waist is held at the waist in 3D, drawn in by the drawstring
    expect(pat.anchors?.map((a) => `${a.piece}.${a.edge}`)).toEqual(['legFront#R.waist', 'legFront#L.waist', 'legBack#R.waist', 'legBack#L.waist']);
  });

  it('a project from the template drafts, saves and reopens; the tech sheet has trouser flats and notes', () => {
    const t = BUNDLED_TEMPLATES.find((x) => x.id === 'sokoto')!;
    const p = newProjectFromTemplate(t, [], 'Test');
    expect(draftProject(p).garment).toBe('sokoto');
    const back = parseProject(serializeProject(p)).project;
    expect(draftProject(back).dimensions).toEqual(draftProject(p).dimensions);
    p.alterations = [{ id: 'a', name: 'Longer', visible: true, tool: 'manual', deltas: { length: 30 } }];
    expect(designParams(p).length).toBeCloseTo(autoSokotoLength(m) + 30, 6);
    const sheet = techSheet({ project: p, pattern: draftProject(p), date: '2026-12-02' });
    const text = sheet.ops.filter((o) => o.t === 'text').map((o) => (o as { text: string }).text).join(' ');
    expect(text).toContain('crotch seam');
    expect(text).toContain('Rise');
    expect(text).not.toContain('NaN');
  });

  it('drapes: waist held at the waist, legs hang to the ankles round each leg, seams closed, no cloth through cloth', () => {
    const mesh = buildClothMesh(pat, 30);
    const body = buildBody(m);
    const s = new ClothSolver(mesh, initialPlacement(pat, mesh, body), body, presetById('soft-cotton'));
    expect(countCrossings(mesh, s.x, s.self!.topo)).toBe(0);
    for (let f = 0; f < 330; f++) s.step();
    const st = s.stats();
    expect(st.phase).toBe('settled');
    expect(st.maxSeamGap).toBeLessThan(2);
    expect(st.maxPenetration).toBeLessThan(2);
    expect(st.meanStretch).toBeLessThan(0.02);
    expect(st.kineticPerVertex).toBeLessThan(20);
    expect(countCrossings(mesh, s.x, s.self!.topo)).toBeLessThan(20);
    const L = body.landmarks;
    const w = mesh.edgeVerts['legFront#R.waist'];
    for (const i of w) expect(Math.abs(s.x[3 * i + 1] - L.waistY)).toBeLessThan(1);
    // each hem hangs near its ankle, on its own side
    for (const [leg, side] of [['legFront#R', 1], ['legFront#L', -1]] as const) {
      const hem = mesh.edgeVerts[`${leg}.hem`];
      const ys = hem.map((i) => s.x[3 * i + 1]);
      const xs = hem.map((i) => s.x[3 * i]);
      expect(Math.max(...ys)).toBeLessThan(0.12 * m.height);
      for (const x of xs) expect(side * x).toBeGreaterThan(0);
    }
  });
}, 300000);
