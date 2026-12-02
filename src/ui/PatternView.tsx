import { useMemo, useRef, useState } from 'react';
import { Pattern, cuttingLoop, sewingLoop, notchGeometry } from '../core/pattern';
import { Vec2, bounds, add, scale, v } from '../core/geometry';
import { Motif } from '../core/project';
import { BakedPiece } from '../render/texture';

interface Props {
  pattern: Pattern;
  baked: Map<string, BakedPiece>;
  bakedUrls: Map<string, string>;
  motifs: Motif[];
  selectedMotif: string | null;
  onSelectMotif(id: string | null): void;
  onMoveMotif(id: string, x: number, y: number): void;
  unitLabel(mm: number): string;
}

const d = (pts: Vec2[], closed = true) => pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ') + (closed ? 'Z' : '');

/** Presentation layout for the screen only. Physical scale lives in the export code. */
export function PatternView({ pattern, bakedUrls, baked, motifs, selectedMotif, onSelectMotif, onMoveMotif, unitLabel }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<{ id: string; dx: number; dy: number } | null>(null);
  const shown = pattern.pieces.filter((p) => p.id !== 'sleeve#L'); // one sleeve on screen; both are identical
  const layout = useMemo(() => {
    let x = 0;
    return shown.map((piece) => {
      const b = bounds(cuttingLoop(piece));
      const off = v(x - b.minX, -b.minY);
      x += b.maxX - b.minX + 60;
      return { piece, off, w: b.maxX - b.minX, h: b.maxY - b.minY };
    });
  }, [pattern]);
  const totalW = layout.reduce((s, l) => s + l.w + 60, 0);
  const totalH = Math.max(...layout.map((l) => l.h)) + 120;

  const toContent = (e: React.PointerEvent) => {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const r = pt.matrixTransform(svg.getScreenCTM()!.inverse());
    return v(r.x, r.y);
  };

  return (
    <svg
      ref={svgRef}
      className="pattern-svg"
      viewBox={`-30 -30 ${totalW} ${totalH}`}
      onPointerMove={(e) => {
        if (!drag) return;
        const p = toContent(e);
        const m = motifs.find((x) => x.id === drag.id)!;
        const lp = layout.find((l) => l.piece.id === m.pieceId || l.piece.id.split('#')[0] === m.pieceId)!;
        onMoveMotif(drag.id, Math.round(p.x - lp.off.x - drag.dx), Math.round(p.y - lp.off.y - drag.dy));
      }}
      onPointerUp={() => setDrag(null)}
      onPointerLeave={() => setDrag(null)}
      onPointerDown={() => onSelectMotif(null)}
    >
      <defs>
        {layout.map(({ piece }) => (
          <clipPath id={`clip-${piece.id.replace('#', '_')}`} key={piece.id}>
            <path d={d(cuttingLoop(piece))} />
          </clipPath>
        ))}
      </defs>
      {layout.map(({ piece, off, w, h }) => {
        const b = baked.get(piece.id);
        const url = bakedUrls.get(piece.id);
        const cid = `clip-${piece.id.replace('#', '_')}`;
        return (
          <g key={piece.id} transform={`translate(${off.x} ${off.y})`}>
            {b && url && (
              <g clipPath={`url(#${cid})`}>
                <image href={url} x={b.minX} y={b.minY} width={b.widthMm} height={b.heightMm} preserveAspectRatio="none" opacity={0.92} />
              </g>
            )}
            <path d={d(cuttingLoop(piece))} fill={b ? 'none' : '#f6ead2'} stroke="#1b1b1b" strokeWidth={2.2} />
            <path d={d(sewingLoop(piece))} fill="none" stroke="#fff" strokeWidth={2.6} strokeDasharray="12 7" opacity={0.85} />
            <path d={d(sewingLoop(piece))} fill="none" stroke="#1b1b1b" strokeWidth={1.2} strokeDasharray="12 7" />
            {piece.notches.map((n, i) => {
              const { p, tangent } = notchGeometry(piece, n);
              const out = v(tangent.y, -tangent.x);
              const e = piece.edges.find((x) => x.id === n.edgeId)!;
              return <path key={i} d={d([p, add(p, scale(out, e.allowance))], false)} stroke="#c1121f" strokeWidth={3} />;
            })}
            <line x1={piece.grainline[0].x} y1={piece.grainline[0].y} x2={piece.grainline[1].x} y2={piece.grainline[1].y} stroke="#1b1b1b" strokeWidth={2.5} markerEnd="url(#arrow)" />
            <text x={piece.labelAt.x} y={piece.labelAt.y - 40} textAnchor="middle" className="piece-label">
              {piece.id.startsWith('sleeve') ? 'SLEEVE ×2' : piece.name.toUpperCase()}
            </text>
            <text x={off.x * 0 + (bounds(cuttingLoop(piece)).minX + w / 2)} y={bounds(cuttingLoop(piece)).maxY + 50} textAnchor="middle" className="piece-dim">
              {unitLabel(w)} × {unitLabel(h)} (cut size)
            </text>
            {motifs
              .filter((m) => m.pieceId === piece.id || m.pieceId === piece.id.split('#')[0])
              .map((m) => (
                <g key={m.id}>
                  <circle
                    cx={m.x}
                    cy={m.y}
                    r={m.widthMm / 2}
                    fill="transparent"
                    stroke={selectedMotif === m.id ? '#1d6fe0' : '#1d6fe088'}
                    strokeWidth={selectedMotif === m.id ? 4 : 2}
                    strokeDasharray="10 6"
                    style={{ cursor: 'move' }}
                    data-testid={`motif-${m.id}`}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onSelectMotif(m.id);
                      const p = toContent(e);
                      setDrag({ id: m.id, dx: p.x - off.x - m.x, dy: p.y - off.y - m.y });
                    }}
                  />
                </g>
              ))}
          </g>
        );
      })}
      <defs>
        <marker id="arrow" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto">
          <path d="M0,0 L10,5 L0,10 Z" fill="#1b1b1b" />
        </marker>
      </defs>
    </svg>
  );
}
