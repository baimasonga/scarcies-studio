import { describe, it, expect } from 'vitest';
import { BUNDLED_TEMPLATES, newProjectFromTemplate, serializeProject, parseProject, Asset } from '../src/core/project';

const fakeAssets: Asset[] = ['fabric:sunburst-wax', 'motif:medallion', 'trim:gold-braid', 'fabric:indigo-resist'].map((id) => ({
  id, name: id, kind: id.split(':')[0] as Asset['kind'], mime: 'image/svg+xml', dataUrl: 'data:image/svg+xml;base64,PHN2Zy8+', widthPx: 100, heightPx: 100, origin: 'test', license: 'test',
}));

describe('project format', () => {
  it('round-trips with version, assets and pattern snapshot, and leaves the template untouched', () => {
    const before = JSON.stringify(BUNDLED_TEMPLATES[0]);
    const p = newProjectFromTemplate(BUNDLED_TEMPLATES[0], fakeAssets, 'Ama');
    p.garment.length += 50;
    p.motifs[0].x = 40;
    const text = serializeProject(p, fakeAssets);
    expect(JSON.stringify(BUNDLED_TEMPLATES[0])).toBe(before);
    const raw = JSON.parse(text);
    expect(raw.format).toBe('scarcies-studio-project');
    expect(raw.formatVersion).toBe(5);
    expect(raw.patternSnapshot.dimensions.length).toBe(1350);
    expect(Object.keys(raw.assets).sort()).toEqual(['fabric:sunburst-wax', 'motif:medallion', 'trim:gold-braid']);
    const { project, warnings } = parseProject(text);
    expect(warnings).toEqual([]);
    expect(project.garment.length).toBe(1350);
    expect(project.motifs[0].x).toBe(40);
  });

  it('rejects damaged files with a clear message and warns on drift', () => {
    expect(() => parseProject('{"format":"scarcies-studio-project","formatVer')).toThrow(/damaged/);
    expect(() => parseProject('{"format":"x"}')).toThrow(/not a Scarcies/);
    expect(() => parseProject('{"format":"scarcies-studio-project","formatVersion":99}')).toThrow(/newer/);
    const p = newProjectFromTemplate(BUNDLED_TEMPLATES[0], fakeAssets);
    const raw = JSON.parse(serializeProject(p, fakeAssets));
    raw.patternSnapshot.dimensions.length += 10;
    expect(parseProject(JSON.stringify(raw)).warnings.join(' ')).toMatch(/length/);
  });
});
