import { describe, it, expect } from 'vitest';
import { draftKaftan, DEFAULT_KAFTAN } from '../src/core/kaftan';
import { DEFAULT_MEASUREMENTS } from '../src/core/measurements';
import { tiledSheets, plotterSheet, contentToTile, registrationMarks, sheetToSvg, layoutPieces } from '../src/export/cutting';
import { buildPdf, MM_TO_PT } from '../src/export/pdf';
import { cuttingLoop } from '../src/core/pattern';
import { bounds } from '../src/core/geometry';

const meta = { projectName: 'Test kaftan', clientName: 'Client A', garment: 'Kaftan', draftVersion: 1, date: '2026-12-01', units: 'cm' as const };
const pattern = draftKaftan(DEFAULT_MEASUREMENTS, DEFAULT_KAFTAN);
const latin1 = (b: Uint8Array) => Array.from(b, (c) => String.fromCharCode(c)).join('');

describe('tiled A4 cutting pattern', () => {
  const { sheets, grid, layout, used } = tiledSheets(pattern, meta);
  const pdf = latin1(buildPdf(sheets, { title: 'x' }));

  it('has a cover plus cols x rows A4 pages with exact A4 MediaBox', () => {
    expect(sheets.length).toBe(1 + used.size);
    expect(used.size).toBeLessThanOrEqual(grid.cols * grid.rows);
    const boxes = [...pdf.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)];
    expect(boxes.length).toBe(sheets.length);
    for (const b of boxes) {
      expect(Number(b[1]) / MM_TO_PT).toBeCloseTo(210, 3);
      expect(Number(b[2]) / MM_TO_PT).toBeCloseTo(297, 3);
    }
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf.trimEnd().endsWith('%%EOF')).toBe(true);
  });

  it('draws a 100 mm calibration square at 1:1 on the cover', () => {
    // mm -> pt transform at the head of each page, then the square in mm
    expect(pdf).toContain('2.8346 0 0 -2.8346 0 841.8898 cm');
    expect(pdf).toContain('10 60 m\n110 60 l\n110 160 l\n10 160 l\nh');
  });

  it('tiles step by printable size minus overlap, so neighbours align exactly', () => {
    expect(grid.stepX).toBe(190 - 15);
    expect(grid.stepY).toBe(277 - 15);
    const p = { x: grid.stepX + 7.5, y: 100 };
    const onLeft = contentToTile(grid, 0, 0, p);
    const onRight = contentToTile(grid, 1, 0, p);
    expect(onLeft.x - onRight.x).toBeCloseTo(grid.stepX, 9);
    expect(onLeft.y).toBeCloseTo(onRight.y, 9);
    // the shared point lies inside both printable areas
    for (const q of [onLeft, onRight]) {
      expect(q.x).toBeGreaterThanOrEqual(10);
      expect(q.x).toBeLessThanOrEqual(200);
    }
    for (const m of registrationMarks(grid)) {
      const col = Math.floor(m.x / grid.stepX);
      const row = Math.floor(m.y / grid.stepY);
      const a = contentToTile(grid, col, row, m);
      expect(a.x).toBeGreaterThanOrEqual(10);
      expect(a.x).toBeLessThanOrEqual(200);
      expect(a.y).toBeLessThanOrEqual(287);
    }
  });

  it('covers every piece with tiles', () => {
    for (const lp of layout.pieces) {
      const b = bounds(cuttingLoop(lp.piece).map((p) => ({ x: p.x + lp.offset.x, y: p.y + lp.offset.y })));
      expect(b.maxX).toBeLessThanOrEqual(grid.cols * grid.stepX + grid.spec.overlap);
      expect(b.maxY).toBeLessThanOrEqual(grid.rows * grid.stepY + grid.spec.overlap);
    }
  });

  it('places tile content with a translate that matches the tile grid', () => {
    expect(used.has('A2')).toBe(true);
    const t = sheets.find((s) => s.ops.some((o) => o.t === 'text' && o.text.startsWith('Page A2 ')))!;
    expect(t.clippedOffset!.x).toBeCloseTo(10 - grid.stepX, 9);
    expect(pdf).toContain(`1 0 0 1 ${10 - grid.stepX} 10 cm`);
  });
});

describe('plotter sheet and SVG', () => {
  it('plotter page is the layout size plus header, in mm', () => {
    const s = plotterSheet(pattern, meta);
    const layout = layoutPieces(pattern);
    expect(s.heightMm).toBeCloseTo(layout.heightMm + 125, 6);
    const pdf = latin1(buildPdf([s], { title: 'p' }));
    const box = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(pdf)!;
    expect(Number(box[1]) / MM_TO_PT).toBeCloseTo(s.widthMm, 2);
  });

  it('SVG declares mm units with a 1:1 viewBox', () => {
    const s = plotterSheet(pattern, meta);
    const svg = sheetToSvg(s, 'x');
    expect(svg).toContain(`width="${s.widthMm.toFixed(3)}mm"`);
    expect(svg).toContain(`viewBox="0 0 ${s.widthMm.toFixed(3)} ${s.heightMm.toFixed(3)}"`);
  });
});
