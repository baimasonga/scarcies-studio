import { describe, it, expect } from 'vitest';
import {
  MATERIALS, PALETTES, PRINTS, MOTIFS, renderPrint, renderMotif, searchLibrary, libraryItems, printAsset, motifAsset,
  libraryColourway, findPalette, mergeUserLibrary, serializeUserLibrary, EMPTY_USER_LIBRARY, newUserPalette, luminance,
} from '../src/library';
import { gradientMap, extractPalette } from '../src/library/recolour';
import { FABRIC_PRESETS } from '../src/sim/solver';
import { BUNDLED_TEMPLATES, newProjectFromTemplate, collectAssets, Asset, serializeProject, parseProject } from '../src/core/project';

/** Minimal well-formedness check: balanced tags, no duplicate attributes. */
function wellFormed(svg: string): string | null {
  const stack: string[] = [];
  const re = /<(\/?)([a-zA-Z][\w:-]*)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>/g;
  let m: RegExpExecArray | null;
  let consumed = 0;
  while ((m = re.exec(svg))) {
    if (svg.slice(consumed, m.index).includes('<')) return `unparsed markup near ${m.index}`;
    consumed = re.lastIndex;
    const [, close, name, attrs, self] = m;
    const names = [...attrs.matchAll(/([\w:-]+)="/g)].map((a) => a[1]);
    if (new Set(names).size !== names.length) return `duplicate attribute in <${name}${attrs}>`;
    if (/NaN|undefined|Infinity/.test(attrs)) return `bad value in <${name}${attrs}>`;
    if (close) {
      if (stack.pop() !== name) return `unbalanced </${name}>`;
    } else if (!self) stack.push(name);
  }
  return stack.length ? `unclosed <${stack.join(', ')}>` : null;
}

describe('design library content', () => {
  it('has the African fabrics asked for, each with a valid print and drape preset', () => {
    const names = MATERIALS.map((m) => m.id);
    for (const id of ['ankara', 'kente', 'adire', 'bogolan', 'aso-oke', 'guipure', 'voile-lace', 'brocade', 'bazin', 'kitenge', 'shweshwe', 'gara', 'country-cloth']) expect(names).toContain(id);
    for (const m of MATERIALS) {
      expect(PRINTS.some((p) => p.id === m.printId), m.id).toBe(true);
      expect(FABRIC_PRESETS.some((f) => f.id === m.drapeId), m.id).toBe(true);
      expect(m.weightGsm[0]).toBeLessThanOrEqual(m.weightGsm[1]);
    }
  });

  it('ids are unique and default palettes exist', () => {
    for (const list of [MATERIALS, PALETTES, PRINTS, MOTIFS] as { id: string }[][]) expect(new Set(list.map((x) => x.id)).size).toBe(list.length);
    for (const d of [...PRINTS, ...MOTIFS]) expect(findPalette(d.defaultPalette), d.id).toBeDefined();
    for (const p of PALETTES) for (const c of p.colors) expect(c).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it('every print and motif draws well-formed SVG in every palette, including a two-colour one', () => {
    const palettes = [...PALETTES.map((p) => p.colors), ['#ffffff', '#000000'], ['#123456']];
    for (const colors of palettes) {
      for (const p of PRINTS) {
        const t = renderPrint(p, colors);
        expect(t.width).toBeGreaterThan(0);
        expect(wellFormed(t.svg), `${p.id} in ${colors}`).toBeNull();
      }
      for (const m of MOTIFS) expect(wellFormed(renderMotif(m, colors).svg), `${m.id} in ${colors}`).toBeNull();
    }
  });

  it('designs are deterministic (same design and palette, same image)', () => {
    for (const p of PRINTS) expect(renderPrint(p, PALETTES[0].colors).svg).toBe(renderPrint(p, PALETTES[0].colors).svg);
  });
});

describe('library search', () => {
  const items = libraryItems();
  it('finds by name, tag, region and other names, ignoring accents and case', () => {
    expect(searchLibrary(items.print, 'kente')[0].item.id).toBe('strip-weave');
    const sl = searchLibrary(items.material, 'sierra leone').map((x) => x.item.id);
    expect(sl).toEqual(expect.arrayContaining(['gara', 'country-cloth']));
    expect(searchLibrary(items.material, 'chitenge').map((x) => x.item.id)).toContain('kitenge');
    expect(searchLibrary(items.palette, 'COTE').length).toBeGreaterThan(0); // "Côte d'Ivoire"
    expect(searchLibrary(items.material, 'gele').map((x) => x.item.id)).toContain('aso-oke');
  });
  it('needs every word to match; an empty query returns everything', () => {
    expect(searchLibrary(items.print, 'adire indigo').every((x) => /adire/.test(JSON.stringify(x.item)))).toBe(true);
    expect(searchLibrary(items.print, 'zzzz')).toEqual([]);
    expect(searchLibrary(items.motif, '  ').length).toBe(MOTIFS.length);
  });
});

describe('colourways', () => {
  it('a library print redrawn in another palette is a new asset that remembers its design', () => {
    const p = PRINTS.find((x) => x.id === 'wax-rings')!;
    const a = printAsset(p, undefined, 'ankara');
    const pal = findPalette('adire-indigo')!;
    const b = libraryColourway(a, pal)!;
    expect(b.id).not.toBe(a.id);
    expect(b.recipe).toMatchObject({ library: 'print', designId: 'wax-rings', paletteId: 'adire-indigo', materialId: 'ankara' });
    expect(decodeURIComponent(b.dataUrl)).toContain(pal.colors[0]);
    // an edited user palette with the same id gives a different asset
    const mine = { ...newUserPalette('x', ['#111111', '#eeeeee']), id: 'p1' };
    const mine2 = { ...mine, colors: ['#111111', '#ff0000'] };
    expect(libraryColourway(a, mine)!.id).not.toBe(libraryColourway(a, mine2)!.id);
  });

  it('motifs recolour too; photos are left to the gradient map', () => {
    const m = motifAsset(MOTIFS[0]);
    expect(libraryColourway(m, findPalette('zellige')!)!.recipe?.paletteId).toBe('zellige');
    const photo: Asset = { id: 'fabric:photo', name: 'p', kind: 'fabric', mime: 'image/png', dataUrl: 'data:image/png;base64,', widthPx: 1, heightPx: 1, origin: '', license: '' };
    expect(libraryColourway(photo, findPalette('zellige')!)).toBeNull();
  });

  it('gradient map: dark pixels take the darkest colour, light the lightest; alpha kept', () => {
    const px = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 128, 128, 128, 128, 255]);
    gradientMap(px, ['#f4c542', '#1d3b6b', '#e0662a']);
    expect([...px.slice(0, 4)]).toEqual([0x1d, 0x3b, 0x6b, 255]);
    expect([...px.slice(4, 8)]).toEqual([0xf4, 0xc5, 0x42, 128]);
    const mid = luminance('#e0662a');
    expect(mid).toBeGreaterThan(luminance('#1d3b6b'));
  });

  it('palette from a photo: main colours, most common first', () => {
    const n = 100;
    const px = new Uint8ClampedArray(n * 4);
    for (let i = 0; i < n; i++) px.set(i < 70 ? [200, 40, 30, 255] : [20, 30, 90, 255], i * 4);
    const pal = extractPalette(px, 3);
    expect(pal[0]).toBe('#c8281e');
    expect(pal).toContain('#141e5a');
  });

  it('a saved project keeps the original of a photo colourway so it can be reset after reopening', () => {
    const lib: Asset[] = ['fabric:sunburst-wax', 'motif:medallion', 'trim:gold-braid'].map((id) => ({ id, name: id, kind: id.split(':')[0] as Asset['kind'], mime: 'image/svg+xml', dataUrl: 'data:image/svg+xml;base64,PHN2Zy8+', widthPx: 10, heightPx: 10, origin: '', license: '' }));
    const p = newProjectFromTemplate(BUNDLED_TEMPLATES[0], lib);
    const cw: Asset = { ...lib[0], id: 'cw:fabric:sunburst-wax@zellige~x', recipe: { library: 'recolour', sourceAssetId: 'fabric:sunburst-wax', paletteId: 'zellige' } };
    p.assets[cw.id] = cw;
    p.fabric.assetId = cw.id;
    p.fabric.materialId = 'ankara';
    expect(Object.keys(collectAssets(p, lib)).sort()).toEqual(['cw:fabric:sunburst-wax@zellige~x', 'fabric:sunburst-wax', 'motif:medallion', 'trim:gold-braid']);
    const back = parseProject(serializeProject(p, lib));
    expect(back.warnings).toEqual([]);
    expect(back.project.fabric.materialId).toBe('ankara');
    expect(back.project.assets[cw.id].recipe?.sourceAssetId).toBe('fabric:sunburst-wax');
  });
});

describe('user library file', () => {
  it('round-trips and merges without duplicates', () => {
    const pal = newUserPalette('Mine', ['#112233', '#ffeedd']);
    const lib = { ...EMPTY_USER_LIBRARY, palettes: [pal] };
    const text = serializeUserLibrary(lib);
    expect(mergeUserLibrary(EMPTY_USER_LIBRARY, text).added).toBe(1);
    expect(mergeUserLibrary(lib, text).added).toBe(0);
    expect(() => mergeUserLibrary(lib, '{"format":"other"}')).toThrow(/not a Scarcies Studio library/);
    expect(() => mergeUserLibrary(lib, 'nope')).toThrow(/not valid JSON/);
  });
});
