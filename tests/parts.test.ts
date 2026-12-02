import { describe, it, expect } from 'vitest';
import { draftParts, DEFAULT_PARTS, PARTS_PARAM_INFO, necklineShape, partsParamShown } from '../src/core/parts';
import { GARMENT_PARTS, OUTFITS, PART_CATEGORIES, outfitDesign, partInUse, withPart, partById } from '../src/core/partsLibrary';
import { DEFAULT_MEASUREMENTS, Measurements } from '../src/core/measurements';
import { diagnose, edgeLength, edgeOf } from '../src/core/pattern';
import { polylineLength } from '../src/core/geometry';
import { BUNDLED_TEMPLATES, newProjectFromTemplate, newProjectFromOutfit, draftProject, serializeProject, parseProject, convertToParts, retargetTrims } from '../src/core/project';
import { techSheet } from '../src/export/techsheet';
import { tiledSheets, plotterSheet } from '../src/export/cutting';
import { buildPdf } from '../src/export/pdf';
import { buildClothMesh } from '../src/sim/clothMesh';
import { buildBody } from '../src/sim/body';
import { ClothSolver, initialPlacement, presetById } from '../src/sim/solver';

const m = DEFAULT_MEASUREMENTS;
const styles = PARTS_PARAM_INFO.filter((x) => x.group === 'style');
const ids = (p: ReturnType<typeof draftParts>) => p.pieces.map((x) => x.id);

describe('garment from parts', () => {
  it('every combination of parts drafts with matching seams and no unpaired seam edge', () => {
    let n = 0;
    const walk = (i: number, cur: Record<string, number>) => {
      if (i === styles.length) {
        const pat = draftParts(m, { ...DEFAULT_PARTS, ...cur });
        const d = diagnose(pat);
        if (d.problems.length) throw new Error(`${JSON.stringify(cur)}: ${d.problems.join('; ')}`);
        for (const pc of pat.pieces) for (const e of pc.edges) for (const q of e.points) if (!Number.isFinite(q.x) || !Number.isFinite(q.y)) throw new Error(`${JSON.stringify(cur)}: ${pc.id}.${e.id} not finite`);
        n++;
        return;
      }
      for (let k = 0; k < styles[i].choices!.length; k++) walk(i + 1, { ...cur, [styles[i].key]: k });
    };
    walk(0, {});
    expect(n).toBe(3 * 5 * 2 * 2 * 3 * 2 * 5 * 2 * 4 * 4);
  });

  it('grades: a bigger client gets a bigger garment and the seams still match', () => {
    const big: Measurements = { ...m, chest: m.chest + 200, waist: m.waist + 200, hip: m.hip + 200 };
    for (const o of OUTFITS) {
      const a = draftParts(m, outfitDesign(DEFAULT_PARTS, o));
      const b = draftParts(big, outfitDesign(DEFAULT_PARTS, o));
      expect(diagnose(b).problems, o.name).toEqual([]);
      if (a.dimensions.finishedChest) expect(b.dimensions.finishedChest - a.dimensions.finishedChest, o.name).toBeCloseTo(200, 6);
    }
  });

  it('a dress: the bodice ends at the waist and the skirt is sewn to it, gathers taken up by the seam ease', () => {
    const pat = draftParts(m, { ...DEFAULT_PARTS, body: 2, skirt: 2, skirtGather: 600 });
    expect(ids(pat)).toEqual(expect.arrayContaining(['front', 'back', 'skirtFront', 'skirtBack']));
    const waist = pat.seams.find((s) => s.id === 'waistF')!;
    const bodice = edgeLength(edgeOf(pat, waist.a));
    const skirt = edgeLength(edgeOf(pat, waist.b));
    expect(skirt - bodice).toBeCloseTo(300, 6);
    expect(waist.ease).toBe(300);
    // the skirt hangs from the bodice's waist line, in the same frame
    expect(edgeOf(pat, waist.a).points[0].y).toBeCloseTo(edgeOf(pat, waist.b).points[0].y, 6);
    expect(pat.dimensions.totalLength).toBeCloseTo(pat.dimensions.waistDepth + DEFAULT_PARTS.skirtLength, 6);
    // a dress zips at the back
    expect(pat.pieces.find((x) => x.id === 'back')!.marks?.some((k) => /zip/i.test(k.label ?? ''))).toBe(true);
  });

  it('a collar is the neckline length, a placket and keyhole are marked, a cuff band takes up the sleeve end', () => {
    const pat = draftParts(m, { ...DEFAULT_PARTS, collar: 1, placket: 1, cuff: 1, sleeve: 1, cuffWidth: 320, bandWidth: 250 });
    const neck = ['necklineL', 'necklineR'].reduce((a, e) => a + edgeLength(edgeOf(pat, { piece: 'front', edge: e, reversed: false })), 0) + edgeLength(edgeOf(pat, { piece: 'back', edge: 'neckline', reversed: false }));
    expect(pat.dimensions.collarLength).toBeCloseTo(neck, 3);
    expect(pat.pieces.find((x) => x.id === 'placket')!.flatOnly).toBe(true);
    expect(pat.pieces.find((x) => x.id === 'front')!.marks?.some((k) => k.label === 'Placket slash')).toBe(true);
    expect(pat.seams.find((s) => s.id === 'cuffR')!.ease).toBeCloseTo(70, 6);
    const key = draftParts(m, { ...DEFAULT_PARTS, neckline: 4 });
    expect(key.pieces.find((x) => x.id === 'front')!.marks?.some((k) => /keyhole/i.test(k.label ?? ''))).toBe(true);
  });

  it('necklines run from the left neck point to the right with centre front in the middle, at the depth asked', () => {
    for (let s = 0; s < 5; s++) {
      const n = necklineShape(s, 95, 140);
      expect(n.length).toBe(25);
      expect(n[0]).toEqual({ x: -95, y: 0 });
      expect(n[24].x).toBeCloseTo(95, 6);
      expect(n[12].x).toBeCloseTo(0, 6);
      expect(Math.max(...n.map((q) => q.y))).toBeLessThanOrEqual(140.001);
    }
    // a V is shorter round than a square of the same depth
    expect(polylineLength(necklineShape(1, 95, 140))).toBeLessThan(polylineLength(necklineShape(2, 95, 140)));
  });

  it('a puff sleeve head is longer than its armhole by the gathers', () => {
    const pat = draftParts(m, { ...DEFAULT_PARTS, body: 2, sleeve: 2, sleeveGather: 150 });
    const s = pat.seams.find((x) => x.id === 'armFR')!;
    expect(edgeLength(edgeOf(pat, s.b)) - edgeLength(edgeOf(pat, s.a))).toBeCloseTo((DEFAULT_PARTS.sleeveEase + 150) / 2, 0);
  });

  it('a skirt or a wrapper on its own is held at the waist; sleeveless armholes are finished edges', () => {
    expect(draftParts(m, { ...DEFAULT_PARTS, body: 0, skirt: 1 }).anchors?.map((a) => `${a.piece}.${a.edge}`)).toEqual(['skirtFront.waist', 'skirtBack.waist']);
    expect(draftParts(m, { ...DEFAULT_PARTS, body: 0, skirt: 4 }).anchors?.map((a) => a.piece)).toEqual(['wrapper']);
    const vest = draftParts(m, { ...DEFAULT_PARTS, sleeve: 0 });
    expect(vest.pieces.find((x) => x.id === 'front')!.edges.find((e) => e.id === 'armholeR')!.kind).toBe('open');
    expect(draftParts(m, { ...DEFAULT_PARTS, body: 0, sleeve: 0, skirt: 0 }).pieces).toEqual([]);
  });

  it('the inspector shows only the lengths the chosen parts use', () => {
    expect(partsParamShown('skirtLength', { ...DEFAULT_PARTS, skirt: 0 })).toBe(false);
    expect(partsParamShown('skirtLength', { ...DEFAULT_PARTS, skirt: 1 })).toBe(true);
    expect(partsParamShown('length', { ...DEFAULT_PARTS, skirt: 1 })).toBe(false);
    expect(partsParamShown('collarHeight', { ...DEFAULT_PARTS, collar: 1 })).toBe(true);
    expect(partsParamShown('seamAllowance', DEFAULT_PARTS)).toBe(true);
  });
});

describe('parts library', () => {
  it('every part sets real parameters within their ranges, in a known category', () => {
    const info = new Map(PARTS_PARAM_INFO.map((x) => [x.key, x]));
    const cats = new Set(PART_CATEGORIES.map((c) => c.id));
    for (const x of GARMENT_PARTS) {
      expect(cats.has(x.category), x.id).toBe(true);
      for (const [k, val] of Object.entries(x.sets)) {
        const i = info.get(k);
        expect(i, `${x.id}.${k}`).toBeTruthy();
        expect(val, `${x.id}.${k}`).toBeGreaterThanOrEqual(i!.min);
        expect(val, `${x.id}.${k}`).toBeLessThanOrEqual(i!.max);
      }
    }
    expect(new Set(GARMENT_PARTS.map((x) => x.id)).size).toBe(GARMENT_PARTS.length);
  });

  it('every outfit is made of real parts and drafts with matching seams', () => {
    for (const o of OUTFITS) {
      for (const id of o.parts) expect(partById(id), `${o.id}: ${id}`).toBeTruthy();
      const d = diagnose(draftParts(m, outfitDesign(DEFAULT_PARTS, o)));
      expect(d.problems, o.name).toEqual([]);
    }
    const names = OUTFITS.map((o) => o.name).join(' ');
    for (const n of ['Senator', 'Dashiki', 'Kaba', 'Iro and buba', 'boubou', 'Kaftan']) expect(names).toContain(n);
  });

  it('snapping a part on changes only that part; the part in use is the closest match', () => {
    const base = { ...DEFAULT_PARTS };
    const boat = withPart(base, partById('neck-boat')!);
    expect(partInUse(boat, 'neckline')!.id).toBe('neck-boat');
    expect(partInUse(base, 'neckline')!.id).toBe('neck-round');
    expect(boat.sleeve).toBe(base.sleeve);
    // a placket replaces a keyhole
    const key = withPart(base, partById('neck-keyhole')!);
    expect(withPart(key, partById('open-placket')!).neckline).toBe(0);
    // an outfit resets parts it does not use
    const kaba = outfitDesign({ ...base, collar: 1, pockets: 3, seamAllowance: 12 }, OUTFITS.find((o) => o.id === 'kaba-slit')!);
    expect(kaba.collar).toBe(0);
    expect(kaba.pockets).toBe(0);
    expect(kaba.seamAllowance).toBe(12);
    expect(partInUse(kaba, 'skirt')!.id).toBe('sk-slit');
  });
});

describe('parts in projects', () => {
  it('the blank canvas and an outfit save and reopen; the outfit brings what is worn with it', () => {
    const blank = newProjectFromTemplate(BUNDLED_TEMPLATES.find((t) => t.id === 'blank')!, [], 'Ama');
    expect(draftProject(blank).pieces).toEqual([]);
    // printing an empty mat does not fail
    const meta = { projectName: 'Blank', clientName: 'Ama', garment: 'Garment from parts', draftVersion: 1, date: '2026-12-02', units: 'cm' as const };
    expect(() => buildPdf(tiledSheets(draftProject(blank), meta).sheets, { title: 'Blank' })).not.toThrow();
    expect(() => plotterSheet(draftProject(blank), meta)).not.toThrow();
    expect(parseProject(serializeProject(blank)).project.template.garment).toBe('parts');
    const senator = newProjectFromOutfit(OUTFITS.find((o) => o.id === 'senator')!, [], 'Kofi');
    expect(senator.parts?.map((x) => x.garmentType)).toEqual(['sokoto']);
    const back = parseProject(serializeProject(senator)).project;
    expect(draftProject(back).dimensions).toEqual(draftProject(senator).dimensions);
    const sheet = techSheet({ project: senator, pattern: draftProject(senator), date: '2026-12-02' });
    const text = sheet.ops.filter((o) => o.t === 'text').map((o) => (o as { text: string }).text).join(' ');
    expect(text).not.toContain('NaN');
  });

  it('a kaftan switched to parts keeps its lengths, and its neckline trim follows a collar onto both halves', () => {
    const k = newProjectFromTemplate(BUNDLED_TEMPLATES.find((t) => t.id === 'kaftan-classic')!, [], 'Test');
    const before = draftProject(k);
    const p = convertToParts(k);
    expect(p.template.garment).toBe('parts');
    const after = draftProject(p);
    expect(after.dimensions.length).toBeCloseTo(before.dimensions.length, 6);
    expect(after.dimensions.finishedChest).toBeCloseTo(before.dimensions.finishedChest, 6);
    expect(diagnose(after).problems).toEqual([]);
    p.garment = withPart(p.garment, partById('collar-mandarin')!);
    const trims = retargetTrims(p.trims, draftProject(p));
    expect(trims.filter((t) => t.pieceId === 'front').map((t) => t.edgeId).sort()).toEqual(['necklineL', 'necklineR']);
  });

  it('a kaba and slit drapes: bodice and skirt sewn at the waist, seams closed, on the body', () => {
    const pat = draftParts(m, outfitDesign(DEFAULT_PARTS, OUTFITS.find((o) => o.id === 'kaba-slit')!));
    const mesh = buildClothMesh(pat, 30);
    const body = buildBody(m);
    const s = new ClothSolver(mesh, initialPlacement(pat, mesh, body), body, presetById('ankara'));
    for (let f = 0; f < 300; f++) s.step();
    const st = s.stats();
    // as for the buba, the widest gap is where four seams meet under a set-in (here gathered) sleeve
    expect(st.maxSeamGap).toBeLessThan(6);
    expect(st.maxPenetration).toBeLessThan(3);
    // the skirt hangs below the waist, around the legs
    const hem = mesh.edgeVerts['skirtFront.hem'];
    const L = body.landmarks;
    for (const i of hem) expect(s.x[3 * i + 1]).toBeLessThan(L.waistY - 300);
  }, 120000);
});
