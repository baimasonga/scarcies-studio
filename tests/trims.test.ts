import { describe, it, expect } from 'vitest';
import {
  TRIMS, EMBROIDERY, PALETTES, renderTrim, renderEmbroidery, trimAsset, embroideryAsset, libraryColourway, findPalette, searchLibrary, libraryItems, EMPTY_USER_LIBRARY, serializeUserLibrary, mergeUserLibrary, TrimDesign, UserLibrary,
} from '../src/library';
import { BUNDLED_TEMPLATES, newProjectFromTemplate, draftProject, serializeProject, parseProject } from '../src/core/project';
import { polylineLength } from '../src/core/geometry';
import { trimNeeds, embroideryNotes } from '../src/export/notions';
import { techSheet } from '../src/export/techsheet';

/** Minimal well-formedness check: balanced tags, no duplicate attributes, no bad numbers. */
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

const kaftan = () => newProjectFromTemplate(BUNDLED_TEMPLATES.find((t) => t.id === 'kaftan-classic')!, [], 'Test');
const sheetText = (p: ReturnType<typeof kaftan>) =>
  techSheet({ project: p, pattern: draftProject(p), date: '2026-12-02' })
    .ops.filter((o) => o.t === 'text')
    .map((o) => (o as { text: string }).text)
    .join(' ');

describe('trim and embroidery libraries', () => {
  it('every trim and embroidery design draws well-formed SVG in every palette', () => {
    expect(TRIMS.length).toBeGreaterThanOrEqual(15);
    expect(EMBROIDERY.length).toBeGreaterThanOrEqual(12);
    for (const pal of PALETTES) {
      for (const t of TRIMS) expect(wellFormed(renderTrim(t, pal.colors).svg), `${t.id} in ${pal.id}`).toBeNull();
      for (const e of EMBROIDERY) expect(wellFormed(renderEmbroidery(e, pal.colors).svg), `${e.id} in ${pal.id}`).toBeNull();
    }
    for (const x of [...TRIMS, ...EMBROIDERY]) expect(findPalette(x.defaultPalette), x.id).toBeTruthy();
    expect(new Set(TRIMS.map((t) => t.id)).size).toBe(TRIMS.length);
    expect(new Set(EMBROIDERY.map((e) => e.id)).size).toBe(EMBROIDERY.length);
  });

  it('becomes project assets that can be recoloured, and search finds them', () => {
    const lace = TRIMS.find((t) => t.id === 'scallop-lace')!;
    const a = trimAsset(lace);
    expect(a.kind).toBe('trim');
    const gold = findPalette('kente-gold')!;
    const b = libraryColourway(a, gold)!;
    expect(b.id).not.toBe(a.id);
    expect(b.recipe?.paletteId).toBe('kente-gold');
    const knives = embroideryAsset(EMBROIDERY.find((e) => e.id === 'eight-knives')!);
    expect(knives.kind).toBe('motif');
    expect(libraryColourway(knives, gold)?.recipe?.library).toBe('embroidery');
    const all = libraryItems();
    expect(searchLibrary(all.trim, 'lace').map((x) => x.item.id)).toContain('scallop-lace');
    expect(searchLibrary(all.embroidery, 'agbada pocket').map((x) => x.item.id)).toContain('pocket-panel');
    expect(searchLibrary(all.embroidery, 'satin').length).toBeGreaterThan(5);
  });

  it('works out the trim to buy: every piece cut counted, 5% and 10 cm added, rounded up to 10 cm', () => {
    const p = kaftan();
    const pat = draftProject(p);
    const braid = trimAsset(TRIMS[0]);
    p.assets[braid.id] = braid;
    p.trims = [
      { id: 'a', assetId: braid.id, pieceId: 'front', edgeId: 'neckline', widthMm: 25 },
      { id: 'b', assetId: braid.id, pieceId: 'back', edgeId: 'neckline', widthMm: 25 },
      { id: 'c', assetId: braid.id, pieceId: 'sleeve', edgeId: 'cuff', widthMm: 25 },
    ];
    const edge = (pc: string, e: string) => polylineLength(pat.pieces.find((x) => x.id === pc)!.edges.find((x) => x.id === e)!.points);
    const needs = trimNeeds(p, pat);
    expect(needs).toHaveLength(1);
    const expected = edge('front', 'neckline') + edge('back', 'neckline') + edge('sleeve#R', 'cuff') + edge('sleeve#L', 'cuff');
    expect(needs[0].lengthMm).toBeCloseTo(expected, 6);
    expect(needs[0].spots).toEqual(['front neckline', 'back neckline', 'sleeve end x2']);
    expect(needs[0].buyMm % 100).toBe(0);
    expect(needs[0].buyMm).toBeGreaterThanOrEqual(expected * 1.05 + 100);
    expect(needs[0].buyMm).toBeLessThan(expected * 1.05 + 200);
    const text = sheetText(p);
    expect(text).toContain(`buy ${(needs[0].buyMm / 1000).toFixed(1)} m`);
    expect(text).not.toContain('NaN');
  });

  it('lists embroidery on the tech sheet with its size, place, stitches and threads, and keeps it on save', () => {
    const p = kaftan();
    const e = EMBROIDERY.find((x) => x.id === 'kaftan-drop')!;
    const a = embroideryAsset(e);
    p.assets[a.id] = a;
    p.motifs = [{ id: 'm', assetId: a.id, pieceId: 'front', x: 0, y: 200, widthMm: 150, rotationDeg: 0 }];
    const notes = embroideryNotes(p);
    expect(notes).toHaveLength(1);
    expect(notes[0].heightMm).toBe(200); // the tile is 300 x 400
    expect(notes[0].stitch).toBe(e.stitch);
    expect(notes[0].threads).toEqual(findPalette(e.defaultPalette)!.colors.slice(1));
    const text = sheetText(p);
    expect(text).toContain('Embroidery: Kaftan neck drop');
    expect(text).toContain('couched cord');
    const back = parseProject(serializeProject(p)).project;
    expect(embroideryNotes(back)).toEqual(notes);
  });
});

describe('your own trim photos', () => {
  const photo: TrimDesign = { id: 'user-x1', name: 'Market lace', family: 'My trims', region: 'Pan-African', seed: 0, defaultPalette: 'monochrome', widthMm: 30, tags: ['mine'], note: 'Your photo of a trim.', dataUrl: 'data:image/jpeg;base64,AAAA', widthPx: 400, heightPx: 60, user: true };
  const lib: UserLibrary = { ...EMPTY_USER_LIBRARY, trims: [photo] };

  it('shows in the Trims tab after the library trims and becomes a trim asset of the photo itself', () => {
    const items = libraryItems(lib).trim;
    expect(items[items.length - 1].item.id).toBe('user-x1');
    const a = trimAsset(photo);
    expect(a).toMatchObject({ id: 'lib:trim:user-x1', kind: 'trim', mime: 'image/jpeg', dataUrl: photo.dataUrl, recipe: { library: 'trim', designId: 'user-x1', widthMm: 30 } });
    // a photo is not redrawn in another palette (the gradient-map recolour handles it)
    expect(libraryColourway(a, PALETTES[0], lib)).toBeNull();
  });

  it('goes out with the exported library and comes back in once', () => {
    const text = serializeUserLibrary(lib);
    const { library, added } = mergeUserLibrary(EMPTY_USER_LIBRARY, text);
    expect(added).toBe(1);
    expect(library.trims[0].name).toBe('Market lace');
    expect(mergeUserLibrary(library, text).added).toBe(0);
  });
});
