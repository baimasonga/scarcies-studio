import { describe, it, expect } from 'vitest';
import { BUNDLED_TEMPLATES, newProjectFromTemplate, serializeProject, parseProject, partView, writePartView, addPart, usedAssetIds, collectAssets, Asset } from '../src/core/project';
import { pieceStack, moveInStack, placeInStack, pruneOrder, entryLook, newTextureLayer, describeEntry, compositeOp, DEFAULT_RELIEF } from '../src/core/textureLayers';
import { offsetLoop, signedArea } from '../src/core/geometry';

const fakeAssets: Asset[] = ['fabric:sunburst-wax', 'motif:medallion', 'trim:gold-braid', 'fabric:indigo-resist'].map((id) => ({
  id, name: id, kind: id.split(':')[0] as Asset['kind'], mime: 'image/svg+xml', dataUrl: 'data:image/svg+xml;base64,PHN2Zy8+', widthPx: 100, heightPx: 100, origin: 'test', license: 'test',
}));

const kaftan = () => {
  const p = newProjectFromTemplate(BUNDLED_TEMPLATES[0], fakeAssets);
  p.motifs = [{ id: 'm1', assetId: 'motif:medallion', pieceId: 'front', x: 0, y: 200, widthMm: 120, rotationDeg: 0 }];
  p.trims = [{ id: 't1', assetId: 'trim:gold-braid', pieceId: 'front', edgeId: 'neckline', widthMm: 20 }];
  return p;
};

describe('texture layer stacks', () => {
  it('keeps the old drawing order when nothing was reordered: trims, motifs, then texture layers', () => {
    const p = kaftan();
    p.textureLayers = [newTextureLayer('colour', 'front', 'c1')];
    expect(pieceStack(p, 'front').map((e) => e.id)).toEqual(['t1', 'm1', 'c1']);
    // a mirrored copy of a piece shares the stack of its base piece
    expect(pieceStack(p, 'front#2').map((e) => e.id)).toEqual(['t1', 'm1', 'c1']);
    expect(pieceStack(p, 'back')).toEqual([]);
  });

  it('moves layers up and down, and places new ones just above the fabric', () => {
    const p = kaftan();
    p.textureLayers = [newTextureLayer('print', 'front', 'p1', { assetId: 'fabric:indigo-resist' })];
    placeInStack(p, 'front', 'p1', 0);
    expect(pieceStack(p, 'front').map((e) => e.id)).toEqual(['p1', 't1', 'm1']);
    moveInStack(p, 'front', 'm1', -1);
    expect(pieceStack(p, 'front').map((e) => e.id)).toEqual(['p1', 'm1', 't1']);
    moveInStack(p, 'front', 't1', 1); // already on top: no change
    expect(pieceStack(p, 'front').map((e) => e.id)).toEqual(['p1', 'm1', 't1']);
    // something added later without an order goes on top
    p.motifs.push({ id: 'm2', assetId: 'motif:medallion', pieceId: 'front', x: 0, y: 500, widthMm: 80, rotationDeg: 0 });
    expect(pieceStack(p, 'front').map((e) => e.id)).toEqual(['p1', 'm1', 't1', 'm2']);
    p.motifs = p.motifs.filter((m) => m.id !== 'm1');
    pruneOrder(p);
    expect(p.layerOrder!.front).toEqual(['p1', 't1']);
  });

  it('gives embroidery and trims relief and shine, plain motifs none, unless set', () => {
    const p = kaftan();
    p.assets['motif:emb'] = { ...fakeAssets[1], id: 'motif:emb', recipe: { library: 'embroidery' } };
    p.motifs.push({ id: 'e1', assetId: 'motif:emb', pieceId: 'front', x: 0, y: 0, widthMm: 50, rotationDeg: 0 });
    const look = (id: string) => entryLook(pieceStack(p, 'front').find((e) => e.id === id)!, p.assets);
    expect(look('e1').relief).toBe(DEFAULT_RELIEF.embroidery);
    expect(look('t1').relief).toBe(DEFAULT_RELIEF.trim);
    expect(look('m1').relief).toBe(0);
    p.motifs[0].relief = 0.9;
    p.motifs[0].opacity = 0.5;
    p.motifs[0].blend = 'multiply';
    expect(look('m1')).toMatchObject({ relief: 0.9, opacity: 0.5, blend: 'multiply', visible: true });
    p.trims[0].hidden = true;
    expect(look('t1').visible).toBe(false);
    expect(describeEntry(pieceStack(p, 'front').find((e) => e.id === 'm1')!, p.assets)).toBe('motif · 50% · Multiply');
    expect(compositeOp('normal')).toBe('source-over');
    expect(compositeOp('soft-light')).toBe('soft-light');
  });

  it('saves and opens texture layers, their order and their print assets', () => {
    const p = kaftan();
    p.textureLayers = [newTextureLayer('print', 'front', 'p1', { assetId: 'fabric:indigo-resist', band: { top: 1000, bottom: 1300 } }), newTextureLayer('stitch', 'back', 's1', { edgeId: 'hem' })];
    placeInStack(p, 'front', 'p1', 0);
    p.pieceFabrics = {};
    p.assets = {}; // the print is found in the library when saving
    const text = serializeProject(p, fakeAssets);
    const back = parseProject(text).project;
    expect(back.textureLayers).toEqual(p.textureLayers);
    expect(back.layerOrder).toEqual(p.layerOrder);
    expect(Object.keys(back.assets)).toContain('fabric:indigo-resist');
    expect(usedAssetIds(back)).toContain('fabric:indigo-resist');
    expect(Object.keys(collectAssets(back, []))).toContain('fabric:indigo-resist');
  });

  it('keeps each garment of an ensemble to its own layers', () => {
    let p = kaftan();
    p = addPart(p, 'sokoto').project;
    const v = partView(p, 1);
    expect(v.textureLayers).toEqual([]);
    v.textureLayers = [newTextureLayer('colour', 'legFront', 'c9')];
    const full = writePartView(p, 1, v);
    expect(full.textureLayers ?? []).toEqual([]);
    expect(full.parts![0].textureLayers!.map((l) => l.id)).toEqual(['c9']);
    expect(partView(full, 1).textureLayers!.map((l) => l.id)).toEqual(['c9']);
  });

  it('can move a loop inward (topstitching is set in from the seam)', () => {
    const sq = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
    const inner = offsetLoop(sq, [-10, -10, -10, -10]);
    expect(Math.abs(signedArea(inner))).toBeCloseTo(80 * 80, 0);
    expect(inner[0]).toEqual({ x: 10, y: 10 });
  });
});
