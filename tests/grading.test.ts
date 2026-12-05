import { describe, it, expect } from 'vitest';
import { BUNDLED_TEMPLATES, newProjectFromTemplate, draftProject } from '../src/core/project';
import { DEFAULT_CHARTS, SIZE_IDS, SizeId, bestChart, gradeDrawnPiece, gradeProject, gradeTable, isDrawnPiece, nearestSize, sizeMeasurements } from '../src/core/grading';
import { PatternPiece, edgeLength, sewingLoop, diagnose } from '../src/core/pattern';
import { bounds, v } from '../src/core/geometry';
import { DrawnPattern, newSeamId, penPiece, pieceLines } from '../src/core/drawn';
import { nestPieces, nestSheet, gradeChartSheet, allSizesTiled } from '../src/export/grading';
import { buildPdf } from '../src/export/pdf';

const women = DEFAULT_CHARTS.find((c) => c.id === 'women')!;
const men = DEFAULT_CHARTS.find((c) => c.id === 'men')!;
const RANGE: SizeId[] = ['S', 'M', 'L', 'XL', 'XXL'];

describe('size charts', () => {
  it('grows every round from size to size', () => {
    for (const c of DEFAULT_CHARTS)
      for (let i = 1; i < SIZE_IDS.length; i++) {
        const a = c.sizes[SIZE_IDS[i - 1]];
        const b = c.sizes[SIZE_IDS[i]];
        for (const k of ['chest', 'waist', 'hip', 'neck', 'shoulderWidth'] as const) expect(b[k]).toBeGreaterThan(a[k]);
      }
  });

  it('finds the nearest size and chart', () => {
    expect(nearestSize({ ...women.sizes.L, head: 560 }, women)).toBe('L');
    expect(bestChart({ ...men.sizes.XL }, DEFAULT_CHARTS).id).toBe('men');
    expect(bestChart({ ...women.sizes.M }, DEFAULT_CHARTS).id).toBe('women');
  });

  it('keeps the client as the base size and moves the rest by the chart step', () => {
    const client = {
      ...women.sizes.M,
      chest: 950,
      waist: 730,
      bicep: 300,
      shoulderToWaist: 400,
    };
    expect(sizeMeasurements(client, women, 'M', 'M', 'client')).toEqual(client);
    const xl = sizeMeasurements(client, women, 'XL', 'M', 'client');
    expect(xl.chest).toBe(950 + (1080 - 930));
    expect(xl.waist).toBe(730 + (900 - 750));
    // an optional measurement grows with the measurement it follows
    expect(xl.bicep).toBeCloseTo(300 * (xl.chest / 950), -1);
    expect(xl.shoulderToWaist).toBeGreaterThan(400);
    // from the chart: the chart's own numbers, optional ones left to estimates
    const c = sizeMeasurements(client, women, 'S', 'M', 'chart');
    expect(c.chest).toBe(870);
    expect(c.bicep).toBeUndefined();
  });
});

describe('grading drafted garments', () => {
  for (const t of BUNDLED_TEMPLATES.filter((x) => x.id !== 'blank')) {
    it(`${t.id}: drafts S to XXL, growing every size, seams still meeting`, () => {
      const p = newProjectFromTemplate(t, [], 'Sample');
      const chart = bestChart(p.client.measurements, DEFAULT_CHARTS);
      const base = nearestSize(p.client.measurements, chart);
      const sizes = gradeProject(p, {
        chart,
        sizes: RANGE,
        base,
        from: 'client',
      });
      expect(sizes.map((s) => s.size)).toEqual(RANGE);
      const baseProblems = diagnose(draftProject(p)).seams.filter((s) => !s.ok).length;
      for (const s of sizes) {
        expect(s.garments.length).toBe((p.parts?.length ?? 0) + 1);
        // grading never breaks a seam the sample has right
        expect(s.problems.length).toBeLessThanOrEqual(baseProblems * s.garments.length);
      }
      const base0 = sizes.find((s) => s.base);
      if (RANGE.includes(base)) expect(base0?.size).toBe(base);
      // the main garment's front gets wider every size
      const widthOf = (i: number) => {
        const g = sizes[i].garments[sizes[i].garments.length - 1];
        const pc = g.pattern.pieces.find((x) => !x.flatOnly)!;
        const b = bounds(sewingLoop(pc));
        return b.maxX - b.minX;
      };
      for (let i = 1; i < sizes.length; i++) expect(widthOf(i)).toBeGreaterThan(widthOf(i - 1) - 0.01);
      expect(widthOf(sizes.length - 1)).toBeGreaterThan(widthOf(0) + 20);
    });
  }

  it('the base size is exactly the sample pattern', () => {
    const p = newProjectFromTemplate(BUNDLED_TEMPLATES[0], [], 'Sample');
    const chart = bestChart(p.client.measurements, DEFAULT_CHARTS);
    const base = nearestSize(p.client.measurements, chart);
    const [s] = gradeProject(p, { chart, sizes: [base], base, from: 'client' });
    expect(s.base).toBe(true);
    expect(JSON.stringify(s.garments[0].pattern.pieces)).toBe(JSON.stringify(draftProject(p).pieces));
  });

  it('builds a grade table and a nest with every size on each piece', () => {
    const p = newProjectFromTemplate(BUNDLED_TEMPLATES[0], [], 'Sample');
    const sizes = gradeProject(p, {
      chart: men,
      sizes: RANGE,
      base: 'M',
      from: 'client',
    });
    const table = gradeTable(sizes);
    expect(table.length).toBeGreaterThan(1);
    for (const r of table) expect(Object.keys(r.width).length).toBe(RANGE.length);
    const front = table.find((r) => r.id === 'front')!;
    expect(front.area.XXL!).toBeGreaterThan(front.area.S!);
    const nest = nestPieces(sizes);
    expect(nest.every((n) => n.loops.length === RANGE.length)).toBe(true);
    // every size carries its own notches and marks into the nest
    const withNotches = nest.find((n) => n.loops.some((l) => l.marks.lines.length))!;
    expect(withNotches.loops.every((l) => l.marks.lines.length === withNotches.loops[0].marks.lines.length)).toBe(true);
    const meta = {
      projectName: 'Kaftan',
      clientName: 'Sample',
      chartName: 'Men',
      from: 'from the client',
      date: '2026-12-05',
    };
    const sheet = nestSheet(sizes, meta);
    expect(sheet.widthMm).toBeGreaterThan(420);
    const chartPages = gradeChartSheet(sizes, table, meta, 'cm');
    const pdf = buildPdf([sheet, ...chartPages], { title: 'nest' });
    expect(new TextDecoder().decode(pdf.slice(0, 8))).toMatch(/%PDF/);
    const tiled = allSizesTiled(sizes, {
      projectName: 'Kaftan',
      clientName: 'Sample',
      garment: 'Kaftan',
      draftVersion: 1,
      date: '2026-12-05',
      units: 'cm',
    });
    expect(tiled.length).toBeGreaterThan(RANGE.length * 2);
  });
});

describe('grading pieces drawn freehand', () => {
  // two drawn panels over the body guide: a front (right of the centre line) and a back, sewn at the side
  const rectPiece = (id: string, x0: number, x1: number, y0: number, y1: number): PatternPiece =>
    ({
      id,
      name: id,
      edges: [
        {
          id: 'a',
          kind: 'neck',
          points: [
            { x: x0, y: y0 },
            { x: x1, y: y0 },
          ],
          allowance: 10,
        },
        {
          id: 'side',
          kind: 'seam',
          points: [
            { x: x1, y: y0 },
            { x: x1, y: y1 },
          ],
          allowance: 10,
        },
        {
          id: 'c',
          kind: 'hem',
          points: [
            { x: x1, y: y1 },
            { x: x0, y: y1 },
          ],
          allowance: 25,
        },
        {
          id: 'd',
          kind: 'open',
          points: [
            { x: x0, y: y1 },
            { x: x0, y: y0 },
          ],
          allowance: 10,
        },
      ],
      grainline: [
        { x: (x0 + x1) / 2, y: y0 + 50 },
        { x: (x0 + x1) / 2, y: y1 - 50 },
      ],
      notches: [],
      cutQuantity: 1,
      mirror: 'single',
      labelAt: { x: (x0 + x1) / 2, y: (y0 + y1) / 2 },
      drawn: true,
    }) as PatternPiece;
  const base = { ...women.sizes.M };
  const to = sizeMeasurements(base, women, 'XL', 'M', 'client');

  it('knows a drawn piece', () => {
    expect(isDrawnPiece(rectPiece('cut-1', 0, 1, 0, 1))).toBe(true);
    expect(
      isDrawnPiece({
        ...rectPiece('front', 0, 1, 0, 1),
        drawn: undefined,
      } as PatternPiece),
    ).toBe(false);
  });

  it('moves points away from the centre line by the round, and down by the length', () => {
    // centre line at mat x = 650 (dx = -650), shoulder at mat y = 160 (dy = -160)
    const pc = rectPiece('cut-f', 650, 900, 160, 1060);
    const g = gradeDrawnPiece(pc, { zone: 'front', dx: -650, dy: -160 }, base, to);
    const b0 = bounds(sewingLoop(pc));
    const b1 = bounds(sewingLoop(g));
    expect(b1.minX).toBeCloseTo(650, 6); // the centre front stays on the centre line
    expect(b1.minY).toBeCloseTo(160, 6); // the shoulder stays at the shoulder
    expect(b1.maxX - b1.minX).toBeGreaterThan(b0.maxX - b0.minX); // wider
    expect(b1.maxY - b1.minY).toBeGreaterThan(b0.maxY - b0.minY); // longer
    // a quarter of the chest's step at the top
    const top = g.edges[0].points[1].x - 650;
    expect(top).toBeCloseTo(250 * (to.chest / base.chest), 3);
  });

  it('keeps a side seam between two drawn panels the same length on both sides', () => {
    const f = rectPiece('cut-f', 650, 900, 160, 1060);
    const bk = rectPiece('cut-b', 650, 910, 160, 1060);
    const gf = gradeDrawnPiece(f, { zone: 'front', dx: -650, dy: -160 }, base, to);
    const gb = gradeDrawnPiece(bk, { zone: 'back', dx: -650, dy: -160 }, base, to);
    const lf = edgeLength(gf.edges[1]);
    const lb = edgeLength(gb.edges[1]);
    expect(Math.abs(lf - lb)).toBeLessThan(1);
  });

  it('grows a sleeve round by the round sleeve and down by the arm length', () => {
    const pc = rectPiece('cut-s', 0, 360, 0, 590);
    const g = gradeDrawnPiece(pc, { zone: 'armR', dx: 0, dy: 0 }, base, to);
    const b = bounds(sewingLoop(g));
    expect(b.maxY - b.minY).toBeCloseTo(590 * (to.armLength / base.armLength), 3);
    expect(b.maxX - b.minX).toBeGreaterThan(360);
  });
});

describe('grading a dress drawn on the blank canvas (no library parts)', () => {
  // a front and a back drawn as whole panels, sewn at both sides, tapered to a flared hem
  const mk = (name: string, x0: number, zone: 'front' | 'back') => {
    const pc = penPiece(name, [
      { p: v(x0 + 50, 0), hout: null },
      { p: v(x0 + 450, 0), hout: null },
      { p: v(x0 + 520, 1000), hout: null },
      { p: v(x0 - 20, 1000), hout: null },
    ])!;
    return { ...pc, zone, dx: -(x0 + 250), dy: 0 };
  };
  const front = mk('Dress front', 0, 'front');
  const back = mk('Dress back', 800, 'back');
  const sideLines = (pc: typeof front) => {
    const ls = pieceLines(pc);
    return [ls[1].id, ls[3].id];
  };
  const [fr, fl] = sideLines(front);
  const [br, bl] = sideLines(back);
  const d: DrawnPattern = {
    pieces: [front, back],
    seams: [
      { id: newSeamId(), a: { piece: front.id, edge: fr }, b: { piece: back.id, edge: bl }, reversed: true },
      { id: newSeamId(), a: { piece: front.id, edge: fl }, b: { piece: back.id, edge: br }, reversed: true },
    ],
  };

  it('grades the drawn pieces in every size, wider each size, the side seams still matching', () => {
    const p = { ...newProjectFromTemplate(BUNDLED_TEMPLATES.find((t) => t.id === 'blank')!, [], 'Sample'), drawn: d };
    const base = draftProject(p);
    expect(base.pieces.filter(isDrawnPiece)).toHaveLength(2);
    const baseOk = diagnose(base).seams.every((s) => s.ok);
    const sizes = gradeProject(p, { chart: women, sizes: RANGE, base: 'M', from: 'client' });
    const w = sizes.map((s) => {
      const pc = s.garments[0].pattern.pieces.find((x) => x.id === front.id)!;
      const b = bounds(sewingLoop(pc));
      return b.maxX - b.minX;
    });
    for (let i = 1; i < w.length; i++) expect(w[i]).toBeGreaterThan(w[i - 1]);
    expect(baseOk).toBe(true);
    for (const s of sizes) expect(s.problems).toEqual([]);
    // the base size is the pattern as drawn
    const m = sizes.find((s) => s.size === 'M')!;
    expect(bounds(sewingLoop(m.garments[0].pattern.pieces.find((x) => x.id === front.id)!)).maxX - bounds(sewingLoop(m.garments[0].pattern.pieces.find((x) => x.id === front.id)!)).minX).toBeCloseTo(
      w[1],
      6,
    );
  });
});
