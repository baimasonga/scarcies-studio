// A tailor's flat sketch of a garment, drawn from its pattern: the front
// piece, the skirt, the sleeves laid out from the armholes, the collar, the
// wrapper, and the marks (placket, yoke line, embroidery panels, pockets).
// The parts library draws every part and outfit this way on the garment
// being designed, so a card shows what that part would look like on it.

import { Pattern, PatternPiece, sewingLoop } from '../core/pattern';
import { Vec2, v } from '../core/geometry';
import type { PartCategory } from '../core/partsLibrary';

const path = (pts: Vec2[], close = true) => pts.map((q, i) => `${i ? 'L' : 'M'}${q.x.toFixed(1)} ${q.y.toFixed(1)}`).join(' ') + (close ? ' Z' : '');

/** The sleeve laid out from the armhole, front half only, arm held out. */
/**
 * A line's points on any of these pieces: whole, or joined back from its two
 * parts when princess seams cut it (`${id}~1` then `${id}~2`). Null if missing.
 */
function edgePts(pieces: PatternPiece[], id: string): Vec2[] | null {
  const find = (x: string) => pieces.flatMap((pc) => pc.edges).find((e) => e.id === x)?.points;
  const whole = find(id);
  if (whole) return whole;
  const a = find(`${id}~1`);
  const b = find(`${id}~2`);
  return a && b ? [...a, ...b.slice(1)] : (a ?? b ?? null);
}

function sleeveShape(fronts: PatternPiece[], sleeve: PatternPiece, cuff: PatternPiece | undefined, side: 1 | -1, armholeDepth: number, ruffleDepth = 0) {
  const shoulder = edgePts(fronts, 'shoulderR');
  const arm = edgePts(fronts, 'armholeR');
  const capF = edgePts([sleeve], 'capFront');
  if (!shoulder || !arm || !capF) return null;
  const sh = shoulder[shoulder.length - 1];
  const U = arm[arm.length - 1];
  const T = Math.max(1, -capF[0].x);
  const d = v(Math.sin(0.95), Math.cos(0.95));
  const map = (q: Vec2) => {
    const x = Math.min(q.x, 0);
    const k = -x / T;
    return v(side * (sh.x + (U.x - sh.x) * k + q.y * d.x), sh.y + (U.y - sh.y) * k + q.y * d.y);
  };
  const outline = sewingLoop(sleeve).map(map);
  let band: Vec2[] | null = null;
  if (cuff) {
    const end = sleeve.edges.find((e) => e.id === 'cuff')!.points;
    const half = Math.abs(end[0].x - end[1].x) / 2;
    const SL = end[0].y;
    const CD = Math.max(...sewingLoop(cuff).map((q) => q.y));
    band = [v(-half, SL), v(0, SL), v(0, SL + CD), v(-half, SL + CD)].map(map);
  }
  let ruffle: Vec2[] | null = null;
  if (ruffleDepth > 0) {
    // a frill beyond the sleeve end, flaring out, its edge waved
    const end = sleeve.edges.find((e) => e.id === 'cuff')!.points;
    const half = Math.abs(end[0].x - end[1].x) / 2;
    const SL = end[0].y;
    const n = 6;
    const edge = Array.from({ length: n + 1 }, (_, i) => v(-half * 1.35 * (1 - i / n) + half * 0.35 * (i / n), SL + ruffleDepth * (i % 2 ? 0.8 : 1)));
    ruffle = [v(-half, SL), v(0, SL), ...edge.reverse()].map(map);
  }
  void armholeDepth;
  return { outline, band, ruffle };
}

export function FlatSketch({ pattern, highlight, size = 120, label }: { pattern: Pattern; highlight?: PartCategory; size?: number; label?: string }) {
  const piece = (id: string) => pattern.pieces.find((x) => x.id === id);
  const front = piece('front');
  const sf = piece('skirtFront');
  const wrapper = piece('wrapper');
  const sleeve = piece('sleeve#R');
  const cuff = piece('cuff#R');
  const collar = piece('collar');
  const yoke = piece('yoke');
  const peplum = piece('peplumFront');
  const ruffleF = piece('ruffleFront');
  const sleeveRuffle = piece('sleeveRuffle#R');
  const D = pattern.dimensions;
  const all: Vec2[] = [];
  const keep = (pts: Vec2[]) => (all.push(...pts), pts);
  const hi = (cats: PartCategory[]) => (highlight && cats.includes(highlight) ? 'hi' : '');

  // princess seams cut the front into a centre panel and side panels: the body is drawn from all three
  const sideFronts = ['sideFront#R', 'sideFront#L'].map(piece).filter((x): x is PatternPiece => !!x);
  const fronts = front ? [front, ...sideFronts] : [];
  const sleeves = front && sleeve ? ([1, -1] as const).map((sd) => sleeveShape(fronts, sleeve, cuff, sd, D.armholeDepth, sleeveRuffle ? D.sleeveRuffleDepth ?? 80 : 0)).filter((x): x is NonNullable<typeof x> => !!x) : [];
  sleeves.forEach((x) => (keep(x.outline), x.band && keep(x.band), x.ruffle && keep(x.ruffle)));
  const body = front ? keep(sewingLoop(front)) : null;
  const sidePanels = sideFronts.map((x) => keep(sewingLoop(x)));
  const skirt = sf ? keep(sewingLoop(sf)) : null;
  const pep = peplum ? keep(sewingLoop(peplum)) : null;
  // the hem ruffle drawn gathered: as wide as the hem it is sewn to, its lower edge waved
  let ruffle: Vec2[] | null = null;
  if (ruffleF) {
    const top = ruffleF.edges.find((e) => e.id === 'top')!.points;
    const y0 = top[0].y;
    const RD = D.ruffleDepth ?? 120;
    const target = [sf, peplum, front].find((x) => x?.edges.some((e) => e.id === 'hem' && Math.abs(e.points[0].y - y0) < 1));
    const hem = target?.edges.find((e) => e.id === 'hem')!.points ?? top;
    const hw = Math.max(...hem.map((q) => Math.abs(q.x)));
    const n = 12;
    const wave = Array.from({ length: n + 1 }, (_, i) => v(hw * 1.08 - (2 * hw * 1.08 * i) / n, y0 + RD * (i % 2 ? 0.85 : 1)));
    ruffle = keep([v(-hw, y0), v(hw, y0), ...wave]);
  }
  // headwear above the neck: the cap at its size, or a gele tied in a fan
  let hat: Vec2[] | null = null;
  if (pattern.pieces.some((x) => x.id === 'gele')) {
    const w = 260;
    hat = keep([v(-w * 0.45, -175), v(-w * 0.75, -330), v(-w * 0.3, -300), v(0, -380), v(w * 0.3, -300), v(w * 0.75, -330), v(w * 0.45, -175)]);
  } else if (D.headRound) {
    const w = (D.headRound / Math.PI) * 1.05;
    const H = D.filaHeight ?? 100;
    hat = pattern.pieces.some((x) => x.id === 'abetiR')
      ? keep([v(-w / 2 - 10, -175 + 30), v(-w / 2 - 14, -175 - 25), v(-w / 2, -175 - H * 0.35), v(-w * 0.25, -175 - H * 0.9), v(0, -175 - H), v(w * 0.25, -175 - H * 0.9), v(w / 2, -175 - H * 0.35), v(w / 2 + 14, -175 - 25), v(w / 2 + 10, -175 + 30), v(w / 2, -175), v(-w / 2, -175)])
      : pattern.pieces.some((x) => x.id === 'gobiFront')
      ? keep([v(-w / 2, -175), v(-w / 2, -175 - H * 0.55), v(w * 0.9, -175 - H * 0.4), v(w / 2, -175)])
      : keep([v(-w / 2, -175), v(-w / 2, -175 - H), v(w / 2, -175 - H), v(w / 2, -175)]);
  }
  let wrap: Vec2[] | null = null;
  if (wrapper) {
    const hw = D.wrapperFrontHalf ?? 300;
    const top = D.waistDepth ?? 450;
    wrap = keep([v(-hw, top), v(hw, top), v(hw * 1.04, top + D.wrapperLength), v(-hw * 1.04, top + D.wrapperLength)]);
  }
  let collarBand: Vec2[] | null = null;
  if (front && collar) {
    const neck = front.edges.filter((e) => e.kind === 'neck').flatMap((e) => e.points);
    const H = D.collarHeight ?? 35;
    collarBand = keep([...neck, ...[...neck].reverse().map((q) => v(q.x, q.y - H * (1 - Math.min(1, q.y / 120)) - 4))]);
  }
  const neckLine = front ? front.edges.filter((e) => e.kind === 'neck').flatMap((e) => e.points) : null;
  const marks = [...(front?.marks ?? []), ...(sf?.marks ?? []), ...(peplum?.marks ?? [])];
  if (!all.length)
    return (
      <svg className="sketch empty" viewBox="0 0 100 120" width={size} height={size} role="img" aria-label={label ?? 'Empty mat'}>
        <rect x="8" y="8" width="84" height="104" rx="6" className="mat" />
        <text x="50" y="64" textAnchor="middle">
          empty
        </text>
      </svg>
    );
  const xs = all.map((q) => q.x), ys = all.map((q) => q.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const pad = 0.06 * Math.max(maxX - minX, maxY - minY);
  const vb = `${(minX - pad).toFixed(0)} ${(minY - pad).toFixed(0)} ${(maxX - minX + 2 * pad).toFixed(0)} ${(maxY - minY + 2 * pad).toFixed(0)}`;
  const sw = Math.max(maxX - minX, maxY - minY) / 140;
  const mkClass = (label?: string) =>
    /pocket/i.test(label ?? '') ? hi(['pocket']) : /embroidery/i.test(label ?? '') ? hi(['panel']) : /yoke/i.test(label ?? '') ? hi(['yoke']) : /placket|keyhole/i.test(label ?? '') ? hi(['opening']) : '';
  return (
    <svg className="sketch" viewBox={vb} width={size} height={size} role="img" aria-label={label ?? 'Flat sketch'} style={{ ['--sw' as string]: sw }}>
      {wrap && <path d={path(wrap)} className={`pc wrap ${hi(['skirt'])}`} />}
      {sleeves.map((x, i) => (
        <g key={i}>
          <path d={path(x.outline)} className={`pc ${hi(['sleeve'])}`} />
          {x.band && <path d={path(x.band)} className={`pc ${hi(['cuff', 'sleeve'])}`} />}
        </g>
      ))}
      {skirt && <path d={path(skirt)} className={`pc ${hi(['skirt'])}`} />}
      {pep && <path d={path(pep)} className={`pc ${hi(['peplum'])}`} />}
      {ruffle && <path d={path(ruffle)} className={`pc ${hi(['ruffle'])}`} />}
      {sleeves.map((x, i) => x.ruffle && <path key={`r${i}`} d={path(x.ruffle)} className={`pc ${hi(['ruffle'])}`} />)}
      {hat && <path d={path(hat)} className={`pc ${hi(['headwear'])}`} />}
      {body && <path d={path(body)} className={`pc ${hi(['body', 'length', 'hem'])}`} />}
      {sidePanels.map((x, i) => (
        <path key={`sp${i}`} d={path(x)} className={`pc ${hi(['body', 'length', 'hem'])}`} />
      ))}
      {yoke && <path d={path(sewingLoop(yoke))} className={`pc yoke ${hi(['yoke'])}`} />}
      {collarBand && <path d={path(collarBand)} className={`pc ${hi(['collar'])}`} />}
      {neckLine && <path d={path(neckLine, false)} className={`line neck ${hi(['neckline'])}`} />}
      {marks.map((mk, i) =>
        mk.kind === 'button' ? (
          <circle key={i} cx={mk.pts[0].x} cy={mk.pts[0].y} r={sw * 2.5} className="btn" />
        ) : (
          <path key={i} d={path(mk.pts, false)} className={`mark ${mkClass(mk.label)}`} />
        ),
      )}
      {front && (front.marks ?? []).some((mk) => /placket/i.test(mk.label ?? '')) && (
        <>
          {[0.25, 0.5, 0.75].map((t) => {
            const sl = front.marks!.find((mk) => /placket/i.test(mk.label ?? ''))!.pts;
            return <circle key={t} cx={0} cy={sl[0].y + (sl[1].y - sl[0].y) * t} r={sw * 2.2} className={`btn ${hi(['opening'])}`} />;
          })}
        </>
      )}
    </svg>
  );
}
