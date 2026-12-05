import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { FlatSketch } from '../src/ui/FlatSketch';
import { draftParts, DEFAULT_PARTS, PARTS_PARAM_INFO, necklineShape, partsParamShown } from '../src/core/parts';
import { GARMENT_PARTS, OUTFITS, PART_CATEGORIES, outfitDesign, partInUse, withPart, partById } from '../src/core/partsLibrary';
import { DEFAULT_MEASUREMENTS, Measurements } from '../src/core/measurements';
import { diagnose, edgeLength, edgeOf, sewingLoop } from '../src/core/pattern';
import { polylineLength, pointInPolygon } from '../src/core/geometry';
import { applyShapes } from '../src/core/shape';
import { addDart } from '../src/core/darts';
import { BUNDLED_TEMPLATES, newProjectFromTemplate, newProjectFromOutfit, draftProject, serializeProject, parseProject, convertToParts, retargetTrims } from '../src/core/project';
import { techSheet } from '../src/export/techsheet';
import { tiledSheets, plotterSheet } from '../src/export/cutting';
import { buildPdf } from '../src/export/pdf';
import { buildClothMesh } from '../src/sim/clothMesh';
import { buildBody } from '../src/sim/body';
import { ClothSolver, initialPlacement, presetById } from '../src/sim/solver';

const m = DEFAULT_MEASUREMENTS;
const styles = PARTS_PARAM_INFO.filter((x) => x.group === 'style');
// peplum, ruffles and headwear are walked against the parts they touch (every combination of all of them passes too, but takes minutes)
const LATER = ['peplum', 'ruffle', 'headwear', 'princess'];
const firstStyles = styles.filter((x) => !LATER.includes(x.key));
const laterStyles = styles.filter((x) => ['body', 'sleeve', 'cuff', 'skirt', 'panel', 'pockets', ...LATER.filter((k) => k !== 'princess')].includes(x.key));
const ids = (p: ReturnType<typeof draftParts>) => p.pieces.map((x) => x.id);

describe('garment from parts', () => {
  it('every combination of parts drafts with matching seams and no unpaired seam edge', () => {
    let n = 0;
    let styles = firstStyles;
    const walk = (i: number, cur: Record<string, number>) => {
      if (i === styles.length) {
        const pat = draftParts(m, { ...DEFAULT_PARTS, ...cur });
        const d = diagnose(pat);
        if (d.problems.length) throw new Error(`${JSON.stringify(cur)}: ${d.problems.join('; ')}`);
        for (const pc of pat.pieces)
          for (const e of pc.edges) for (const q of e.points) if (!Number.isFinite(q.x) || !Number.isFinite(q.y)) throw new Error(`${JSON.stringify(cur)}: ${pc.id}.${e.id} not finite`);
        n++;
        return;
      }
      for (let k = 0; k < styles[i].choices!.length; k++) walk(i + 1, { ...cur, [styles[i].key]: k });
    };
    walk(0, {});
    expect(n).toBe(3 * 5 * 3 * 2 * 3 * 2 * 5 * 2 * 4 * 4);
    n = 0;
    styles = laterStyles;
    walk(0, {});
    expect(n).toBe(3 * 3 * 2 * 5 * 4 * 4 * 3 * 4 * 5);
    // with slits and a curved hem the ruffle still closes the sides
    styles = laterStyles.filter((x) => x.key !== 'panel' && x.key !== 'pockets');
    const keep = { ...DEFAULT_PARTS, sideSlit: 200, hemCurveFront: 60, hemCurveBack: 120, skirtSlit: 250 };
    const walkSlits = (i: number, cur: Record<string, number>) => {
      if (i === styles.length) return void expect(diagnose(draftParts(m, { ...keep, ...cur })).problems, JSON.stringify(cur)).toEqual([]);
      for (let k = 0; k < styles[i].choices!.length; k++) walkSlits(i + 1, { ...cur, [styles[i].key]: k });
    };
    walkSlits(0, {});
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
    const neck =
      ['necklineL', 'necklineR'].reduce((a, e) => a + edgeLength(edgeOf(pat, { piece: 'front', edge: e, reversed: false })), 0) +
      edgeLength(edgeOf(pat, { piece: 'back', edge: 'neckline', reversed: false }));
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
    expect(partsParamShown('length', { ...DEFAULT_PARTS, peplum: 1 })).toBe(false);
    expect(partsParamShown('peplumLength', { ...DEFAULT_PARTS, peplum: 1 })).toBe(true);
    expect(partsParamShown('geleLength', { ...DEFAULT_PARTS, headwear: 1 })).toBe(true);
  });
});

describe('peplum, ruffles and headwear', () => {
  const fitted = { ...DEFAULT_PARTS, body: 2, chestEase: 70, waistEase: 50, hipEase: 80 };

  it('a flared peplum is cut as part of a ring: its waist is the bodice waist, its hem longer by the flare', () => {
    const pat = draftParts(m, { ...fitted, peplum: 1, peplumLength: 200, peplumFlare: 160 });
    expect(ids(pat)).toEqual(expect.arrayContaining(['front', 'back', 'peplumFront', 'peplumBack']));
    expect(diagnose(pat).problems).toEqual([]);
    const w = pat.seams.find((s) => s.id === 'waistF')!;
    expect(edgeLength(edgeOf(pat, w.b))).toBeCloseTo(edgeLength(edgeOf(pat, w.a)), 0);
    const hem = edgeOf(pat, { piece: 'peplumFront', edge: 'hem', reversed: false });
    expect(edgeLength(hem) - edgeLength(edgeOf(pat, w.b))).toBeCloseTo(2 * 160, 0);
    // the bodice stops at the waist; a fitted peplum top zips at the back
    expect(pat.pieces.find((x) => x.id === 'front')!.edges.some((e) => e.id === 'waist')).toBe(true);
    expect(pat.pieces.find((x) => x.id === 'back')!.marks?.some((k) => /zip/i.test(k.label ?? ''))).toBe(true);
    // a full circle at most
    const circle = draftParts(m, { ...fitted, peplum: 1, peplumLength: 100, peplumFlare: 600 });
    expect(edgeLength(edgeOf(circle, { piece: 'peplumFront', edge: 'hem', reversed: false }))).toBeCloseTo(
      edgeLength(edgeOf(circle, { piece: 'peplumFront', edge: 'waist', reversed: false })) + 100 * Math.PI,
      0,
    );
  });

  it('a gathered peplum takes its gathers up in the waist seam; a sewn-on skirt replaces a peplum', () => {
    const pat = draftParts(m, { ...fitted, peplum: 2, peplumGather: 300 });
    expect(pat.seams.find((s) => s.id === 'waistF')!.ease).toBe(150);
    expect(diagnose(pat).problems).toEqual([]);
    expect(ids(draftParts(m, { ...fitted, peplum: 1, skirt: 1 }))).not.toContain('peplumFront');
    expect(withPart({ ...fitted, skirt: 1 }, partById('pep-flared')!).skirt).toBe(0);
    expect(withPart({ ...fitted, skirt: 4 }, partById('pep-flared')!).skirt).toBe(4);
    expect(withPart({ ...fitted, peplum: 1 }, partById('sk-slit')!).peplum).toBe(0);
  });

  it('a hem ruffle is gathered onto the lowest hem, and sleeve ruffles onto the sleeve ends', () => {
    const top = draftParts(m, { ...DEFAULT_PARTS, ruffle: 1, ruffleFullness: 80 });
    const r = top.seams.find((s) => s.id === 'ruffleF')!;
    expect(r.a.piece).toBe('front');
    const hem = edgeLength(edgeOf(top, r.a));
    expect(edgeLength(edgeOf(top, r.b))).toBeCloseTo(hem * 1.8, 3);
    expect(r.ease).toBeCloseTo(hem * 0.8, 3);
    expect(top.pieces.find((x) => x.id === 'front')!.edges.find((e) => e.id === 'hem')!.kind).toBe('seam');
    expect(draftParts(m, { ...fitted, skirt: 3, ruffle: 1 }).seams.find((s) => s.id === 'ruffleF')!.a.piece).toBe('skirtFront');
    expect(draftParts(m, { ...fitted, peplum: 1, ruffle: 1 }).seams.find((s) => s.id === 'ruffleF')!.a.piece).toBe('peplumFront');
    const sl = draftParts(m, { ...DEFAULT_PARTS, ruffle: 2, ruffleFullness: 100 });
    expect(ids(sl)).toEqual(expect.arrayContaining(['sleeveRuffle#R', 'sleeveRuffle#L']));
    expect(sl.dimensions.sleeveRuffle).toBeCloseTo(2 * sl.dimensions.cuff, 3);
    // a cuff band replaces sleeve ruffles
    expect(ids(draftParts(m, { ...DEFAULT_PARTS, ruffle: 2, cuff: 1 }))).not.toContain('sleeveRuffle#R');
    expect(withPart({ ...DEFAULT_PARTS, ruffle: 3 }, partById('cuff-band')!).ruffle).toBe(1);
  });

  it('the fila is drafted from the head measurement; the gele is a hemmed length; neither is draped', () => {
    const head = { ...m, head: 580 };
    const fila = draftParts(head, { ...DEFAULT_PARTS, headwear: 2, filaEase: 15 });
    expect(diagnose(fila).problems).toEqual([]);
    expect(fila.dimensions.headRound).toBe(595);
    const crown = ['halfL', 'halfR'].reduce((a, e) => a + edgeLength(edgeOf(fila, { piece: 'filaCrown', edge: e, reversed: false })), 0);
    expect(crown).toBeCloseTo(595, 0);
    expect(diagnose(draftParts(head, { ...DEFAULT_PARTS, headwear: 3 })).problems).toEqual([]);
    const gele = draftParts(m, { ...DEFAULT_PARTS, body: 0, headwear: 1, geleLength: 2000, geleWidth: 500 });
    expect(ids(gele)).toEqual(['gele']);
    expect(gele.dimensions.geleLength).toBe(2000);
    for (const pat of [fila, gele]) for (const pc of pat.pieces) if (/fila|gele|gobi/.test(pc.id)) expect(pc.flatOnly, pc.id).toBe(true);
    // a kaftan with its fila: the cap pieces and seams are left out of the 3D mesh
    const kaftan = draftParts(head, outfitDesign(DEFAULT_PARTS, OUTFITS.find((o) => o.id === 'kaftan-placket')!));
    expect(ids(kaftan)).toContain('filaCrown');
    const mesh = buildClothMesh(kaftan, 30);
    expect(mesh.pieces.map((x) => x.id)).not.toContain('filaCrown');
    expect(mesh.pieces.map((x) => x.id)).toContain('front');
  });

  it('a shawl collar is sewn round the V neck, widest at the back, its outer edge longer so it rolls', () => {
    const pat = draftParts(m, withPart({ ...DEFAULT_PARTS, body: 2 }, partById('collar-shawl')!));
    expect(diagnose(pat).problems).toEqual([]);
    const col = pat.pieces.find((x) => x.id === 'collar')!;
    expect(col.name).toBe('Shawl collar');
    const len = (id: string) => polylineLength(col.edges.find((e) => e.id === id)!.points);
    const neck = len('neckFrontR') + len('neckBack') + len('neckFrontL');
    expect(len('top')).toBeGreaterThan(neck * 1.05);
    const top = col.edges.find((e) => e.id === 'top')!.points;
    const bottom = col.edges.find((e) => e.id === 'neckBack')!.points;
    const midW = bottom[Math.floor(bottom.length / 2)].y - top[Math.floor(top.length / 2)].y;
    const endW = col.edges.find((e) => e.id === 'endR')!.points.reduce((a, q, i, arr) => (i ? a + Math.hypot(q.x - arr[i - 1].x, q.y - arr[i - 1].y) : 0), 0);
    expect(midW).toBeCloseTo(95, 0);
    expect(endW).toBeLessThan(midW * 0.75);
  });

  it('the abeti aja: two sides sewn front, back and over the ridge, ear flaps below the headline, not draped', () => {
    const head = { ...m, head: 580 };
    const cap = draftParts(head, { ...DEFAULT_PARTS, headwear: 4, filaHeight: 170, filaEase: 15 });
    expect(ids(cap)).toEqual(expect.arrayContaining(['abetiR', 'abetiL']));
    expect(diagnose(cap).problems).toEqual([]);
    expect(cap.seams.map((x) => x.id)).toEqual(expect.arrayContaining(['abetiRidge', 'abetiFront', 'abetiBack']));
    const R = cap.pieces.find((x) => x.id === 'abetiR')!;
    // the headline of the two sides goes round the head with its ease, the ear flap below it
    const hem = R.edges.find((e) => e.id === 'hem')!.points;
    expect(Math.abs(hem[hem.length - 1].x - hem[0].x) * 2).toBeCloseTo(595, 0);
    expect(Math.max(...hem.map((q) => q.y))).toBeCloseTo(170 + cap.dimensions.abetiEar, 0);
    // the ridge peaks in the middle, and every piece is flat only
    const ridge = R.edges.find((e) => e.id === 'ridge')!.points;
    expect(Math.min(...ridge.map((q) => q.y))).toBe(ridge[8].y);
    for (const pc of cap.pieces) if (/abeti/.test(pc.id)) expect(pc.flatOnly).toBe(true);
    expect(buildClothMesh(cap, 30).pieces.map((x) => x.id)).not.toContain('abetiR');
    expect(partById('hw-abeti')!.sets.headwear).toBe(4);
  });

  it('princess seams cut the fitted front and back into panels, and everything sewn to them is cut to match', () => {
    const keys = ['princess', 'sleeve', 'collar', 'skirt', 'peplum', 'ruffle', 'pockets'];
    const info = keys.map((k) => PARTS_PARAM_INFO.find((x) => x.key === k)!);
    let n = 0;
    const walk = (i: number, cur: Record<string, number>) => {
      if (i === info.length) {
        if (!cur.princess) return;
        const pat = draftParts(m, { ...DEFAULT_PARTS, body: 2, ...cur });
        const d = diagnose(pat);
        if (d.problems.length) throw new Error(`${JSON.stringify(cur)}: ${d.problems.join('; ')}`);
        n++;
        return;
      }
      for (let k = 0; k < info[i].choices!.length; k++) walk(i + 1, { ...cur, [info[i].key]: k });
    };
    walk(0, {});
    expect(n).toBe(2 * 3 * 3 * 5 * 3 * 4 * 4);
    for (const pr of [1, 2]) {
      const pat = draftParts(m, { ...DEFAULT_PARTS, body: 2, princess: pr, sleeve: 1 });
      expect(ids(pat)).toEqual(expect.arrayContaining(['front', 'sideFrontR', 'sideFrontL', 'back', 'sideBackR', 'sideBackL']));
      expect(pat.pieces.find((x) => x.id === 'front')!.name).toBe('Centre front');
      // the panels still go round the body: the hem pieces add up to the undivided hem
      const plain = draftParts(m, { ...DEFAULT_PARTS, body: 2, sleeve: 1 });
      const hemOf = (pt: typeof pat, idsOf: string[]) => idsOf.reduce((a, id) => a + polylineLength(pt.pieces.find((x) => x.id === id)!.edges.find((e) => e.id === 'hem')!.points), 0);
      expect(hemOf(pat, ['front', 'sideFrontR', 'sideFrontL'])).toBeCloseTo(hemOf(plain, ['front']), 0);
      // the sleeve cap is cut where the armhole princess seam meets it, and sewn to both panels
      if (pr === 1) {
        const capSeams = pat.seams.filter((x) => x.b.piece === 'sleeve#R' || x.a.piece === 'sleeve#R').map((x) => [x.a.piece, x.b.piece].join('/'));
        expect(capSeams.some((x) => x.includes('sideFrontR'))).toBe(true);
        expect(capSeams.some((x) => x.includes('front/') || x.includes('/front'))).toBe(true);
      }
      // the side panels start in the 3D drape in front of and behind the body
      expect(pat.placements!['sideFrontR'].zone).toBe('front');
      expect(pat.placements!['sideBackL'].zone).toBe('back');
    }
    // the front panels bow out over the bust: more with a fuller bust, eased in on the seam
    const ease = (mm: typeof m) => draftParts(mm, { ...DEFAULT_PARTS, body: 2, princess: 1 }).seams.find((x) => x.id === 'princessFR')!.ease;
    expect(ease({ ...m, underBust: m.chest - 220 })).toBeGreaterThan(ease({ ...m, underBust: m.chest - 80 }));
    expect(partById('body-princess')!.sets.princess).toBe(1);
  });

  it('the flat sketch draws princess panels with every sleeve and cuff, as the Parts panel shows them', () => {
    const m = { ...DEFAULT_MEASUREMENTS, bustPoint: 250, bustSpan: 190, underBust: 760 } as Measurements;
    for (const princess of [0, 1, 2])
      for (let sleeve = 0; sleeve < PARTS_PARAM_INFO.length && sleeve < 6; sleeve++)
        for (const cuff of [0, 1]) {
          const pat = draftParts(m, { ...DEFAULT_PARTS, body: 2, princess, sleeve, cuff });
          const html = renderToString(createElement(FlatSketch, { pattern: pat, size: 92 }));
          expect(html).toMatch(/<svg/);
          if (princess) expect((html.match(/class="pc/g) ?? []).length).toBeGreaterThanOrEqual(3);
        }
  });

  it('princess side panels are pieces of their own: lines and darts on them can be edited, and hip pockets sit on the panel under them', () => {
    const m = { ...DEFAULT_MEASUREMENTS, bustPoint: 250, bustSpan: 190, underBust: 760 } as Measurements;
    for (const princess of [1, 2]) {
      const pat = draftParts(m, { ...DEFAULT_PARTS, body: 2, princess, skirt: 0, pockets: 2 });
      // no two pieces pass for copies of one another unless they have the same lines
      const byBase = new Map<string, string[]>();
      for (const pc of pat.pieces) byBase.set(pc.id.split('#')[0], [...(byBase.get(pc.id.split('#')[0]) ?? []), pc.edges.map((e) => e.id).join()]);
      for (const [, lines] of byBase) expect(new Set(lines).size).toBe(1);
      const sf = pat.pieces.find((x) => x.id === 'sideFrontR')!;
      expect(sf.edges.some((e) => e.id === 'sideR')).toBe(true);
      const darted = applyShapes(pat, addDart({}, 'sideFrontR', { edgeId: 'sideR', t: 0.4, width: 20, length: 60, angle: 0 }).shapes);
      expect(darted.pieces.find((x) => x.id === 'sideFrontR')!.edges.find((e) => e.id === 'sideR')!.darts).toHaveLength(1);
      // each hip pocket is tied to the panel its place is on
      const pocket = pat.pieces.find((x) => x.id === 'hipPocket')!;
      for (const pl of pocket.appliedTo!.places) {
        const on = pat.pieces.find((x) => x.id === (pl.piece ?? pocket.appliedTo!.piece))!;
        expect(pointInPolygon({ x: pl.dx, y: pl.dy }, sewingLoop(on))).toBe(true);
      }
    }
  });

  it('a princess-line kaba drapes on the body with its panels sewn', () => {
    const body = buildBody(m);
    const pat = draftParts(m, { ...outfitDesign(DEFAULT_PARTS, OUTFITS.find((o) => o.id === 'kaba-slit')!), body: 2, princess: 1 });
    const mesh = buildClothMesh(pat, 30);
    expect(mesh.pieces.map((x) => x.id)).toEqual(expect.arrayContaining(['sideFrontR', 'sideBackL']));
    const s = new ClothSolver(mesh, initialPlacement(pat, mesh, body), body, presetById('ankara'));
    for (let f = 0; f < 300; f++) s.step();
    const st = s.stats();
    expect(st.maxSeamGap).toBeLessThan(10);
    expect(st.maxPenetration).toBeLessThan(3);
    expect(st.meanStretch).toBeLessThan(0.03);
  }, 240000);

  it('a kaba with peplum and a flounce gown drape: ruffles gathered on, seams closed, on the body', () => {
    const body = buildBody(m);
    for (const id of ['kaba-peplum', 'flounce-gown']) {
      const pat = draftParts(m, outfitDesign(DEFAULT_PARTS, OUTFITS.find((o) => o.id === id)!));
      const mesh = buildClothMesh(pat, 30);
      const s = new ClothSolver(mesh, initialPlacement(pat, mesh, body), body, presetById('ankara'));
      for (let f = 0; f < 300; f++) s.step();
      const st = s.stats();
      // the widest gaps are where a gathered edge meets two side seams (peplum or ruffle corners)
      expect(st.maxSeamGap, id).toBeLessThan(10);
      expect(st.maxPenetration, id).toBeLessThan(3);
      expect(st.meanStretch, id).toBeLessThan(0.03);
    }
  }, 240000);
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
    for (const n of ['Senator', 'Dashiki', 'Kaba', 'Iro and buba', 'boubou', 'Kaftan', 'peplum', 'Flounce']) expect(names).toContain(n);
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
    const text = sheet.ops
      .filter((o) => o.t === 'text')
      .map((o) => (o as { text: string }).text)
      .join(' ');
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
    expect(
      trims
        .filter((t) => t.pieceId === 'front')
        .map((t) => t.edgeId)
        .sort(),
    ).toEqual(['necklineL', 'necklineR']);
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
