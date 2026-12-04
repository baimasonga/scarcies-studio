// Seam lengths written along every edge of the pieces on the cutting mat, as a
// pattern maker pencils them in when walking seams: a seam that matches its
// partner shows green, one that does not shows red with the partner's length.
// Hems, folds and other free edges show their length in black.

import { Diagnostics, PatternPiece } from '../core/pattern';
import { Vec2, add, scale, v, pointAt, pointInPolygon, polylineLength } from '../core/geometry';
import { sewingLoop } from '../core/pattern';

export interface SeamMatch {
  ok: boolean;
  partner: number;
  name: string;
}

/** every seam edge ("piece.edge") with whether its length matches its partner's */
export function seamMatches(d: Diagnostics, p: { seams: { id: string; a: { piece: string; edge: string }; b: { piece: string; edge: string } }[] }): Map<string, SeamMatch> {
  const out = new Map<string, SeamMatch>();
  for (const c of d.seams) {
    const s = p.seams.find((x) => x.id === c.seamId);
    if (!s) continue;
    out.set(`${s.a.piece}.${s.a.edge}`, { ok: c.ok, partner: c.lengthB, name: c.name });
    out.set(`${s.b.piece}.${s.b.edge}`, { ok: c.ok, partner: c.lengthA, name: c.name });
  }
  return out;
}

export function SeamLengthLabels({ piece, matches, fmt, px }: { piece: PatternPiece; matches: Map<string, SeamMatch>; fmt: (mm: number) => string; px: (n: number) => number }) {
  const loop = sewingLoop(piece);
  return (
    <g className="seam-lengths" data-testid={`seam-lengths-${piece.id}`}>
      {piece.edges.map((e) => {
        const len = polylineLength(e.points);
        if (len < 15) return null;
        const { p, tangent } = pointAt(e.points, 0.5);
        // write it just inside the piece, along the edge, never upside down
        let n: Vec2 = v(-tangent.y, tangent.x);
        if (!pointInPolygon(add(p, scale(n, 6)), loop)) n = scale(n, -1);
        const at = add(p, scale(n, px(10)));
        let deg = (Math.atan2(tangent.y, tangent.x) * 180) / Math.PI;
        if (deg > 90) deg -= 180;
        if (deg <= -90) deg += 180;
        const m = matches.get(`${piece.id}.${e.id}`);
        const text = m && !m.ok ? `${fmt(len)} ≠ ${fmt(m.partner)}` : fmt(len);
        const cls = m ? (m.ok ? 'ok' : 'bad') : 'free';
        return (
          <text key={e.id} x={at.x} y={at.y} transform={`rotate(${deg.toFixed(1)} ${at.x} ${at.y})`} textAnchor="middle" dominantBaseline="middle" className={`seam-len ${cls}`} style={{ fontSize: px(11), strokeWidth: px(3) }}>
            {m && <title>{m.ok ? `${m.name}: matches its partner (${fmt(m.partner)})` : `${m.name}: ${fmt(len)} here, ${fmt(m.partner)} on the piece it is sewn to`}</title>}
            {text}
          </text>
        );
      })}
    </g>
  );
}
