// The cutting mat: the pattern at true proportions on a green mat with a 1 cm
// (or 1 inch) grid and tape-measure rulers, panned and zoomed like a photo.
// Tools act on it the way they act on a picture in a photo editor.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Pattern, PatternPiece, cuttingLoop, sewingLoop, notchGeometry } from '../core/pattern';
import { KaftanParams } from '../core/kaftan';
import { Vec2, v, add, sub, scale, bounds, dist } from '../core/geometry';
import { Motif } from '../core/project';
import { Unit } from '../core/measurements';
import { BakedPiece } from '../render/texture';
import { ToolId, Handle, reshapeHandles, handleDelta, warpZone, warpDelta, penMark, edgeAt, insidePiece, EDGE_NAMES, basePieceId, WarpZone, PenMark } from '../core/tools';

export type Selection =
  | { kind: 'client' }
  | { kind: 'block' }
  | { kind: 'fabric' }
  | { kind: 'piece'; id: string }
  | { kind: 'alteration'; id: string }
  | { kind: 'motif'; id: string }
  | { kind: 'trim'; id: string };

export interface AlterDrag {
  /** one id per drag; repeated calls with the same id update the same change */
  dragId: string;
  tool: 'reshape' | 'warp' | 'pen';
  name: string;
  param: keyof KaftanParams;
  /** for reshape and warp: change since the drag started; for pen: absolute target */
  delta?: number;
  value?: number;
}

interface Props {
  pattern: Pattern;
  /** the block alone, drawn as a faint outline when alterations change it */
  ghost: Pattern | null;
  design: KaftanParams;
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
  | { kind: 'warp'; pieceId: string; zone: WarpZone; start: Vec2; now: Vec2; off: Vec2; id: string };

const pathD = (pts: Vec2[], closed = true) => pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ') + (closed ? 'Z' : '');

const GAP = 90;

let dragSeq = 0;
const nextDragId = (p: string) => `${p}-${Date.now().toString(36)}-${++dragSeq}`;

export function CuttingMat(props: Props) {
  const { pattern, ghost, design, baked, bakedUrls, motifs, hiddenPieces, tool, unit, selection, fmt } = props;
  const wrap = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [view, setView] = useState<View>({ s: 0.3, tx: 40, ty: 40 });
  const [drag, setDrag] = useState<Drag | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);
  const [hover, setHover] = useState<{ content: Vec2; piece: { id: string; local: Vec2 } | null } | null>(null);
  const [tape, setTape] = useState<{ a: Vec2; b: Vec2; label: string } | { edge: { pieceId: string; id: string; length: number; at: Vec2 } } | null>(null);
  const fitted = useRef(false);

  const shown = pattern.pieces.filter((p) => p.id !== 'sleeve#L' && !hiddenPieces.has(basePieceId(p.id)));

  // layout: pieces side by side; frozen during a drag so the piece under the pointer does not jump
  const computeLayout = () => {
    let x = 0;
    return pattern.pieces
      .filter((p) => p.id !== 'sleeve#L')
      .map((piece) => {
        const b = bounds(cuttingLoop(piece));
        const off = v(x - b.minX, -b.minY);
        x += b.maxX - b.minX + GAP;
        return { piece, off, w: b.maxX - b.minX, h: b.maxY - b.minY };
      });
  };
  const liveLayout = useMemo(computeLayout, [pattern]);
  const frozen = useRef(liveLayout);
  if (!drag || drag.kind === 'pan' || drag.kind === 'tape') frozen.current = liveLayout;
  const layout = frozen.current
    .map((l) => ({ ...l, piece: pattern.pieces.find((p) => p.id === l.piece.id)! }))
    .filter((l) => l.piece && shown.some((s) => s.id === l.piece.id));
  const extent = useMemo(() => {
    const w = liveLayout.reduce((s, l) => s + l.w + GAP, -GAP);
    const h = Math.max(...liveLayout.map((l) => l.h));
    return { w, h };
  }, [liveLayout]);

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
    const s = Math.min((size.w - RULER - 2 * pad) / extent.w, (size.h - RULER - 2 * pad - 60) / extent.h);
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

  const handles = useMemo(() => reshapeHandles(pattern, design), [pattern, design]);

  const panning = tool === 'hand' || spaceDown;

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
    if (tool === 'pen') {
      const target = hit ?? pieceNear(c, 25 / Math.max(view.s, 0.05) * 0.3 + 15);
      if (target) {
        const mark = penMark(target.l.piece, target.local, pattern, design, Math.max(15, 12 / view.s));
        if (mark) {
          const id = nextDragId('pen');
          props.onAlter({ dragId: id, tool: 'pen', name: `Seam Pen: ${mark.label.toLowerCase()}`, param: mark.param, value: mark.value });
          props.onAlterEnd(id);
        }
      }
      return;
    }
    if (tool === 'warp') {
      if (hit) {
        const zone = warpZone(hit.l.piece.id, hit.local, pattern, design);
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
    } else if (drag.kind === 'warp') {
      const now = sub(c, drag.off);
      setDrag({ ...drag, now });
      props.onAlter({ dragId: drag.id, tool: 'warp', name: `Fit Warp: ${drag.zone.name}`, param: drag.zone.param, delta: warpDelta(drag.zone, drag.start, now) });
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (!drag) return;
    const { sx, sy } = screen(e);
    if (drag.kind === 'tape') {
      if (Math.hypot(sx - drag.sx, sy - drag.sy) < 4) {
        const near = pieceNear(drag.a, Math.max(8, 10 / view.s));
        setTape(near ? { edge: { pieceId: near.l.piece.id, id: near.e.id, length: near.e.length, at: drag.a } } : null);
      } else setTape({ a: drag.a, b: drag.b, label: fmt(dist(drag.a, drag.b)) });
    }
    if (drag.kind === 'handle' || drag.kind === 'warp') props.onAlterEnd(drag.id);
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

  const cursor = panning ? (drag?.kind === 'pan' ? 'grabbing' : 'grab') : tool === 'tape' || tool === 'pen' ? 'crosshair' : tool === 'fill' || tool === 'colourway' ? 'cell' : tool === 'stamp' ? 'copy' : tool === 'warp' ? 'ew-resize' : 'default';

  const hoverMark: { mark: PenMark; at: Vec2 } | null = useMemo(() => {
    if (tool !== 'pen' || !hover) return null;
    for (const l of layout) {
      const local = sub(hover.content, l.off);
      const m = penMark(l.piece, local, pattern, design, Math.max(15, 12 / view.s));
      if (m) return { mark: m, at: hover.content };
    }
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hover, tool, pattern, design, view.s]);

  const hoverZone = useMemo(() => {
    if (tool !== 'warp' || !hover?.piece) return null;
    return warpZone(hover.piece.id, hover.piece.local, pattern, design);
  }, [hover, tool, pattern, design]);

  const selectedPiece = selection.kind === 'piece' ? selection.id : null;
  const selectedMotif = selection.kind === 'motif' ? selection.id : null;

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
                <text x={piece.labelAt.x} y={piece.labelAt.y - 40} textAnchor="middle" className="piece-label" style={{ fontSize: Math.max(36, px(15)), strokeWidth: px(4) }}>
                  {piece.id.startsWith('sleeve') ? 'SLEEVE ×2' : piece.name.toUpperCase()}
                </text>
                <text x={bb.minX + w / 2} y={bb.maxY + px(22)} textAnchor="middle" className="piece-dim" style={{ fontSize: px(12) }}>
                  {fmt(w)} × {fmt(h)} cut size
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
          {hoverMark && <line x1={hoverMark.at.x - px(12)} x2={hoverMark.at.x + px(12)} y1={hoverMark.at.y} y2={hoverMark.at.y} stroke="#fff" strokeWidth={px(4)} strokeLinecap="round" />}
        </g>
        {/* screen-space overlays */}
        {drag?.kind === 'tape' && <TapeLine a={toScreen(drag.a)} b={toScreen(drag.b)} label={fmt(dist(drag.a, drag.b))} />}
        {tape && 'a' in tape && <TapeLine a={toScreen(tape.a)} b={toScreen(tape.b)} label={tape.label} />}
        {tape && 'edge' in tape && <Bubble at={toScreen(tape.edge.at)} text={`${EDGE_NAMES[tape.edge.id] ?? tape.edge.id}: ${fmt(tape.edge.length)} on the sewing line`} testId="tape-edge" />}
        {hoverMark && <Bubble at={toScreen(hoverMark.at)} text={`${hoverMark.mark.label}: ${fmt(hoverMark.mark.value)}`} />}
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
