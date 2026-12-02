import { describe, it, expect } from 'vitest';
import { draftAgbada, DEFAULT_AGBADA, autoAgbadaWidth } from '../src/core/agbada';
import { DEFAULT_MEASUREMENTS } from '../src/core/measurements';
import { diagnose } from '../src/core/pattern';
import { polylineLength } from '../src/core/geometry';
import { printablePieces } from '../src/core/kaftan';
import { BUNDLED_TEMPLATES, newProjectFromTemplate, draftProject, serializeProject, parseProject, designParams } from '../src/core/project';
import { pieceOps } from '../src/export/cutting';
import { techSheet } from '../src/export/techsheet';
import { buildClothMesh } from '../src/sim/clothMesh';
import { buildBody } from '../src/sim/body';
import { countCrossings } from '../src/sim/selfCollision';
import { ClothSolver, initialPlacement, presetById } from '../src/sim/solver';

const m = DEFAULT_MEASUREMENTS;
const pat = draftAgbada(m, DEFAULT_AGBADA);
const piece = (id: string) => pat.pieces.find((p) => p.id === id)!;
const edge = (pc: string, e: string) => piece(pc).edges.find((x) => x.id === e)!;

describe('agbada draft', () => {
  it('is a front and back panel sewn at the shoulders and below the arm openings, plus a chest pocket', () => {
    expect(pat.pieces.map((p) => p.id)).toEqual(['front', 'back', 'pocket']);
    const d = diagnose(pat);
    expect(d.problems).toEqual([]);
    expect(d.unpaired).toEqual([]);
    expect(pat.seams.map((s) => s.id)).toEqual(['shoulderR', 'shoulderL', 'sideR', 'sideL']);
    expect(edge('front', 'openingR').kind).toBe('open');
    expect(Object.fromEntries(printablePieces(pat).map((p) => [p.id, p.cutQuantity]))).toEqual({ front: 1, back: 1, pocket: 1 });
  });

  it('spans the arms: width from shoulder width and arm length, arm opening down the outer edge', () => {
    expect(pat.dimensions.panelWidth).toBeCloseTo(autoAgbadaWidth(m), 6);
    const o = edge('front', 'openingR').points;
    expect(o[0].x).toBeCloseTo(autoAgbadaWidth(m) / 2, 6);
    expect(polylineLength(o)).toBeCloseTo(pat.dimensions.armOpening, 6);
    expect(polylineLength(o) + polylineLength(edge('front', 'sideR').points)).toBeCloseTo(DEFAULT_AGBADA.length - DEFAULT_AGBADA.shoulderSlope, 6);
    // a set width wins over the automatic one
    expect(draftAgbada(m, { ...DEFAULT_AGBADA, width: 1800 }).dimensions.panelWidth).toBe(1800);
  });

  it('marks the pocket on the front and keeps the pocket out of the 3D drape', () => {
    expect(piece('front').marks?.[0]).toMatchObject({ kind: 'placement', label: 'Pocket placement' });
    expect(piece('pocket').flatOnly).toBe(true);
    const meta = { projectName: 'p', clientName: 'c', garment: 'Agbada', draftVersion: 1, date: '2026-12-02', units: 'cm' as const };
    const ops = pieceOps(printablePieces(pat).find((p) => p.id === 'front')!, meta);
    expect(ops.some((o) => o.t === 'path' && o.dash?.join() === '2,2' && o.pts.length === 5)).toBe(true);
    expect(draftAgbada(m, { ...DEFAULT_AGBADA, pocketWidth: 0 }).pieces.map((p) => p.id)).toEqual(['front', 'back']);
  });

  it('a project from the template drafts, saves and reopens; widening starts from the automatic width', () => {
    const t = BUNDLED_TEMPLATES.find((x) => x.id === 'agbada')!;
    const p = newProjectFromTemplate(t, [], 'Test');
    expect(draftProject(p).garment).toBe('agbada');
    const back = parseProject(serializeProject(p)).project;
    expect(draftProject(back).dimensions).toEqual(draftProject(p).dimensions);
    p.alterations = [{ id: 'a', name: 'Wider', visible: true, tool: 'manual', deltas: { width: 100 } }];
    expect(designParams(p).width).toBeCloseTo(autoAgbadaWidth(m) + 100, 6);
    const sheet = techSheet({ project: p, pattern: draftProject(p), date: '2026-12-02' });
    const text = sheet.ops.filter((o) => o.t === 'text').map((o) => (o as { text: string }).text).join(' ');
    expect(text).toContain('arm openings');
    expect(text).not.toContain('NaN');
  });

  it('drapes over the arms in heavy damask: seams closed, no body penetration, no cloth through cloth', () => {
    const mesh = buildClothMesh(pat, 30);
    expect(mesh.pieces.map((p) => p.id)).toEqual(['front', 'back']);
    const body = buildBody(m);
    const s = new ClothSolver(mesh, initialPlacement(pat, mesh, body), body, presetById('bazin'));
    expect(countCrossings(mesh, s.x, s.self!.topo)).toBe(0);
    for (let f = 0; f < 330; f++) s.step();
    const st = s.stats();
    expect(st.phase).toBe('settled');
    expect(st.maxSeamGap).toBeLessThan(2);
    expect(st.maxPenetration).toBeLessThan(2);
    expect(st.meanStretch).toBeLessThan(0.02);
    expect(countCrossings(mesh, s.x, s.self!.topo)).toBeLessThan(20);
    // the shoulder seam rests on the shoulders and runs down the arms
    const sh = mesh.edgeVerts['front.shoulderR'];
    const L = body.landmarks;
    const ys = sh.map((i) => s.x[3 * i + 1]);
    expect(ys[0]).toBeGreaterThan(L.hpsY - 40);
    expect(ys[ys.length - 1]).toBeLessThan(ys[0] - 100);
    // and it falls to below the knee
    const fh = mesh.edgeVerts['front.hem'];
    expect(s.x[3 * fh[Math.floor(fh.length / 2)] + 1]).toBeLessThan(0.285 * m.height);
  });
}, 300000);
