// Collections wired into the studio: kept on this computer, saved to a file,
// and the open design added to a line with its picture from the fit mirror,
// its cloth and its sizes.

import { ReactNode, useEffect, useRef, useState } from 'react';
import { Project, projectGarment } from '../../core/project';
import { BOARD_H, BOARD_W, Collection, EMPTY_SHELF, Look, Shelf, colourName, itemSrc, addLook, mergeShelves, newCollection, newLook, parseShelf, serializeShelf } from '../../core/collections';
import { PAGE_W, PAGE_H, SketchPage } from '../../core/sketch';
import { openText, saveBytes } from '../../platform';
import { Pic, clientSheet, lineSheets, lookbookSheets } from '../../export/lookbook';
import { buildPdf } from '../../export/pdf';
import { today } from '../../core/clients';
import type { Command } from '../commands';
import type { Notice } from './helpers';
import { CollectionsTab, CollectionsWindow, Swatch } from './CollectionsWindow';

const KEY = 'scarcies-studio.collections.v1';

function load(): Shelf {
  try {
    const t = localStorage.getItem(KEY);
    if (t) return parseShelf(t);
  } catch {
    /* unreadable: start empty */
  }
  return { ...EMPTY_SHELF, collections: [] };
}

/** A picture made small enough to keep many on this computer (longest side `max` px, JPEG unless it has see-through parts). */
export function shrinkPicture(src: string, max = 720, keepAlpha = false): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height, 1));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * k));
      c.height = Math.max(1, Math.round(img.height * k));
      const g = c.getContext('2d');
      if (!g) return resolve(src);
      if (!keepAlpha) ((g.fillStyle = '#ffffff'), g.fillRect(0, 0, c.width, c.height));
      g.drawImage(img, 0, 0, c.width, c.height);
      resolve(keepAlpha ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.84));
    };
    img.onerror = () => resolve(src);
    img.src = src;
  });
}

const readFile = (f: File) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(f);
  });

const pickImage = () =>
  new Promise<File | null>((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/png,image/jpeg,image/webp';
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });

interface Args {
  project: Project;
  currency: string;
  clientNames: string[];
  /** the dressed mannequin from the front, as a picture (null while the mirror is not ready) */
  snapshot(): string | null;
  setNotice: (n: Notice | null) => void;
}

export function useCollections({ project, currency, clientNames, snapshot, setNotice }: Args) {
  const [shelf, setShelf] = useState<Shelf>(load);
  const [open, setOpen] = useState<{ id?: string; tab?: CollectionsTab; print?: boolean } | null>(null);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) return void (first.current = false);
    const t = setTimeout(() => {
      try {
        localStorage.setItem(KEY, serializeShelf(shelf));
      } catch (e) {
        setNotice({ kind: 'error', text: `The collections are too big to keep on this computer (${(e as Error).name}). Save them to a file, then take some photos off the boards.` });
      }
    }, 400);
    return () => clearTimeout(t);
  }, [shelf]);

  // the cloth used in the open design, and its sketch pages
  const used = new Set<string>([
    project.fabric.assetId,
    ...(project.parts ?? []).map((p) => p.fabric.assetId),
    ...[project, ...(project.parts ?? [])].flatMap((g) => Object.values(g.pieceFabrics ?? {}).map((f) => f.assetId)),
  ]);
  const swatches: Swatch[] = Object.values(project.assets)
    .filter((a) => a.kind === 'fabric' && used.has(a.id))
    .map((a) => ({ name: a.name, src: a.dataUrl }));
  const [sketches, setSketches] = useState<Swatch[]>([]);
  const isOpen = open !== null;
  useEffect(() => {
    if (!isOpen) return;
    let live = true;
    sketchPictures(project).then((x) => live && setSketches(x));
    return () => void (live = false);
  }, [isOpen, project.sketches]);

  const addDesign = async (collectionId?: string) => {
    let s = shelf;
    let id = collectionId ?? open?.id ?? s.collections[s.collections.length - 1]?.id;
    if (!id) {
      const c = newCollection('My first collection');
      s = { ...s, collections: [c] };
      id = c.id;
    }
    const shot = snapshot();
    const sk = shot ? [] : await sketchPictures(project);
    const image = shot ? await shrinkPicture(shot, 640, true) : sk[0] ? await shrinkPicture(sk[0].src, 640) : undefined;
    const fabrics = await Promise.all(swatches.slice(0, 4).map(async (w) => ({ name: w.name, swatch: await shrinkPicture(w.src, 160) })));
    const look = newLook(project.name, projectGarment(project).name, { project: project.name, image, fabrics });
    const next = { ...s, collections: s.collections.map((c) => (c.id === id ? addLook(c, look) : c)) };
    setShelf(next);
    const c = next.collections.find((x) => x.id === id)!;
    setOpen({ id, tab: open?.tab ?? 'line' });
    setNotice({ kind: 'info', text: `${look.name} is look ${c.looks.length} of ${c.name}${image ? '' : ' (no picture yet: open the fit mirror and add it again)'}.` });
  };

  const save = async () => {
    const written = await saveBytes(`collections-${new Date().toISOString().slice(0, 10)}.json`, serializeShelf(shelf), { name: 'Collections', extensions: ['json'] }, 'application/json');
    if (written) setNotice({ kind: 'info', text: `Saved ${shelf.collections.length} collections to ${written}` });
  };
  const openFile = async () => {
    try {
      const f = await openText({ name: 'Collections', extensions: ['json'] });
      if (!f) return;
      const r = mergeShelves(shelf, parseShelf(f.text));
      setShelf(r.shelf);
      setNotice({ kind: 'info', text: `Brought in ${r.added} new collection${r.added === 1 ? '' : 's'}${r.updated ? ` and updated ${r.updated}` : ''}.` });
    } catch (e) {
      setNotice({ kind: 'error', text: (e as Error).message });
    }
  };
  const loadPicture = async (file?: File) => {
    const f = file ?? (await pickImage());
    if (!f) return null;
    return shrinkPicture(await readFile(f), 720, f.type === 'image/png');
  };

  const pdf = { name: 'PDF', extensions: ['pdf'] };
  const slug = (x: string) =>
    x
      .replace(/[^\w\- ]+/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .toLowerCase() || 'collection';
  const picsFor = async (c: Collection, looks: Look[], board: boolean) => {
    const pics: Record<string, Pic | undefined> = {};
    for (const l of looks) {
      if (l.image) pics[l.id] = await toJpeg(l.image, '#f6f1e8', 1400);
      for (let i = 0; i < l.fabrics.length; i++) if (l.fabrics[i].swatch) pics[`${l.id}:${i}`] = await toJpeg(l.fabrics[i].swatch!, '#ffffff', 300);
    }
    if (board && c.board.length) pics.board = await renderBoard(c);
    return pics;
  };
  const printBook = async (c: Collection, o: { showPrices: boolean; lineOnly: boolean }) => {
    try {
      const opts = { pics: await picsFor(c, c.looks, !o.lineOnly), currency, showPrices: o.showPrices, studio: shelf.studio, date: today() };
      const sheets = o.lineOnly ? lineSheets(c, opts, 1) : lookbookSheets(c, opts);
      const written = await saveBytes(
        `${slug(c.name)}-${o.lineOnly ? 'line-sheet' : 'lookbook'}.pdf`,
        buildPdf(sheets, { title: `${c.name} ${o.lineOnly ? 'line sheet' : 'lookbook'}` }),
        pdf,
        'application/pdf',
      );
      if (written) setNotice({ kind: 'info', text: `Exported ${sheets.length} pages to ${written}` });
    } catch (e) {
      setNotice({ kind: 'error', text: `The lookbook failed: ${(e as Error).message}` });
    }
  };
  const printClient = async (c: Collection, look: Look, client: string, showPrices: boolean) => {
    try {
      const opts = { pics: await picsFor(c, [look], false), currency, showPrices, studio: shelf.studio, date: today(), client: client.trim() };
      const written = await saveBytes(
        `${slug(look.name)}-for-${slug(client || 'client')}.pdf`,
        buildPdf([clientSheet(c, look, opts)], { title: `${look.name} for ${client || 'a client'}` }),
        pdf,
        'application/pdf',
      );
      if (written) setNotice({ kind: 'info', text: `Exported ${written}` });
    } catch (e) {
      setNotice({ kind: 'error', text: `The client sheet failed: ${(e as Error).message}` });
    }
  };

  const commands: Command[] = [
    {
      id: 'collections.open',
      group: 'Collections',
      label: 'Collections and mood boards…',
      keys: 'Ctrl+Shift+O',
      keywords: 'mood board inspiration season line range colourway palette',
      hint: 'Plan a seasonal line: a mood board, a palette, and the looks',
      run: () => setOpen({}),
    },
    { id: 'collections.addDesign', group: 'Collections', label: 'Add this design to a collection', keywords: 'look line range season', run: () => addDesign() },
    {
      id: 'collections.lookbook',
      group: 'Collections',
      label: 'Print a lookbook…',
      keywords: 'catalogue catalog line sheet presentation client pdf',
      hint: 'A cover with the mood board, a page per look, and a line sheet',
      run: () => setOpen({ print: true }),
    },
    { id: 'collections.save', group: 'Collections', label: 'Save collections to a file…', keywords: 'backup share export', run: save },
    { id: 'collections.openFile', group: 'Collections', label: 'Open a collections file…', keywords: 'restore import share', run: openFile },
  ];

  const dialogs: ReactNode = open ? (
    <CollectionsWindow
      shelf={shelf}
      onChange={setShelf}
      onAddDesign={addDesign}
      swatches={swatches}
      sketches={sketches}
      loadPicture={loadPicture}
      currency={currency}
      clientNames={clientNames}
      onPrintBook={printBook}
      onClientSheet={printClient}
      onSave={save}
      onOpen={openFile}
      initial={open}
      onClose={() => setOpen(null)}
      key={`${open.id ?? ''}|${open.tab ?? ''}|${open.print ? 'p' : ''}`}
    />
  ) : null;

  return { commands, dialogs, open: open !== null, shelf };
}

/** A sketch page as one picture: the paper, then its shown layers in order. */
function flattenPage(pg: SketchPage, scale = 0.5): Promise<string | null> {
  const layers = pg.layers.filter((l) => l.visible && l.png);
  if (!layers.length) return Promise.resolve(null);
  const c = document.createElement('canvas');
  c.width = Math.round(PAGE_W * scale);
  c.height = Math.round(PAGE_H * scale);
  const g = c.getContext('2d');
  if (!g) return Promise.resolve(null);
  g.fillStyle = pg.paper || '#ffffff';
  g.fillRect(0, 0, c.width, c.height);
  return layers
    .reduce(
      (done, l) =>
        done.then(
          () =>
            new Promise<void>((res) => {
              const img = new Image();
              img.onload = () => {
                g.globalAlpha = l.opacity;
                g.globalCompositeOperation = l.blend === 'multiply' ? 'multiply' : 'source-over';
                g.drawImage(img, 0, 0, c.width, c.height);
                res();
              };
              img.onerror = () => res();
              img.src = l.png!;
            }),
        ),
      Promise.resolve(),
    )
    .then(() => c.toDataURL('image/jpeg', 0.85));
}

async function sketchPictures(p: Project): Promise<Swatch[]> {
  const out: Swatch[] = [];
  for (const pg of p.sketches?.pages ?? []) {
    const src = await flattenPage(pg);
    if (src) out.push({ name: pg.name, src });
  }
  return out;
}

const loadImage = (src: string) =>
  new Promise<HTMLImageElement | null>((res) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => res(null);
    i.src = src;
  });

/** A picture as a JPEG for the PDF, on a background (pictures with see-through parts get it behind them). */
async function toJpeg(src: string, bg: string, max: number): Promise<Pic | undefined> {
  const img = await loadImage(src);
  if (!img) return undefined;
  const k = Math.min(1, max / Math.max(img.width, img.height, 1));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.width * k));
  c.height = Math.max(1, Math.round(img.height * k));
  const g = c.getContext('2d')!;
  g.fillStyle = bg;
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  return { src: c.toDataURL('image/jpeg', 0.88), w: c.width, h: c.height };
}

/** The mood board as one picture, drawn as the window shows it. */
async function renderBoard(c: Collection): Promise<Pic> {
  const cv = document.createElement('canvas');
  cv.width = BOARD_W;
  cv.height = BOARD_H;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#efe9df';
  g.fillRect(0, 0, BOARD_W, BOARD_H);
  for (const it of [...c.board].sort((a, b) => a.z - b.z)) {
    g.save();
    g.translate(it.x + it.w / 2, it.y + it.h / 2);
    if (it.rot) g.rotate((it.rot * Math.PI) / 180);
    g.translate(-it.w / 2, -it.h / 2);
    g.shadowColor = '#00000033';
    g.shadowBlur = 10;
    g.shadowOffsetY = 3;
    const src = itemSrc(c, it);
    if (it.kind === 'colour') {
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, it.w, it.h);
      g.shadowColor = 'transparent';
      g.fillStyle = it.colour ?? '#000000';
      g.fillRect(8, 8, it.w - 16, it.h - 52);
      g.fillStyle = '#3d2b1f';
      g.font = '14px sans-serif';
      g.fillText(colourName(it.colour ?? '#000000'), 10, it.h - 26);
      g.fillText(it.colour ?? '', 10, it.h - 9);
    } else if (it.kind === 'note') {
      g.fillStyle = it.colour ?? '#fff3b8';
      g.fillRect(0, 0, it.w, it.h);
      g.shadowColor = 'transparent';
      g.fillStyle = '#3d2b1f';
      g.font = '22px "Segoe Print", "Comic Sans MS", cursive';
      let y = 36;
      for (const para of (it.text ?? '').split('\n')) {
        let line = '';
        for (const word of para.split(' ')) {
          const t = line ? `${line} ${word}` : word;
          if (g.measureText(t).width > it.w - 28 && line) (g.fillText(line, 14, y), (y += 29), (line = word));
          else line = t;
        }
        g.fillText(line, 14, y);
        y += 29;
        if (y > it.h) break;
      }
    } else if (src) {
      const img = await loadImage(src);
      const pad = it.kind === 'swatch' ? 6 : 0;
      g.fillStyle = it.kind === 'look' ? '#f7f3ee' : '#ffffff';
      g.fillRect(0, 0, it.w, it.h);
      g.shadowColor = 'transparent';
      if (img) {
        const iw = it.w - 2 * pad;
        const ih = it.h - 2 * pad;
        const k = it.kind === 'look' ? Math.min(iw / img.width, ih / img.height) : Math.max(iw / img.width, ih / img.height);
        const dw = img.width * k;
        const dh = img.height * k;
        g.save();
        g.beginPath();
        g.rect(pad, pad, iw, ih);
        g.clip();
        g.drawImage(img, pad + (iw - dw) / 2, pad + (ih - dh) / 2, dw, dh);
        g.restore();
      }
      const label = it.kind === 'look' ? c.looks.find((l) => l.id === it.lookId)?.name : it.kind === 'swatch' ? it.text : undefined;
      if (label) {
        g.fillStyle = '#ffffffdd';
        g.fillRect(0, it.h - 26, it.w, 26);
        g.fillStyle = '#1f1b16';
        g.font = 'bold 15px sans-serif';
        g.fillText(label, 8, it.h - 8, it.w - 16);
      }
    }
    g.restore();
  }
  // just the part of the board with things on it
  const pad = 30;
  // each item's box as drawn, turned by its tilt about its centre
  const boxes = c.board.map((i) => {
    const a = ((i.rot ?? 0) * Math.PI) / 180;
    const hw = (Math.abs(Math.cos(a)) * i.w + Math.abs(Math.sin(a)) * i.h) / 2;
    const hh = (Math.abs(Math.sin(a)) * i.w + Math.abs(Math.cos(a)) * i.h) / 2;
    const cx = i.x + i.w / 2;
    const cy = i.y + i.h / 2;
    return { x0: cx - hw, y0: cy - hh, x1: cx + hw, y1: cy + hh };
  });
  const x0 = Math.max(0, Math.min(...boxes.map((b) => b.x0)) - pad);
  const y0 = Math.max(0, Math.min(...boxes.map((b) => b.y0)) - pad);
  const x1 = Math.min(BOARD_W, Math.max(...boxes.map((b) => b.x1)) + pad);
  const y1 = Math.min(BOARD_H, Math.max(...boxes.map((b) => b.y1)) + pad);
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(x1 - x0));
  out.height = Math.max(1, Math.round(y1 - y0));
  out.getContext('2d')!.drawImage(cv, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return { src: out.toDataURL('image/jpeg', 0.86), w: out.width, h: out.height };
}
