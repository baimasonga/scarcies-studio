import { describe, it, expect } from 'vitest';
import {
  newCollection,
  addItem,
  placeItem,
  toFront,
  removeItem,
  tidyBoard,
  extractPalette,
  dedupeColours,
  colourName,
  suggestColourways,
  newLook,
  addLook,
  moveLook,
  serializeShelf,
  parseShelf,
  mergeShelves,
  BOARD_W,
  BOARD_H,
} from '../src/core/collections';

const px = (cols: [number, number, number][], each = 50) => {
  const out: number[] = [];
  for (const [r, g, b] of cols) for (let i = 0; i < each; i++) out.push(r, g, b, 255);
  return out;
};

describe('collections board', () => {
  it('adds items on top and keeps them on the board', () => {
    let c = newCollection('Harmattan line', 'Harmattan 2027', '2026-12-05');
    const a = addItem(c, { kind: 'colour', w: 100, h: 100, colour: '#1b2a6b' });
    c = a.collection;
    const b = addItem(c, { kind: 'note', w: 200, h: 120, text: 'indigo and gold' });
    c = b.collection;
    expect(c.board).toHaveLength(2);
    expect(c.board[1].z).toBeGreaterThan(c.board[0].z);
    c = placeItem(c, a.id, { x: 99999, y: -99999, w: 5 });
    const it = c.board.find((i) => i.id === a.id)!;
    expect(it.w).toBe(30);
    expect(it.x).toBeLessThanOrEqual(BOARD_W);
    expect(it.y).toBeGreaterThanOrEqual(-it.h);
    c = toFront(c, a.id);
    expect(c.board.find((i) => i.id === a.id)!.z).toBeGreaterThan(c.board.find((i) => i.id === b.id)!.z);
    c = removeItem(c, b.id);
    expect(c.board.map((i) => i.id)).toEqual([a.id]);
  });

  it('tidies a full board so every item stays on it', () => {
    let c = newCollection('x');
    for (let i = 0; i < 20; i++) c = addItem(c, { kind: 'image', w: 340, h: 340, src: 'data:' }).collection;
    c = tidyBoard(c);
    for (const a of c.board) {
      expect(a.x + a.w).toBeLessThanOrEqual(BOARD_W);
      expect(a.y + a.h).toBeLessThanOrEqual(BOARD_H);
    }
  });

  it('tidies the board into rows that do not overlap', () => {
    let c = newCollection('x');
    for (let i = 0; i < 9; i++) c = addItem(c, { kind: 'image', w: 300 + i * 20, h: 400, src: 'data:' }).collection;
    c = tidyBoard(c);
    for (const a of c.board) {
      expect(a.x + a.w).toBeLessThanOrEqual(BOARD_W);
      for (const b of c.board) {
        if (a === b) continue;
        const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
        expect(overlap).toBe(false);
      }
    }
    expect(Math.max(...c.board.map((i) => i.y + i.h))).toBeLessThan(BOARD_H * 2);
  });
});

describe('colour', () => {
  it('finds the main colours of a picture, most used first, without the white background', () => {
    const pic = px([[20, 40, 120]], 300).concat(px([[220, 170, 40]], 150), px([[255, 255, 255]], 500), px([[150, 30, 30]], 60));
    const pal = extractPalette(pic, 4);
    expect(pal.length).toBeGreaterThanOrEqual(3);
    expect(pal[0]).toBe('#142878');
    expect(pal).toContain('#dcaa28');
    expect(pal).not.toContain('#ffffff');
  });

  it('drops near repeats and names colours a tailor would say', () => {
    expect(dedupeColours(['#102070', '#112171', '#e0b030'])).toEqual(['#102070', '#e0b030']);
    expect(colourName('#1b1f6b')).toMatch(/indigo|blue/);
    expect(colourName('#d4a12a')).toMatch(/gold|orange/);
    expect(colourName('#ffffff')).toBe('white');
    expect(colourName('#5a3010')).toMatch(/brown/);
  });

  it('turns a palette into colourways', () => {
    const cw = suggestColourways(['#1b2a6b', '#d4a12a', '#f3ead8'], 3);
    expect(cw).toHaveLength(3);
    expect(cw[1].colours[0]).toBe('#d4a12a');
    expect(new Set(cw.map((w) => w.colours.join())).size).toBe(3);
  });
});

describe('looks and the file', () => {
  it('pins a look on the board and keeps the running order', () => {
    let c = newCollection('Line');
    const l1 = newLook('Look one', 'kaftan', { image: 'data:image/png;base64,AA' });
    const l2 = newLook('Look two', 'buba');
    c = addLook(addLook(c, l1), l2);
    expect(c.board.filter((i) => i.kind === 'look')).toHaveLength(1);
    c = moveLook(c, l2.id, -1);
    expect(c.looks.map((l) => l.name)).toEqual(['Look two', 'Look one']);
  });

  it('saves and reads back, and refuses other files', () => {
    let c = newCollection('Line');
    c = { ...c, palette: ['#1b2a6b', 'nope', '#d4a12a'] };
    c = addLook(c, { ...newLook('A', 'kaftan'), colourways: suggestColourways(['#1b2a6b', '#d4a12a']) });
    const back = parseShelf(serializeShelf({ collections: [c] }));
    expect(back.collections[0].palette).toEqual(['#1b2a6b', '#d4a12a']);
    expect(back.collections[0].looks[0].colourways).toHaveLength(2);
    expect(() => parseShelf('{"format":"other"}')).toThrow();
  });

  it('merges a file in: newer wins, new ones are added', () => {
    const a = { ...newCollection('A'), updatedAt: '2026-12-01' };
    const b = newCollection('B');
    const a2 = { ...a, name: 'A newer', updatedAt: '2026-12-04' };
    const r = mergeShelves({ collections: [a] }, { collections: [a2, b] });
    expect(r.added).toBe(1);
    expect(r.updated).toBe(1);
    expect(r.shelf.collections.map((c) => c.name)).toEqual(['A newer', 'B']);
    // an older copy saved earlier the same day does not replace later work
    const morning = { ...a, name: 'Morning', updatedAt: '2026-12-05T09:00:00.000Z' };
    const evening = { ...a, name: 'Evening', updatedAt: '2026-12-05T18:00:00.000Z' };
    expect(mergeShelves({ collections: [evening] }, { collections: [morning] }).shelf.collections[0].name).toBe('Evening');
    expect(addLook(newCollection('x'), newLook('L', 'Kaftan')).updatedAt).toMatch(/T\d\d:\d\d/);
  });
});
