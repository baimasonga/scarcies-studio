import { describe, it, expect } from 'vitest';
import { BUNDLED_TEMPLATES, newProjectFromTemplate, serializeProject, parseProject, draftProject, Asset, fabricFor } from '../src/core/project';
import { effectiveGarment, mergeIntoBlock, historyStart, historyPush, historyGo, canUndo, canRedo, Alteration } from '../src/core/layers';
import { reshapeHandles, handleDelta, warpZone, warpDelta, penMark, edgeAt } from '../src/core/tools';
import { DEFAULT_KAFTAN } from '../src/core/kaftan';
import { v } from '../src/core/geometry';

const fakeAssets: Asset[] = ['fabric:sunburst-wax', 'motif:medallion', 'trim:gold-braid', 'fabric:indigo-resist'].map((id) => ({
  id, name: id, kind: id.split(':')[0] as Asset['kind'], mime: 'image/svg+xml', dataUrl: 'data:image/svg+xml;base64,PHN2Zy8+', widthPx: 100, heightPx: 100, origin: 'test', license: 'test',
}));

const alt = (deltas: Alteration['deltas'], visible = true): Alteration => ({ id: `a${Math.random()}`, name: 't', visible, tool: 'manual', deltas });

describe('alteration layers', () => {
  it('pattern = block + visible alterations; hiding one restores the block; measurements untouched', () => {
    const p = newProjectFromTemplate(BUNDLED_TEMPLATES[0], fakeAssets);
    const before = draftProject(p).dimensions.length;
    const m = JSON.stringify(p.client.measurements);
    p.alterations.push(alt({ length: 50 }));
    expect(draftProject(p).dimensions.length).toBe(before + 50);
    expect(p.garment.length).toBe(DEFAULT_KAFTAN.length); // block unchanged
    p.alterations[0].visible = false;
    expect(draftProject(p).dimensions.length).toBe(before);
    expect(JSON.stringify(p.client.measurements)).toBe(m);
  });

  it('stacks alterations and clamps to the parameter range', () => {
    const g = effectiveGarment(DEFAULT_KAFTAN, [alt({ chestEase: 40 }), alt({ chestEase: 20, length: 10 }), alt({ chestEase: 1000 }, false)]);
    expect(g.chestEase).toBe(DEFAULT_KAFTAN.chestEase + 60);
    expect(g.length).toBe(DEFAULT_KAFTAN.length + 10);
    expect(effectiveGarment(DEFAULT_KAFTAN, [alt({ sideSlit: -9999 })]).sideSlit).toBe(0);
  });

  it('merge into block gives the same pattern as the visible layer', () => {
    const p = newProjectFromTemplate(BUNDLED_TEMPLATES[0], fakeAssets);
    const a = alt({ length: 35, hemFlare: 12 });
    p.alterations.push(a);
    const layered = draftProject(p).dimensions;
    p.garment = mergeIntoBlock(p.garment, a);
    p.alterations = [];
    expect(draftProject(p).dimensions).toEqual(layered);
  });

  it('saves and reopens layers, fills and fittings; v1 files open with empty layers', () => {
    const p = newProjectFromTemplate(BUNDLED_TEMPLATES[0], fakeAssets);
    p.alterations.push(alt({ length: 50 }));
    p.pieceFabrics.sleeve = { assetId: 'fabric:indigo-resist', repeatWidthMm: 200 };
    p.fittings.push({ id: 'f1', name: 'First fitting', at: '2026-12-01', measurements: p.client.measurements, garment: p.garment, alterations: [] });
    const text = serializeProject(p, fakeAssets);
    const raw = JSON.parse(text);
    expect(raw.formatVersion).toBe(2);
    expect(Object.keys(raw.assets)).toContain('fabric:indigo-resist');
    expect(raw.patternSnapshot.dimensions.length).toBe(1350);
    const back = parseProject(text);
    expect(back.warnings).toEqual([]);
    expect(draftProject(back.project).dimensions.length).toBe(1350);
    expect(fabricFor(back.project, 'sleeve#L').assetId).toBe('fabric:indigo-resist');
    expect(fabricFor(back.project, 'front').assetId).toBe('fabric:sunburst-wax');
    expect(back.project.fittings[0].name).toBe('First fitting');

    delete raw.alterations;
    delete raw.pieceFabrics;
    delete raw.fittings;
    delete raw.patternSnapshot;
    raw.formatVersion = 1;
    const v1 = parseProject(JSON.stringify(raw)).project;
    expect(v1.alterations).toEqual([]);
    expect(v1.pieceFabrics).toEqual({});
  });
});

describe('history', () => {
  it('undo, redo, and a new edit drops the redo branch', () => {
    let h = historyStart(0);
    h = historyPush(h, 1, 'a', undefined, 0);
    h = historyPush(h, 2, 'b', undefined, 5000);
    expect(h.entries.map((e) => e.state)).toEqual([0, 1, 2]);
    h = historyGo(h, h.index - 1);
    expect(h.entries[h.index].state).toBe(1);
    expect(canRedo(h)).toBe(true);
    h = historyPush(h, 9, 'c', undefined, 9000);
    expect(h.entries.map((e) => e.state)).toEqual([0, 1, 9]);
    expect(canRedo(h)).toBe(false);
    expect(canUndo(h)).toBe(true);
  });

  it('a drag (same key, quick succession) is one step', () => {
    let h = historyStart(0);
    h = historyPush(h, 1, 'drag', 'k', 1000);
    h = historyPush(h, 2, 'drag', 'k', 1100);
    h = historyPush(h, 3, 'drag', 'k', 1200);
    expect(h.entries.map((e) => e.state)).toEqual([0, 3]);
    h = historyPush(h, 4, 'drag', 'k', 9000); // after a pause: new step
    expect(h.entries.length).toBe(3);
  });
});

describe('canvas tools', () => {
  const p = newProjectFromTemplate(BUNDLED_TEMPLATES[0], fakeAssets);
  const pattern = draftProject(p);
  const handles = reshapeHandles(pattern, p.garment);

  it('Reshape: dragging the hem 50 mm lengthens by 50 mm; the side seam adds 4x to chest ease', () => {
    const hem = handles.find((h) => h.id === 'front:hem')!;
    expect(hem.at.y).toBeCloseTo(pattern.dimensions.length, 6);
    expect(handleDelta(hem, v(13, 50))).toBe(50);
    const side = handles.find((h) => h.id === 'front:side')!;
    const d = handleDelta(side, v(10, 0));
    p.alterations = [alt({ chestEase: d })];
    expect(draftProject(p).dimensions.finishedChest - pattern.dimensions.finishedChest).toBeCloseTo(40, 6);
    // the side handle sits on the right side seam at the underarm
    const front = draftProject(p).pieces.find((x) => x.id === 'front')!;
    const ar = front.edges.find((e) => e.id === 'sideR')!.points[0];
    expect(reshapeHandles(draftProject(p), effectiveGarment(p.garment, p.alterations)).find((h) => h.id === 'front:side')!.at.x).toBeCloseTo(ar.x, 6);
    p.alterations = [];
  });

  it('Fit Warp: upper body is chest, lower body is hem, outward lets out on either side', () => {
    const z1 = warpZone('front', v(100, 300), pattern, p.garment)!;
    expect(z1.param).toBe('chestEase');
    expect(warpZone('back', v(100, 1200), pattern, p.garment)!.param).toBe('hemFlare');
    expect(warpZone('sleeve#R', v(0, 100), pattern, p.garment)!.param).toBe('cuffWidth');
    expect(warpDelta(z1, v(100, 300), v(110, 300))).toBe(40);
    expect(warpDelta(z1, v(-100, 300), v(-110, 300))).toBe(40);
    expect(warpDelta(z1, v(-100, 300), v(-90, 300))).toBe(-40);
  });

  it('Seam Pen: a click on the side seam sets the slit top there; on the centre line sets neck depth', () => {
    const front = pattern.pieces.find((x) => x.id === 'front')!;
    const side = front.edges.find((e) => e.id === 'sideR')!.points;
    const q = v((side[0].x + side[1].x) / 2, (side[0].y + side[1].y) / 2);
    const mark = penMark(front, q, pattern, p.garment)!;
    expect(mark.param).toBe('sideSlit');
    expect(mark.value).toBe(Math.round(pattern.dimensions.length - q.y));
    const neck = penMark(front, v(3, 160), pattern, p.garment)!;
    expect(neck).toEqual({ param: 'frontNeckDepth', value: 160, label: 'Front neckline depth' });
    expect(penMark(front, v(150, 200), pattern, p.garment)).toBeNull();
  });

  it('Tape measure reads the sewing length of the edge under the pointer', () => {
    const front = pattern.pieces.find((x) => x.id === 'front')!;
    const hem = front.edges.find((e) => e.id === 'hem')!;
    const r = edgeAt(front, v(0, pattern.dimensions.length + 4))!;
    expect(r.id).toBe('hem');
    expect(r.length).toBeCloseTo(Math.abs(hem.points[0].x - hem.points[1].x), 6);
  });
});
