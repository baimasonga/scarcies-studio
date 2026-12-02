// The design library: browse and search fabrics, prints, motifs and colour
// palettes; preview any design in any palette; add your own.

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Asset } from '../core/project';
import {
  Material, MotifDesign, Palette, PrintDesign, UserLibrary, LibraryItem, Region, EmbroideryDesign, TrimDesign,
  libraryItems, searchLibrary, printAsset, motifAsset, embroideryAsset, trimAsset, findPalette, allPrints, renderPrint, renderMotif, renderEmbroidery, renderTrim, svgDataUrl,
  serializeUserLibrary, mergeUserLibrary, newUserPalette, isHexColor,
} from '../library';
import { paletteFromImage, shrinkImage, turnImage } from '../library/browser';
import { presetById } from '../sim/solver';
import { openImageFile, openText, saveBytes } from '../platform';

export type LibTab = 'material' | 'print' | 'motif' | 'embroidery' | 'trim' | 'palette';

const TAB_NAMES: Record<LibTab, string> = { material: 'Fabrics', print: 'Prints', motif: 'Motifs', embroidery: 'Embroidery', trim: 'Trims', palette: 'Colours' };
const PLACEMENT_NAMES: Record<EmbroideryDesign['placement'][number], string> = { neck: 'below the neckline', chest: 'chest', pocket: 'pocket', back: 'back', sleeve: 'sleeve or cuff', hem: 'above the hem' };
const REGIONS: Region[] = ['West Africa', 'Central Africa', 'East Africa', 'Southern Africa', 'North Africa', 'Pan-African'];
const LIBRARY_FILTER = { name: 'Scarcies Studio library', extensions: ['scarcies-library'] };

const thumbCache = new Map<string, string>();
function thumb(kind: 'print' | 'motif' | 'embroidery' | 'trim', d: PrintDesign | MotifDesign | TrimDesign, pal: Palette | undefined): string {
  if ('dataUrl' in d && d.dataUrl) return d.dataUrl;
  const key = `${kind}|${d.id}|${pal?.id}|${pal?.colors.join()}`;
  let url = thumbCache.get(key);
  if (!url) {
    const colors = (pal ?? findPalette(d.defaultPalette))?.colors ?? ['#eee', '#333'];
    const tile =
      kind === 'print' ? renderPrint(d as PrintDesign, colors) : kind === 'embroidery' ? renderEmbroidery(d as EmbroideryDesign, colors) : kind === 'trim' ? renderTrim(d as TrimDesign, colors) : renderMotif(d as MotifDesign, colors);
    url = svgDataUrl(tile.svg);
    thumbCache.set(key, url);
  }
  return url;
}

export interface LibraryBrowserProps {
  initialTab: LibTab;
  user: UserLibrary;
  onUserChange(lib: UserLibrary): void;
  fmt(mm: number): string;
  onClose(): void;
  onMainFabric(asset: Asset, material?: Material): void;
  onFillWith(asset: Asset): void;
  onStampWith(asset: Asset, widthMm: number): void;
  /** embroidery: place it straight away below the front neckline or on the pocket mark */
  onPlaceEmbroidery(asset: Asset, widthMm: number, where: 'neck' | 'pocket'): void;
  /** trims: the trim the Trims list in the fabric inspector puts on edges */
  onUseTrim(asset: Asset, widthMm: number): void;
  /** where 'neck' and 'pocket' placement can go on the open garment */
  canPlace: { neck: boolean; pocket: boolean };
  onUsePalette(p: Palette): void;
  onNotice(text: string, kind?: 'info' | 'warn' | 'error'): void;
}

type Editor =
  | { kind: 'palette'; name: string; colors: string[] }
  | { kind: 'print'; name: string; tags: string; repeatMm: number; dataUrl: string; w: number; h: number }
  | { kind: 'motif'; name: string; tags: string; widthMm: number; dataUrl: string; w: number; h: number }
  | { kind: 'trim'; name: string; tags: string; widthMm: number; dataUrl: string; w: number; h: number };

export function LibraryBrowser(p: LibraryBrowserProps) {
  const [tab, setTab] = useState<LibTab>(p.initialTab);
  const [query, setQuery] = useState('');
  const [region, setRegion] = useState<Region | ''>('');
  const [colourway, setColourway] = useState<string>('');
  const [selKey, setSelKey] = useState<string | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => searchRef.current?.focus(), [tab]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && (editor ? setEditor(null) : p.onClose());
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const all = useMemo(() => libraryItems(p.user), [p.user]);
  const preview = colourway ? findPalette(colourway, p.user) : undefined;
  const items: LibraryItem[] = useMemo(() => {
    const list = all[tab] as LibraryItem[];
    const byRegion = region ? list.filter((x) => (x.item as any).region === region) : list;
    return searchLibrary(byRegion, query);
  }, [all, tab, query, region]);
  const key = (x: LibraryItem) => `${x.kind}:${x.item.id}`;
  const sel = items.find((x) => key(x) === selKey) ?? items[0];
  const palettes = all.palette.map((x) => x.item);

  const printFor = (m: Material) => allPrints(p.user).find((x) => x.id === m.printId)!;
  const setUser = (fn: (l: UserLibrary) => UserLibrary) => p.onUserChange(fn(structuredClone(p.user)));

  // ---------- add your own ----------
  const startPhoto = async (kind: 'print' | 'motif' | 'trim') => {
    const f = await openImageFile();
    if (!f) return;
    try {
      let s = await shrinkImage(f.dataUrl, kind === 'print' ? 1200 : 800);
      // a trim runs along the edge: a photo taken upright is turned to run left to right
      if (kind === 'trim' && s.height > s.width) s = await turnImage(s.dataUrl);
      const name = f.name.replace(/\.[a-z0-9]+$/i, '');
      setEditor(
        kind === 'print'
          ? { kind, name, tags: '', repeatMm: 300, dataUrl: s.dataUrl, w: s.width, h: s.height }
          : kind === 'trim'
            ? { kind, name, tags: '', widthMm: 25, dataUrl: s.dataUrl, w: s.width, h: s.height }
            : { kind, name, tags: '', widthMm: 140, dataUrl: s.dataUrl, w: s.width, h: s.height },
      );
    } catch (e) {
      p.onNotice(`Could not read that image: ${(e as Error).message}`, 'error');
    }
  };
  const paletteFromPhoto = async () => {
    const f = await openImageFile();
    if (!f) return;
    const colors = await paletteFromImage(f.dataUrl, 5);
    setEditor({ kind: 'palette', name: f.name.replace(/\.[a-z0-9]+$/i, ''), colors });
  };
  const saveEditor = () => {
    if (!editor) return;
    const id = `user-${Date.now().toString(36)}`;
    const tags = editor.kind === 'palette' ? [] : editor.tags.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
    if (editor.kind === 'palette') {
      const colors = editor.colors.filter(isHexColor);
      if (!colors.length) return p.onNotice('Add at least one colour.', 'warn');
      const pal = newUserPalette(editor.name, colors);
      setUser((l) => ((l.palettes = [...l.palettes, pal]), l));
      setSelKey(`palette:${pal.id}`);
    } else if (editor.kind === 'print') {
      const d: PrintDesign = { id, name: editor.name || 'My fabric', family: 'My fabrics', region: 'Pan-African', seed: 0, defaultPalette: 'monochrome', repeatMm: editor.repeatMm, tags: ['mine', ...tags], note: 'Your photo.', dataUrl: editor.dataUrl, widthPx: editor.w, heightPx: editor.h, user: true };
      setUser((l) => ((l.prints = [...l.prints, d]), l));
      setSelKey(`print:${id}`);
    } else if (editor.kind === 'trim') {
      const d: TrimDesign = { id, name: editor.name || 'My trim', family: 'My trims', region: 'Pan-African', seed: 0, defaultPalette: 'monochrome', widthMm: editor.widthMm, tags: ['mine', ...tags], note: 'Your photo of a trim.', dataUrl: editor.dataUrl, widthPx: editor.w, heightPx: editor.h, user: true };
      setUser((l) => ((l.trims = [...(l.trims ?? []), d]), l));
      setSelKey(`trim:${id}`);
    } else {
      const d: MotifDesign = { id, name: editor.name || 'My motif', family: 'My motifs', region: 'Pan-African', seed: 0, defaultPalette: 'monochrome', widthMm: editor.widthMm, tags: ['mine', ...tags], note: 'Your image.', dataUrl: editor.dataUrl, widthPx: editor.w, heightPx: editor.h, user: true };
      setUser((l) => ((l.motifs = [...l.motifs, d]), l));
      setSelKey(`motif:${id}`);
    }
    setQuery('');
    setRegion('');
    setEditor(null);
  };
  const removeUserItem = (x: LibraryItem) =>
    setUser((l) => {
      if (x.kind === 'palette') l.palettes = l.palettes.filter((y) => y.id !== x.item.id);
      if (x.kind === 'print') l.prints = l.prints.filter((y) => y.id !== x.item.id);
      if (x.kind === 'motif') l.motifs = l.motifs.filter((y) => y.id !== x.item.id);
      if (x.kind === 'trim') l.trims = (l.trims ?? []).filter((y) => y.id !== x.item.id);
      return l;
    });
  const exportLibrary = async () => {
    await saveBytes('My Scarcies library.scarcies-library', serializeUserLibrary(p.user), LIBRARY_FILTER, 'application/json');
  };
  const importLibrary = async () => {
    const f = await openText(LIBRARY_FILTER);
    if (!f) return;
    try {
      const { library, added } = mergeUserLibrary(p.user, f.text);
      p.onUserChange(library);
      p.onNotice(`Added ${added} item${added === 1 ? '' : 's'} from ${f.name} to your library.`);
    } catch (e) {
      p.onNotice((e as Error).message, 'error');
    }
  };

  // ---------- rendering ----------
  const card = (x: LibraryItem) => {
    const k = key(x);
    const on = sel && key(sel) === k;
    let swatch: JSX.Element;
    if (x.kind === 'palette') swatch = <span className="lib-pal">{x.item.colors.map((c, i) => <i key={i} style={{ background: c }} />)}</span>;
    else if (x.kind === 'embroidery') swatch = <span className="lib-thumb motif" style={{ backgroundImage: `url("${thumb('embroidery', x.item, preview)}")`, backgroundColor: (preview ?? findPalette(x.item.defaultPalette))?.colors[0] }} />;
    else if (x.kind === 'trim') swatch = <span className="lib-thumb trim" style={{ backgroundImage: `url("${thumb('trim', x.item, preview)}")` }} />;
    else if (x.kind === 'motif') swatch = <span className="lib-thumb motif" style={{ backgroundImage: `url("${thumb('motif', x.item, preview)}")`, backgroundColor: (preview ?? findPalette(x.item.defaultPalette))?.colors[0] }} />;
    else {
      const d = x.kind === 'print' ? x.item : printFor(x.item);
      swatch = <span className="lib-thumb" style={{ backgroundImage: `url("${thumb('print', d, d.dataUrl ? undefined : preview)}")`, backgroundSize: d.dataUrl ? 'cover' : `${Math.max(40, Math.round((d.repeatMm / 3)))}px` }} />;
    }
    const i = x.item as any;
    return (
      <button key={k} className={`lib-card ${on ? 'on' : ''}`} onClick={() => setSelKey(k)} onDoubleClick={() => primary(x)} data-testid={`lib-${k}`} title={i.note}>
        {swatch}
        <b>{i.name}</b>
        <small>{i.user ? 'Yours' : i.family ?? i.tradition ?? i.fibre ?? i.region}</small>
      </button>
    );
  };

  const assetFor = (x: LibraryItem): Asset | null => {
    if (x.kind === 'print') return printAsset(x.item, x.item.dataUrl ? undefined : preview);
    if (x.kind === 'material') return printAsset(printFor(x.item), preview, x.item.id);
    if (x.kind === 'motif') return motifAsset(x.item, x.item.dataUrl ? undefined : preview);
    if (x.kind === 'embroidery') return embroideryAsset(x.item, preview);
    if (x.kind === 'trim') return trimAsset(x.item, preview);
    return null;
  };
  const primary = (x: LibraryItem) => {
    if (x.kind === 'palette') return p.onUsePalette(x.item);
    if (x.kind === 'motif' || x.kind === 'embroidery') return p.onStampWith(assetFor(x)!, x.item.widthMm);
    if (x.kind === 'trim') return p.onUseTrim(assetFor(x)!, x.item.widthMm);
    return p.onFillWith(assetFor(x)!);
  };

  const details = (x: LibraryItem | undefined) => {
    if (!x) return <p className="sub">Nothing matches. Try another word, or clear the region filter.</p>;
    const userBadge = (x.item as any).user && (
      <button className="danger" onClick={() => removeUserItem(x)}>
        Remove from my library
      </button>
    );
    if (x.kind === 'palette') {
      const pal = x.item;
      return (
        <>
          <h2>{pal.name}</h2>
          <p className="sub">{pal.tradition} · {pal.region}</p>
          <div className="lib-colors">
            {pal.colors.map((c, i) => (
              <div key={i}>
                <i style={{ background: c }} />
                <code>{c}</code>
                <small>{i === 0 ? 'ground' : `colour ${i}`}</small>
              </div>
            ))}
          </div>
          <p>{pal.note}</p>
          <div className="row">
            <button className="primary" onClick={() => p.onUsePalette(pal)} data-testid="lib-use-palette">Recolour with this (Colourway tool)</button>
            <button onClick={() => (setColourway(pal.id), setTab('print'), setSelKey(null))}>Preview prints in these colours</button>
            {userBadge}
          </div>
          <p className="tags">{pal.tags.map((t) => <span key={t}>{t}</span>)}</p>
        </>
      );
    }
    if (x.kind === 'embroidery') {
      const e = x.item;
      const where = (['neck', 'pocket'] as const).filter((w) => e.placement.includes(w) && p.canPlace[w]);
      return (
        <>
          <h2>{e.name}</h2>
          <p className="sub">{e.region} · suggested width {p.fmt(e.widthMm)}</p>
          <div className="lib-big motif" style={{ backgroundImage: `url("${thumb('embroidery', e, preview)}")`, backgroundColor: (preview ?? findPalette(e.defaultPalette))?.colors[0] }} />
          <dl className="lib-facts">
            <dt>Stitches</dt><dd>{e.stitch}</dd>
            <dt>Goes on</dt><dd>{e.placement.map((w) => PLACEMENT_NAMES[w]).join(', ')}</dd>
            <dt>Threads</dt><dd>{(preview ?? findPalette(e.defaultPalette))?.colors.slice(1).length} colours from the palette; the first colour is the cloth</dd>
          </dl>
          <p>{e.note}</p>
          <div className="row">
            {where.map((w) => (
              <button key={w} className="primary" onClick={() => p.onPlaceEmbroidery(assetFor(x)!, e.widthMm, w)} data-testid={`lib-place-${w}`}>
                {w === 'neck' ? 'Place below the front neckline' : 'Place on the pocket'}
              </button>
            ))}
            <button className={where.length ? '' : 'primary'} onClick={() => p.onStampWith(assetFor(x)!, e.widthMm)} data-testid="lib-stamp">Stamp it on a piece</button>
          </div>
          <p className="tags">{e.tags.map((t) => <span key={t}>{t}</span>)}</p>
        </>
      );
    }
    if (x.kind === 'trim') {
      const t = x.item;
      return (
        <>
          <h2>{t.name}</h2>
          <p className="sub">{t.family} · {t.region} · usual width {p.fmt(t.widthMm)}</p>
          <div className="lib-big trim" style={{ backgroundImage: `url("${thumb('trim', t, preview)}")` }} />
          <p>{t.note}</p>
          <p className="sub">The top of the strip sits on the edge of the garment. The tech sheet lists the length to buy.</p>
          <div className="row">
            <button className="primary" onClick={() => p.onUseTrim(assetFor(x)!, t.widthMm)} data-testid="lib-use-trim">Use this trim</button>
            {userBadge}
          </div>
          <p className="tags">{t.tags.map((g) => <span key={g}>{g}</span>)}</p>
        </>
      );
    }
    if (x.kind === 'motif') {
      const m = x.item;
      return (
        <>
          <h2>{m.name}</h2>
          <p className="sub">{m.family} · {m.region} · suggested width {p.fmt(m.widthMm)}</p>
          <div className="lib-big motif" style={{ backgroundImage: `url("${thumb('motif', m, preview)}")`, backgroundColor: (preview ?? findPalette(m.defaultPalette))?.colors[0] }} />
          <p>{m.note}</p>
          <div className="row">
            <button className="primary" onClick={() => p.onStampWith(assetFor(x)!, m.widthMm)} data-testid="lib-stamp">Stamp it on a piece</button>
            {userBadge}
          </div>
          <p className="tags">{m.tags.map((t) => <span key={t}>{t}</span>)}</p>
        </>
      );
    }
    const isMat = x.kind === 'material';
    const d = isMat ? printFor(x.item) : x.item;
    const big = (
      <div className="lib-big" style={{ backgroundImage: `url("${thumb('print', d, d.dataUrl ? undefined : preview)}")`, backgroundSize: d.dataUrl ? 'cover' : `${Math.max(60, Math.round(d.repeatMm / 1.6))}px` }} />
    );
    const actions = (
      <div className="row">
        <button className="primary" onClick={() => p.onFillWith(assetFor(x)!)} data-testid="lib-fill">Fabric Fill: cut pieces from it</button>
        <button onClick={() => p.onMainFabric(assetFor(x)!, isMat ? x.item : undefined)} data-testid="lib-main">Use as the main fabric</button>
        {userBadge}
      </div>
    );
    if (isMat) {
      const m = x.item;
      return (
        <>
          <h2>{m.name}</h2>
          <p className="sub">{m.region}{m.aka.length ? ` · also called ${m.aka.join(', ')}` : ''}</p>
          {big}
          <dl className="lib-facts">
            <dt>Fibre</dt><dd>{m.fibre}</dd>
            <dt>Made</dt><dd>{m.construction}</dd>
            <dt>Weight</dt><dd>{m.weightGsm[0]} to {m.weightGsm[1]} g/m²</dd>
            <dt>Width</dt><dd>{m.widthCm[0]} to {m.widthCm[1]} cm</dd>
            <dt>Drape</dt><dd>{presetById(m.drapeId).name}: {presetById(m.drapeId).note}</dd>
            <dt>Used for</dt><dd>{m.uses.join(', ')}</dd>
            <dt>Care</dt><dd>{m.care}</dd>
          </dl>
          <p>{m.note}</p>
          <p className="sub">Shown with "{d.name}". "Use as the main fabric" also sets the drape for the fitting mirror. Typical values only: check the actual bolt.</p>
          {actions}
        </>
      );
    }
    return (
      <>
        <h2>{d.name}</h2>
        <p className="sub">{d.family} · {d.region} · one repeat {p.fmt(d.repeatMm)} wide</p>
        {big}
        <p>{d.note}</p>
        {actions}
        <p className="tags">{d.tags.map((t) => <span key={t}>{t}</span>)}</p>
      </>
    );
  };

  const editorView = () => {
    if (!editor) return null;
    return (
      <div className="lib-editor" role="dialog" aria-label="Add to my library">
        <h2>{editor.kind === 'palette' ? 'New colour palette' : editor.kind === 'print' ? 'Add a fabric photo' : editor.kind === 'trim' ? 'Add a trim photo' : 'Add a motif'}</h2>
        <label className="field">
          <span className="field-label">Name</span>
          <input value={editor.name} onChange={(e) => setEditor({ ...editor, name: e.target.value } as Editor)} data-testid="lib-ed-name" />
        </label>
        {editor.kind === 'palette' ? (
          <>
            <p className="sub">The first colour is the ground (background) of a print.</p>
            <div className="lib-ed-colors">
              {editor.colors.map((c, i) => (
                <span key={i}>
                  <input type="color" value={isHexColor(c) && c.length === 7 ? c : '#888888'} onChange={(e) => setEditor({ ...editor, colors: editor.colors.map((y, j) => (j === i ? e.target.value : y)) })} aria-label={`Colour ${i + 1}`} />
                  <button className="x" onClick={() => setEditor({ ...editor, colors: editor.colors.filter((_, j) => j !== i) })} aria-label="Remove colour">×</button>
                </span>
              ))}
              {editor.colors.length < 8 && <button onClick={() => setEditor({ ...editor, colors: [...editor.colors, '#888888'] })}>+ colour</button>}
            </div>
            <button onClick={paletteFromPhoto}>Pick colours from a photo…</button>
          </>
        ) : (
          <>
            <div className={`lib-big ${editor.kind === 'motif' ? 'motif' : editor.kind === 'trim' ? 'trim' : ''}`} style={{ backgroundImage: `url("${editor.dataUrl}")`, backgroundSize: editor.kind === 'print' ? 'cover' : 'contain' }} />
            {editor.kind === 'trim' && <p className="sub">Crop the photo to the trim, lying flat and running left to right; the top of the photo goes along the edge of the garment. It repeats along the edge.</p>}
            <label className="field">
              <span className="field-label">Tags (comma separated)</span>
              <input value={editor.tags} onChange={(e) => setEditor({ ...editor, tags: e.target.value } as Editor)} placeholder="e.g. ankara, blue, wedding" />
            </label>
            <label className="field">
              <span className="field-label">{editor.kind === 'print' ? 'Real width of the photo (one repeat), mm' : editor.kind === 'trim' ? 'Real width of the trim (top to bottom), mm' : 'Usual width on the garment, mm'}</span>
              <input
                type="number"
                min={10}
                max={2000}
                value={editor.kind === 'print' ? editor.repeatMm : editor.widthMm}
                onChange={(e) => setEditor(editor.kind === 'print' ? { ...editor, repeatMm: Number(e.target.value) || 300 } : { ...editor, widthMm: Number(e.target.value) || (editor.kind === 'trim' ? 25 : 140) })}
                data-testid="lib-ed-width"
              />
            </label>
          </>
        )}
        <div className="row">
          <button className="primary" onClick={saveEditor} data-testid="lib-ed-save">Add to my library</button>
          <button onClick={() => setEditor(null)}>Cancel</button>
        </div>
      </div>
    );
  };

  const counts = (t: LibTab) => all[t].length;
  return (
    <div className="lib-overlay" role="dialog" aria-label="Design library" data-testid="library" onMouseDown={(e) => e.target === e.currentTarget && p.onClose()}>
      <div className="lib">
        <header className="lib-head">
          <h2>Design library</h2>
          <nav className="tabs lib-tabs">
            {(Object.keys(TAB_NAMES) as LibTab[]).map((t) => (
              <button key={t} className={tab === t ? 'on' : ''} onClick={() => (setTab(t), setSelKey(null))} data-testid={`lib-tab-${t}`}>
                {TAB_NAMES[t]} <small>{counts(t)}</small>
              </button>
            ))}
          </nav>
          <input ref={searchRef} className="lib-search" type="search" placeholder={`Search ${TAB_NAMES[tab].toLowerCase()}: name, region, colour, use…`} value={query} onChange={(e) => setQuery(e.target.value)} data-testid="lib-search" />
          <select value={region} onChange={(e) => setRegion(e.target.value as Region | '')} aria-label="Region">
            <option value="">All regions</option>
            {REGIONS.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
          {tab !== 'palette' && (
            <label className="lib-cw">
              Colours
              <select value={colourway} onChange={(e) => setColourway(e.target.value)} data-testid="lib-colourway">
                <option value="">Each design's own</option>
                {palettes.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
              {preview && <span className="lib-pal small">{preview.colors.map((c, i) => <i key={i} style={{ background: c }} />)}</span>}
            </label>
          )}
          <button className="x" onClick={p.onClose} aria-label="Close library">×</button>
        </header>
        <div className="lib-body">
          <div className="lib-grid">
            {tab === 'palette' && <button className="lib-card add" onClick={() => setEditor({ kind: 'palette', name: 'My palette', colors: ['#f2ead6', '#1d3b6b', '#e0662a', '#f4c542'] })} data-testid="lib-add-palette">+<b>New palette</b><small>or from a photo</small></button>}
            {tab === 'print' && <button className="lib-card add" onClick={() => startPhoto('print')}>+<b>Add fabric photo</b><small>your own print</small></button>}
            {tab === 'motif' && <button className="lib-card add" onClick={() => startPhoto('motif')}>+<b>Add motif image</b><small>PNG with transparency works best</small></button>}
            {tab === 'trim' && <button className="lib-card add" onClick={() => startPhoto('trim')} data-testid="lib-add-trim">+<b>Add trim photo</b><small>braid, lace or ribbon you bought</small></button>}
            {items.map(card)}
          </div>
          <aside className="lib-detail">{editor ? editorView() : details(sel)}</aside>
        </div>
        <footer className="lib-foot">
          <span className="sub">
            All prints, motifs, embroidery and trims here are original designs drawn by the app in the style of each tradition, not copies of branded prints. Your own photos and palettes are kept on this computer.
          </span>
          <button onClick={importLibrary}>Import library…</button>
          <button onClick={exportLibrary} disabled={!p.user.palettes.length && !p.user.prints.length && !p.user.motifs.length && !p.user.trims?.length}>Export my library…</button>
        </footer>
      </div>
    </div>
  );
}
