// Collections wired into the studio: kept on this computer, saved to a file,
// and the open design added to a line with its picture from the fit mirror,
// its cloth and its sizes.

import { ReactNode, useEffect, useRef, useState } from 'react';
import { Project, projectGarment } from '../../core/project';
import { EMPTY_SHELF, Shelf, addLook, mergeShelves, newCollection, newLook, parseShelf, serializeShelf } from '../../core/collections';
import { PAGE_W, PAGE_H, SketchPage } from '../../core/sketch';
import { openText, saveBytes } from '../../platform';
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
  /** the dressed mannequin from the front, as a picture (null while the mirror is not ready) */
  snapshot(): string | null;
  setNotice: (n: Notice | null) => void;
}

export function useCollections({ project, currency, snapshot, setNotice }: Args) {
  const [shelf, setShelf] = useState<Shelf>(load);
  const [open, setOpen] = useState<{ id?: string; tab?: CollectionsTab } | null>(null);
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
      s = { collections: [c] };
      id = c.id;
    }
    const shot = snapshot();
    const sk = shot ? [] : await sketchPictures(project);
    const image = shot ? await shrinkPicture(shot, 640, true) : sk[0] ? await shrinkPicture(sk[0].src, 640) : undefined;
    const fabrics = await Promise.all(swatches.slice(0, 4).map(async (w) => ({ name: w.name, swatch: await shrinkPicture(w.src, 160) })));
    const look = newLook(project.name, projectGarment(project).name, { project: project.name, image, fabrics });
    const next = { collections: s.collections.map((c) => (c.id === id ? addLook(c, look) : c)) };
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
      onSave={save}
      onOpen={openFile}
      initial={open}
      onClose={() => setOpen(null)}
      key={`${open.id ?? ''}|${open.tab ?? ''}`}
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
