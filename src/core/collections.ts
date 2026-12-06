// Collections: a designer's seasonal line. Each collection has a mood board
// (photos, cloth swatches, colour chips, notes and the designs themselves,
// pinned anywhere on a board), a palette, and its looks: the designs in the
// line, each with its colourways, cloth, sizes and price, which the lookbook
// prints. Kept on this computer, and saved to a file to share or back up.
// The pure parts are here and tested; the window is ui/app/CollectionsWindow.

export const COLLECTIONS_FORMAT = 'scarcies-studio-collections';
export const COLLECTIONS_VERSION = 1;

/** The board is drawn in these units, scaled to fit the window. */
export const BOARD_W = 1600;
export const BOARD_H = 1000;

export type BoardKind = 'image' | 'swatch' | 'colour' | 'note' | 'look';

export interface BoardItem {
  id: string;
  kind: BoardKind;
  x: number;
  y: number;
  w: number;
  h: number;
  /** degrees */
  rot?: number;
  /** stacking order, higher on top */
  z: number;
  /** a picture: a photo, a cloth swatch, a design */
  src?: string;
  /** a colour chip */
  colour?: string;
  /** a note's words, or a caption */
  text?: string;
  /** the look it shows */
  lookId?: string;
}

export type LookStatus = 'idea' | 'sampling' | 'approved' | 'in production';

export const LOOK_STATUSES: LookStatus[] = ['idea', 'sampling', 'approved', 'in production'];

export interface Colourway {
  id: string;
  name: string;
  colours: string[];
}

export interface Look {
  id: string;
  name: string;
  garment: string;
  /** the project file it was designed in */
  project?: string;
  /** a picture of the design (the dressed mannequin, or a sketch) */
  image?: string;
  /** more pictures: back view, sketch */
  extra?: string[];
  fabrics: { name: string; swatch?: string }[];
  colourways: Colourway[];
  /** e.g. "S to XXL" */
  sizes?: string;
  price?: number;
  notes?: string;
  status: LookStatus;
}

export interface Collection {
  id: string;
  name: string;
  /** e.g. "Harmattan 2027" */
  season: string;
  /** the story in a few lines */
  theme: string;
  palette: string[];
  board: BoardItem[];
  looks: Look[];
  createdAt: string;
  updatedAt: string;
}

export interface Shelf {
  collections: Collection[];
  /** the studio's name, printed on the lookbook and client sheets */
  studio?: string;
}

export const EMPTY_SHELF: Shelf = { collections: [] };

/** Seasons West African designers plan around. */
export const SEASONS = ['Harmattan', 'Dry season', 'Rainy season', 'Festive (Christmas and New Year)', 'Eid', 'Wedding season', 'Resort'];

let seq = 0;
export const cid = (p: string) => `${p}${Date.now().toString(36).slice(-6)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;
export const newItemId = () => cid('bi');
const today = () => new Date().toISOString().slice(0, 10);
/** when a collection last changed, to the second, so the newer of two copies wins on the same day */
export const stamp = () => new Date().toISOString();

export function newCollection(name: string, season = `${SEASONS[0]} ${new Date().getFullYear() + 1}`, date = today()): Collection {
  return { id: cid('col'), name: name.trim() || 'New collection', season, theme: '', palette: [], board: [], looks: [], createdAt: date, updatedAt: date };
}

export const topZ = (c: Collection) => c.board.reduce((z, i) => Math.max(z, i.z), 0);

/** Put a new item on the board, on top, near the middle (stepped so new ones do not hide each other). */
export function addItem(c: Collection, item: Omit<BoardItem, 'id' | 'z' | 'x' | 'y'> & Partial<Pick<BoardItem, 'x' | 'y'>>, id = cid('bi')): { collection: Collection; id: string } {
  const n = c.board.length;
  const x = item.x ?? Math.min(BOARD_W - item.w - 20, 120 + ((n * 70) % 900));
  const y = item.y ?? Math.min(BOARD_H - item.h - 20, 80 + ((n * 50) % 500));
  return { collection: { ...c, board: [...c.board, { ...item, id, x, y, z: topZ(c) + 1 }] }, id };
}

/** Move or resize an item, kept on the board. */
export function placeItem(c: Collection, id: string, p: Partial<Pick<BoardItem, 'x' | 'y' | 'w' | 'h' | 'rot' | 'text' | 'colour'>>): Collection {
  return {
    ...c,
    board: c.board.map((i) => {
      if (i.id !== id) return i;
      const w = Math.max(30, Math.min(BOARD_W, p.w ?? i.w));
      const h = Math.max(30, Math.min(BOARD_H, p.h ?? i.h));
      return { ...i, ...p, w, h, x: Math.max(-w / 2, Math.min(BOARD_W - w / 2, p.x ?? i.x)), y: Math.max(-h / 2, Math.min(BOARD_H - h / 2, p.y ?? i.y)) };
    }),
  };
}

export const toFront = (c: Collection, id: string): Collection => ({ ...c, board: c.board.map((i) => (i.id === id ? { ...i, z: topZ(c) + 1 } : i)) });
export const removeItem = (c: Collection, id: string): Collection => ({ ...c, board: c.board.filter((i) => i.id !== id) });

/** Lay every item out in tidy rows, biggest first, keeping each one's shape. */
export function tidyBoard(c: Collection, gap = 24): Collection {
  const items = [...c.board].sort((a, b) => b.w * b.h - a.w * a.h);
  const lay = (rowH: number, g: number) => {
    let x = g;
    let y = g;
    const out: BoardItem[] = [];
    for (const it of items) {
      const k = Math.min(1, rowH / it.h, (BOARD_W - 2 * g) / it.w);
      const w = Math.round(it.w * k);
      const h = Math.round(it.h * k);
      if (x + w > BOARD_W - g && x > g) ((x = g), (y += rowH + g));
      out.push({ ...it, x, y: y + (rowH - h) / 2, w, h, rot: 0 });
      x += w + g;
    }
    return { out, bottom: y + rowH + g };
  };
  // rows get lower until every item is on the board
  let rowH = 300;
  let g = gap;
  let r = lay(rowH, g);
  for (let i = 0; i < 40 && r.bottom > BOARD_H; i++) {
    rowH *= 0.9;
    g = Math.max(6, g * 0.92);
    r = lay(rowH, g);
  }
  return { ...c, board: r.out };
}

// ---------- colour ----------

const hex = (r: number, g: number, b: number) =>
  '#' +
  [r, g, b]
    .map((v) =>
      Math.round(Math.max(0, Math.min(255, v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');

export function hexRgb(h: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(h.trim());
  const n = m ? parseInt(m[1], 16) : 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * The main colours of a picture (RGBA pixels), by median cut: the pixels are
 * split again and again along their widest colour, and each box gives its
 * average. Near-white and near-black backgrounds are left out unless there is
 * nothing else; the colours come back most used first.
 */
export function extractPalette(px: Uint8ClampedArray | number[], k = 6): string[] {
  const all: [number, number, number][] = [];
  for (let i = 0; i + 3 < px.length; i += 4) if (px[i + 3] > 128) all.push([px[i], px[i + 1], px[i + 2]]);
  const keep = all.filter(([r, g, b]) => !(r > 240 && g > 240 && b > 240) && !(r < 14 && g < 14 && b < 14));
  const pts = keep.length >= 16 ? keep : all;
  if (!pts.length) return [];
  let boxes: [number, number, number][][] = [pts];
  while (boxes.length < k) {
    // split the box with the widest range of any channel
    let best = -1;
    let bestRange = 0;
    let bestCh = 0;
    boxes.forEach((b, i) => {
      if (b.length < 2) return;
      for (let ch = 0; ch < 3; ch++) {
        let lo = 255;
        let hi = 0;
        for (const p of b) ((lo = Math.min(lo, p[ch])), (hi = Math.max(hi, p[ch])));
        if (hi - lo > bestRange) ((bestRange = hi - lo), (best = i), (bestCh = ch));
      }
    });
    if (best < 0 || bestRange < 12) break;
    const b = [...boxes[best]].sort((p, q) => p[bestCh] - q[bestCh]);
    const mid = Math.floor(b.length / 2);
    boxes = [...boxes.slice(0, best), b.slice(0, mid), b.slice(mid), ...boxes.slice(best + 1)];
  }
  return boxes
    .filter((b) => b.length)
    .sort((a, b) => b.length - a.length)
    .map((b) => {
      const s = b.reduce((acc, p) => [acc[0] + p[0], acc[1] + p[1], acc[2] + p[2]], [0, 0, 0]);
      return hex(s[0] / b.length, s[1] / b.length, s[2] / b.length);
    });
}

/** Colours closer than this (0..441 in RGB) count as the same. */
export function dedupeColours(cs: string[], min = 28): string[] {
  const out: string[] = [];
  for (const c of cs) {
    const [r, g, b] = hexRgb(c);
    if (
      out.every((o) => {
        const [r2, g2, b2] = hexRgb(o);
        return Math.hypot(r - r2, g - g2, b - b2) >= min;
      })
    )
      out.push(c.toLowerCase());
  }
  return out;
}

/** A name for a colour a tailor would say: "deep indigo", "light gold". */
export function colourName(h: string): string {
  const [r, g, b] = hexRgb(h).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d < 0.08) return l > 0.9 ? 'white' : l < 0.12 ? 'black' : l > 0.6 ? 'light grey' : l < 0.35 ? 'charcoal' : 'grey';
  let hue = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  hue = (hue * 60 + 360) % 360;
  const names: [number, string][] = [
    [15, 'red'],
    [40, 'orange'],
    [52, 'gold'],
    [68, 'yellow'],
    [160, 'green'],
    [195, 'teal'],
    [250, 'blue'],
    [275, 'indigo'],
    [320, 'purple'],
    [345, 'pink'],
    [360, 'red'],
  ];
  let base = names.find(([h]) => hue < h)![1];
  if ((base === 'orange' || base === 'gold') && l < 0.35) base = 'brown';
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const tone = l > 0.75 ? 'light ' : l < 0.25 ? 'deep ' : s < 0.3 ? 'dusty ' : '';
  return tone + base;
}

/** Colourways of a look: the palette, then the same colours turned (each takes the next one's place). */
export function suggestColourways(palette: string[], n = 3): Colourway[] {
  const p = palette.slice(0, 5);
  if (!p.length) return [];
  const out: Colourway[] = [];
  for (let i = 0; i < Math.min(n, p.length); i++) {
    const colours = [...p.slice(i), ...p.slice(0, i)];
    out.push({ id: cid('cw'), name: `${colourName(colours[0]).replace(/^\w/, (c) => c.toUpperCase())} ground`, colours });
  }
  return out;
}

// ---------- looks ----------

export function newLook(name: string, garment: string, more: Partial<Look> = {}): Look {
  return { id: cid('lk'), name: name.trim() || 'Look', garment, fabrics: [], colourways: [], status: 'idea', ...more };
}

/** Add a look to the line, and pin its picture on the board. */
export function addLook(c: Collection, look: Look): Collection {
  let next: Collection = { ...c, looks: [...c.looks, look], updatedAt: stamp() };
  // the board shows the look's own picture (by lookId), so it is kept once
  if (look.image) next = addItem(next, { kind: 'look', w: 240, h: 320, text: look.name, lookId: look.id }).collection;
  return next;
}

/** Take a look out of the line, and off the board. */
export const removeLook = (c: Collection, id: string): Collection => ({ ...c, looks: c.looks.filter((l) => l.id !== id), board: c.board.filter((i) => i.lookId !== id) });

/** The picture an item shows: its own, or its look's. */
export const itemSrc = (c: Collection, i: BoardItem) => i.src ?? (i.lookId ? c.looks.find((l) => l.id === i.lookId)?.image : undefined);

export const lookNumber = (c: Collection, id: string) => c.looks.findIndex((l) => l.id === id) + 1;

/** Move a look up or down the running order of the line. */
export function moveLook(c: Collection, id: string, by: number): Collection {
  const i = c.looks.findIndex((l) => l.id === id);
  const j = Math.max(0, Math.min(c.looks.length - 1, i + by));
  if (i < 0 || i === j) return c;
  const looks = [...c.looks];
  const [l] = looks.splice(i, 1);
  looks.splice(j, 0, l);
  return { ...c, looks };
}

// ---------- the file ----------

export function serializeShelf(s: Shelf): string {
  return JSON.stringify({ format: COLLECTIONS_FORMAT, formatVersion: COLLECTIONS_VERSION, ...s });
}

const arr = <T>(x: unknown): T[] => (Array.isArray(x) ? (x.filter((y) => y && typeof y === 'object') as T[]) : []);
const num = (x: unknown, d = 0) => (typeof x === 'number' && Number.isFinite(x) ? x : d);
const isColour = (x: unknown): x is string => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x);

/** Read a collections file (or the saved copy). Throws on a file that is not one. */
export function parseShelf(text: string): Shelf {
  const raw = JSON.parse(text);
  if (!raw || raw.format !== COLLECTIONS_FORMAT) throw new Error('This file is not a Scarcies Studio collections file.');
  if (num(raw.formatVersion) > COLLECTIONS_VERSION) throw new Error('This collections file was saved by a newer version of the app.');
  return {
    studio: typeof raw.studio === 'string' && raw.studio.trim() ? raw.studio : undefined,
    collections: arr<Collection>(raw.collections).map((c) => ({
      id: String(c.id || cid('col')),
      name: String(c.name || 'Collection'),
      season: String(c.season || ''),
      theme: String(c.theme || ''),
      palette: (Array.isArray(c.palette) ? c.palette : []).filter(isColour),
      board: arr<BoardItem>(c.board).map((i) => ({ ...i, id: String(i.id || cid('bi')), x: num(i.x), y: num(i.y), w: num(i.w, 200), h: num(i.h, 200), z: num(i.z) })),
      looks: arr<Look>(c.looks).map((l) => ({
        ...l,
        id: String(l.id || cid('lk')),
        name: String(l.name || 'Look'),
        garment: String(l.garment || ''),
        fabrics: arr(l.fabrics),
        colourways: arr<Colourway>(l.colourways).map((w) => ({ ...w, colours: (w.colours ?? []).filter(isColour) })),
        status: LOOK_STATUSES.includes(l.status) ? l.status : 'idea',
      })),
      createdAt: String(c.createdAt || today()),
      updatedAt: String(c.updatedAt || c.createdAt || today()),
    })),
  };
}

/** Bring collections from a file in: same id, the newer wins; the rest are added. */
export function mergeShelves(into: Shelf, from: Shelf): { shelf: Shelf; added: number; updated: number } {
  const cs = [...into.collections];
  let added = 0;
  let updated = 0;
  for (const c of from.collections) {
    const i = cs.findIndex((x) => x.id === c.id);
    if (i < 0) (cs.push(c), added++);
    else if (c.updatedAt >= cs[i].updatedAt) ((cs[i] = c), updated++);
  }
  return { shelf: { ...into, studio: into.studio ?? from.studio, collections: cs }, added, updated };
}
