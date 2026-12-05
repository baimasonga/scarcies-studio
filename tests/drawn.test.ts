import { describe, it, expect } from 'vitest';
import {
  rectanglePiece,
  ellipsePiece,
  strokePiece,
  penPiece,
  cutPiece,
  pieceLines,
  drawnToPiece,
  withDrawn,
  unfoldPiece,
  flipPiece,
  flipLineIds,
  copyPiece,
  autoReversed,
  outline,
  DrawnPattern,
  newSeamId,
} from '../src/core/drawn';
import { diagnose, sewingLoop, edgeLength, cuttingLoop } from '../src/core/pattern';
import { signedArea, v, polylineLength } from '../src/core/geometry';
import { applyShapes } from '../src/core/shape';
import { buildClothMesh } from '../src/sim/clothMesh';
import { initialPlacement } from '../src/sim/solver';
import { buildBody } from '../src/sim/body';
import { DEFAULT_MEASUREMENTS } from '../src/core/measurements';
import { garmentDef } from '../src/core/garments';
import { DEFAULT_PARTS } from '../src/core/parts';

const area = (pc: Parameters<typeof outline>[0]) => Math.abs(signedArea(outline(pc).pts));
const blank = () => garmentDef('parts').draft(DEFAULT_MEASUREMENTS, { ...DEFAULT_PARTS, body: 0, sleeve: 0, skirt: 0 });

describe('drawing pieces', () => {
  it('a rectangle is four straight lines with the right lengths', () => {
    const r = rectanglePiece('Panel', v(0, 0), v(500, 800));
    const lines = pieceLines(r);
    expect(lines).toHaveLength(4);
    expect(lines.map((l) => Math.round(polylineLength(l.points)))).toEqual([500, 800, 500, 800]);
    expect(area(r)).toBeCloseTo(400000, -2);
  });

  it('an ellipse is one smooth line round', () => {
    const e = ellipsePiece('Circle', v(0, 0), v(400, 400));
    expect(pieceLines(e)).toHaveLength(1);
    // circumference of a 200 mm radius circle
    expect(polylineLength(pieceLines(e)[0].points)).toBeCloseTo(2 * Math.PI * 200, -1);
  });

  it('a freehand stroke is simplified to a few smooth points, sharp where it turns', () => {
    const pts = [];
    // a square drawn by hand: wobbly sides, four sharp corners
    for (let i = 0; i <= 40; i++) pts.push(v(i * 10, Math.sin(i) * 0.8));
    for (let i = 0; i <= 40; i++) pts.push(v(400 + Math.sin(i) * 0.8, i * 10));
    for (let i = 0; i <= 40; i++) pts.push(v(400 - i * 10, 400));
    for (let i = 0; i <= 40; i++) pts.push(v(0, 400 - i * 10));
    const pc = strokePiece('Square', pts)!;
    expect(pc.nodes.length).toBeLessThanOrEqual(8);
    expect(pc.nodes.filter((n) => n.corner).length).toBe(4);
    expect(area(pc)).toBeGreaterThan(150000);
  });

  it('the pen makes curves from pulled handles', () => {
    const pc = penPiece('Pen', [
      { p: v(0, 0), hout: null },
      { p: v(300, 0), hout: null },
      { p: v(300, 300), hout: v(-80, 60) },
    ])!;
    expect(pc.nodes[2].corner).toBe(false);
    expect(pieceLines(pc)).toHaveLength(2);
  });

  it('becomes a pattern piece with allowance outside the sewing line', () => {
    const pc = drawnToPiece(rectanglePiece('Panel', v(0, 0), v(500, 800)));
    expect(pc.edges).toHaveLength(4);
    expect(pc.edges.every((e) => e.kind === 'open' && e.allowance === 10)).toBe(true);
    expect(Math.abs(signedArea(cuttingLoop(pc)))).toBeGreaterThan(Math.abs(signedArea(sewingLoop(pc))));
  });
});

describe('scissors', () => {
  it('cut a length of fabric straight across into two', () => {
    const r = rectanglePiece('Fabric', v(0, 0), v(1000, 1500));
    const res = cutPiece(r, [v(-50, 600), v(1050, 600)], ['Top', 'Bottom'])!;
    expect(res).not.toBeNull();
    const [a, b] = res.pieces;
    expect(area(a) + area(b)).toBeCloseTo(1500000, -3);
    expect(Math.min(area(a), area(b))).toBeCloseTo(600000, -3);
    // the halves are rectangles: four lines each
    expect(pieceLines(a)).toHaveLength(4);
    expect(pieceLines(b)).toHaveLength(4);
  });

  it('a curved cut keeps a smooth line', () => {
    const r = rectanglePiece('Fabric', v(0, 0), v(1000, 1000));
    const stroke = [];
    for (let i = 0; i <= 60; i++) stroke.push(v(-50 + i * 19, 500 + 150 * Math.sin((i / 60) * Math.PI)));
    const res = cutPiece(r, stroke, ['A', 'B'])!;
    const [a, b] = res.pieces;
    expect(area(a) + area(b)).toBeCloseTo(1000000, -4);
    // the cut itself is one line: four lines a side
    expect(pieceLines(a)).toHaveLength(4);
    const cutLine = pieceLines(a).find((l) => l.points.length > 2)!;
    expect(polylineLength(cutLine.points)).toBeGreaterThan(1020);
  });

  it('cuts across a curved outline at the right place', () => {
    const e = ellipsePiece('Circle', v(0, 0), v(400, 400));
    const res = cutPiece(e, [v(200, -20), v(200, 420)], ['Left', 'Right'])!;
    expect(area(res.pieces[0])).toBeCloseTo(area(res.pieces[1]), -2);
  });

  it('a stroke that misses does nothing', () => {
    const r = rectanglePiece('Fabric', v(0, 0), v(500, 500));
    expect(cutPiece(r, [v(600, 0), v(700, 500)], ['A', 'B'])).toBeNull();
  });
});

describe('editing', () => {
  it('unfold a half drawn on the fold into a whole piece', () => {
    // a half bodice: centre front is the straight line at x = 0
    const half = rectanglePiece('Half', v(0, 0), v(250, 600));
    const cf = pieceLines(half).find((l) => l.points[0].x === 0 && l.points[1].x === 0)!;
    const whole = unfoldPiece(half, cf.id)!;
    expect(area(whole)).toBeCloseTo(2 * area(half), -2);
    // the fold line is gone: top, side, bottom, side
    expect(pieceLines(whole)).toHaveLength(4);
  });

  it('flip makes a mirror piece and keeps line names', () => {
    const pc = penPiece('Sleeve', [
      { p: v(0, 0), hout: null },
      { p: v(400, 50), hout: null },
      { p: v(350, 600), hout: null },
      { p: v(50, 600), hout: null },
    ])!;
    pc.lines[pc.nodes[1].id] = { name: 'Cap' };
    const f = flipPiece(pc);
    expect(area(f)).toBeCloseTo(area(pc), -1);
    const id = flipLineIds(pc).get(pc.nodes[1].id)!;
    expect(f.lines[id]?.name).toBe('Cap');
    const cap = pieceLines(f).find((l) => l.id === id)!;
    expect(polylineLength(cap.points)).toBeCloseTo(polylineLength(pieceLines(pc)[1].points), 3);
  });

  it('a copy has its own ids', () => {
    const pc = rectanglePiece('Front', v(0, 0), v(400, 700));
    const c = copyPiece(pc, v(500, 0), 'Back');
    expect(c.id).not.toBe(pc.id);
    expect(c.nodes.every((n) => !pc.nodes.some((m) => m.id === n.id))).toBe(true);
    expect(c.nodes[0].x).toBe(500);
  });
});

describe('sewing and the pattern', () => {
  const front = rectanglePiece('Front', v(0, 0), v(500, 900));
  const back = copyPiece(front, v(700, 0), 'Back');
  back.zone = 'back';
  const side = (pc: typeof front, x: number) => pieceLines(pc).find((l) => l.points.every((q) => q.x === x))!.id;
  const d: DrawnPattern = {
    pieces: [{ ...front, dx: -250, dy: 0 }, { ...back, dx: -950, dy: 0 }],
    seams: [
      { id: newSeamId(), a: { piece: front.id, edge: side(front, 500) }, b: { piece: back.id, edge: side(back, 1200) }, reversed: autoReversed(pieceLines(front)[1].points, pieceLines(back)[1].points) },
      { id: newSeamId(), a: { piece: front.id, edge: side(front, 0) }, b: { piece: back.id, edge: side(back, 700) }, reversed: false },
    ],
  };

  it('joins the drafted pattern; sewn lines become seams that match', () => {
    const p = withDrawn(blank(), d);
    expect(p.pieces.filter((x) => x.drawn)).toHaveLength(2);
    const dg = diagnose(p);
    expect(dg.seams).toHaveLength(2);
    expect(dg.seams.every((s) => s.ok)).toBe(true);
    expect(dg.unpaired).toHaveLength(0);
    expect(p.placements?.[front.id].zone).toBe('front');
  });

  it('works with free-form edits like any piece', () => {
    const p = withDrawn(blank(), d);
    const shaped = applyShapes(p, { [front.id]: { nodes: { [`${side(front, 500)}@0`]: { dx: 20, dy: 0 } }, inserted: [], deleted: [] } });
    const e = shaped.pieces.find((x) => x.id === front.id)!.edges.find((x) => x.id === side(front, 500))!;
    expect(e.points[0].x).toBe(520);
  });

  it('a seam to a line that no longer exists is left out', () => {
    const p = withDrawn(blank(), { ...d, seams: [...d.seams, { id: 'x', a: { piece: front.id, edge: 'gone' }, b: { piece: back.id, edge: side(back, 700) }, reversed: false }] });
    expect(p.seams).toHaveLength(2);
  });

  it('drapes: front and back start in front of and behind the body at rest size', () => {
    const p = withDrawn(blank(), d);
    const body = buildBody(DEFAULT_MEASUREMENTS);
    const mesh = buildClothMesh(p);
    const pos = initialPlacement(p, mesh, body);
    const fr = mesh.pieces.find((x) => x.id === front.id)!;
    const bk = mesh.pieces.find((x) => x.id === back.id)!;
    const zOf = (r: typeof fr) => {
      let z = 0;
      for (let k = r.start; k < r.start + r.count; k++) z += pos[3 * k + 2];
      return z / r.count;
    };
    expect(zOf(fr)).toBeGreaterThan(50);
    expect(zOf(bk)).toBeLessThan(-50);
    for (let k = 0; k < pos.length; k++) expect(Number.isFinite(pos[k])).toBe(true);
    // centred on the body: the side seams sit either side of the centre line
    let minX = Infinity, maxX = -Infinity;
    for (let k = fr.start; k < fr.start + fr.count; k++) (minX = Math.min(minX, pos[3 * k])), (maxX = Math.max(maxX, pos[3 * k]));
    expect(Math.abs(minX + maxX)).toBeLessThan(20);
  });

  it('a sleeve and a tube are placed round the arm and the body', () => {
    const sleeve = { ...rectanglePiece('Sleeve', v(0, 0), v(380, 500)), zone: 'armR' as const };
    const tube = { ...rectanglePiece('Skirt', v(0, 1000), v(1100, 1700)), zone: 'around' as const, dx: -550, dy: -1000 + 450 };
    const p = withDrawn(blank(), { pieces: [sleeve, tube], seams: [] });
    const body = buildBody(DEFAULT_MEASUREMENTS);
    const mesh = buildClothMesh(p);
    const pos = initialPlacement(p, mesh, body);
    for (let k = 0; k < pos.length; k++) expect(Number.isFinite(pos[k])).toBe(true);
    const sl = mesh.pieces.find((x) => x.id === sleeve.id)!;
    let x = 0;
    for (let k = sl.start; k < sl.start + sl.count; k++) x += pos[3 * k];
    expect(x / sl.count).toBeGreaterThan(150); // out on the right arm
    const tb = mesh.pieces.find((x) => x.id === tube.id)!;
    // the tube's ends meet at the back
    const ends = [tb.start, tb.start + 1].map((k) => pos[3 * k + 2]);
    expect(Math.min(...ends)).toBeLessThan(0);
  });

  it('a seam between a drawn line and a drafted edge counts as a seam', () => {
    const base = garmentDef('parts').draft(DEFAULT_MEASUREMENTS, { ...DEFAULT_PARTS, body: 2, sleeve: 0, skirt: 0 });
    const hem = base.pieces.find((x) => x.id === 'front')!.edges.find((e) => e.kind === 'hem')!;
    const skirt = rectanglePiece('Skirt', v(0, 0), v(edgeLength(hem), 600));
    const top = pieceLines(skirt)[0].id;
    const p = withDrawn(base, { pieces: [skirt], seams: [{ id: 's1', a: { piece: 'front', edge: hem.id }, b: { piece: skirt.id, edge: top }, reversed: true }] });
    expect(p.pieces.find((x) => x.id === 'front')!.edges.find((e) => e.id === hem.id)!.kind).toBe('seam');
    expect(diagnose(p).seams.find((s) => s.seamId === 's1')!.ok).toBe(true);
  });

  it('sewing a drawn line to an already-sewn drafted edge replaces the old seam', () => {
    const base = garmentDef('parts').draft(DEFAULT_MEASUREMENTS, { ...DEFAULT_PARTS, body: 2, sleeve: 0, skirt: 0 });
    const old = base.seams.find((s) => s.a.piece === 'front' || s.b.piece === 'front')!;
    const side = old.a.piece === 'front' ? old.a : old.b;
    const panel = rectanglePiece('Panel', v(0, 0), v(80, 900));
    const p = withDrawn(base, { pieces: [panel], seams: [{ id: 's1', a: { piece: 'front', edge: side.edge }, b: { piece: panel.id, edge: pieceLines(panel)[1].id }, reversed: false }] });
    expect(p.seams.some((s) => s.id === old.id)).toBe(false);
    const uses = p.seams.filter((s) => [s.a, s.b].some((x) => x.piece === 'front' && x.edge === side.edge));
    expect(uses).toHaveLength(1);
    expect(() => buildClothMesh(p)).not.toThrow();
  });
});

import { tiledSheets } from '../src/export/cutting';
import { buildPdf } from '../src/export/pdf';
import { parseProject, serializeProject, draftProject, newProjectFromTemplate, BUNDLED_TEMPLATES } from '../src/core/project';
import { BUNDLED_ASSETS } from '../src/assets/catalog';

describe('drawn pieces in the project', () => {
  it('print in the tiled cutting pattern', () => {
    const r = rectanglePiece('Panel', v(0, 0), v(500, 700));
    const p = withDrawn(blank(), { pieces: [r], seams: [] });
    const meta = { projectName: 'Mine', clientName: 'A', garment: 'Own pieces', draftVersion: 1, date: '2026-12-05', units: 'cm' as const };
    const { sheets, used } = tiledSheets(p, meta);
    expect(used.size).toBeGreaterThan(1);
    expect(buildPdf(sheets, { title: 'x' }).length).toBeGreaterThan(1000);
  });

  it('save and open with the project', () => {
    const t = BUNDLED_TEMPLATES.find((x) => x.id === 'blank')!;
    const proj = newProjectFromTemplate(t, BUNDLED_ASSETS, 'A');
    const r = rectanglePiece('Panel', v(0, 0), v(500, 700));
    proj.drawn = { pieces: [r], seams: [] };
    proj.sketches = { pages: [{ id: 'pg1', name: 'Look 1', figure: 'woman', figureOpacity: 0.4, paper: '#fff', layers: [{ id: 'l1', name: 'Lines', visible: true, opacity: 1, blend: 'normal', png: 'data:image/png;base64,AAAA' }] }] };
    const back = parseProject(serializeProject(proj, BUNDLED_ASSETS)).project;
    expect(back.drawn?.pieces[0].id).toBe(r.id);
    expect(back.sketches?.pages[0].layers[0].png).toBe('data:image/png;base64,AAAA');
    expect(draftProject(back).pieces.some((x) => x.id === r.id)).toBe(true);
  });
});
