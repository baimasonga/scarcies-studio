// The cutting mat: the pattern at true proportions on a green mat with a 1 cm
// (or 1 inch) grid and tape-measure rulers, panned and zoomed like a photo.
// Tools act on it the way they act on a picture in a photo editor.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Pattern, PatternPiece, cuttingLoop, sewingLoop, notchGeometry } from '../core/pattern';
import { GarmentDef, GarmentParams } from '../core/garment';
import { Vec2, v, add, sub, scale, bounds, dist, distToSegment, polylineLength } from '../core/geometry';
import { Motif } from '../core/project';
import { Unit } from '../core/measurements';
import { BakedPiece } from '../render/texture';
import { ToolId, Handle, handleDelta, warpDelta, edgeAt, insidePiece, EDGE_NAMES, basePieceId, WarpZone } from '../core/tools';
import { ResolvedNode, ShapeEdits, ShapeOptions, moveNode, moveEdge, setHandles, insertNode, deleteNode, toggleSmooth, nearestOnEdge, newPointId, nodeName, shapePiece, combineShapes, mirrorEdgeId } from '../core/shape';
import { Dart, addDart, addFishEye, defaultDart, defaultFishEye, dartTowards, newDartId, FishEye } from '../core/darts';
import { edgeLength, diagnose } from '../core/pattern';
import { SeamLengthLabels, seamMatches } from './SeamLengths';
import { DRAG_KEY_PREFIX } from '../core/layers';
import { DrawnPattern, emptyDrawn } from '../core/drawn';
import { DrawMode, useDrawTools } from './DrawTools';
import type { BodyGuide } from './app/bodyGuide';

export type Selection =
  | { kind: 'client' }
  | { kind: 'block' }
  | { kind: 'fabric' }
  | { kind: 'piece'; id: string }
  | { kind: 'alteration'; id: string }
  | { kind: 'motif'; id: string }
  | { kind: 'trim'; id: string }
  | { kind: 'texture'; id: string }
  | { kind: 'edge'; piece: string; edge: string }
  | { kind: 'node'; piece: string; key: string }
  | { kind: 'dart'; piece: string; id: string };

/** A free-form edit: `fn` gets the target layer's edits as they were when the drag began. */
export type ShapeFn = (layer: ShapeEdits | undefined, others: ShapeEdits) => ShapeEdits;

export interface AlterDrag {
  /** one id per drag; repeated calls with the same id update the same change */
  dragId: string;
  tool: 'reshape' | 'warp' | 'pen';
  name: string;
  param: string;
  /** for reshape and warp: change since the drag started; for pen: absolute target */
  delta?: number;
  value?: number;
}

interface Props {
  pattern: Pattern;
  /** the block alone, drawn as a faint outline when alterations change it */
  ghost: Pattern | null;
  design: GarmentParams;
  /** the garment block: its Reshape handles and Fit Warp zones */
  garment: GarmentDef;
  baked: Map<string, BakedPiece>;
  bakedUrls: Map<string, string>;
  motifs: Motif[];
  hiddenPieces: Set<string>;
  tool: ToolId;
  unit: Unit;
  selection: Selection;
  fmt(mm: number): string;
  onSelect(s: Selection): void;
  onMoveMotif(id: string, x: number, y: number, dragId: string): void;
  onAlter(a: AlterDrag): void;
  onAlterEnd(dragId: string): void;
  onFill(pieceId: string, reset: boolean): void;
  onStamp(pieceId: string, at: Vec2): void;
  /** Colourway tool: recolour the fabric of a piece; reset goes back to the original colours */
  onColourway?(pieceId: string, reset: boolean): void;
  /** write every edge's length along it, seams green when they match their partner, red when not */
  seamLengths?: boolean;
  /** drafted pattern before free-form edits (edits are offsets from it) */
  basePattern: Pattern;
  /** resolved points of each piece ("front", "back", "sleeve") with all visible edits */
  nodes: Record<string, ResolvedNode[][]>;
  shapeOpts: ShapeOptions;
  /** the client's bust points on a front piece, when measured: new darts on the front aim at them */
  bustApexes?: Vec2[] | null;
  /** `link`: whether this edit moved matching seams too (Alt flips the setting for one drag) */
  onShape(dragId: string, label: string, fn: ShapeFn, link?: boolean): void;
  onShapeEnd(dragId: string, select?: Selection): void;
  /** Dart tool: change a dart where it is (its layer); one drag is one undo step */
  onDart?(base: string, id: string, label: string, patch: Partial<Pick<Dart, 'length' | 'angle' | 'u' | 'v'>>, dragId: string): void;
  /** pieces the tailor drew (Draw Piece, Scissors, Sew) */
  drawn?: DrawnPattern;
  drawMode?: DrawMode;
  /** the client's body at full size, to draw pieces over */
  guide?: BodyGuide | null;
  onDrawn?(fn: (d: DrawnPattern) => DrawnPattern, label: string, key?: string, select?: Selection): void;
  onNotice?(text: string, kind?: 'info' | 'warn'): void;
}

interface View {
  s: number; // px per mm
  tx: number;
  ty: number;
}

type Drag =
  | { kind: 'pan'; x0: number; y0: number; v0: View }
  | { kind: 'handle'; h: Handle; start: Vec2; id: string }
  | { kind: 'motif'; id: string; dx: number; dy: number; pieceOff: Vec2; dragId: string }
  | { kind: 'tape'; a: Vec2; b: Vec2; sx: number; sy: number }
  | { kind: 'warp'; pieceId: string; zone: WarpZone; start: Vec2; now: Vec2; off: Vec2; id: string }
  | { kind: 'node'; piece: string; key: string; start: Vec2; id: string; name: string }
  | { kind: 'hdl'; piece: string; key: string; which: 'hin' | 'hout'; orig: Vec2; other: Vec2 | null; start: Vec2; id: string; free: boolean }
  | { kind: 'edge'; piece: string; edgeId: string; start: Vec2; normal: Vec2; id: string; free: boolean }
  | { kind: 'pull'; piece: string; edgeId: string; t: number; at: Vec2; pid: string; start: Vec2; id: string }
  | { kind: 'dart'; piece: string; dartId: string; mid: Vec2; T: Vec2; N: Vec2; off: Vec2; id: string }
  | { kind: 'fisheye'; piece: string; dartId: string; start: Vec2; u0: number; v0: number; w: number; h: number; id: string };

const pathD = (pts: Vec2[], closed = true) => pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ') + (closed ? 'Z' : '');

const GAP = 90;

let dragSeq = 0;
// one id per gesture; the history merges every step of it into one undo step (DRAG_KEY_PREFIX)
const nextDragId = (p: string) => `${DRAG_KEY_PREFIX}${p}-${Date.now().toString(36)}-${++dragSeq}`;

export function CuttingMat(props: Props) {
  const { pattern, ghost, design, garment, baked, bakedUrls, motifs, hiddenPieces, tool, unit, selection, fmt } = props;
  // holding Alt while dragging flips "link matching seams" for that drag: one seam on its own, or both together
  const shapeOptsFor = (alt: boolean): ShapeOptions => (alt ? { ...props.shapeOpts, link: !props.shapeOpts.link } : props.shapeOpts);
  const wrap = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [view, setView] = useState<View>({ s: 0.3, tx: 40, ty: 40 });
  const [drag, setDrag] = useState<Drag | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);
  const [hover, setHover] = useState<{ content: Vec2; piece: { id: string; local: Vec2 } | null } | null>(null);
  const [tape, setTape] = useState<{ a: Vec2; b: Vec2; label: string } | { edge: { pieceId: string; id: string; length: number; at: Vec2 } } | null>(null);
  const fitted = useRef(false);

  const shown = pattern.pieces.filter((p) => !p.id.endsWith('#L') && !hiddenPieces.has(basePieceId(p.id)));

  // layout: pieces side by side, small pieces (cuffs, collar, placket) stacked
  // in one column after them with room for their labels; frozen during a drag
  // so the piece under the pointer does not jump
  const computeLayout = () => {
    const all = pattern.pieces.filter((p) => !p.id.endsWith('#L') && !p.drawn).map((piece) => ({ piece, b: bounds(cuttingLoop(piece)) }));
    const small = ({ b }: { b: ReturnType<typeof bounds> }) => Math.min(b.maxX - b.minX, b.maxY - b.minY) < 150;
    let x = 0;
    const out = all.filter((a) => !small(a)).map(({ piece, b }) => {
      const off = v(x - b.minX, -b.minY);
      const l = { piece, off, w: b.maxX - b.minX, h: b.maxY - b.minY, right: x + b.maxX - b.minX, bottom: b.maxY - b.minY };
      // tall narrow pieces (trouser legs) get a little more room for their dimensions
      x += b.maxX - b.minX + (b.maxY - b.minY > 1.8 * (b.maxX - b.minX) ? 2 * GAP : GAP);
      return l;
    });
    let y = 0;
    const col = all.filter(small);
    const colW = Math.max(0, ...col.map(({ b }) => b.maxX - b.minX));
    for (const { piece, b } of col) {
      out.push({ piece, off: v(x - b.minX, y - b.minY), w: b.maxX - b.minX, h: b.maxY - b.minY, right: x + colW, bottom: y + b.maxY - b.minY });
      y += b.maxY - b.minY + Math.max(GAP, 250);
    }
    // pieces drawn freehand stay where they were drawn
    for (const piece of pattern.pieces.filter((p) => p.drawn)) {
      const b = bounds(cuttingLoop(piece));
      out.push({ piece, off: v(0, 0), w: b.maxX - b.minX, h: b.maxY - b.minY, right: b.maxX, bottom: b.maxY });
    }
    return out;
  };
  const liveLayout = useMemo(computeLayout, [pattern]);
  const frozen = useRef(liveLayout);
  if (!drag || drag.kind === 'pan' || drag.kind === 'tape') frozen.current = liveLayout;
  const layout = frozen.current
    .map((l) => ({ ...l, piece: pattern.pieces.find((p) => p.id === l.piece.id)! }))
    .filter((l) => l.piece && shown.some((s) => s.id === l.piece.id));
  const extent = useMemo(() => {
    // a blank canvas has no pieces yet: keep a mat the size of a body
    let w = liveLayout.length ? Math.max(...liveLayout.map((l) => l.right)) : 1200;
    let h = liveLayout.length ? Math.max(...liveLayout.map((l) => l.bottom)) : 1400;
    if (props.guide && !liveLayout.some((l) => !l.piece.drawn)) {
      w = Math.max(w, props.guide.origin.x + props.guide.halfWidth + 400);
      h = Math.max(h, props.guide.bottom + 40);
    }
    return { w, h };
  }, [liveLayout, props.guide]);

  useLayoutEffect(() => {
    const el = wrap.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth || 1, h: el.clientHeight || 1 }));
    ro.observe(el);
    setSize({ w: el.clientWidth || 1, h: el.clientHeight || 1 });
    return () => ro.disconnect();
  }, []);

  const RULER = 24;
  const fit = () => {
    const pad = 50;
    // small screens (a phone on its side) can leave less room than the padding: never fit to a zero or flipped scale
    const s = Math.max(0.04, Math.min((size.w - RULER - 2 * pad) / extent.w, (size.h - RULER - 2 * pad - 60) / extent.h));
    setView({ s, tx: RULER + (size.w - RULER - extent.w * s) / 2, ty: RULER + pad + 10 });
  };
  // keep the whole pattern in view as the window settles, until the user pans or zooms
  useEffect(() => {
    if (!fitted.current && size.w > 50 && size.h > 50) fit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size]);

  useEffect(() => {
    const typing = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      return t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA');
    };
    const down = (e: KeyboardEvent) => {
      if (typing(e)) return;
      if (e.code === 'Space') {
        setSpaceDown(true);
        e.preventDefault();
      }
      if (!e.ctrlKey && !e.metaKey) {
        if (e.key === '+' || e.key === '=') zoomAt(size.w / 2, size.h / 2, 1.25);
        if (e.key === '-') zoomAt(size.w / 2, size.h / 2, 0.8);
        if (e.key === '0') fit();
      }
    };
    const up = (e: KeyboardEvent) => e.code === 'Space' && setSpaceDown(false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  });

  useEffect(() => setTape(null), [tool]);

  const zoomAt = (sx: number, sy: number, k: number) => {
    fitted.current = true;
    setView((vw) => {
      const s = Math.min(4, Math.max(0.04, vw.s * k));
      const kk = s / vw.s;
      return { s, tx: sx - (sx - vw.tx) * kk, ty: sy - (sy - vw.ty) * kk };
    });
  };

  // wheel zoom needs a non-passive listener to stop the page from scrolling
  useEffect(() => {
    const el = wrap.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0015));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // phones and tablets: two fingers pinch to zoom and slide to move the mat
  // (one finger still draws and drags like the mouse, through pointer events)
  useEffect(() => {
    const el = wrap.current!;
    let last: { d: number; x: number; y: number } | null = null;
    const two = (e: TouchEvent) => {
      const [a, b] = [e.touches[0], e.touches[1]];
      const r = el.getBoundingClientRect();
      return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1, x: (a.clientX + b.clientX) / 2 - r.left, y: (a.clientY + b.clientY) / 2 - r.top };
    };
    const start = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      e.preventDefault();
      last = two(e);
      setDrag(null); // the first finger's stroke is not a drawing after all
    };
    const move = (e: TouchEvent) => {
      if (e.touches.length !== 2 || !last) return;
      e.preventDefault();
      const n = two(e);
      const prev = last;
      fitted.current = true;
      setView((vw) => ({ ...vw, tx: vw.tx + n.x - prev.x, ty: vw.ty + n.y - prev.y }));
      zoomAt(n.x, n.y, n.d / prev.d);
      last = n;
    };
    const end = (e: TouchEvent) => {
      if (e.touches.length < 2) last = null;
    };
    el.addEventListener('touchstart', start, { passive: false });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    return () => {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const screen = (e: { clientX: number; clientY: number }) => {
    const r = wrap.current!.getBoundingClientRect();
    return { sx: e.clientX - r.left, sy: e.clientY - r.top };
  };
  const toContent = (sx: number, sy: number) => v((sx - view.tx) / view.s, (sy - view.ty) / view.s);
  const toScreen = (p: Vec2) => v(view.tx + p.x * view.s, view.ty + p.y * view.s);

  const pieceAt = (c: Vec2) => {
    for (const l of layout) {
      const local = sub(c, l.off);
      if (insidePiece(l.piece, local)) return { l, local };
    }
    return null;
  };
  const pieceNear = (c: Vec2, tol: number) => {
    for (const l of layout) {
      const local = sub(c, l.off);
      const e = edgeAt(l.piece, local, tol);
      if (e) return { l, local, e };
    }
    return null;
  };

  const handles = useMemo(() => garment.handles(pattern, design), [pattern, design, garment]);
  const matches = useMemo(() => (props.seamLengths ? seamMatches(diagnose(pattern), pattern) : null), [pattern, props.seamLengths]);

  // ---------- free-form hit tests (screen tolerance in px) ----------
  const offOf = (base: string) => layout.find((l) => basePieceId(l.piece.id) === base && !l.piece.id.endsWith('#L'))?.off;
  const nodeAt = (c: Vec2) => {
    let best: { piece: string; node: ResolvedNode; d: number } | null = null;
    for (const [base, lists] of Object.entries(props.nodes)) {
      const off = offOf(base);
      if (!off) continue;
      for (const n of lists.flat()) {
        const d = dist(add(n.p, off), c) * view.s;
        if (d <= 9 && (!best || d < best.d)) best = { piece: base, node: n, d };
      }
    }
    return best;
  };
  const visibleHandles = (): { piece: string; node: ResolvedNode; which: 'hin' | 'hout'; vec: Vec2 }[] => {
    const out: { piece: string; node: ResolvedNode; which: 'hin' | 'hout'; vec: Vec2 }[] = [];
    if (selection.kind !== 'node' && selection.kind !== 'edge') return out;
    const lists = props.nodes[selection.piece];
    if (!lists) return out;
    const flat = lists.flat();
    let shown: ResolvedNode[] = [];
    if (selection.kind === 'node') {
      const i = flat.findIndex((n) => n.key === selection.key);
      if (i >= 0) shown = [flat[(i - 1 + flat.length) % flat.length], flat[i], flat[(i + 1) % flat.length]];
    } else {
      const ei = pattern.pieces.find((p) => basePieceId(p.id) === selection.piece)!.edges.findIndex((e) => e.id === selection.edge);
      if (ei >= 0) shown = [...lists[ei], lists[(ei + 1) % lists.length][0]];
    }
    for (const n of shown) {
      if (n.hin) out.push({ piece: selection.piece, node: n, which: 'hin', vec: n.hin });
      if (n.hout) out.push({ piece: selection.piece, node: n, which: 'hout', vec: n.hout });
    }
    return out;
  };
  const handleAt = (c: Vec2) => {
    for (const h of visibleHandles()) {
      const off = offOf(h.piece);
      if (off && dist(add(add(h.node.p, h.vec), off), c) * view.s <= 8) return h;
    }
    return null;
  };
  const edgeHit = (c: Vec2) => {
    let best: { piece: string; edgeId: string; t: number; d: number; local: Vec2; pts: Vec2[] } | null = null;
    for (const l of layout) {
      const local = sub(c, l.off);
      for (const e of l.piece.edges) {
        const r = nearestOnEdge(e.points, local);
        const d = r.d * view.s;
        if (d <= 7 && (!best || d < best.d)) best = { piece: basePieceId(l.piece.id), edgeId: e.id, t: r.t, d, local: r.p, pts: e.points };
      }
    }
    return best;
  };

  // darts drawn on the shown pieces: mouth ends and point, in piece coordinates
  const shownDarts = () => {
    const out: { piece: string; id: string; edgeId: string; m1: Vec2; apex: Vec2; m2: Vec2; off: Vec2 }[] = [];
    for (const l of layout) {
      if (l.piece.id.endsWith('#L')) continue;
      for (const e of l.piece.edges)
        (e.darts ?? []).forEach((i, k) => out.push({ piece: basePieceId(l.piece.id), id: e.dartIds?.[k] ?? '', edgeId: e.id, m1: e.points[i - 1], apex: e.points[i], m2: e.points[i + 1], off: l.off }));
    }
    return out;
  };
  // fish-eye darts inside the shown pieces, with the piece's box (they are placed by fractions of it)
  const shownFishEyes = () => {
    const out: { piece: string; f: FishEye; off: Vec2; box: { minX: number; minY: number; w: number; h: number } }[] = [];
    for (const l of layout) {
      if (l.piece.id.endsWith('#L') || !l.piece.fishEyes?.length) continue;
      // the box before edge darts dip into the line
      const b = bounds(l.piece.edges.flatMap((e) => e.points.filter((_, i) => !e.darts?.includes(i))));
      for (const f of l.piece.fishEyes) out.push({ piece: basePieceId(l.piece.id), f, off: l.off, box: { minX: b.minX, minY: b.minY, w: b.maxX - b.minX || 1, h: b.maxY - b.minY || 1 } });
    }
    return out;
  };
  const fishEyeAt = (c: Vec2) => {
    for (const fe of shownFishEyes()) {
      const q = sub(c, fe.off);
      const { f } = fe;
      // inside the diamond, or within a few pixels of it
      const dx = Math.abs(q.x - f.centre.x) / (f.width / 2 + 6 / view.s);
      const dy = q.y < f.centre.y ? (f.centre.y - q.y) / (f.centre.y - f.top.y + 6 / view.s) : (q.y - f.centre.y) / (f.bottom.y - f.centre.y + 6 / view.s);
      if (dx + dy <= 1) return fe;
    }
    return null;
  };
  const dartAt = (c: Vec2) => {
    let best: (ReturnType<typeof shownDarts>[number] & { d: number }) | null = null;
    for (const dt of shownDarts()) {
      const q = sub(c, dt.off);
      const d = Math.min(dist(q, dt.apex) * view.s - 3, distToSegment(q, dt.m1, dt.apex) * view.s, distToSegment(q, dt.apex, dt.m2) * view.s);
      if (d <= 7 && (!best || d < best.d)) best = { ...dt, d };
    }
    return best;
  };

  const panning = tool === 'hand' || spaceDown;

  const draw = useDrawTools({
    tool,
    mode: props.drawMode ?? 'pen',
    drawn: props.drawn ?? emptyDrawn(),
    pattern,
    layout,
    scale: view.s,
    selection,
    guide: props.guide ?? null,
    fmt,
    onSelect: props.onSelect,
    onDrawn: (fn, label, key, select) => props.onDrawn?.(fn, label, key, select),
    onNotice: (t, k) => props.onNotice?.(t, k),
  });

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button === 2) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const { sx, sy } = screen(e);
    const c = toContent(sx, sy);
    if (panning || e.button === 1) {
      fitted.current = true;
      setDrag({ kind: 'pan', x0: sx, y0: sy, v0: view });
      return;
    }
    if (draw.down(e, c)) return;
    const hit = pieceAt(c);
    if (tool === 'tape') {
      setDrag({ kind: 'tape', a: c, b: c, sx, sy });
      return;
    }
    if (tool === 'fill') {
      if (hit) props.onFill(hit.l.piece.id, e.altKey);
      return;
    }
    if (tool === 'colourway') {
      if (hit) props.onColourway?.(hit.l.piece.id, e.altKey);
      return;
    }
    if (tool === 'stamp') {
      if (hit) props.onStamp(hit.l.piece.id, v(Math.round(hit.local.x), Math.round(hit.local.y)));
      return;
    }
    if (tool === 'dart') {
      const dt = dartAt(c);
      if (dt) {
        props.onSelect({ kind: 'dart', piece: dt.piece, id: dt.id });
        const mid = v((dt.m1.x + dt.m2.x) / 2, (dt.m1.y + dt.m2.y) / 2);
        const ch = sub(dt.m2, dt.m1);
        const L = Math.hypot(ch.x, ch.y) || 1;
        const T = v(ch.x / L, ch.y / L);
        let N = v(-T.y, T.x);
        if ((dt.apex.x - mid.x) * N.x + (dt.apex.y - mid.y) * N.y < 0) N = v(-N.x, -N.y);
        setDrag({ kind: 'dart', piece: dt.piece, dartId: dt.id, mid, T, N, off: dt.off, id: nextDragId('dart') });
        return;
      }
      const fe = fishEyeAt(c);
      if (fe) {
        props.onSelect({ kind: 'dart', piece: fe.piece, id: fe.f.id });
        const { box } = fe;
        setDrag({ kind: 'fisheye', piece: fe.piece, dartId: fe.f.id, start: c, u0: (fe.f.centre.x - box.minX) / box.w, v0: (fe.f.centre.y - box.minY) / box.h, w: box.w, h: box.h, id: nextDragId('dart') });
        return;
      }
      const ed = edgeHit(c);
      if (ed) {
        const id = nextDragId('dart');
        const dartId = newDartId();
        const bp = props.basePattern;
        const so = props.shapeOpts;
        props.onShape(id, `Dart: added on the ${(EDGE_NAMES[ed.edgeId] ?? ed.edgeId).toLowerCase()}`, (layer, others) => {
          // place it on the line as it is before any dart is folded in
          const pc = bp.pieces.find((x) => basePieceId(x.id) === ed.piece)!;
          const e = shapePiece(pc, combineShapes([others, layer])[ed.piece]).edges.find((x) => x.id === ed.edgeId)!;
          const r = nearestOnEdge(e.points, ed.local);
          const me = mirrorEdgeId(ed.edgeId);
          const twin = so.mirror && pc.edges.some((x) => x.id === me) ? me : null;
          return addDart(layer, ed.piece, { edgeId: ed.edgeId, t: r.t, ...defaultDart(polylineLength(e.points)), ...dartTowards(pc, e.points, r.t, props.bustApexes ?? null) }, twin, dartId).shapes;
        });
        props.onShapeEnd(id, { kind: 'dart', piece: ed.piece, id: dartId });
        return;
      }
      // inside a piece, away from its lines: a fish-eye dart, pointed at both ends
      if (hit) {
        const base = basePieceId(hit.l.piece.id);
        const id = nextDragId('dart');
        const dartId = newDartId();
        const bp = props.basePattern;
        const so = props.shapeOpts;
        props.onShape(id, 'Dart: added a fish-eye dart', (layer, others) => {
          const pc = bp.pieces.find((x) => basePieceId(x.id) === base)!;
          const b = bounds(sewingLoop(shapePiece(pc, combineShapes([others, layer])[base])));
          const at = { u: (hit.local.x - b.minX) / (b.maxX - b.minX || 1), v: (hit.local.y - b.minY) / (b.maxY - b.minY || 1) };
          const mirror = so.mirror && pc.edges.some((x) => mirrorEdgeId(x.id) !== x.id);
          return addFishEye(layer, base, at, defaultFishEye(b.maxY - b.minY), mirror, dartId).shapes;
        });
        props.onShapeEnd(id, { kind: 'dart', piece: base, id: dartId });
      }
      return;
    }
    if (tool === 'point' || tool === 'pen') {
      const opts = props.shapeOpts;
      const bp = props.basePattern;
      const hd = tool === 'point' ? handleAt(c) : null;
      if (hd) {
        setDrag({ kind: 'hdl', piece: hd.piece, key: hd.node.key, which: hd.which, orig: hd.vec, other: hd.which === 'hin' ? hd.node.hout : hd.node.hin, start: c, id: nextDragId('curve'), free: e.altKey });
        return;
      }
      const nd = nodeAt(c);
      if (nd) {
        const sel: Selection = { kind: 'node', piece: nd.piece, key: nd.node.key };
        if (tool === 'pen') {
          const id = nextDragId('pen');
          const pc = bp.pieces.find((x) => basePieceId(x.id) === nd.piece)!;
          if (e.altKey) {
            props.onShape(id, `Seam Pen: ${nodeName(pc, nd.node.key)} ${nd.node.hin || nd.node.hout ? 'made sharp' : 'made smooth'}`, (layer) => toggleSmooth(layer, bp, nd.piece, nd.node.key, opts, props.nodes[nd.piece]));
            props.onShapeEnd(id, sel);
          } else if (nd.node.kind !== 'corner') {
            props.onShape(id, `Seam Pen: deleted ${nodeName(pc, nd.node.key)}`, (layer) => deleteNode(layer, bp, nd.piece, nd.node.key, opts));
            props.onShapeEnd(id, { kind: 'edge', piece: nd.piece, edge: nd.node.edgeId });
          } else props.onSelect(sel);
          return;
        }
        props.onSelect(sel);
        const pc = bp.pieces.find((x) => basePieceId(x.id) === nd.piece)!;
        setDrag({ kind: 'node', piece: nd.piece, key: nd.node.key, start: c, id: nextDragId('point'), name: nodeName(pc, nd.node.key) });
        return;
      }
      const ed = edgeHit(c);
      if (ed) {
        if (tool === 'pen') {
          const pid = newPointId();
          const id = nextDragId('pen');
          props.onShape(id, `Seam Pen: added a point on the ${(EDGE_NAMES[ed.edgeId] ?? ed.edgeId).toLowerCase()}`, (layer) => insertNode(layer, bp, ed.piece, ed.edgeId, ed.t, ed.local, opts, pid).shapes);
          setDrag({ kind: 'pull', piece: ed.piece, edgeId: ed.edgeId, t: ed.t, at: ed.local, pid, start: c, id });
          return;
        }
        props.onSelect({ kind: 'edge', piece: ed.piece, edge: ed.edgeId });
        const a = ed.pts[0];
        const b = ed.pts[ed.pts.length - 1];
        const ch = sub(b, a);
        const L = Math.hypot(ch.x, ch.y) || 1;
        setDrag({ kind: 'edge', piece: ed.piece, edgeId: ed.edgeId, start: c, normal: v(-ch.y / L, ch.x / L), id: nextDragId('line'), free: e.shiftKey });
        return;
      }
      if (hit) props.onSelect({ kind: 'piece', id: basePieceId(hit.l.piece.id) });
      return;
    }
    if (tool === 'warp') {
      if (hit) {
        const zone = garment.warpZone(hit.l.piece.id, hit.local, pattern, design);
        if (zone) setDrag({ kind: 'warp', pieceId: hit.l.piece.id, zone, start: hit.local, now: hit.local, off: hit.l.off, id: nextDragId('warp') });
      }
      return;
    }
    // reshape: select what was clicked
    if (hit) props.onSelect({ kind: 'piece', id: basePieceId(hit.l.piece.id) });
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const { sx, sy } = screen(e);
    const c = toContent(sx, sy);
    if (!drag && draw.active) {
      draw.move(e, c);
      setHover({ content: c, piece: null });
      return;
    }
    if (!drag) {
      const hit = pieceAt(c);
      setHover({ content: c, piece: hit ? { id: hit.l.piece.id, local: hit.local } : null });
      return;
    }
    if (drag.kind === 'pan') {
      setView({ ...drag.v0, tx: drag.v0.tx + sx - drag.x0, ty: drag.v0.ty + sy - drag.y0 });
    } else if (drag.kind === 'tape') {
      setDrag({ ...drag, b: c });
    } else if (drag.kind === 'handle') {
      const d = handleDelta(drag.h, sub(c, drag.start));
      props.onAlter({ dragId: drag.id, tool: 'reshape', name: `Reshape: ${drag.h.label.split(':')[0].toLowerCase()}`, param: drag.h.param, delta: d });
    } else if (drag.kind === 'motif') {
      props.onMoveMotif(drag.id, Math.round(c.x - drag.pieceOff.x - drag.dx), Math.round(c.y - drag.pieceOff.y - drag.dy), drag.dragId);
    } else if (drag.kind === 'node') {
      const d = sub(c, drag.start);
      const so = shapeOptsFor(e.altKey);
      props.onShape(drag.id, `Moved the ${drag.name}`, (layer) => moveNode(layer, props.basePattern, drag.piece, drag.key, v(Math.round(d.x * 2) / 2, Math.round(d.y * 2) / 2), so), so.link);
    } else if (drag.kind === 'hdl') {
      const so = shapeOptsFor(false); // Alt on a curve handle breaks the handle pair instead
      const vec = add(drag.orig, sub(c, drag.start));
      const h: { hin?: Vec2 | null; hout?: Vec2 | null } = { [drag.which]: vec };
      if (!drag.free && drag.other) {
        const L = Math.hypot(drag.other.x, drag.other.y);
        const n = Math.hypot(vec.x, vec.y) || 1;
        h[drag.which === 'hin' ? 'hout' : 'hin'] = v((-vec.x / n) * L, (-vec.y / n) * L);
      }
      props.onShape(drag.id, 'Shaped a curve', (layer) => setHandles(layer, props.basePattern, drag.piece, drag.key, h, so), so.link);
    } else if (drag.kind === 'edge') {
      const d = sub(c, drag.start);
      const k = d.x * drag.normal.x + d.y * drag.normal.y;
      const delta = drag.free || e.shiftKey ? d : v(drag.normal.x * k, drag.normal.y * k);
      const so = shapeOptsFor(e.altKey);
      props.onShape(drag.id, `Moved the ${(EDGE_NAMES[drag.edgeId] ?? drag.edgeId).toLowerCase()}`, (layer) => moveEdge(layer, props.basePattern, drag.piece, drag.edgeId, v(Math.round(delta.x * 2) / 2, Math.round(delta.y * 2) / 2), so), so.link);
    } else if (drag.kind === 'pull') {
      const d = sub(c, drag.start);
      if (Math.hypot(d.x, d.y) * view.s < 3) return;
      const so = shapeOptsFor(e.altKey);
      const r = (layer: ShapeEdits | undefined) => insertNode(layer, props.basePattern, drag.piece, drag.edgeId, drag.t, drag.at, so, drag.pid);
      props.onShape(
        drag.id,
        'Seam Pen: pulled a curve',
        (layer) => {
          const ins = r(layer);
          return setHandles(ins.shapes, props.basePattern, drag.piece, ins.key, { hin: v(-d.x, -d.y), hout: d }, so);
        },
        so.link,
      );
    } else if (drag.kind === 'dart') {
      const d = sub(sub(c, drag.off), drag.mid);
      const length = Math.round(Math.hypot(d.x, d.y));
      const angle = Math.round((Math.atan2(d.x * drag.T.x + d.y * drag.T.y, d.x * drag.N.x + d.y * drag.N.y) * 180) / Math.PI);
      props.onDart?.(drag.piece, drag.dartId, 'Dart: moved its point', { length: Math.min(400, Math.max(20, length)), angle: Math.min(60, Math.max(-60, angle)) }, drag.id);
    } else if (drag.kind === 'fisheye') {
      const d = sub(c, drag.start);
      const r = (x: number) => Math.round(Math.min(1, Math.max(0, x)) * 1000) / 1000;
      props.onDart?.(drag.piece, drag.dartId, 'Dart: moved the fish-eye dart', { u: r(drag.u0 + d.x / drag.w), v: r(drag.v0 + d.y / drag.h) }, drag.id);
    } else if (drag.kind === 'warp') {
      const now = sub(c, drag.off);
      setDrag({ ...drag, now });
      props.onAlter({ dragId: drag.id, tool: 'warp', name: `Fit Warp: ${drag.zone.name}`, param: drag.zone.param, delta: warpDelta(drag.zone, drag.start, now) });
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (!drag && draw.active) {
      const { sx, sy } = screen(e);
      draw.up(e, toContent(sx, sy));
      return;
    }
    if (!drag) return;
    const { sx, sy } = screen(e);
    if (drag.kind === 'tape') {
      if (Math.hypot(sx - drag.sx, sy - drag.sy) < 4) {
        const near = pieceNear(drag.a, Math.max(8, 10 / view.s));
        setTape(near ? { edge: { pieceId: near.l.piece.id, id: near.e.id, length: near.e.length, at: drag.a } } : null);
      } else setTape({ a: drag.a, b: drag.b, label: fmt(dist(drag.a, drag.b)) });
    }
    if (drag.kind === 'handle' || drag.kind === 'warp') props.onAlterEnd(drag.id);
    if (drag.kind === 'node' || drag.kind === 'hdl') props.onShapeEnd(drag.id, { kind: 'node', piece: drag.piece, key: drag.key });
    if (drag.kind === 'edge') props.onShapeEnd(drag.id, { kind: 'edge', piece: drag.piece, edge: drag.edgeId });
    if (drag.kind === 'pull') props.onShapeEnd(drag.id, { kind: 'edge', piece: drag.piece, edge: drag.edgeId });
    if (drag.kind === 'dart' || drag.kind === 'fisheye') props.onSelect({ kind: 'dart', piece: drag.piece, id: drag.dartId });
    setDrag(null);
  };

  // ---------- drawing helpers ----------
  const px = (n: number) => n / view.s; // n screen pixels in content mm

  const gridStep = unit === 'cm' ? 10 : 25.4;
  const grid = useMemo(() => {
    const lines: { x?: number; y?: number; major: boolean }[] = [];
    const majorEvery = unit === 'cm' ? 10 : 12;
    const minorVisible = gridStep * view.s >= 5;
    const step = minorVisible ? gridStep : gridStep * majorEvery;
    const c0 = toContent(0, 0);
    const c1 = toContent(size.w, size.h);
    for (let i = Math.floor(c0.x / step); i * step <= c1.x; i++) lines.push({ x: view.tx + i * step * view.s, major: minorVisible ? i % majorEvery === 0 : true });
    for (let i = Math.floor(c0.y / step); i * step <= c1.y; i++) lines.push({ y: view.ty + i * step * view.s, major: minorVisible ? i % majorEvery === 0 : true });
    return lines;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, size, unit]);

  const cursor = panning ? (drag?.kind === 'pan' ? 'grabbing' : 'grab') : draw.cursor ? draw.cursor : tool === 'tape' || tool === 'pen' ? 'crosshair' : tool === 'point' ? 'default' : tool === 'fill' || tool === 'colourway' ? 'cell' : tool === 'stamp' ? 'copy' : tool === 'warp' ? 'ew-resize' : 'default';

  const hoverZone = useMemo(() => {
    if (tool !== 'warp' || !hover?.piece) return null;
    return garment.warpZone(hover.piece.id, hover.piece.local, pattern, design);
  }, [hover, tool, pattern, design, garment]);

  const selectedPiece = selection.kind === 'piece' ? selection.id : null;
  const selectedMotif = selection.kind === 'motif' ? selection.id : null;

  // ---------- free-form overlay (Direct Select and Seam Pen) ----------
  const shownPiece = (base: string) => layout.find((l) => basePieceId(l.piece.id) === base && !l.piece.id.endsWith('#L'));
  const edgeName = (id: string) => EDGE_NAMES[id] ?? id;
  const hoverEdge = useMemo(() => (tool === 'point' || tool === 'pen' || tool === 'dart') && hover && !drag ? edgeHit(hover.content) : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hover, tool, drag, pattern, view.s]);
  const nodeEdgesText = (base: string, n: ResolvedNode) => {
    const l = shownPiece(base);
    if (!l) return '';
    const E = l.piece.edges;
    const i = E.findIndex((e) => e.id === n.edgeId);
    const parts = [E[i]];
    if (n.kind === 'corner') parts.unshift(E[(i - 1 + E.length) % E.length]);
    return parts.map((e) => `${edgeName(e.id)} ${fmt(edgeLength(e))}`).join(' · ');
  };
  function freeformOverlay() {
    const out: JSX.Element[] = [];
    const selNode = selection.kind === 'node' ? selection : null;
    const selEdge = selection.kind === 'edge' ? selection : null;
    for (const [base, lists] of Object.entries(props.nodes)) {
      const l = shownPiece(base);
      if (!l) continue;
      const off = l.off;
      const g: JSX.Element[] = [];
      if (selEdge && selEdge.piece === base) {
        const e = l.piece.edges.find((x) => x.id === selEdge.edge);
        if (e) g.push(<path key="sel-edge" d={pathD(e.points, false)} fill="none" stroke="#f4c542" strokeWidth={px(5)} strokeLinecap="round" opacity={0.9} data-testid="selected-edge" />);
      }
      if (hoverEdge && hoverEdge.piece === base) g.push(<path key="hov-edge" d={pathD(hoverEdge.pts, false)} fill="none" stroke="#ffffff" strokeWidth={px(3.5)} strokeLinecap="round" opacity={0.7} />);
      for (const h of visibleHandles().filter((x) => x.piece === base)) {
        const q = add(h.node.p, h.vec);
        g.push(
          <g key={`h-${h.node.key}-${h.which}`} className="curve-handle" data-testid={`handle-${base}-${h.node.key}-${h.which}`}>
            <line x1={h.node.p.x} y1={h.node.p.y} x2={q.x} y2={q.y} strokeWidth={px(1.3)} />
            <circle cx={q.x} cy={q.y} r={px(4)} strokeWidth={px(1.3)} />
          </g>,
        );
      }
      for (const n of lists.flat()) {
        const isSel = selNode && selNode.piece === base && selNode.key === n.key;
        const r = px(isSel ? 6 : 4.5);
        g.push(
          n.kind === 'corner' ? (
            <rect key={n.key} x={n.p.x - r} y={n.p.y - r} width={2 * r} height={2 * r} className={`anchor ${isSel ? 'sel' : ''}`} strokeWidth={px(1.5)} data-testid={`node-${base}-${n.key}`} />
          ) : (
            <circle key={n.key} cx={n.p.x} cy={n.p.y} r={r} className={`anchor ${n.kind} ${isSel ? 'sel' : ''}`} strokeWidth={px(1.5)} data-testid={`node-${base}-${n.key}`} />
          ),
        );
      }
      out.push(
        <g key={base} transform={`translate(${off.x} ${off.y})`}>
          {g}
        </g>,
      );
    }
    return <g className="freeform">{out}</g>;
  }
  function dartOverlay() {
    const sel = selection.kind === 'dart' ? selection : null;
    const g: JSX.Element[] = [];
    if (hoverEdge) {
      const l = shownPiece(hoverEdge.piece);
      if (l) g.push(<path key="hov" transform={`translate(${l.off.x} ${l.off.y})`} d={pathD(hoverEdge.pts, false)} fill="none" stroke="#ffffff" strokeWidth={px(3.5)} strokeLinecap="round" opacity={0.7} />);
    }
    for (const dt of shownDarts()) {
      const isSel = sel && sel.piece === dt.piece && sel.id === dt.id;
      const r = px(isSel ? 7 : 5.5);
      g.push(
        <g key={`${dt.piece}-${dt.id}`} transform={`translate(${dt.off.x} ${dt.off.y})`} className={`dart-mark ${isSel ? 'sel' : ''}`} data-testid={`dart-${dt.piece}-${dt.edgeId}`}>
          <path d={pathD([dt.m1, dt.apex, dt.m2], false)} fill="none" strokeWidth={px(isSel ? 3 : 2)} />
          <path d={`M${dt.apex.x} ${dt.apex.y - r}L${dt.apex.x + r} ${dt.apex.y}L${dt.apex.x} ${dt.apex.y + r}L${dt.apex.x - r} ${dt.apex.y}Z`} strokeWidth={px(1.5)} className="dart-point" />
        </g>,
      );
    }
    for (const fe of shownFishEyes()) {
      const isSel = sel && sel.piece === fe.piece && sel.id === fe.f.id;
      const { f } = fe;
      g.push(
        <path
          key={`${fe.piece}-${f.id}`}
          transform={`translate(${fe.off.x} ${fe.off.y})`}
          className={`dart-mark fisheye ${isSel ? 'sel' : ''}`}
          data-testid={`fisheye-${fe.piece}`}
          d={pathD([f.top, f.right, f.bottom, f.left])}
          fill="rgba(255,255,255,0.25)"
          strokeWidth={px(isSel ? 3 : 2)}
        />,
      );
    }
    return <g className="darts">{g}</g>;
  }
  function freeformBubble() {
    if (drag?.kind === 'node' || drag?.kind === 'hdl' || selection.kind === 'node') {
      const base = drag && 'piece' in drag ? drag.piece : selection.kind === 'node' ? selection.piece : '';
      const key = drag && 'key' in drag ? drag.key : selection.kind === 'node' ? selection.key : '';
      const n = props.nodes[base]?.flat().find((x) => x.key === key);
      const l = shownPiece(base);
      if (n && l) return <Bubble at={toScreen(add(n.p, l.off))} text={nodeEdgesText(base, n)} testId="point-bubble" />;
    }
    const se = drag?.kind === 'edge' ? { piece: drag.piece, edge: drag.edgeId } : selection.kind === 'edge' ? selection : null;
    if (se) {
      const l = shownPiece(se.piece);
      const e = l?.piece.edges.find((x) => x.id === se.edge);
      if (l && e) {
        const mid = nearestOnEdge(e.points, e.points[Math.floor(e.points.length / 2)]).p;
        return <Bubble at={toScreen(add(mid, l.off))} text={`${edgeName(e.id)}: ${fmt(edgeLength(e))}`} testId="edge-bubble" />;
      }
    }
    if (hoverEdge) {
      const l = shownPiece(hoverEdge.piece);
      const e = l?.piece.edges.find((x) => x.id === hoverEdge.edgeId);
      if (l && e) return <Bubble at={toScreen(add(hoverEdge.local, l.off))} text={tool === 'pen' ? `Click to add a point on the ${edgeName(e.id).toLowerCase()}` : tool === 'dart' ? `Click to add a dart on the ${edgeName(e.id).toLowerCase()}` : `${edgeName(e.id)}: ${fmt(edgeLength(e))}`} />;
    }
    if (tool === 'dart' && hover && !drag) {
      const hit = pieceAt(hover.content);
      if (hit && !fishEyeAt(hover.content) && !dartAt(hover.content)) return <Bubble at={toScreen(hover.content)} text="Click inside to add a fish-eye dart (pointed at both ends)" />;
    }
    return null;
  }

  return (
    <div className="mat-wrap" ref={wrap} data-testid="cutting-mat" style={{ cursor }}>
      <svg className="mat" width={size.w} height={size.h} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerLeave={() => !drag && setHover(null)} onContextMenu={(e) => e.preventDefault()}>
        <defs>
          <marker id="grain-arrow" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
            <path d="M0,0 L10,5 L0,10 Z" fill="#1b1b1b" />
          </marker>
          {layout.map(({ piece }) => (
            <clipPath id={`clip-${piece.id.replace('#', '_')}`} key={piece.id}>
              <path d={pathD(cuttingLoop(piece))} />
            </clipPath>
          ))}
        </defs>
        <rect width={size.w} height={size.h} className="mat-bg" />
        <g className="mat-grid">
          {grid.map((g, i) =>
            g.x !== undefined ? <line key={i} x1={g.x} x2={g.x} y1={0} y2={size.h} className={g.major ? 'major' : ''} /> : <line key={i} y1={g.y} y2={g.y} x1={0} x2={size.w} className={g.major ? 'major' : ''} />,
          )}
        </g>
        <g transform={`translate(${view.tx} ${view.ty}) scale(${view.s})`}>
          {layout.map(({ piece, off, w, h }) => {
            const b = baked.get(piece.id);
            const url = bakedUrls.get(piece.id);
            const cid = `clip-${piece.id.replace('#', '_')}`;
            const bb = bounds(cuttingLoop(piece));
            const gp = ghost?.pieces.find((x) => x.id === piece.id);
            const isSel = selectedPiece === basePieceId(piece.id);
            return (
              <g key={piece.id} transform={`translate(${off.x} ${off.y})`} data-piece={piece.id}>
                <path d={pathD(cuttingLoop(piece))} transform={`translate(${px(5)} ${px(7)})`} fill="#00000040" />
                {b && url ? (
                  <g clipPath={`url(#${cid})`}>
                    <image href={url} x={b.minX} y={b.minY} width={b.widthMm} height={b.heightMm} preserveAspectRatio="none" />
                  </g>
                ) : (
                  <path d={pathD(cuttingLoop(piece))} fill="#f6ead2" />
                )}
                <path d={pathD(cuttingLoop(piece))} fill="none" stroke={isSel ? '#f4c542' : '#1b1b1b'} strokeWidth={px(isSel ? 3 : 1.6)} />
                <path d={pathD(sewingLoop(piece))} fill="none" stroke="#fff" strokeWidth={px(2.6)} strokeDasharray={`${px(9)} ${px(5)}`} opacity={0.85} />
                <path d={pathD(sewingLoop(piece))} fill="none" stroke="#1b1b1b" strokeWidth={px(1.1)} strokeDasharray={`${px(9)} ${px(5)}`} />
                {gp && (
                  <g data-testid={`ghost-${piece.id}`}>
                    <path d={pathD(sewingLoop(gp))} fill="none" stroke="#fff" strokeWidth={px(4)} strokeDasharray={`${px(2)} ${px(5)}`} strokeLinecap="round" />
                    <path d={pathD(sewingLoop(gp))} fill="none" stroke="#0aa4d8" strokeWidth={px(2.5)} strokeDasharray={`${px(2)} ${px(5)}`} strokeLinecap="round" />
                  </g>
                )}
                {piece.notches.map((n, i) => {
                  const { p, tangent } = notchGeometry(piece, n);
                  const out = v(tangent.y, -tangent.x);
                  const e = piece.edges.find((x) => x.id === n.edgeId)!;
                  return <path key={i} d={pathD([p, add(p, scale(out, e.allowance))], false)} stroke="#c1121f" strokeWidth={px(2.4)} />;
                })}
                <line x1={piece.grainline[0].x} y1={piece.grainline[0].y} x2={piece.grainline[1].x} y2={piece.grainline[1].y} stroke="#1b1b1b" strokeWidth={px(1.8)} markerEnd="url(#grain-arrow)" markerStart="url(#grain-arrow)" />
                {(piece.fishEyes ?? []).map((f) => (
                  <g key={`fe${f.id}`} className="fisheye-line">
                    <path d={pathD([f.top, f.right, f.bottom, f.left])} fill="none" stroke="#1b1b1b" strokeWidth={px(1.3)} />
                    <line x1={f.top.x} y1={f.top.y} x2={f.bottom.x} y2={f.bottom.y} stroke="#1b1b1b" strokeWidth={px(0.8)} strokeDasharray={`${px(3)} ${px(3)}`} />
                    <title>Fish-eye dart</title>
                  </g>
                ))}
                {(piece.marks ?? []).map((mk, k) =>
                  mk.kind !== 'button' ? (
                    <polyline key={`mk${k}`} className="piece-mark" points={mk.pts.map((q) => `${q.x},${q.y}`).join(' ')} fill="none" stroke="#1b1b1b" strokeWidth={px(1.4)} strokeDasharray={mk.kind === 'slash' ? `${px(8)} ${px(3)} ${px(2)} ${px(3)}` : `${px(4)} ${px(4)}`}>
                      {mk.label && <title>{mk.label}</title>}
                    </polyline>
                  ) : (
                    <circle key={`mk${k}`} className="piece-mark" cx={mk.pts[0].x} cy={mk.pts[0].y} r={4} fill="none" stroke="#1b1b1b" strokeWidth={px(1.2)}>
                      {mk.label && <title>{mk.label}</title>}
                    </circle>
                  ),
                )}
                {/* tall narrow pieces carry their label along the grain, as on a paper pattern */}
                <text
                  x={piece.labelAt.x}
                  y={h > 1.8 * w ? bb.minY + h / 2 : piece.labelAt.y - 40}
                  transform={h > 1.8 * w ? `rotate(-90 ${piece.labelAt.x} ${bb.minY + h / 2})` : undefined}
                  textAnchor="middle"
                  className="piece-label"
                  style={{ fontSize: Math.max(36, px(15)), strokeWidth: px(4) }}
                >
                  {piece.id.endsWith('#R') ? `${piece.name.replace(/ \(.*\)$/, '').toUpperCase()} ×${pattern.pieces.filter((x) => basePieceId(x.id) === basePieceId(piece.id)).reduce((n, x) => n + x.cutQuantity, 0)}` : piece.name.toUpperCase()}
                </text>
                <text x={bb.minX + w / 2} y={bb.maxY + px(22)} textAnchor="middle" className="piece-dim" style={{ fontSize: px(12) }}>
                  {/* stacked when tall, or when one line would run into the next piece at this zoom */}
                  {h > 1.8 * w || `${fmt(w)} × ${fmt(h)} cut size`.length * 6.6 > w * view.s + 12 ? (
                    <>
                      <tspan x={bb.minX + w / 2}>{fmt(w)} ×</tspan>
                      <tspan x={bb.minX + w / 2} dy="1.2em">{fmt(h)}</tspan>
                      <tspan x={bb.minX + w / 2} dy="1.2em">cut size</tspan>
                    </>
                  ) : (
                    <>{fmt(w)} × {fmt(h)} cut size</>
                  )}
                </text>
                {tool === 'reshape' &&
                  motifs
                    .filter((m) => !m.hidden && (m.pieceId === piece.id || m.pieceId === basePieceId(piece.id)))
                    .map((m) => (
                      <circle
                        key={m.id}
                        cx={m.x}
                        cy={m.y}
                        r={m.widthMm / 2}
                        fill="transparent"
                        stroke={selectedMotif === m.id ? '#f4c542' : '#ffffffcc'}
                        strokeWidth={px(selectedMotif === m.id ? 3 : 1.5)}
                        strokeDasharray={`${px(7)} ${px(5)}`}
                        style={{ cursor: 'move' }}
                        data-testid={`motif-${m.id}`}
                        onPointerDown={(e) => {
                          if (panning) return;
                          e.stopPropagation();
                          (e.currentTarget.ownerSVGElement as Element).setPointerCapture(e.pointerId);
                          props.onSelect({ kind: 'motif', id: m.id });
                          const { sx, sy } = screen(e);
                          const c = toContent(sx, sy);
                          setDrag({ kind: 'motif', id: m.id, dx: c.x - off.x - m.x, dy: c.y - off.y - m.y, pieceOff: off, dragId: nextDragId('motif') });
                        }}
                      />
                    ))}
                {tool === 'reshape' &&
                  handles
                    .filter((hd) => hd.pieceId === piece.id)
                    .map((hd) => (
                      <g key={hd.id} className="handle" data-testid={`handle-${hd.id}`}>
                        <title>{hd.label}</title>
                        <circle
                          cx={hd.at.x}
                          cy={hd.at.y}
                          r={px(7)}
                          strokeWidth={px(2)}
                          style={{ cursor: hd.axis === 'x' ? 'ew-resize' : 'ns-resize' }}
                          onPointerDown={(e) => {
                            if (panning) return;
                            e.stopPropagation();
                            (e.currentTarget.ownerSVGElement as Element).setPointerCapture(e.pointerId);
                            const { sx, sy } = screen(e);
                            setDrag({ kind: 'handle', h: hd, start: toContent(sx, sy), id: nextDragId('reshape') });
                          }}
                        />
                      </g>
                    ))}
                {matches && <SeamLengthLabels piece={piece} matches={matches} fmt={fmt} px={px} />}
                {tape && 'edge' in tape && tape.edge.pieceId === piece.id && (
                  <path d={pathD(piece.edges.find((x) => x.id === tape.edge.id)!.points, false)} fill="none" stroke="#f4c542" strokeWidth={px(5)} strokeLinecap="round" />
                )}
              </g>
            );
          })}
          {drag?.kind === 'warp' && (
            <circle cx={drag.now.x + drag.off.x} cy={drag.now.y + drag.off.y} r={70} className="warp-brush" strokeWidth={px(2)} />
          )}
          {hoverZone && !drag && hover && <circle cx={hover.content.x} cy={hover.content.y} r={70} className="warp-brush idle" strokeWidth={px(1.5)} />}
          {(tool === 'point' || tool === 'pen') && freeformOverlay()}
          {tool === 'dart' && dartOverlay()}
          {draw.overlay()}
        </g>
        {/* screen-space overlays */}
        {drag?.kind === 'tape' && <TapeLine a={toScreen(drag.a)} b={toScreen(drag.b)} label={fmt(dist(drag.a, drag.b))} />}
        {tape && 'a' in tape && <TapeLine a={toScreen(tape.a)} b={toScreen(tape.b)} label={tape.label} />}
        {tape && 'edge' in tape && <Bubble at={toScreen(tape.edge.at)} text={`${EDGE_NAMES[tape.edge.id] ?? tape.edge.id}: ${fmt(tape.edge.length)} on the sewing line`} testId="tape-edge" />}
        {(tool === 'point' || tool === 'pen' || tool === 'dart') && freeformBubble()}
        {(() => {
          const b = draw.bubble();
          return b && !panning ? <Bubble at={toScreen(b.at)} text={b.text} testId="draw-bubble" /> : null;
        })()}
        {hoverZone && !drag && hover && <Bubble at={toScreen(hover.content)} text={`Warp the ${hoverZone.name}`} />}
        {drag?.kind === 'warp' && <Bubble at={toScreen(add(drag.now, drag.off))} text={`${drag.zone.name}: ${warpDelta(drag.zone, drag.start, drag.now) >= 0 ? 'let out' : 'take in'} ${fmt(Math.abs(warpDelta(drag.zone, drag.start, drag.now)))}`} />}
        <Rulers view={view} size={size} unit={unit} ruler={RULER} cursor={hover?.content ?? null} />
      </svg>
      <div className="zoom">
        <button onClick={() => zoomAt(size.w / 2, size.h / 2, 0.8)} aria-label="Zoom out">
          −
        </button>
        <span data-testid="zoom-level" title="100% is actual size on a standard 96 dpi screen">{Math.round((view.s / (96 / 25.4)) * 100)}%</span>
        <button onClick={() => zoomAt(size.w / 2, size.h / 2, 1.25)} aria-label="Zoom in">
          +
        </button>
        <button onClick={fit}>Fit</button>
        <button onClick={() => (fitted.current = true, setView((vw) => ({ s: 96 / 25.4, tx: size.w / 2 - ((size.w / 2 - vw.tx) / vw.s) * (96 / 25.4), ty: size.h / 2 - ((size.h / 2 - vw.ty) / vw.s) * (96 / 25.4) })))} title="Actual size on a standard 96 dpi screen">
          1:1
        </button>
      </div>
    </div>
  );

}

function Bubble({ at, text, testId }: { at: Vec2; text: string; testId?: string }) {
  const w = text.length * 6.6 + 16;
  return (
    <g transform={`translate(${at.x + 14} ${at.y - 30})`} className="bubble" data-testid={testId}>
      <rect width={w} height={22} rx={6} />
      <text x={8} y={15}>
        {text}
      </text>
    </g>
  );
}

function TapeLine({ a, b, label }: { a: Vec2; b: Vec2; label: string }) {
  const mid = v((a.x + b.x) / 2, (a.y + b.y) / 2);
  const w = label.length * 7 + 14;
  return (
    <g className="tape-line" data-testid="tape-line">
      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
      <circle cx={a.x} cy={a.y} r={3.5} />
      <circle cx={b.x} cy={b.y} r={3.5} />
      <g transform={`translate(${mid.x - w / 2} ${mid.y - 28})`}>
        <rect width={w} height={22} rx={4} />
        <text x={w / 2} y={15} textAnchor="middle">
          {label}
        </text>
      </g>
    </g>
  );
}

/** Tape-measure rulers along the top and left, in the client's unit. */
function Rulers({ view, size, unit, ruler, cursor }: { view: View; size: { w: number; h: number }; unit: Unit; ruler: number; cursor: Vec2 | null }) {
  const unitMm = unit === 'cm' ? 10 : 25.4;
  // pick tick spacing so ticks are >= 6 px and labels >= 48 px apart
  const tickOptions = unit === 'cm' ? [1, 5, 10, 50, 100, 500] : [25.4 / 8, 25.4 / 4, 25.4, 25.4 * 6, 25.4 * 12];
  const labelOptions = unit === 'cm' ? [10, 50, 100, 500, 1000] : [25.4, 25.4 * 6, 25.4 * 12, 25.4 * 36];
  const tick = tickOptions.find((t) => t * view.s >= 6) ?? tickOptions[tickOptions.length - 1];
  const label = labelOptions.find((t) => t * view.s >= 48) ?? labelOptions[labelOptions.length - 1];
  const marks = (len: number, t0: number) => {
    const out: { p: number; mm: number; big: boolean; lab: boolean }[] = [];
    const a = Math.floor((-t0 / view.s) / tick);
    const b = Math.ceil(((len - t0) / view.s) / tick);
    for (let i = a; i <= b && out.length < 2000; i++) {
      const mm = i * tick;
      const lab = Math.abs(mm / label - Math.round(mm / label)) < 1e-6;
      const big = lab || Math.abs(mm / unitMm - Math.round(mm / unitMm)) < 1e-6;
      out.push({ p: t0 + mm * view.s, mm, big, lab });
    }
    return out;
  };
  const top = marks(size.w, view.tx);
  const left = marks(size.h, view.ty);
  const num = (mm: number) => {
    const n = mm / unitMm;
    return `${Math.round(n * 10) / 10}`;
  };
  return (
    <g className="rulers" pointerEvents="none">
      <rect x={0} y={0} width={size.w} height={ruler} className="tape" />
      <rect x={0} y={0} width={ruler} height={size.h} className="tape" />
      {top.map((m, i) =>
        m.p < ruler ? null : (
          <g key={`t${i}`}>
            <line x1={m.p} x2={m.p} y1={ruler} y2={ruler - (m.lab ? 12 : m.big ? 8 : 4)} />
            {m.lab && (
              <text x={m.p + 2} y={10}>
                {num(m.mm)}
              </text>
            )}
          </g>
        ),
      )}
      {left.map((m, i) =>
        m.p < ruler ? null : (
          <g key={`l${i}`}>
            <line y1={m.p} y2={m.p} x1={ruler} x2={ruler - (m.lab ? 12 : m.big ? 8 : 4)} />
            {m.lab && (
              <text x={2} y={m.p + 10} transform={`rotate(-90 ${8} ${m.p + 10})`}>
                {num(m.mm)}
              </text>
            )}
          </g>
        ),
      )}
      {cursor && (
        <>
          <line className="cursor" x1={view.tx + cursor.x * view.s} x2={view.tx + cursor.x * view.s} y1={0} y2={ruler} />
          <line className="cursor" y1={view.ty + cursor.y * view.s} y2={view.ty + cursor.y * view.s} x1={0} x2={ruler} />
        </>
      )}
      <rect x={0} y={0} width={ruler} height={ruler} className="tape corner" />
      <text x={4} y={16} className="unit">
        {unit}
      </text>
    </g>
  );
}

export type { PatternPiece };
