import { describe, it, expect } from 'vitest';
import { draftIroBuba, DEFAULT_IRO_BUBA } from '../src/core/iroBuba';
import { DEFAULT_MEASUREMENTS } from '../src/core/measurements';
import { diagnose, edgeOf } from '../src/core/pattern';
import { polylineLength, bounds } from '../src/core/geometry';
import { bodyDepths } from '../src/core/garment';
import { garmentDef } from '../src/core/garments';
import { BUNDLED_TEMPLATES, newProjectFromTemplate, draftProject, serializeProject, parseProject, designParams } from '../src/core/project';
import { effectiveGarment } from '../src/core/layers';
import { buildClothMesh } from '../src/sim/clothMesh';
import { buildBody } from '../src/sim/body';
import { countCrossings } from '../src/sim/selfCollision';
import { ClothSolver, initialPlacement, presetById } from '../src/sim/solver';

const m = DEFAULT_MEASUREMENTS;
const pat = draftIroBuba(m, DEFAULT_IRO_BUBA);
const piece = (id: string) => pat.pieces.find((p) => p.id === id)!;
const edgeLen = (pc: string, e: string) => polylineLength(piece(pc).edges.find((x) => x.id === e)!.points);

describe('iro and buba draft', () => {
  it('has blouse front, back, a sleeve pair and the wrapper, and every seam matches', () => {
    expect(pat.pieces.map((p) => p.id)).toEqual(['front', 'back', 'sleeve#R', 'sleeve#L', 'wrapper']);
    const d = diagnose(pat);
    expect(d.problems).toEqual([]);
    expect(d.unpaired).toEqual([]);
  });

  it('fits from body plus ease at chest, waist and hip', () => {
    expect(pat.dimensions.finishedChest).toBeCloseTo(m.chest + DEFAULT_IRO_BUBA.chestEase, 6);
    expect(pat.dimensions.finishedWaist).toBeCloseTo(m.waist + DEFAULT_IRO_BUBA.waistEase, 6);
    // the side seam passes through the waist point at the body's waist depth
    const side = edgeOf(pat, { piece: 'front', edge: 'sideR', reversed: false }).points;
    const yW = bodyDepths(m).waist;
    const near = side.reduce((a, b) => (Math.abs(b.y - yW) < Math.abs(a.y - yW) ? b : a));
    expect(near.x).toBeCloseTo((m.waist + DEFAULT_IRO_BUBA.waistEase) / 4, 0);
    // more waist ease lets the waist out, nothing else
    const looser = draftIroBuba(m, { ...DEFAULT_IRO_BUBA, waistEase: DEFAULT_IRO_BUBA.waistEase + 40 });
    expect(looser.dimensions.finishedWaist - pat.dimensions.finishedWaist).toBeCloseTo(40, 6);
    expect(looser.dimensions.finishedChest).toBeCloseTo(pat.dimensions.finishedChest, 6);
  });

  it('sleeve head is each armhole plus half the sleeve ease', () => {
    const ease = DEFAULT_IRO_BUBA.sleeveEase / 2;
    expect(edgeLen('sleeve#R', 'capFront') - edgeLen('front', 'armholeR')).toBeCloseTo(ease, 0);
    expect(edgeLen('sleeve#R', 'capBack') - edgeLen('back', 'armholeR')).toBeCloseTo(ease, 0);
    expect(edgeLen('sleeve#R', 'underarmBack')).toBeCloseTo(edgeLen('sleeve#R', 'underarmFront'), 6);
    const b = bounds(piece('sleeve#R').edges.flatMap((e) => e.points));
    expect(b.maxY).toBeCloseTo(DEFAULT_IRO_BUBA.sleeveLength, 6);
  });

  it('wrapper is one rectangle of the chosen size, held at the waist in 3D', () => {
    const b = bounds(piece('wrapper').edges.flatMap((e) => e.points));
    expect(b.maxX - b.minX).toBeCloseTo(DEFAULT_IRO_BUBA.wrapperWidth, 6);
    expect(b.maxY - b.minY).toBeCloseTo(DEFAULT_IRO_BUBA.wrapperLength, 6);
    expect(pat.anchors).toEqual([{ piece: 'wrapper', edge: 'waistline', note: 'Tied round the waist' }]);
  });

  it('a project from the template drafts, saves and reopens as an iro and buba', () => {
    const t = BUNDLED_TEMPLATES.find((x) => x.id === 'iro-buba')!;
    const p = newProjectFromTemplate(t, [], 'Test');
    expect(p.template.garment).toBe('iro-buba');
    expect(draftProject(p).garment).toBe('iro-buba');
    const back = parseProject(serializeProject(p)).project;
    expect(draftProject(back).dimensions).toEqual(draftProject(p).dimensions);
    // alteration layers clamp to the blouse's own ranges, not the kaftan's
    expect(effectiveGarment(p.garment, [{ id: 'a', name: 'a', visible: true, tool: 'manual', deltas: { length: 5000 } }], garmentDef('iro-buba').params).length).toBe(900);
    expect(designParams(p).length).toBe(DEFAULT_IRO_BUBA.length);
  });

  it('a kaftan project saved before garments were added opens as a kaftan', () => {
    const p = newProjectFromTemplate(BUNDLED_TEMPLATES[0], [], 'Old');
    const raw = JSON.parse(serializeProject(p));
    raw.formatVersion = 3;
    delete raw.template.garment;
    const back = parseProject(JSON.stringify(raw)).project;
    expect(back.template.garment).toBe('kaftan');
    expect(draftProject(back).garment).toBe('kaftan');
  });

  it('drapes: the wrapper is tied at the waist and hangs, the blouse sits over it, little cloth passes through cloth', () => {
    const mesh = buildClothMesh(pat, 30);
    const body = buildBody(m);
    const s = new ClothSolver(mesh, initialPlacement(pat, mesh, body), body, presetById('ankara'));
    expect(countCrossings(mesh, s.x, s.self!.topo)).toBe(0);
    for (let f = 0; f < 330; f++) s.step();
    const st = s.stats();
    expect(st.phase).toBe('settled');
    // the sleeve head is 10 mm longer than each armhole half (eased in), so its pairs close a little less
    expect(st.maxSeamGap).toBeLessThan(6);
    expect(st.maxPenetration).toBeLessThan(2);
    expect(st.meanStretch).toBeLessThan(0.02);
    const w = mesh.pieces.find((p) => p.id === 'wrapper')!;
    let top = -Infinity, bottom = Infinity;
    for (let i = w.start; i < w.start + w.count; i++) {
      top = Math.max(top, s.x[3 * i + 1]);
      bottom = Math.min(bottom, s.x[3 * i + 1]);
    }
    const L = body.landmarks;
    expect(top).toBeLessThan(L.waistY + 5);
    expect(top - bottom).toBeGreaterThan(DEFAULT_IRO_BUBA.wrapperLength * 0.9);
    // before cloth contact the blouse sewed into the wrapper (about 750 crossings)
    expect(countCrossings(mesh, s.x, s.self!.topo)).toBeLessThan(80);
  });
}, 180000);
