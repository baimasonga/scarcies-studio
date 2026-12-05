// The collections window: a designer's seasonal lines. Each has a mood board
// (photos, cloth, colour chips, notes and the designs, dragged about freely),
// a palette taken from the board, and the line itself: the looks in running
// order with their colourways, cloth, sizes and price. Rules in core/collections.ts.

import { PointerEvent as RPointerEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  BOARD_H,
  BOARD_W,
  BoardItem,
  Collection,
  LOOK_STATUSES,
  Look,
  LookStatus,
  SEASONS,
  Shelf,
  addItem,
  newItemId,
  stamp,
  cid,
  colourName,
  extractPalette,
  dedupeColours,
  itemSrc,
  lookNumber,
  moveLook,
  newCollection,
  placeItem,
  removeItem,
  removeLook,
  suggestColourways,
  tidyBoard,
  toFront,
} from '../../core/collections';
import { money } from '../../core/clients';

export type CollectionsTab = 'board' | 'line';

export interface Swatch {
  name: string;
  src: string;
}

interface Props {
  shelf: Shelf;
  /** a new shelf, or a change to make to the latest one (for work that finishes later, like loading a photo) */
  onChange(s: Shelf | ((s: Shelf) => Shelf)): void;
  /** the design open in the studio, as a look (null while the mirror is not ready) */
  onAddDesign(collectionId: string): void;
  /** the cloth and sketches in the open design */
  swatches: Swatch[];
  sketches: Swatch[];
  /** read a picture, made small enough to keep */
  loadPicture(file?: File): Promise<string | null>;
  currency: string;
  clientNames: string[];
  onPrintBook(c: Collection, o: { showPrices: boolean; lineOnly: boolean }): Promise<void>;
  onClientSheet(c: Collection, look: Look, client: string, showPrices: boolean): Promise<void>;
  onSave(): void;
  onOpen(): void;
  initial?: { id?: string; tab?: CollectionsTab; print?: boolean };
  onClose(): void;
}

/** A small copy of a picture's pixels, for picking its colours. */
function pixelsOf(src: string, size = 48): Promise<Uint8ClampedArray | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const k = size / Math.max(img.width, img.height, 1);
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * k));
      c.height = Math.max(1, Math.round(img.height * k));
      const g = c.getContext('2d');
      if (!g) return resolve(null);
      g.drawImage(img, 0, 0, c.width, c.height);
      resolve(g.getImageData(0, 0, c.width, c.height).data);
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

const NOTE_COLOURS = ['#fff3b8', '#ffd9cf', '#d9ecff', '#e2f4d8'];

export function CollectionsWindow(props: Props) {
  const { shelf, onChange, onClose } = props;
  const [currentId, setCurrentId] = useState<string | null>(props.initial?.id ?? shelf.collections[shelf.collections.length - 1]?.id ?? null);
  const [tab, setTab] = useState<CollectionsTab>(props.initial?.tab ?? 'board');
  const [sel, setSel] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [picker, setPicker] = useState<'cloth' | 'sketch' | null>(null);
  const [busy, setBusy] = useState(false);
  const [printOpen, setPrintOpen] = useState(!!props.initial?.print);
  const [showPrices, setShowPrices] = useState(true);
  const [clientFor, setClientFor] = useState<{ lookId: string; name: string } | null>(null);
  const [printing, setPrinting] = useState<string | null>(null);
  const run = async (what: string, f: () => Promise<void>) => {
    setPrinting(what);
    try {
      await f();
    } finally {
      setPrinting(null);
    }
  };
  const c = shelf.collections.find((x) => x.id === currentId) ?? null;
  const set = (next: Collection) => onChange({ ...shelf, collections: shelf.collections.map((x) => (x.id === next.id ? { ...next, updatedAt: stamp() } : x)) });

  const create = () => {
    const n = newCollection(`Collection ${shelf.collections.length + 1}`);
    onChange({ ...shelf, collections: [...shelf.collections, n] });
    setCurrentId(n.id);
    setTab('board');
  };
  const remove = (id: string) => {
    const rest = shelf.collections.filter((x) => x.id !== id);
    onChange({ ...shelf, collections: rest });
    setCurrentId(rest[rest.length - 1]?.id ?? null);
  };

  // the board fits the space it has, keeping its shape
  const wrap = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const fit = () => setScale(Math.max(0.2, Math.min((el.clientWidth - 2) / BOARD_W, (el.clientHeight - 2) / BOARD_H)));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [tab, currentId]);

  // drag to move, the corner to resize (pictures keep their shape)
  const drag = useRef<{ id: string; mode: 'move' | 'size'; x: number; y: number; it: BoardItem; base: Collection } | null>(null);
  const down = (e: RPointerEvent, it: BoardItem, mode: 'move' | 'size') => {
    if (!c || editing === it.id) return;
    e.stopPropagation();
    e.preventDefault();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const base = toFront(c, it.id);
    set(base);
    setSel(it.id);
    drag.current = { id: it.id, mode, x: e.clientX, y: e.clientY, it, base };
  };
  const moveP = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.x) / scale;
    const dy = (e.clientY - d.y) / scale;
    if (d.mode === 'move') set(placeItem(d.base, d.id, { x: d.it.x + dx, y: d.it.y + dy }));
    else {
      const keep = d.it.kind === 'image' || d.it.kind === 'look' || d.it.kind === 'swatch';
      const w = d.it.w + dx;
      set(placeItem(d.base, d.id, { w, h: keep ? (w * d.it.h) / d.it.w : d.it.h + dy }));
    }
  };
  const up = () => (drag.current = null);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement)?.tagName ?? '');
      if (e.key === 'Escape') {
        e.preventDefault();
        if (picker) setPicker(null);
        else if (clientFor) setClientFor(null);
        else if (printOpen) setPrintOpen(false);
        else if (editing) setEditing(null);
        else if (sel) setSel(null);
        else onClose();
      } else if (!typing && c && sel && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        set(removeItem(c, sel));
        setSel(null);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const add = (item: Omit<BoardItem, 'id' | 'z' | 'x' | 'y'>) => {
    if (!c) return;
    // applied to the shelf as it is when this runs: photos that finish loading together all stay
    const id = newItemId();
    const cId = c.id;
    onChange((s) => ({ ...s, collections: s.collections.map((x) => (x.id === cId ? { ...addItem(x, item, id).collection, updatedAt: stamp() } : x)) }));
    setSel(id);
  };
  const sizeOf = (src: string): Promise<{ w: number; h: number }> =>
    new Promise((res) => {
      const i = new Image();
      i.onload = () => res({ w: i.width || 1, h: i.height || 1 });
      i.onerror = () => res({ w: 1, h: 1 });
      i.src = src;
    });
  const addPicture = async (src: string, kind: 'image' | 'swatch', text?: string) => {
    const s = await sizeOf(src);
    const long = kind === 'swatch' ? 220 : 340;
    const k = long / Math.max(s.w, s.h);
    add({ kind, src, w: Math.round(s.w * k), h: Math.round(s.h * k), text });
  };
  const addPhoto = async (file?: File) => {
    const src = await props.loadPicture(file);
    if (src) await addPicture(src, 'image');
  };
  const takePalette = async () => {
    if (!c) return;
    setBusy(true);
    try {
      const chips = c.board.filter((i) => i.kind === 'colour' && i.colour).map((i) => i.colour!);
      const found: string[] = [];
      for (const it of c.board) {
        const src = itemSrc(c, it);
        if (!src) continue;
        const px = await pixelsOf(src);
        if (px) found.push(...extractPalette(px, it.kind === 'look' ? 4 : 5).slice(0, 3));
      }
      set({ ...c, palette: dedupeColours([...chips, ...found], 40).slice(0, 8) });
    } finally {
      setBusy(false);
    }
  };
  const setLook = (l: Look) => c && set({ ...c, looks: c.looks.map((x) => (x.id === l.id ? l : x)) });

  const selItem = c?.board.find((i) => i.id === sel) ?? null;

  return (
    <div className="lib-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="lib wsdlg coldlg" role="dialog" aria-label="Collections" data-testid="collections">
        <div className="lib-head">
          <h2>Collections</h2>
          {c && (
            <div className="seg">
              <button className={tab === 'board' ? 'on' : ''} onClick={() => setTab('board')} data-testid="col-tab-board">
                Mood board
              </button>
              <button className={tab === 'line' ? 'on' : ''} onClick={() => setTab('line')} data-testid="col-tab-line">
                The line ({c.looks.length} looks)
              </button>
            </div>
          )}
          <span className="spacer" />
          {c && (
            <button className={printOpen ? 'on' : ''} onClick={() => setPrintOpen(!printOpen)} data-testid="col-lookbook">
              Lookbook…
            </button>
          )}
          <button onClick={props.onSave}>Save to a file…</button>
          <button onClick={props.onOpen}>Open a file…</button>
          <button className="x" onClick={onClose} aria-label="Close collections">
            ×
          </button>
        </div>

        {c && printOpen && (
          <div className="col-print" data-testid="col-print">
            <h3>Print the lookbook</h3>
            <p className="sub">A4 pages: a cover with the mood board and palette, one page for each of the {c.looks.length} looks, then a line sheet with every look on it.</p>
            <label>
              Studio name on the pages
              <input value={shelf.studio ?? ''} onChange={(e) => onChange({ ...shelf, studio: e.target.value })} placeholder="e.g. Scarcies Couture, Freetown" data-testid="col-studio" />
            </label>
            <label className="row">
              <input type="checkbox" checked={showPrices} onChange={(e) => setShowPrices(e.target.checked)} /> Show prices
            </label>
            <div className="ws-row">
              <button className="primary" disabled={!!printing} onClick={() => run('book', () => props.onPrintBook(c, { showPrices, lineOnly: false }))} data-testid="col-print-book">
                {printing === 'book' ? 'Making…' : 'Lookbook PDF'}
              </button>
              <button disabled={!!printing || !c.looks.length} onClick={() => run('line', () => props.onPrintBook(c, { showPrices, lineOnly: true }))} data-testid="col-print-line">
                {printing === 'line' ? 'Making…' : 'Line sheet only'}
              </button>
            </div>
            <p className="sub">For one client, use "Client sheet" on a look in the line: they tick a colourway and sign.</p>
          </div>
        )}

        <div className="col-body">
          <nav className="col-list">
            <button className="primary wide" onClick={create} data-testid="col-new">
              New collection
            </button>
            {shelf.collections.map((x) => (
              <button key={x.id} className={`col-item${x.id === currentId ? ' on' : ''}`} onClick={() => (setCurrentId(x.id), setSel(null))}>
                <span className="col-mini">
                  {x.palette.slice(0, 6).map((p) => (
                    <i key={p} style={{ background: p }} />
                  ))}
                </span>
                <b>{x.name}</b>
                <small>
                  {x.season} · {x.looks.length} looks
                </small>
              </button>
            ))}
            {!shelf.collections.length && <p className="sub">A collection is a line you are planning: a mood board for the feeling, then the looks.</p>}
          </nav>

          {!c && (
            <div className="col-empty">
              <h3>No collection yet</h3>
              <p className="sub">Start one for the season you are planning. Pin photos, cloth and colours on its mood board, then add your designs to the line.</p>
              <button className="primary" onClick={create}>
                Start a collection
              </button>
            </div>
          )}

          {c && (
            <div className="col-main">
              <div className="col-meta">
                <input className="col-name" value={c.name} onChange={(e) => set({ ...c, name: e.target.value })} aria-label="Collection name" data-testid="col-name" />
                <input list="col-seasons" value={c.season} onChange={(e) => set({ ...c, season: e.target.value })} aria-label="Season" placeholder="Season" />
                <datalist id="col-seasons">
                  {SEASONS.map((s) => (
                    <option key={s} value={`${s} ${new Date().getFullYear() + 1}`} />
                  ))}
                </datalist>
                <input
                  className="col-theme"
                  value={c.theme}
                  onChange={(e) => set({ ...c, theme: e.target.value })}
                  placeholder="The story in a line: e.g. indigo dyers of Abeokuta, at night"
                  aria-label="Theme"
                />
                <button className="link danger" onClick={() => window.confirm?.(`Delete ${c.name}?`) !== false && remove(c.id)}>
                  Delete
                </button>
              </div>
              <div className="col-palette" data-testid="col-palette">
                <span className="sub">Palette</span>
                {c.palette.map((p) => (
                  <button
                    key={p}
                    className="col-chip"
                    style={{ background: p }}
                    title={`${colourName(p)} ${p}. Click to take it off.`}
                    onClick={() => set({ ...c, palette: c.palette.filter((x) => x !== p) })}
                  />
                ))}
                <label className="col-chip add" title="Add a colour">
                  +
                  <input type="color" onChange={(e) => !c.palette.includes(e.target.value) && set({ ...c, palette: [...c.palette, e.target.value] })} />
                </label>
                <button onClick={takePalette} disabled={busy || !c.board.length} data-testid="col-take-palette">
                  {busy ? 'Looking…' : 'Take colours from the board'}
                </button>
              </div>

              {tab === 'board' && (
                <>
                  <div className="ws-toolbar col-tools">
                    <button onClick={() => addPhoto()} data-testid="col-add-photo">
                      Photo…
                    </button>
                    <button onClick={() => setPicker(picker === 'cloth' ? null : 'cloth')} disabled={!props.swatches.length}>
                      Cloth from this design
                    </button>
                    <button onClick={() => setPicker(picker === 'sketch' ? null : 'sketch')} disabled={!props.sketches.length}>
                      Sketch
                    </button>
                    <button
                      onClick={() => add({ kind: 'colour', w: 120, h: 150, colour: c.palette[c.board.filter((i) => i.kind === 'colour').length % Math.max(1, c.palette.length)] ?? '#1d3b6b' })}
                      data-testid="col-add-colour"
                    >
                      Colour chip
                    </button>
                    <button onClick={() => (add({ kind: 'note', w: 240, h: 150, text: '', colour: NOTE_COLOURS[c.board.length % NOTE_COLOURS.length] }), setEditing('new'))} data-testid="col-add-note">
                      Note
                    </button>
                    <button className="primary" onClick={() => props.onAddDesign(c.id)} data-testid="col-add-design">
                      Add this design to the line
                    </button>
                    <span className="spacer" />
                    {selItem && (
                      <>
                        {selItem.kind === 'colour' && (
                          <input type="color" value={selItem.colour} onChange={(e) => set(placeItem(c, selItem.id, { colour: e.target.value }))} aria-label="Chip colour" />
                        )}
                        <button onClick={() => set(placeItem(c, selItem.id, { rot: ((selItem.rot ?? 0) + 5) % 360 }))} title="Tilt">
                          ↻
                        </button>
                        <button className="link danger" onClick={() => (set(removeItem(c, selItem.id)), setSel(null))}>
                          Take off
                        </button>
                      </>
                    )}
                    <button onClick={() => set(tidyBoard(c))} disabled={!c.board.length}>
                      Tidy
                    </button>
                  </div>
                  {picker && (
                    <div className="col-picker">
                      {(picker === 'cloth' ? props.swatches : props.sketches).map((s, i) => (
                        <button key={i} onClick={() => (addPicture(s.src, picker === 'cloth' ? 'swatch' : 'image', s.name), setPicker(null))} title={s.name}>
                          <img src={s.src} alt="" />
                          <small>{s.name}</small>
                        </button>
                      ))}
                    </div>
                  )}
                  <div
                    className="col-boardwrap"
                    ref={wrap}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      for (const f of Array.from(e.dataTransfer.files)) if (f.type.startsWith('image/')) addPhoto(f);
                    }}
                  >
                    <div
                      className="col-board"
                      style={{ width: BOARD_W * scale, height: BOARD_H * scale }}
                      onPointerDown={() => (setSel(null), setEditing(null))}
                      onPointerMove={moveP}
                      onPointerUp={up}
                      data-testid="col-board"
                    >
                      <div style={{ width: BOARD_W, height: BOARD_H, transform: `scale(${scale})`, transformOrigin: '0 0', position: 'relative' }}>
                        {[...c.board]
                          .sort((a, b) => a.z - b.z)
                          .map((it) => {
                            const src = itemSrc(c, it);
                            const look = it.lookId ? c.looks.find((l) => l.id === it.lookId) : undefined;
                            const isEditing = editing === it.id || (editing === 'new' && it.id === sel && it.kind === 'note');
                            return (
                              <div
                                key={it.id}
                                className={`col-it ${it.kind}${sel === it.id ? ' sel' : ''}`}
                                style={{
                                  left: it.x,
                                  top: it.y,
                                  width: it.w,
                                  height: it.h,
                                  zIndex: it.z,
                                  transform: it.rot ? `rotate(${it.rot}deg)` : undefined,
                                  background: it.kind === 'colour' || it.kind === 'note' ? it.colour : undefined,
                                }}
                                onPointerDown={(e) => down(e, it, 'move')}
                                onDoubleClick={() => it.kind === 'note' && setEditing(it.id)}
                                data-testid={`col-it-${it.kind}`}
                              >
                                {src && <img src={src} alt={it.text ?? ''} draggable={false} />}
                                {it.kind === 'colour' && (
                                  <span className="col-cap">
                                    {colourName(it.colour ?? '#000000')}
                                    <br />
                                    {it.colour}
                                  </span>
                                )}
                                {it.kind === 'note' &&
                                  (isEditing ? (
                                    <textarea
                                      autoFocus
                                      value={it.text ?? ''}
                                      onChange={(e) => set(placeItem(c, it.id, { text: e.target.value }))}
                                      onBlur={() => setEditing(null)}
                                      onPointerDown={(e) => e.stopPropagation()}
                                    />
                                  ) : (
                                    <p>{it.text || 'Double-click to write'}</p>
                                  ))}
                                {(it.kind === 'look' || it.kind === 'swatch') && <span className="col-label">{it.kind === 'look' && look ? `${lookNumber(c, look.id)}. ${look.name}` : it.text}</span>}
                                <span className="col-size" onPointerDown={(e) => down(e, it, 'size')} />
                              </div>
                            );
                          })}
                        {!c.board.length && (
                          <div className="col-hint">
                            <h3>An empty mood board</h3>
                            <p>Drop photos here, or add cloth, colour chips, notes and your designs from the bar above. Drag to move, the corner to resize, Delete to take off.</p>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </>
              )}

              {tab === 'line' && (
                <div className="col-line">
                  <div className="ws-toolbar">
                    <button className="primary" onClick={() => props.onAddDesign(c.id)}>
                      Add this design to the line
                    </button>
                    <span className="sub">The looks in running order. The lookbook prints them in this order.</span>
                  </div>
                  <div className="col-looks">
                    {c.looks.map((l, i) => (
                      <article key={l.id} className="col-look" data-testid="col-look">
                        <div className="col-lookpic">{l.image ? <img src={l.image} alt={l.name} /> : <span className="sub">No picture</span>}</div>
                        <div className="col-lookbody">
                          <div className="ws-row">
                            <b className="col-num">{i + 1}</b>
                            <input value={l.name} onChange={(e) => setLook({ ...l, name: e.target.value })} aria-label="Look name" />
                            <select value={l.status} onChange={(e) => setLook({ ...l, status: e.target.value as LookStatus })} aria-label="Status">
                              {LOOK_STATUSES.map((s) => (
                                <option key={s}>{s}</option>
                              ))}
                            </select>
                          </div>
                          <small className="sub">
                            {l.garment}
                            {l.project ? ` · ${l.project}` : ''}
                          </small>
                          <div className="ws-row">
                            <label>
                              Sizes
                              <input value={l.sizes ?? ''} onChange={(e) => setLook({ ...l, sizes: e.target.value })} placeholder="S to XXL" />
                            </label>
                            <label>
                              Price
                              <input type="number" min={0} value={l.price ?? ''} onChange={(e) => setLook({ ...l, price: e.target.value === '' ? undefined : Math.max(0, +e.target.value) })} />
                            </label>
                            {l.price ? <span className="sub">{money(l.price, props.currency)}</span> : null}
                          </div>
                          {!!l.fabrics.length && (
                            <div className="col-fabs">
                              {l.fabrics.map((f, k) => (
                                <span key={k} title={f.name}>
                                  {f.swatch && <img src={f.swatch} alt="" />}
                                  {f.name}
                                </span>
                              ))}
                            </div>
                          )}
                          <div className="col-ways">
                            <span className="sub">Colourways</span>
                            {l.colourways.map((w) => (
                              <span key={w.id} className="col-way" title={w.colours.map(colourName).join(', ')}>
                                {w.colours.map((x, k) => (
                                  <i key={k} style={{ background: x }} />
                                ))}
                                <input
                                  style={{ width: `${Math.max(6, w.name.length + 1)}ch` }}
                                  value={w.name}
                                  onChange={(e) => setLook({ ...l, colourways: l.colourways.map((y) => (y.id === w.id ? { ...y, name: e.target.value } : y)) })}
                                  aria-label="Colourway name"
                                />
                                <button className="mini" onClick={() => setLook({ ...l, colourways: l.colourways.filter((y) => y.id !== w.id) })} aria-label="Remove colourway">
                                  ×
                                </button>
                              </span>
                            ))}
                            <button
                              className="mini"
                              disabled={!c.palette.length}
                              onClick={() => setLook({ ...l, colourways: suggestColourways(c.palette, 3) })}
                              title="From the collection's palette"
                              data-testid="col-ways"
                            >
                              {l.colourways.length ? 'Suggest again' : 'Suggest from the palette'}
                            </button>
                            {c.palette.length > 0 && (
                              <button className="mini" onClick={() => setLook({ ...l, colourways: [...l.colourways, { id: cid('cw'), name: 'Palette', colours: c.palette.slice(0, 5) }] })}>
                                + the palette
                              </button>
                            )}
                          </div>
                          {clientFor?.lookId === l.id && (
                            <div className="ws-row col-clientrow">
                              <input
                                list="col-clients"
                                value={clientFor.name}
                                onChange={(e) => setClientFor({ ...clientFor, name: e.target.value })}
                                placeholder="Client's name"
                                autoFocus
                                data-testid="col-client-name"
                              />
                              <datalist id="col-clients">
                                {props.clientNames.map((n) => (
                                  <option key={n} value={n} />
                                ))}
                              </datalist>
                              <button
                                className="primary mini"
                                disabled={!!printing}
                                onClick={() => run('client', () => props.onClientSheet(c, l, clientFor.name, showPrices)).then(() => setClientFor(null))}
                                data-testid="col-client-print"
                              >
                                {printing === 'client' ? 'Making…' : 'Print sheet'}
                              </button>
                            </div>
                          )}
                          <textarea value={l.notes ?? ''} onChange={(e) => setLook({ ...l, notes: e.target.value })} placeholder="Notes: the cloth to buy, the embroidery, the fitting" />
                          <div className="ws-row">
                            <button className="mini" disabled={i === 0} onClick={() => set(moveLook(c, l.id, -1))} aria-label="Earlier">
                              ‹ earlier
                            </button>
                            <button className="mini" disabled={i === c.looks.length - 1} onClick={() => set(moveLook(c, l.id, 1))} aria-label="Later">
                              later ›
                            </button>
                            <button className="mini" onClick={() => setClientFor(clientFor?.lookId === l.id ? null : { lookId: l.id, name: '' })} data-testid="col-client-sheet">
                              Client sheet…
                            </button>
                            <span className="spacer" />
                            <button className="link danger" onClick={() => set(removeLook(c, l.id))}>
                              Take out of the line
                            </button>
                          </div>
                        </div>
                      </article>
                    ))}
                    {!c.looks.length && (
                      <p className="sub">No looks yet. Open a design in the studio and press "Add this design to the line": its picture from the fit mirror, cloth and sizes come with it.</p>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
