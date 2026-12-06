// The cutting mat's own-piece tools: Draw Piece, Scissors and Sew. Kept out of
// Canvas.tsx; the mat hands pointer events here when one of them is in use.
import { useEffect, useRef, useState } from 'react';
import { Pattern, PatternPiece, edgeLength } from '../core/pattern';
import { Vec2, v, add, sub, dist } from '../core/geometry';
import { ToolId, basePieceId, EDGE_NAMES } from '../core/tools';
import {
  DrawnPattern,
  DrawnPiece,
  DrawnSeam,
  autoReversed,
  cornerIndices,
  cutPiece,
  ellipsePiece,
  isDrawnId,
  lineName,
  nearestOnOutline,
  newSeamId,
  outline,
  penPiece,
  rectanglePiece,
  splitSegment,
  strokePiece,
  movePiece,
} from '../core/drawn';
import type { Selection } from './Canvas';
import type { BodyGuide } from './app/bodyGuide';

export type DrawMode = 'pen' | 'free' | 'rect' | 'ellipse';

export interface DrawToolsProps {
  tool: ToolId;
  mode: DrawMode;
  drawn: DrawnPattern;
  pattern: Pattern;
  /** pieces on the mat and where each sits (drawn pieces at 0,0) */
  layout: { piece: PatternPiece; off: Vec2 }[];
  /** px per mm */
  scale: number;
  selection: Selection;
  guide: BodyGuide | null;
  fmt(mm: number): string;
  onSelect(s: Selection): void;
  /** change the drawn pieces; one key per gesture is one undo step */
  onDrawn(fn: (d: DrawnPattern) => DrawnPattern, label: string, key?: string, select?: Selection): void;
  onNotice(text: string, kind?: 'info' | 'warn'): void;
}

type Drag =
  | { kind: 'pen'; start: Vec2 }
  | { kind: 'free'; pts: Vec2[] }
  | { kind: 'box'; a: Vec2; b: Vec2 }
  | { kind: 'anchor'; piece: string; node: string; start: Vec2; orig: DrawnPiece; key: string; moved: boolean }
  | { kind: 'handle'; piece: string; node: string; which: 'hin' | 'hout'; start: Vec2; orig: DrawnPiece; key: string; free: boolean }
  | { kind: 'move'; piece: string; start: Vec2; orig: DrawnPiece; key: string; moved: boolean }
  | { kind: 'cut'; pts: Vec2[] };

let gesture = 0;
const keyFor = (p: string) => `drag:${p}-${Date.now().toString(36)}-${++gesture}`;

const pathD = (pts: Vec2[], closed = true) => pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ') + (closed ? 'Z' : '');

/** Number of pieces called "Piece n" so far, for the next name. */
const nextName = (d: DrawnPattern, base = 'Piece') => {
  let n = d.pieces.length + 1;
  while (d.pieces.some((p) => p.name === `${base} ${n}`)) n++;
  return `${base} ${n}`;
};

/** Seams between drawn lines (or a drawn line and a drafted edge) get colours and numbers on the mat. */
export const SEAM_COLOURS = ['#e85d04', '#2a9d8f', '#8338ec', '#d62828', '#0077b6', '#bc6c25', '#ff006e', '#2b9348'];

export function useDrawTools(p: DrawToolsProps) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const [path, setPath] = useState<{ p: Vec2; hout: Vec2 | null }[]>([]);
  const [hover, setHover] = useState<Vec2 | null>(null);
  const [anchor, setAnchor] = useState<{ piece: string; node: string } | null>(null);
  const [sewFirst, setSewFirst] = useState<{ piece: string; edge: string } | null>(null);
  const ref = useRef(p);
  ref.current = p;
  const active = p.tool === 'draw' || p.tool === 'scissors' || p.tool === 'sew';
  const px = (n: number) => n / p.scale;

  useEffect(() => {
    setPath([]);
    setSewFirst(null);
    setDrag(null);
  }, [p.tool, p.mode]);

  const finishPath = (pts = path) => {
    const pc = penPiece(nextName(ref.current.drawn), pts);
    setPath([]);
    if (!pc) return ref.current.onNotice('A piece needs at least three points round an area.', 'warn');
    add1(pc, 'Drew a piece with the pen');
  };
  const add1 = (pc: DrawnPiece, label: string) => {
    const P = ref.current;
    const placed = placeNew(pc, P.guide);
    P.onDrawn((d) => ({ ...d, pieces: [...d.pieces, placed] }), `${label}: ${placed.name}`, undefined, { kind: 'piece', id: placed.id });
  };

  // Enter closes the pen's path, Escape drops it, Backspace takes off the last point (or deletes a selected point)
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
      if (e.key === 'Escape') (setPath([]), setSewFirst(null));
      else if (e.key === 'Enter' && path.length >= 3) finishPath();
      else if ((e.key === 'Backspace' || e.key === 'Delete') && path.length) {
        e.preventDefault();
        e.stopImmediatePropagation();
        setPath((x) => x.slice(0, -1));
      } else if ((e.key === 'Backspace' || e.key === 'Delete') && anchor && ref.current.tool === 'draw') {
        e.preventDefault();
        e.stopImmediatePropagation();
        const a = anchor;
        ref.current.onDrawn(
          (d) => ({ ...d, pieces: d.pieces.map((pc) => (pc.id === a.piece && pc.nodes.length > 3 ? { ...pc, nodes: pc.nodes.filter((n) => n.id !== a.node) } : pc)) }),
          'Deleted a point',
        );
        setAnchor(null);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  const drawnPiece = (id: string) => p.drawn.pieces.find((x) => x.id === id);

  // ---------- hit tests (screen tolerance in px) ----------
  const anchorAt = (c: Vec2) => {
    let best: { piece: string; node: string; d: number } | null = null;
    for (const pc of p.drawn.pieces)
      for (const n of pc.nodes) {
        const d = dist(v(n.x, n.y), c) * p.scale;
        if (d <= 8 && (!best || d < best.d)) best = { piece: pc.id, node: n.id, d };
      }
    return best;
  };
  const handleAt = (c: Vec2) => {
    if (!anchor) return null;
    const pc = drawnPiece(anchor.piece);
    const i = pc?.nodes.findIndex((n) => n.id === anchor.node) ?? -1;
    if (!pc || i < 0) return null;
    // the selected point's handles and its neighbours' facing handles
    const k = pc.nodes.length;
    const cand: { node: string; which: 'hin' | 'hout' }[] = [
      { node: pc.nodes[i].id, which: 'hin' },
      { node: pc.nodes[i].id, which: 'hout' },
      { node: pc.nodes[(i + 1) % k].id, which: 'hin' },
      { node: pc.nodes[(i - 1 + k) % k].id, which: 'hout' },
    ];
    for (const h of cand) {
      const n = pc.nodes.find((x) => x.id === h.node)!;
      const vec = n[h.which];
      if (vec && dist(add(v(n.x, n.y), vec), c) * p.scale <= 7) return { piece: pc.id, ...h };
    }
    return null;
  };
  const outlineAt = (c: Vec2) => {
    let best: { piece: string; seg: number; t: number; d: number } | null = null;
    for (const pc of p.drawn.pieces) {
      const r = nearestOnOutline(pc, c);
      const d = r.d * p.scale;
      if (d <= 6 && (!best || d < best.d)) best = { piece: pc.id, seg: r.seg, t: r.t, d };
    }
    return best;
  };
  const drawnInside = (c: Vec2) => {
    for (let i = p.drawn.pieces.length - 1; i >= 0; i--) {
      const pc = p.drawn.pieces[i];
      const o = outline(pc).pts;
      let inside = false;
      for (let a = 0, b = o.length - 1; a < o.length; b = a++) if (o[a].y > c.y !== o[b].y > c.y && c.x < ((o[b].x - o[a].x) * (c.y - o[a].y)) / (o[b].y - o[a].y) + o[a].x) inside = !inside;
      if (inside) return pc;
    }
    return null;
  };
  /** any line of any piece on the mat: drawn lines, or the drafted pattern's edges */
  const lineAt = (c: Vec2) => {
    let best: { piece: string; edge: string; d: number; pts: Vec2[]; off: Vec2 } | null = null;
    for (const l of p.layout) {
      const q = sub(c, l.off);
      for (const e of l.piece.edges) {
        for (let i = 1; i < e.points.length; i++) {
          const a = e.points[i - 1], b = e.points[i];
          const ab = sub(b, a);
          const L2 = ab.x * ab.x + ab.y * ab.y || 1;
          const t = Math.max(0, Math.min(1, ((q.x - a.x) * ab.x + (q.y - a.y) * ab.y) / L2));
          const d = dist(q, v(a.x + ab.x * t, a.y + ab.y * t)) * p.scale;
          if (d <= 7 && (!best || d < best.d)) best = { piece: l.piece.id, edge: e.id, d, pts: e.points, off: l.off };
        }
      }
    }
    return best;
  };

  // ---------- pointer ----------
  const down = (e: React.PointerEvent, c: Vec2): boolean => {
    if (!active) return false;
    const P = ref.current;
    if (P.tool === 'scissors') {
      setDrag({ kind: 'cut', pts: [c] });
      return true;
    }
    if (P.tool === 'sew') {
      const ln = lineAt(c);
      if (!ln) {
        setSewFirst(null);
        return true;
      }
      if (!sewFirst) {
        setSewFirst({ piece: ln.piece, edge: ln.edge });
        P.onSelect({ kind: 'piece', id: basePieceId(ln.piece) });
        return true;
      }
      if (sewFirst.piece === ln.piece && sewFirst.edge === ln.edge) {
        setSewFirst(null);
        return true;
      }
      if (!isDrawnId(sewFirst.piece) && !isDrawnId(ln.piece)) {
        P.onNotice('Sew joins your own drawn pieces: at least one of the two lines must be on a piece you drew. Drafted pieces are already sewn to each other.', 'warn');
        setSewFirst(null);
        return true;
      }
      const ea = edgeOf(P.pattern, sewFirst.piece, sewFirst.edge);
      const eb = edgeOf(P.pattern, ln.piece, ln.edge);
      if (!ea || !eb) return true;
      const seam: DrawnSeam = { id: newSeamId(), a: sewFirst, b: { piece: ln.piece, edge: ln.edge }, reversed: autoReversed(ea, eb) };
      const first = sewFirst;
      // a line sewn already is unpicked from its old partner
      const busy = (s: DrawnSeam) => [s.a, s.b].some((x) => (x.piece === first.piece && x.edge === first.edge) || (x.piece === ln.piece && x.edge === ln.edge));
      const la = edgeLength({ id: '', kind: 'seam', points: ea, allowance: 0 });
      const lb = edgeLength({ id: '', kind: 'seam', points: eb, allowance: 0 });
      P.onDrawn((d) => ({ ...d, seams: [...d.seams.filter((s) => !busy(s)), seam] }), `Sewed ${nameOf(P, first)} to ${nameOf(P, seam.b)}`, undefined, { kind: 'piece', id: basePieceId(isDrawnId(ln.piece) ? ln.piece : first.piece) });
      if (Math.abs(la - lb) > 3) P.onNotice(`Sewn. The two lines differ by ${P.fmt(Math.abs(la - lb))} (${P.fmt(la)} and ${P.fmt(lb)}): ease the longer one in, or reshape one to match.`, 'warn');
      setSewFirst(null);
      return true;
    }
    // ---- Draw Piece ----
    if (path.length) {
      // close on the first point
      if (path.length >= 3 && dist(path[0].p, c) * P.scale <= 10) {
        finishPath();
        return true;
      }
      setPath((x) => [...x, { p: round(c), hout: null }]);
      setDrag({ kind: 'pen', start: c });
      return true;
    }
    const h = handleAt(c);
    if (h) {
      const orig = drawnPiece(h.piece)!;
      setDrag({ kind: 'handle', ...h, start: c, orig, key: keyFor('curve'), free: e.altKey });
      return true;
    }
    const a = anchorAt(c);
    if (a) {
      const orig = drawnPiece(a.piece)!;
      setAnchor({ piece: a.piece, node: a.node });
      P.onSelect({ kind: 'piece', id: a.piece });
      if (e.altKey) {
        // sharp corner <-> smooth curve
        const i = orig.nodes.findIndex((n) => n.id === a.node);
        const nd = orig.nodes[i];
        const k = orig.nodes.length;
        const prev = orig.nodes[(i - 1 + k) % k], next = orig.nodes[(i + 1) % k];
        const smooth = !nd.hin && !nd.hout;
        const tan = sub(v(next.x, next.y), v(prev.x, prev.y));
        const L = Math.hypot(tan.x, tan.y) || 1;
        const hl = Math.min(dist(v(prev.x, prev.y), v(nd.x, nd.y)), dist(v(nd.x, nd.y), v(next.x, next.y))) / 3;
        const t = v((tan.x / L) * hl, (tan.y / L) * hl);
        const changed = { ...nd, hin: smooth ? v(-t.x, -t.y) : null, hout: smooth ? t : null, corner: smooth ? nd.corner && cornerIndices(orig).length > 1 ? false : nd.corner : true };
        P.onDrawn((d) => ({ ...d, pieces: d.pieces.map((pc) => (pc.id === a.piece ? { ...pc, nodes: pc.nodes.map((n) => (n.id === a.node ? changed : n)) } : pc)) }), smooth ? 'Made a point smooth' : 'Made a point sharp');
        return true;
      }
      setDrag({ kind: 'anchor', piece: a.piece, node: a.node, start: c, orig, key: keyFor('point'), moved: false });
      return true;
    }
    const ol = outlineAt(c);
    if (ol && P.mode === 'pen') {
      // add a point on the line, then drag it
      const orig = drawnPiece(ol.piece)!;
      const r = splitSegment(orig.nodes, ol.seg, ol.t, false);
      const nd = r.nodes[r.at];
      // a point added on a straight line keeps it straight; on a curve it keeps the curve
      const withNode = { ...orig, nodes: r.nodes };
      const key = keyFor('point');
      P.onDrawn((d) => ({ ...d, pieces: d.pieces.map((pc) => (pc.id === ol.piece ? withNode : pc)) }), 'Added a point', key);
      setAnchor({ piece: ol.piece, node: nd.id });
      setDrag({ kind: 'anchor', piece: ol.piece, node: nd.id, start: c, orig: withNode, key, moved: false });
      return true;
    }
    const inside = drawnInside(c);
    if (inside && P.mode === 'pen') {
      setAnchor(null);
      P.onSelect({ kind: 'piece', id: inside.id });
      setDrag({ kind: 'move', piece: inside.id, start: c, orig: inside, key: keyFor('move'), moved: false });
      return true;
    }
    setAnchor(null);
    if (P.mode === 'pen') {
      setPath([{ p: round(c), hout: null }]);
      setDrag({ kind: 'pen', start: c });
    } else if (P.mode === 'free') setDrag({ kind: 'free', pts: [c] });
    else setDrag({ kind: 'box', a: c, b: c });
    return true;
  };

  const move = (e: React.PointerEvent, c: Vec2): boolean => {
    if (!active) return false;
    setHover(c);
    if (!drag) return true;
    const P = ref.current;
    if (drag.kind === 'cut' || drag.kind === 'free') {
      const last = drag.pts[drag.pts.length - 1];
      if (dist(last, c) * P.scale >= 2) setDrag({ ...drag, pts: [...drag.pts, c] });
    } else if (drag.kind === 'box') setDrag({ ...drag, b: e.shiftKey ? square(drag.a, c) : c });
    else if (drag.kind === 'pen') {
      const d = sub(c, drag.start);
      if (Math.hypot(d.x, d.y) * P.scale < 3) return true;
      setPath((x) => x.map((q, i) => (i === x.length - 1 ? { ...q, hout: d } : q)));
    } else if (drag.kind === 'anchor') {
      const d = round(sub(c, drag.start));
      const o = drag.orig;
      const moved = { ...o, nodes: o.nodes.map((n) => (n.id === drag.node ? { ...n, x: n.x + d.x, y: n.y + d.y } : n)) };
      P.onDrawn((dd) => ({ ...dd, pieces: dd.pieces.map((pc) => (pc.id === drag.piece ? moved : pc)) }), 'Moved a point', drag.key);
      if (!drag.moved) setDrag({ ...drag, moved: true });
    } else if (drag.kind === 'handle') {
      const o = drag.orig;
      const n0 = o.nodes.find((n) => n.id === drag.node)!;
      const vec = add(n0[drag.which] ?? v(0, 0), sub(c, drag.start));
      const other = drag.which === 'hin' ? n0.hout : n0.hin;
      const keepPair = !drag.free && !e.altKey && other && !n0.corner;
      const L = other ? Math.hypot(other.x, other.y) : 0;
      const n = Math.hypot(vec.x, vec.y) || 1;
      const nn = { ...n0, [drag.which]: vec, ...(keepPair ? { [drag.which === 'hin' ? 'hout' : 'hin']: v((-vec.x / n) * L, (-vec.y / n) * L) } : {}) };
      const moved = { ...o, nodes: o.nodes.map((x) => (x.id === drag.node ? nn : x)) };
      P.onDrawn((dd) => ({ ...dd, pieces: dd.pieces.map((pc) => (pc.id === drag.piece ? moved : pc)) }), 'Shaped a curve', drag.key);
    } else if (drag.kind === 'move') {
      const d = round(sub(c, drag.start));
      const moved = movePiece(drag.orig, d);
      P.onDrawn((dd) => ({ ...dd, pieces: dd.pieces.map((pc) => (pc.id === drag.piece ? moved : pc)) }), `Moved ${drag.orig.name}`, drag.key);
      if (!drag.moved) setDrag({ ...drag, moved: true });
    }
    return true;
  };

  const up = (_e: React.PointerEvent, c: Vec2): boolean => {
    if (!active || !drag) return active;
    const P = ref.current;
    const dg = drag;
    setDrag(null);
    if (dg.kind === 'free') {
      const pc = strokePiece(nextName(P.drawn), [...dg.pts, c]);
      if (!pc) P.onNotice('Draw round an area and come back near where you started; the outline closes itself.', 'warn');
      else add1(pc, 'Drew a piece freehand');
    } else if (dg.kind === 'box') {
      const w = Math.abs(dg.b.x - dg.a.x), h = Math.abs(dg.b.y - dg.a.y);
      if (w < 20 || h < 20) return true;
      const pc = P.mode === 'rect' ? rectanglePiece(nextName(P.drawn), dg.a, dg.b) : ellipsePiece(nextName(P.drawn), dg.a, dg.b);
      add1(pc, P.mode === 'rect' ? 'Drew a rectangle' : 'Drew an ellipse');
    } else if (dg.kind === 'cut') {
      const pts = [...dg.pts, c];
      cutWith(pts);
    }
    return true;
  };

  const cutWith = (pts: Vec2[]) => {
    const P = ref.current;
    if (pts.length < 2 || dist(pts[0], pts[pts.length - 1]) * P.scale < 8) return;
    // the top-most drawn piece the stroke crosses
    for (let i = P.drawn.pieces.length - 1; i >= 0; i--) {
      const pc = P.drawn.pieces[i];
      const r = cutPiece(pc, pts, [pc.name, pc.name]);
      if (!r) continue;
      // name the halves by where they lie: top and bottom, or left and right
      const mid = (x: DrawnPiece) => {
        const o = outline(x).pts;
        return o.reduce((a, q) => ({ x: a.x + q.x / o.length, y: a.y + q.y / o.length }), { x: 0, y: 0 });
      };
      const ca = mid(r.pieces[0]), cb = mid(r.pieces[1]);
      const across = Math.abs(ca.y - cb.y) >= Math.abs(ca.x - cb.x);
      const first = across ? ca.y < cb.y : ca.x < cb.x;
      const [n1, n2] = across ? ['top', 'bottom'] : ['left', 'right'];
      const A = { ...r.pieces[0], name: `${pc.name} ${first ? n1 : n2}` };
      const B = { ...r.pieces[1], name: `${pc.name} ${first ? n2 : n1}` };
      P.onDrawn(
        (d) => ({
          pieces: d.pieces.flatMap((x) => (x.id === pc.id ? [A, B] : [x])),
          // seams on the cut piece follow their line into whichever half has it
          seams: d.seams
            .map((s) => {
              const fix = (sd: DrawnSeam['a']) => (sd.piece === pc.id ? (r.lineHome.has(sd.edge) ? { ...sd, piece: r.lineHome.get(sd.edge)! } : null) : sd);
              const a = fix(s.a), b = fix(s.b);
              return a && b ? { ...s, a, b } : null;
            })
            .filter((s): s is DrawnSeam => !!s),
        }),
        `Cut ${pc.name} in two`,
        undefined,
        { kind: 'piece', id: A.id },
      );
      P.onNotice(`Cut ${pc.name} into ${A.name} and ${B.name}. The cut is a raw edge on both: sew it, hem it, or delete the part you do not need.`);
      return;
    }
    const overDrafted = P.layout.some((l) => !l.piece.drawn);
    P.onNotice(
      overDrafted
        ? 'Scissors cut pieces you drew (Draw Piece, B). Drag right across one, in one side and out the other. Library pieces are reshaped with Direct Select instead.'
        : 'Drag right across a piece you drew, in one side and out the other.',
      'warn',
    );
  };

  // ---------- drawing ----------
  function overlay(): JSX.Element | null {
    const P = ref.current;
    const out: JSX.Element[] = [];
    if (P.guide && (active || P.layout.length === 0)) {
      out.push(
        <g key="guide" className="body-guide" pointerEvents="none" data-testid="body-guide">
          {P.guide.lines.map((ln, i) => (
            <path key={i} d={pathD(ln, false)} fill="none" strokeWidth={px(1.4)} />
          ))}
          <line x1={P.guide.origin.x} x2={P.guide.origin.x} y1={P.guide.origin.y - 80} y2={P.guide.bottom} strokeWidth={px(1)} strokeDasharray={`${px(8)} ${px(5)}`} />
          {P.guide.levels.map((lv) => (
            <g key={lv.name}>
              <line x1={P.guide!.origin.x - lv.half - 60} x2={P.guide!.origin.x + lv.half + 60} y1={lv.y} y2={lv.y} strokeWidth={px(1)} strokeDasharray={`${px(3)} ${px(4)}`} />
              <text x={P.guide!.origin.x + lv.half + 70} y={lv.y + px(4)} style={{ fontSize: px(11) }}>
                {lv.name}
              </text>
            </g>
          ))}
        </g>,
      );
    }
    // seams sewn by hand: matching colour and number on both lines
    const sewnSeams = P.pattern.seams.filter((s) => P.drawn.seams.some((d) => d.id === s.id));
    sewnSeams.forEach((s, k) => {
      const col = SEAM_COLOURS[k % SEAM_COLOURS.length];
      for (const sd of [s.a, s.b]) {
        const l = P.layout.find((x) => x.piece.id === sd.piece);
        const e = l?.piece.edges.find((x) => x.id === sd.edge);
        if (!l || !e) continue;
        const mid = e.points[Math.floor(e.points.length / 2)];
        const mid2 = e.points.length === 2 ? v((e.points[0].x + e.points[1].x) / 2, (e.points[0].y + e.points[1].y) / 2) : mid;
        out.push(
          <g key={`${s.id}-${sd.piece}-${sd.edge}`} transform={`translate(${l.off.x} ${l.off.y})`} pointerEvents="none" data-testid={`sewn-${k + 1}`}>
            <path d={pathD(e.points, false)} fill="none" stroke={col} strokeWidth={px(4)} strokeLinecap="round" opacity={0.85} />
            <circle cx={mid2.x} cy={mid2.y} r={px(9)} fill={col} />
            <text x={mid2.x} y={mid2.y + px(4)} textAnchor="middle" fill="#fff" style={{ fontSize: px(11), fontWeight: 700 }}>
              {k + 1}
            </text>
          </g>,
        );
      }
    });
    if (P.tool === 'sew') {
      const hv = hover && !drag ? lineAt(hover) : null;
      for (const sel of [sewFirst ? { ...sewFirst, col: '#f4c542' } : null, hv ? { piece: hv.piece, edge: hv.edge, col: '#ffffff' } : null]) {
        if (!sel) continue;
        const l = P.layout.find((x) => x.piece.id === sel.piece);
        const e = l?.piece.edges.find((x) => x.id === sel.edge);
        if (l && e) out.push(<path key={`sew-${sel.col}`} d={pathD(e.points.map((q) => add(q, l.off)), false)} fill="none" stroke={sel.col} strokeWidth={px(5)} strokeLinecap="round" opacity={0.9} pointerEvents="none" data-testid={sel.col === '#f4c542' ? 'sew-first' : undefined} />);
      }
    }
    if (P.tool === 'draw') {
      // anchors of the drawn pieces
      for (const pc of P.drawn.pieces) {
        const k = pc.nodes.length;
        pc.nodes.forEach((n, i) => {
          const isSel = anchor?.piece === pc.id && anchor.node === n.id;
          const r = px(isSel ? 6 : 4.5);
          if (isSel || (anchor?.piece === pc.id && (pc.nodes[(i + 1) % k].id === anchor.node || pc.nodes[(i - 1 + k) % k].id === anchor.node))) {
            for (const which of ['hin', 'hout'] as const) {
              const h = n[which];
              if (!h) continue;
              const q = add(v(n.x, n.y), h);
              out.push(
                <g key={`h-${pc.id}-${n.id}-${which}`} className="curve-handle" pointerEvents="none">
                  <line x1={n.x} y1={n.y} x2={q.x} y2={q.y} strokeWidth={px(1.3)} />
                  <circle cx={q.x} cy={q.y} r={px(4)} strokeWidth={px(1.3)} />
                </g>,
              );
            }
          }
          out.push(
            n.corner ? (
              <rect key={`a-${pc.id}-${n.id}`} x={n.x - r} y={n.y - r} width={2 * r} height={2 * r} className={`anchor ${isSel ? 'sel' : ''}`} strokeWidth={px(1.5)} pointerEvents="none" data-testid={`dnode-${i}`} />
            ) : (
              <circle key={`a-${pc.id}-${n.id}`} cx={n.x} cy={n.y} r={r} className={`anchor curve ${isSel ? 'sel' : ''}`} strokeWidth={px(1.5)} pointerEvents="none" data-testid={`dnode-${i}`} />
            ),
          );
        });
      }
      // the pen's path so far, and the rubber band to the pointer
      if (path.length) {
        const pts: Vec2[] = [path[0].p];
        for (let i = 1; i < path.length; i++) {
          const a = path[i - 1], b = path[i];
          if (!a.hout && !b.hout) pts.push(b.p);
          else {
            const c0 = add(a.p, a.hout ?? v(0, 0)), c1 = sub(b.p, b.hout ?? v(0, 0));
            for (let s = 1; s <= 16; s++) {
              const t = s / 16, u = 1 - t;
              pts.push(v(u * u * u * a.p.x + 3 * u * u * t * c0.x + 3 * u * t * t * c1.x + t * t * t * b.p.x, u * u * u * a.p.y + 3 * u * u * t * c0.y + 3 * u * t * t * c1.y + t * t * t * b.p.y));
            }
          }
        }
        out.push(<path key="pen" d={pathD(pts, false)} className="chalk-line" strokeWidth={px(2.2)} fill="none" pointerEvents="none" data-testid="pen-path" />);
        if (hover && !drag) out.push(<path key="band" d={pathD([path[path.length - 1].p, hover], false)} className="chalk-line band" strokeWidth={px(1.4)} fill="none" pointerEvents="none" />);
        path.forEach((q, i) => {
          out.push(<rect key={`pp${i}`} x={q.p.x - px(4)} y={q.p.y - px(4)} width={px(8)} height={px(8)} className={`anchor ${i === 0 && path.length >= 3 ? 'close' : ''}`} strokeWidth={px(1.5)} pointerEvents="none" />);
          if (q.hout) out.push(<line key={`ph${i}`} x1={q.p.x - q.hout.x} y1={q.p.y - q.hout.y} x2={q.p.x + q.hout.x} y2={q.p.y + q.hout.y} className="chalk-handle" strokeWidth={px(1.2)} pointerEvents="none" />);
        });
      }
      if (drag?.kind === 'free') out.push(<path key="free" d={pathD(drag.pts, false)} className="chalk-line" strokeWidth={px(2.2)} fill="none" pointerEvents="none" />);
      if (drag?.kind === 'box') {
        const x0 = Math.min(drag.a.x, drag.b.x), y0 = Math.min(drag.a.y, drag.b.y), w = Math.abs(drag.b.x - drag.a.x), h = Math.abs(drag.b.y - drag.a.y);
        out.push(P.mode === 'rect' ? <rect key="box" x={x0} y={y0} width={w} height={h} className="chalk-line" strokeWidth={px(2.2)} fill="none" pointerEvents="none" /> : <ellipse key="box" cx={x0 + w / 2} cy={y0 + h / 2} rx={w / 2} ry={h / 2} className="chalk-line" strokeWidth={px(2.2)} fill="none" pointerEvents="none" />);
      }
    }
    if (drag?.kind === 'cut') out.push(<path key="cut" d={pathD(drag.pts, false)} className="cut-line" strokeWidth={px(2.4)} strokeDasharray={`${px(9)} ${px(5)}`} fill="none" pointerEvents="none" data-testid="cut-line" />);
    return out.length ? <g className="draw-tools">{out}</g> : null;
  }

  /** a bubble's text near the pointer, screen space */
  function bubble(): { at: Vec2; text: string } | null {
    const P = ref.current;
    if (!hover) return null;
    if (P.tool === 'sew') {
      const ln = lineAt(hover);
      if (sewFirst) return { at: hover, text: ln ? `Click to sew ${nameOf(P, sewFirst)} to ${nameOf(P, ln)}` : `Now click the line ${nameOf(P, sewFirst)} sews to` };
      return ln ? { at: hover, text: `${nameOf(P, ln)}: ${P.fmt(edgeLength({ id: '', kind: 'seam', points: ln.pts, allowance: 0 }))}. Click, then click the line it sews to.` } : null;
    }
    if (P.tool === 'draw') {
      if (drag?.kind === 'box') return { at: hover, text: `${P.fmt(Math.abs(drag.b.x - drag.a.x))} × ${P.fmt(Math.abs(drag.b.y - drag.a.y))}` };
      if (path.length) {
        const last = path[path.length - 1].p;
        if (path.length >= 3 && dist(path[0].p, hover) * P.scale <= 10) return { at: hover, text: 'Click to close the piece' };
        return { at: hover, text: `${P.fmt(dist(last, hover))} · Enter closes, Esc cancels` };
      }
      if (anchorAt(hover)) return { at: hover, text: 'Drag to move · Alt-click: sharp or smooth · Delete removes it' };
      if (P.mode === 'pen' && outlineAt(hover)) return { at: hover, text: 'Click to add a point' };
    }
    if (P.tool === 'scissors' && drag?.kind === 'cut') return { at: hover, text: 'Release to cut along the line' };
    return null;
  }

  const cursor = !active ? null : p.tool === 'scissors' ? 'crosshair' : p.tool === 'sew' ? 'pointer' : 'crosshair';
  return { active, down, move, up, overlay, bubble, cursor, busy: !!drag || path.length > 0 };
}

const round = (q: Vec2) => v(Math.round(q.x * 2) / 2, Math.round(q.y * 2) / 2);
const square = (a: Vec2, c: Vec2) => {
  const d = Math.max(Math.abs(c.x - a.x), Math.abs(c.y - a.y));
  return v(a.x + Math.sign(c.x - a.x || 1) * d, a.y + Math.sign(c.y - a.y || 1) * d);
};

function edgeOf(pattern: Pattern, piece: string, edge: string): Vec2[] | null {
  return pattern.pieces.find((x) => x.id === piece)?.edges.find((e) => e.id === edge)?.points ?? null;
}

function nameOf(P: DrawToolsProps, sd: { piece: string; edge: string }): string {
  const dp = P.drawn.pieces.find((x) => x.id === sd.piece);
  if (dp) return `${dp.name} ${lineName(dp, sd.edge).toLowerCase()}`;
  const pc = P.pattern.pieces.find((x) => x.id === sd.piece);
  const e = pc?.edges.find((x) => x.id === sd.edge);
  return `${pc?.name ?? sd.piece} ${(e?.label ?? EDGE_NAMES[sd.edge] ?? sd.edge).toLowerCase()}`;
}

/** A new piece drawn over the body guide sits where it was drawn; elsewhere it starts centred on the front, top at the shoulder. */
export function placeNew(pc: DrawnPiece, guide: BodyGuide | null): DrawnPiece {
  const o = outline(pc).pts;
  let minX = Infinity, maxX = -Infinity, minY = Infinity;
  for (const q of o) (minX = Math.min(minX, q.x)), (maxX = Math.max(maxX, q.x)), (minY = Math.min(minY, q.y));
  const cx = (minX + maxX) / 2;
  if (guide && Math.abs(cx - guide.origin.x) < guide.halfWidth + 150 && minY > guide.origin.y - 200 && minY < guide.bottom) return { ...pc, dx: -guide.origin.x, dy: -guide.origin.y };
  return { ...pc, dx: Math.round(-cx), dy: Math.round(-minY) };
}
