import { describe, it, expect } from 'vitest';
import { BUNDLED_TEMPLATES, newProjectFromTemplate, draftProject, wornGarments, partView, writePartView, serializeProject, parseProject } from '../src/core/project';
import { buildBody } from '../src/sim/body';
import { dressLayers } from '../src/sim/ensemble';
import { countCrossings } from '../src/sim/selfCollision';
import { ClothSolver, presetById } from '../src/sim/solver';

const t = BUNDLED_TEMPLATES.find((x) => x.id === 'agbada-ensemble')!;

describe('agbada ensemble', () => {
  it('holds trousers and buba as parts under the robe, innermost first', () => {
    const p = newProjectFromTemplate(t, [], 'Test');
    const worn = wornGarments(p);
    expect(worn.map((w) => draftProject(w.view).garment)).toEqual(['sokoto', 'kaftan', 'agbada']);
    expect(worn[2].prefix).toBe('');
    expect(new Set(worn.map((w) => w.prefix)).size).toBe(3);
  });

  it('editing a part changes only that part, and the project saves and reopens with its parts', () => {
    const p = newProjectFromTemplate(t, [], 'Test');
    const robeBefore = draftProject(p).dimensions;
    const view = partView(p, 1);
    const edited = writePartView(p, 1, { ...view, garment: { ...view.garment, hemWidth: 500 } });
    expect(draftProject(edited).dimensions).toEqual(robeBefore);
    expect(draftProject(partView(edited, 1)).dimensions.hemRound).toBe(500);
    expect(draftProject(partView(edited, 2)).dimensions).toEqual(draftProject(partView(p, 2)).dimensions);
    const back = parseProject(serializeProject(edited)).project;
    expect(back.parts?.length).toBe(2);
    expect(draftProject(partView(back, 1)).dimensions).toEqual(draftProject(partView(edited, 1)).dimensions);
    expect(draftProject(back).dimensions).toEqual(robeBefore);
  });

  it('drapes all three garments together: seams closed, settled, few crossings between layers', () => {
    const p = newProjectFromTemplate(t, [], 'Test');
    const worn = wornGarments(p);
    const body = buildBody(p.client.measurements);
    const { mesh, initial } = dressLayers(worn.map((w) => ({ prefix: w.prefix, pattern: draftProject(w.view) })), body);
    expect(mesh.pieces.some((x) => x.id.startsWith(worn[0].prefix))).toBe(true);
    const s = new ClothSolver(mesh, initial, body, presetById('soft-cotton'));
    for (let f = 0; f < 330; f++) s.step();
    const st = s.stats();
    expect(st.maxSeamGap).toBeLessThan(3);
    expect(st.maxPenetration).toBeLessThan(3);
    expect(st.meanStretch).toBeLessThan(0.03);
    expect(countCrossings(mesh, s.x, s.self!.topo)).toBeLessThan(60);
  });
}, 600000);
