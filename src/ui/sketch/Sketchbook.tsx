// The Sketch workspace: a fashion designer's sketchbook. Draw over a croquis
// (a fashion figure), the client's own figure or a flat template with pencil,
// fine liner, marker and soft brush; fill shapes with colour or a fabric print;
// work in layers (colour under the lines, a rough sketch to hide later); keep
// several pages (front view, back view, flats); export a page as a picture.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import type { Asset } from '../../core/project';
import type { Measurements } from '../../core/measurements';
import { BRUSHES, BrushId, FIGURES, FigureId, PAGE_H, PAGE_W, SKETCH_COLOURS, SKIN_TONES, SketchBook, SketchLayer, SketchPage, emptyBook, newLayer, newPage } from '../../core/sketch';
import { figureFor } from './croquis';
import { floodMask } from './floodFill';
import { saveBytes } from '../../platform';

export interface SketchbookProps {
  book: SketchBook | undefined;
  measurements: Measurements;
  fabrics: Asset[];
  projectName: string;
  onChange(book: SketchBook, label: string, key?: string): void;
  onNotice(text: string, kind?: 'info' | 'warn'): void;
  onDrew?(): void;
  /** set to a function that puts strokes still waiting to be saved into the project and returns the book (undefined if none) */
  flushRef?: MutableRefObject<(() => SketchBook | undefined) | null>;
}

type Pt = { x: number; y: number; p: number };
type PixelOp = { kind: 'pixels'; page: string; layer: string; x: number; y: number; before: ImageData; after: ImageData };
type PageOp = { kind: 'page'; page: string; before: SketchPage; after: SketchPage; label: string };
type Op = PixelOp | PageOp;

const ICONS: Record<BrushId, string> = {
  pencil: 'M4 20l2-6L16.5 3.5a2 2 0 013 3L9 17zM6 14l4 4M4 20l2.5-.8',
  ink: 'M5 19l1-4L15 6l3 3-9 9zM15 6l2-2 3 3-2 2M5 19c3 1 6 1 10-1',
  marker: 'M7 21h6M8.5 17.5l-1 3.5h5l-1-3.5M8 17.5h6V9l-3-5-3 5z',
  brush: 'M14 4l6 6-7 7-6-6zM7 11c-3 1-3 5-4 8 3-1 7-1 8-4',
  eraser: 'M8 20h12M4.5 14.5l9-9 6 6-8.5 8.5H9z M9 10l6 6',
  fill: 'M4.5 11.5l6.5-6.5 7.5 7.5-6.5 6.5zM4.5 11.5h14M19.5 15c1 1.6 1.8 2.9 1.8 3.8a1.8 1.8 0 01-3.6 0c0-.9.8-2.2 1.8-3.8',
  line: 'M4 20L20 4M4 20h3M20 4v3',
  picker: 'M14 4l6 6M12 6l6 6M16 8L6 18l-2 2 2-2-1-1 10-10M6 18l1 1',
};

const DEFAULT_OPACITY: Record<BrushId, number> = { pencil: 0.75, ink: 1, marker: 0.55, brush: 0.6, eraser: 1, fill: 1, line: 1, picker: 1 };

export function Sketchbook(props: SketchbookProps) {
  const fallback = useMemo(() => emptyBook(), []);
  const book = props.book ?? fallback;
  const bookRef = useRef(book);
  bookRef.current = book;
  const [pageId, setPageId] = useState(book.pages[0].id);
  const page = book.pages.find((p) => p.id === pageId) ?? book.pages[0];
  const [layerId, setLayerId] = useState(page.layers[page.layers.length - 1].id);
  const layer = page.layers.find((l) => l.id === layerId) ?? page.layers[page.layers.length - 1];
  const [brush, setBrush] = useState<BrushId>('pencil');
  const [colour, setColour] = useState('#1b1b1b');
  const [sizes, setSizes] = useState<Record<string, number>>(() => Object.fromEntries(BRUSHES.map((b) => [b.id, b.size])));
  const [opacities, setOpacities] = useState<Record<string, number>>(() => ({ ...DEFAULT_OPACITY }));
  const [symmetry, setSymmetry] = useState(false);
  const [fillWith, setFillWith] = useState<string>('colour');
  const [printScale, setPrintScale] = useState(1);
  const [view, setView] = useState({ s: 0.5, tx: 40, ty: 20 });
  const [spaceDown, setSpaceDown] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [, bump] = useState(0);
  const stage = useRef<HTMLDivElement>(null);
  const canvases = useRef(new Map<string, HTMLCanvasElement>());
  const live = useRef<HTMLCanvasElement>(null);
  const figureSvg = useRef<SVGSVGElement>(null);
  const loaded = useRef(new Map<string, string | undefined>());
  const history = useRef(new Map<string, { undo: Op[]; redo: Op[] }>());
  const stroke = useRef<{ pts: Pt[]; before: HTMLCanvasElement; box: [number, number, number, number]; pan?: { x: number; y: number; v: typeof view }; lastT: number } | null>(null);
  const pending = useRef(new Set<string>());
  const saveTimer = useRef<number | null>(null);
  const fitted = useRef(false);
  const size = sizes[brush] ?? 4;
  const opacity = opacities[brush] ?? 1;
  const hist = () => {
    let h = history.current.get(page.id);
    if (!h) history.current.set(page.id, (h = { undo: [], redo: [] }));
    return h;
  };
  const figure = useMemo(() => figureFor(page.figure, props.measurements), [page.figure, props.measurements]);

  // ---------- the book in the project ----------
  const writePage = (pg: SketchPage, label: string, key?: string) => {
    const b = bookRef.current;
    const next = { pages: b.pages.some((p) => p.id === pg.id) ? b.pages.map((p) => (p.id === pg.id ? pg : p)) : [...b.pages, pg] };
    bookRef.current = next;
    props.onChange(next, label, key);
  };
  /** a change to the page's layers or figure: one undo step in the sketchbook */
  const changePage = (fn: (pg: SketchPage) => SketchPage, label: string) => {
    flush();
    const before = bookRef.current.pages.find((p) => p.id === page.id)!;
    const after = fn(before);
    hist().undo.push({ kind: 'page', page: page.id, before, after, label });
    hist().redo = [];
    writePage(after, label);
  };
  /** pictures go into the project a moment after drawing stops (one undo step in the project for a run of strokes).
   * Returns the book with them in, or undefined when nothing was waiting. */
  const flush = (): SketchBook | undefined => {
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = null;
    if (!pending.current.size) return undefined;
    const b = bookRef.current;
    let changed: SketchPage | undefined;
    const pages = b.pages.map((pg) => {
      if (!pg.layers.some((l) => pending.current.has(l.id))) return pg;
      const layers = pg.layers.map((l) => {
        if (!pending.current.has(l.id)) return l;
        const c = canvases.current.get(l.id);
        if (!c) return l;
        const png = c.toDataURL('image/png');
        loaded.current.set(l.id, png);
        return { ...l, png };
      });
      return (changed = { ...pg, layers });
    });
    pending.current.clear();
    if (!changed) return undefined;
    const next = { pages };
    bookRef.current = next;
    props.onChange(next, 'Sketch: drawing', `sketch-${changed.id}`);
    return next;
  };
  const scheduleSave = (id: string) => {
    pending.current.add(id);
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(flush, 500);
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;
  // a layout cleanup runs before React lets go of the canvases, so strokes made just before leaving Sketch are kept
  useLayoutEffect(() => () => void flushRef.current(), []);
  // File > Save asks for the waiting strokes too
  useEffect(() => {
    if (!props.flushRef) return;
    const r = props.flushRef;
    r.current = () => flushRef.current();
    return () => void (r.current = null);
  }, [props.flushRef]);

  // pictures from the project into the layer canvases (opening a project, undo in the project, another page)
  useEffect(() => {
    for (const l of page.layers) {
      const c = canvases.current.get(l.id);
      if (!c || pending.current.has(l.id)) continue;
      if (loaded.current.get(l.id) === l.png && c.dataset.loaded === '1') continue;
      loaded.current.set(l.id, l.png);
      c.dataset.loaded = '1';
      const ctx = c.getContext('2d')!;
      ctx.clearRect(0, 0, PAGE_W, PAGE_H);
      if (l.png) {
        const img = new Image();
        img.onload = () => loaded.current.get(l.id) === l.png && (ctx.clearRect(0, 0, PAGE_W, PAGE_H), ctx.drawImage(img, 0, 0));
        img.src = l.png;
      }
    }
  });

  // fit the page in the window once
  useEffect(() => {
    const el = stage.current;
    if (!el || fitted.current) return;
    const fit = () => {
      const r = el.getBoundingClientRect();
      if (r.width < 50) return;
      const s = Math.min((r.width - 40) / PAGE_W, (r.height - 30) / PAGE_H);
      setView({ s, tx: (r.width - PAGE_W * s) / 2, ty: 15 });
      fitted.current = true;
    };
    fit();
    const ro = new ResizeObserver(() => !fitted.current && fit());
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const fitPage = () => {
    const r = stage.current!.getBoundingClientRect();
    const s = Math.min((r.width - 40) / PAGE_W, (r.height - 30) / PAGE_H);
    setView({ s, tx: (r.width - PAGE_W * s) / 2, ty: 15 });
  };

  // wheel zooms round the pointer
  useEffect(() => {
    const el = stage.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const sx = e.clientX - r.left, sy = e.clientY - r.top;
      setView((v) => {
        const s = Math.min(4, Math.max(0.1, v.s * Math.exp(-e.deltaY * 0.0015)));
        const k = s / v.s;
        return { s, tx: sx - (sx - v.tx) * k, ty: sy - (sy - v.ty) * k };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // ---------- undo ----------
  const undo = () => {
    flush();
    const h = hist();
    const op = h.undo.pop();
    if (!op) return;
    h.redo.push(op);
    apply(op, 'before');
  };
  const redo = () => {
    flush();
    const h = hist();
    const op = h.redo.pop();
    if (!op) return;
    h.undo.push(op);
    apply(op, 'after');
  };
  const apply = (op: Op, which: 'before' | 'after') => {
    if (op.kind === 'page') return writePage(op[which], `Sketch: ${which === 'before' ? 'undo' : 'redo'} ${op.label.toLowerCase()}`);
    const c = canvases.current.get(op.layer);
    if (!c) return;
    c.getContext('2d')!.putImageData(op[which], op.x, op.y);
    scheduleSave(op.layer);
    bump((x) => x + 1);
  };
  const record = (layerId: string, before: HTMLCanvasElement, box: [number, number, number, number]) => {
    const c = canvases.current.get(layerId)!;
    const x = Math.max(0, Math.floor(box[0])), y = Math.max(0, Math.floor(box[1]));
    const w = Math.min(PAGE_W, Math.ceil(box[2])) - x, h = Math.min(PAGE_H, Math.ceil(box[3])) - y;
    if (w <= 0 || h <= 0) return;
    const op: PixelOp = { kind: 'pixels', page: page.id, layer: layerId, x, y, before: before.getContext('2d')!.getImageData(x, y, w, h), after: c.getContext('2d')!.getImageData(x, y, w, h) };
    const hh = hist();
    hh.undo.push(op);
    if (hh.undo.length > 40) hh.undo.shift();
    hh.redo = [];
    bump((n) => n + 1);
  };

  // ---------- keys ----------
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
      const mod = e.ctrlKey || e.metaKey;
      if (e.code === 'Space') (setSpaceDown(true), e.preventDefault());
      if (mod && e.key.toLowerCase() === 'z') (e.preventDefault(), e.shiftKey ? redo() : undo());
      else if (mod && e.key.toLowerCase() === 'y') (e.preventDefault(), redo());
      else if (!mod && !e.altKey) {
        const b = BRUSHES.find((x) => x.key.toLowerCase() === e.key.toLowerCase());
        if (b) setBrush(b.id);
        else if (e.key === '[') setSizes((s) => ({ ...s, [brush]: Math.max(1, Math.round((s[brush] ?? 4) * 0.8)) }));
        else if (e.key === ']') setSizes((s) => ({ ...s, [brush]: Math.min(200, Math.round((s[brush] ?? 4) * 1.25) + 1) }));
        else if (e.key === 's' || e.key === 'S') setSymmetry((x) => !x);
      }
    };
    const up = (e: KeyboardEvent) => e.code === 'Space' && setSpaceDown(false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => (window.removeEventListener('keydown', down), window.removeEventListener('keyup', up));
  });

  // ---------- drawing ----------
  const toPage = (e: { clientX: number; clientY: number }) => {
    const r = stage.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left - view.tx) / view.s, y: (e.clientY - r.top - view.ty) / view.s };
  };
  const widthAt = (b: BrushId, p: Pt, speed: number) => {
    const s = size;
    if (b === 'pencil') return s * (0.5 + 0.9 * p.p);
    if (b === 'ink') return Math.max(0.6, s * (0.35 + 0.9 * p.p) * Math.max(0.45, 1.15 - speed * 0.25));
    return s;
  };
  const ctxFor = (b: BrushId) => (b === 'eraser' ? canvases.current.get(layer.id)!.getContext('2d')! : live.current!.getContext('2d')!);
  const segment = (ctx: CanvasRenderingContext2D, b: BrushId, a: Pt, c: { x: number; y: number }, z: Pt, w: number, mirror: boolean) => {
    const X = (x: number) => (mirror ? PAGE_W - x : x);
    if (b === 'brush') {
      // soft dabs along the segment
      const d = Math.hypot(z.x - a.x, z.y - a.y);
      const step = Math.max(1, w * 0.15);
      for (let t = 0; t <= d; t += step) {
        const x = X(a.x + ((z.x - a.x) * t) / (d || 1)), y = a.y + ((z.y - a.y) * t) / (d || 1);
        const r = (w / 2) * (0.6 + 0.4 * z.p);
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, hexA(colour, 0.16));
        g.addColorStop(1, hexA(colour, 0));
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
      }
      return;
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = w;
    ctx.strokeStyle = b === 'eraser' ? '#000' : colour;
    ctx.beginPath();
    ctx.moveTo(X(a.x), a.y);
    ctx.quadraticCurveTo(X(c.x), c.y, X(z.x), z.y);
    ctx.stroke();
  };
  const drawTo = (pt: Pt) => {
    const st = stroke.current!;
    const pts = st.pts;
    const prev = pts[pts.length - 1];
    if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 0.8) return;
    pts.push(pt);
    const now = performance.now();
    const speed = prev ? Math.hypot(pt.x - prev.x, pt.y - prev.y) / Math.max(1, now - st.lastT) : 0;
    st.lastT = now;
    const pad = size + 4;
    st.box = [Math.min(st.box[0], pt.x - pad, symmetry ? PAGE_W - pt.x - pad : Infinity), Math.min(st.box[1], pt.y - pad), Math.max(st.box[2], pt.x + pad, symmetry ? PAGE_W - pt.x + pad : -Infinity), Math.max(st.box[3], pt.y + pad)];
    const ctx = ctxFor(brush);
    ctx.save();
    if (brush === 'eraser') ctx.globalCompositeOperation = 'destination-out';
    if (brush === 'line') {
      const a = pts[0];
      ctx.clearRect(0, 0, PAGE_W, PAGE_H);
      for (const m of symmetry ? [false, true] : [false]) segment(ctx, brush, a, a, pt, size, m);
      ctx.restore();
      return;
    }
    const n = pts.length;
    const w = widthAt(brush, pt, speed);
    for (const m of symmetry ? [false, true] : [false]) {
      if (n === 1) segment(ctx, brush, pt, pt, { ...pt, x: pt.x + 0.01 }, w, m);
      else if (n === 2) segment(ctx, brush, pts[0], pts[0], { ...pts[0], x: (pts[0].x + pt.x) / 2, y: (pts[0].y + pt.y) / 2, p: pt.p }, w, m);
      else {
        const p0 = pts[n - 3], p1 = pts[n - 2];
        const m1 = { ...p1, x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 };
        const m2 = { ...pt, x: (p1.x + pt.x) / 2, y: (p1.y + pt.y) / 2 };
        segment(ctx, brush, m1, p1, m2, w, m);
      }
    }
    ctx.restore();
  };

  const composite = (withFigure: boolean, paper: boolean): Promise<HTMLCanvasElement> => {
    const out = document.createElement('canvas');
    out.width = PAGE_W;
    out.height = PAGE_H;
    const ctx = out.getContext('2d')!;
    if (paper) (ctx.fillStyle = page.paper), ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    const layers = () => {
      for (const l of page.layers) {
        const c = canvases.current.get(l.id);
        if (!c || !l.visible) continue;
        ctx.globalAlpha = l.opacity;
        ctx.globalCompositeOperation = l.blend === 'multiply' ? 'multiply' : 'source-over';
        ctx.drawImage(c, 0, 0);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      return out;
    };
    if (!withFigure || !figureSvg.current || !figure) return Promise.resolve(layers());
    const svg = new XMLSerializer().serializeToString(figureSvg.current);
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    return new Promise((res) => {
      const img = new Image();
      img.onload = () => {
        ctx.globalAlpha = page.figureOpacity;
        ctx.drawImage(img, 0, 0, PAGE_W, PAGE_H);
        ctx.globalAlpha = 1;
        URL.revokeObjectURL(url);
        res(layers());
      };
      img.onerror = () => (URL.revokeObjectURL(url), res(layers()));
      img.src = url;
    });
  };

  const patterns = useRef(new Map<string, HTMLImageElement>());
  const fillAt = async (q: { x: number; y: number }) => {
    const c = canvases.current.get(layer.id);
    if (!c) return;
    const comp = await composite(page.figureOpacity > 0.05, false);
    const data = comp.getContext('2d')!.getImageData(0, 0, PAGE_W, PAGE_H);
    const m = floodMask(data.data, PAGE_W, PAGE_H, q.x, q.y, 48, 2);
    if (!m) return;
    if (m.count > PAGE_W * PAGE_H * 0.85) props.onNotice('That filled nearly the whole page: the shape has a gap in its outline. Undo (Ctrl+Z), close the gap, and fill again.', 'warn');
    const w = m.x1 - m.x0 + 1, h = m.y1 - m.y0 + 1;
    const tmp = document.createElement('canvas');
    tmp.width = w;
    tmp.height = h;
    const t = tmp.getContext('2d')!;
    const id = t.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m.mask[(y + m.y0) * PAGE_W + x + m.x0]) id.data[(y * w + x) * 4 + 3] = 255;
    t.putImageData(id, 0, 0);
    t.globalCompositeOperation = 'source-in';
    const asset = fillWith !== 'colour' ? props.fabrics.find((a) => a.id === fillWith) : undefined;
    if (asset) {
      let img = patterns.current.get(asset.id);
      if (!img) {
        img = new Image();
        img.src = asset.dataUrl;
        await img.decode().catch(() => {});
        patterns.current.set(asset.id, img);
      }
      const pat = t.createPattern(img, 'repeat');
      if (pat) {
        const k = (180 / Math.max(1, img.width)) * printScale;
        pat.setTransform(new DOMMatrix().translate(-m.x0, -m.y0).scale(k));
        t.fillStyle = pat;
      }
    } else t.fillStyle = colour;
    t.fillRect(0, 0, w, h);
    const before = snapshot(c);
    const ctx = c.getContext('2d')!;
    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.drawImage(tmp, m.x0, m.y0);
    ctx.restore();
    record(layer.id, before, [m.x0, m.y0, m.x1 + 1, m.y1 + 1]);
    scheduleSave(layer.id);
    props.onDrew?.();
  };
  const pickAt = async (q: { x: number; y: number }) => {
    const comp = await composite(false, true);
    const d = comp.getContext('2d')!.getImageData(Math.floor(q.x), Math.floor(q.y), 1, 1).data;
    setColour(`#${[d[0], d[1], d[2]].map((x) => x.toString(16).padStart(2, '0')).join('')}`);
    setBrush('ink');
  };

  const onDown = (e: React.PointerEvent) => {
    if (e.button === 2) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const q = toPage(e);
    if (spaceDown || e.button === 1) {
      stroke.current = { pts: [], before: null as unknown as HTMLCanvasElement, box: [0, 0, 0, 0], pan: { x: e.clientX, y: e.clientY, v: view }, lastT: 0 };
      return;
    }
    if (!layer.visible) return props.onNotice(`The layer "${layer.name}" is hidden. Show it (the eye in Layers) to draw on it.`, 'warn');
    if (brush === 'fill') return void fillAt(q);
    if (brush === 'picker') return void pickAt(q);
    const c = canvases.current.get(layer.id);
    if (!c) return;
    stroke.current = { pts: [], before: snapshot(c), box: [Infinity, Infinity, -Infinity, -Infinity], lastT: performance.now() };
    const lv = live.current!;
    lv.getContext('2d')!.clearRect(0, 0, PAGE_W, PAGE_H);
    drawTo({ ...q, p: pressureOf(e) });
  };
  const onMove = (e: React.PointerEvent) => {
    const st = stroke.current;
    if (!st) return;
    if (st.pan) return setView({ ...st.pan.v, tx: st.pan.v.tx + e.clientX - st.pan.x, ty: st.pan.v.ty + e.clientY - st.pan.y });
    const evs = (e.nativeEvent as PointerEvent).getCoalescedEvents?.() ?? [e.nativeEvent];
    for (const ev of evs.length ? evs : [e.nativeEvent]) drawTo({ ...toPage(ev), p: pressureOf(ev) });
  };
  const onUp = () => {
    const st = stroke.current;
    stroke.current = null;
    if (!st || st.pan) return;
    const c = canvases.current.get(layer.id)!;
    // the curve runs to the midpoint of the last two points while drawing: finish it to the very end
    const pts = st.pts;
    if (brush !== 'line' && pts.length >= 2) {
      const a = pts[pts.length - 2], z = pts[pts.length - 1];
      const ctx = ctxFor(brush);
      ctx.save();
      if (brush === 'eraser') ctx.globalCompositeOperation = 'destination-out';
      for (const m of symmetry ? [false, true] : [false]) segment(ctx, brush, { ...z, x: (a.x + z.x) / 2, y: (a.y + z.y) / 2 }, z, z, widthAt(brush, z, 0), m);
      ctx.restore();
    }
    if (brush !== 'eraser') {
      const ctx = c.getContext('2d')!;
      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.globalCompositeOperation = brush === 'marker' ? 'multiply' : 'source-over';
      ctx.drawImage(live.current!, 0, 0);
      ctx.restore();
      live.current!.getContext('2d')!.clearRect(0, 0, PAGE_W, PAGE_H);
    }
    record(layer.id, st.before, st.box);
    scheduleSave(layer.id);
    props.onDrew?.();
  };

  // ---------- pages and layers ----------
  const addPage = () => {
    flush();
    const pg = newPage(`Sketch ${book.pages.length + 1}`, page.figure);
    writePage(pg, 'Sketch: new page');
    setPageId(pg.id);
    setLayerId(pg.layers[pg.layers.length - 1].id);
  };
  const goPage = (id: string) => {
    flush();
    setPageId(id);
    const pg = book.pages.find((p) => p.id === id)!;
    setLayerId(pg.layers[pg.layers.length - 1].id);
  };
  const deletePage = () => {
    if (book.pages.length < 2) return;
    flush();
    const rest = book.pages.filter((p) => p.id !== page.id);
    props.onChange({ pages: rest }, `Sketch: deleted ${page.name}`);
    props.onNotice(`Deleted ${page.name}. Undo (Edit menu, on the Design stage) brings it back.`);
    setPageId(rest[0].id);
    setLayerId(rest[0].layers[rest[0].layers.length - 1].id);
  };
  const setLayer = (id: string, patch: Partial<SketchLayer>, label: string) => changePage((pg) => ({ ...pg, layers: pg.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)) }), label);
  const addLayer = () => {
    const l = newLayer(`Layer ${page.layers.length + 1}`);
    const at = page.layers.findIndex((x) => x.id === layer.id) + 1;
    changePage((pg) => ({ ...pg, layers: [...pg.layers.slice(0, at), l, ...pg.layers.slice(at)] }), 'New layer');
    setLayerId(l.id);
  };
  const deleteLayer = () => {
    if (page.layers.length < 2) return;
    const i = page.layers.findIndex((x) => x.id === layer.id);
    changePage((pg) => ({ ...pg, layers: pg.layers.filter((l) => l.id !== layer.id) }), `Deleted layer ${layer.name}`);
    setLayerId(page.layers[Math.max(0, i - 1)].id === layer.id ? page.layers[i + 1].id : page.layers[Math.max(0, i - 1)].id);
  };
  const moveLayer = (d: 1 | -1) => {
    const i = page.layers.findIndex((x) => x.id === layer.id);
    const j = i + d;
    if (j < 0 || j >= page.layers.length) return;
    changePage((pg) => {
      const ls = [...pg.layers];
      [ls[i], ls[j]] = [ls[j], ls[i]];
      return { ...pg, layers: ls };
    }, d > 0 ? 'Layer up' : 'Layer down');
  };
  const clearLayer = () => {
    const c = canvases.current.get(layer.id);
    if (!c) return;
    const before = snapshot(c);
    c.getContext('2d')!.clearRect(0, 0, PAGE_W, PAGE_H);
    record(layer.id, before, [0, 0, PAGE_W, PAGE_H]);
    scheduleSave(layer.id);
  };
  const exportPng = async (withFigure: boolean) => {
    flush();
    const c = await composite(withFigure, true);
    const blob: Blob | null = await new Promise((r) => c.toBlob(r, 'image/png'));
    if (!blob) return;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const name = `${props.projectName} - ${page.name}.png`.replace(/[\\/:*?"<>|]/g, '-');
    const at = await saveBytes(name, bytes, { name: 'PNG picture', extensions: ['png'] }, 'image/png');
    if (at) props.onNotice(`Saved ${page.name} as ${at}.`);
  };

  const h = hist();
  const brushInfo = BRUSHES.find((b) => b.id === brush)!;
  const layersTopFirst = [...page.layers].reverse();
  const cursor = spaceDown ? 'grab' : brush === 'fill' ? 'cell' : brush === 'picker' ? 'copy' : 'crosshair';

  return (
    <div className="sketchbook" data-testid="sketchbook">
      <nav className="sk-tools" aria-label="Sketch tools">
        {BRUSHES.map((b) => (
          <button key={b.id} className={brush === b.id ? 'on' : ''} aria-pressed={brush === b.id} onClick={() => setBrush(b.id)} title={`${b.name} (${b.key})\n${b.hint}`} data-testid={`sk-${b.id}`}>
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
              <path d={ICONS[b.id]} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>{b.name.split(' ')[0]}</span>
            <kbd>{b.key}</kbd>
          </button>
        ))}
        <hr />
        <button className={symmetry ? 'on' : ''} aria-pressed={symmetry} onClick={() => setSymmetry((x) => !x)} title="Symmetry (S): everything you draw is mirrored about the centre line, for flats and front views" data-testid="sk-symmetry">
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
            <path d="M12 3v18M9 7L4 12l5 5M15 7l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>Mirror</span>
          <kbd>S</kbd>
        </button>
        <div className="sk-current" title="Colour">
          <span style={{ background: colour }} />
        </div>
      </nav>
      <section className="sk-main">
        <div className="sk-bar">
          <b>{brushInfo.name}</b>
          <span className="sk-swatches" role="radiogroup" aria-label="Colour">
            {SKETCH_COLOURS.map((c) => (
              <button key={c} role="radio" aria-checked={colour === c} className={`sk-sw ${colour === c ? 'on' : ''}`} style={{ background: c }} onClick={() => setColour(c)} title={c} />
            ))}
            <span className="sk-sep" />
            {SKIN_TONES.map((c) => (
              <button key={c} role="radio" aria-checked={colour === c} className={`sk-sw ${colour === c ? 'on' : ''}`} style={{ background: c }} onClick={() => setColour(c)} title={`Skin tone ${c}`} />
            ))}
            <input type="color" value={colour} onChange={(e) => setColour(e.target.value)} aria-label="Any colour" title="Any colour" data-testid="sk-colour" />
          </span>
          {brushInfo.size > 0 && (
            <label className="sk-range">
              Size
              <input type="range" min={1} max={brush === 'pencil' || brush === 'ink' || brush === 'line' ? 30 : 160} value={size} onChange={(e) => setSizes((s) => ({ ...s, [brush]: Number(e.target.value) }))} data-testid="sk-size" />
              <span>{size}</span>
            </label>
          )}
          {brush !== 'eraser' && brush !== 'picker' && (
            <label className="sk-range">
              Strength
              <input type="range" min={5} max={100} value={Math.round(opacity * 100)} onChange={(e) => setOpacities((o) => ({ ...o, [brush]: Number(e.target.value) / 100 }))} />
              <span>{Math.round(opacity * 100)}%</span>
            </label>
          )}
          {brush === 'fill' && (
            <span className="sk-fillwith" role="radiogroup" aria-label="Fill with">
              <button role="radio" aria-checked={fillWith === 'colour'} className={`sk-print ${fillWith === 'colour' ? 'on' : ''}`} onClick={() => setFillWith('colour')} title="The colour">
                <span style={{ background: colour }} />
              </button>
              {props.fabrics.slice(0, 10).map((a) => (
                <button key={a.id} role="radio" aria-checked={fillWith === a.id} className={`sk-print ${fillWith === a.id ? 'on' : ''}`} onClick={() => setFillWith(a.id)} title={`Fill with ${a.name}`} data-testid={`sk-print-${a.id}`}>
                  <span style={{ backgroundImage: `url("${a.dataUrl}")` }} />
                </button>
              ))}
              {fillWith !== 'colour' && (
                <label className="sk-range">
                  Print size
                  <input type="range" min={20} max={300} value={Math.round(printScale * 100)} onChange={(e) => setPrintScale(Number(e.target.value) / 100)} />
                </label>
              )}
            </span>
          )}
          <span className="spacer" />
          <button onClick={undo} disabled={!h.undo.length} title="Undo (Ctrl+Z)" aria-label="Undo" data-testid="sk-undo">
            ↶
          </button>
          <button onClick={redo} disabled={!h.redo.length} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
            ↷
          </button>
        </div>
        <div className="sk-pages">
          {book.pages.map((pg) => (
            <button key={pg.id} className={pg.id === page.id ? 'on' : ''} onClick={() => goPage(pg.id)} data-testid="sk-page">
              {pg.name}
            </button>
          ))}
          <button onClick={addPage} title="A new page: a back view, another look, or flats" data-testid="sk-add-page">
            + Page
          </button>
          <span className="spacer" />
          <label>
            Draw over{' '}
            <select value={page.figure} onChange={(e) => changePage((pg) => ({ ...pg, figure: e.target.value as FigureId }), 'Changed the figure')} data-testid="sk-figure">
              {FIGURES.map((f) => (
                <option key={f.id} value={f.id} title={f.note}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
          {page.figure !== 'none' && (
            <label className="sk-range" title="How strongly the figure shows">
              <input type="range" min={0} max={100} value={Math.round(page.figureOpacity * 100)} onChange={(e) => writePage({ ...page, figureOpacity: Number(e.target.value) / 100 }, 'Figure strength', `sk-fig-${page.id}`)} aria-label="Figure strength" />
            </label>
          )}
          <button onClick={() => exportPng(true)} title="Save this page as a PNG picture, figure included" data-testid="sk-export">
            Export PNG
          </button>
          <button onClick={() => exportPng(false)} title="Save only your drawing, without the figure underneath">
            Without figure
          </button>
          <button onClick={fitPage} title="Fit the page in the window">
            Fit
          </button>
        </div>
        <div className="sk-stage" ref={stage} style={{ cursor }} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} data-testid="sk-stage">
          <div className="sk-paper" style={{ width: PAGE_W, height: PAGE_H, transform: `translate(${view.tx}px, ${view.ty}px) scale(${view.s})`, background: page.paper }}>
            {figure && (
              <svg ref={figureSvg} className="sk-figure" width={PAGE_W} height={PAGE_H} viewBox={`0 0 ${PAGE_W} ${PAGE_H}`} style={{ opacity: page.figureOpacity }} xmlns="http://www.w3.org/2000/svg" data-testid="sk-figure-art">
                {figure.guides.map((g, i) => (
                  <g key={`g${i}`}>
                    <path d={g.d} fill="none" stroke="#6b8fb5" strokeWidth={1.2} strokeDasharray="7 6" />
                    {g.label && g.at && (
                      <text x={g.at[0]} y={g.at[1]} fill="#6b8fb5" fontSize={16} fontFamily="sans-serif">
                        {g.label}
                      </text>
                    )}
                  </g>
                ))}
                {figure.body.map((d, i) => (
                  <path key={i} d={d} fill="none" stroke="#5d6b7a" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
                ))}
                {figure.labels.map((l) => (
                  <text key={l.text} x={l.at[0]} y={l.at[1]} fill="#5d6b7a" fontSize={26} fontFamily="sans-serif" fontWeight={700} textAnchor="middle" letterSpacing={4}>
                    {l.text}
                  </text>
                ))}
              </svg>
            )}
            {page.layers.map((l) => (
              <canvas
                key={l.id}
                width={PAGE_W}
                height={PAGE_H}
                ref={(c) => {
                  if (c) canvases.current.set(l.id, c);
                  else canvases.current.delete(l.id);
                }}
                style={{ opacity: l.opacity, mixBlendMode: l.blend === 'multiply' ? 'multiply' : 'normal', display: l.visible ? 'block' : 'none', zIndex: 1 }}
                data-testid={`sk-layer-canvas-${l.name}`}
              />
            ))}
            <canvas ref={live} width={PAGE_W} height={PAGE_H} className="sk-live" style={{ opacity: brush === 'eraser' ? 0 : opacity * layer.opacity, mixBlendMode: brush === 'marker' || layer.blend === 'multiply' ? 'multiply' : 'normal', zIndex: 2 }} />
            {symmetry && <div className="sk-axis" style={{ left: PAGE_W / 2 }} />}
          </div>
        </div>
      </section>
      <aside className="sk-side" aria-label="Sketch layers">
        <h3>Layers</h3>
        <ul className="sk-layers">
          {layersTopFirst.map((l) => (
            <li key={l.id} className={l.id === layer.id ? 'on' : ''} onClick={() => setLayerId(l.id)} data-testid={`sk-layer-${l.name}`}>
              <button className={`eye ${l.visible ? '' : 'off'}`} onClick={(e) => (e.stopPropagation(), setLayer(l.id, { visible: !l.visible }, l.visible ? `Hid ${l.name}` : `Showed ${l.name}`))} aria-label={l.visible ? `Hide ${l.name}` : `Show ${l.name}`} title={l.visible ? 'Hide' : 'Show'}>
                {l.visible ? '👁' : '–'}
              </button>
              {renaming === l.id ? (
                <input
                  autoFocus
                  defaultValue={l.name}
                  onBlur={(e) => (setRenaming(null), e.target.value.trim() && e.target.value !== l.name && setLayer(l.id, { name: e.target.value.trim() }, 'Renamed a layer'))}
                  onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                />
              ) : (
                <span className="nm" onDoubleClick={() => setRenaming(l.id)} title="Double-click to rename">
                  {l.name}
                </span>
              )}
              <small>{l.blend === 'multiply' ? 'multiply' : ''}</small>
            </li>
          ))}
        </ul>
        <div className="row wrap">
          <button onClick={addLayer} data-testid="sk-add-layer">
            + Layer
          </button>
          <button onClick={() => moveLayer(1)} title="Move the layer up" aria-label="Move layer up">
            ↑
          </button>
          <button onClick={() => moveLayer(-1)} title="Move the layer down" aria-label="Move layer down">
            ↓
          </button>
          <button onClick={deleteLayer} disabled={page.layers.length < 2} title="Delete this layer (Ctrl+Z brings it back)">
            Delete
          </button>
        </div>
        <label className="sk-range">
          Layer opacity
          <input type="range" min={0} max={100} value={Math.round(layer.opacity * 100)} onChange={(e) => setLayer(layer.id, { opacity: Number(e.target.value) / 100 }, 'Layer opacity')} />
        </label>
        <label className="check" title="Multiply: colour shows through like marker on paper, lines on other layers stay dark">
          <input type="checkbox" checked={layer.blend === 'multiply'} onChange={(e) => setLayer(layer.id, { blend: e.target.checked ? 'multiply' : 'normal' }, 'Layer blend')} /> Multiply (marker colour)
        </label>
        <button onClick={clearLayer}>Clear this layer</button>
        <h3>Page</h3>
        <label className="field">
          <span className="field-label">Name</span>
          <input value={page.name} onChange={(e) => writePage({ ...page, name: e.target.value }, 'Renamed a page', `sk-name-${page.id}`)} />
        </label>
        <label className="field">
          <span className="field-label">Paper</span>
          <select value={page.paper} onChange={(e) => writePage({ ...page, paper: e.target.value }, 'Paper colour')}>
            <option value="#fbf8f1">Cream</option>
            <option value="#ffffff">White</option>
            <option value="#efe6d6">Kraft</option>
            <option value="#e9edf2">Grey-blue</option>
          </select>
        </label>
        <button onClick={deletePage} disabled={book.pages.length < 2}>
          Delete page
        </button>
        <div className="sk-tip">
          <b>How illustrators work</b>
          <ol>
            <li>Rough the garment over the figure in Pencil on "Rough sketch".</li>
            <li>Ink the final lines with the Fine liner on "Lines".</li>
            <li>Fill and shade on "Colour" with Fill, Marker and Soft brush; pick a fabric print in Fill.</li>
            <li>Hide the rough and the figure, then Export PNG.</li>
          </ol>
          <p>For flats, pick a flat template and turn on Mirror (S).</p>
        </div>
      </aside>
    </div>
  );
}

function snapshot(c: HTMLCanvasElement): HTMLCanvasElement {
  const s = document.createElement('canvas');
  s.width = c.width;
  s.height = c.height;
  s.getContext('2d')!.drawImage(c, 0, 0);
  return s;
}

function pressureOf(e: { pressure?: number; pointerType?: string }): number {
  // a mouse reports 0.5 while pressed; a pen reports how hard it is pressed
  if (e.pointerType === 'pen' && typeof e.pressure === 'number' && e.pressure > 0) return e.pressure;
  return 0.5;
}

function hexA(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}
