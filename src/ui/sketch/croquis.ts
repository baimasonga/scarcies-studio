// Figures to sketch over, drawn in code (original drawings, no traced art):
// a nine-head fashion croquis for a woman and a man, the client's own figure
// from their measurements, and flat templates (front and back outlines) for
// technical flats. Page coordinates, px, y down, on a PAGE_W x PAGE_H page.
import { Measurements } from '../../core/measurements';
import { FigureId, PAGE_H, PAGE_W } from '../../core/sketch';
import { buildBody } from '../../sim/body';

type P = [number, number];

export interface Figure {
  /** outlines, SVG path data */
  body: string[];
  /** construction lines: centre front, bust, waist and hip levels, with their names */
  guides: { d: string; label?: string; at?: P }[];
  /** "FRONT" / "BACK" over flat templates */
  labels: { text: string; at: P }[];
}

/** A smooth curve through points (Catmull–Rom as cubic Béziers). */
export function smooth(pts: P[], closed = false): string {
  if (pts.length < 2) return '';
  const n = pts.length;
  const at = (i: number): P => (closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    const c1: P = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: P = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return closed ? d + ' Z' : d;
}

const mirror = (pts: P[], cx: number): P[] => pts.map(([x, y]) => [2 * cx - x, y]);
const line = (a: P, b: P) => `M${a[0].toFixed(1)} ${a[1].toFixed(1)} L${b[0].toFixed(1)} ${b[1].toFixed(1)}`;

/** Half-widths of a figure, in heads, at its landmarks (a fashion figure's proportions). */
interface Build {
  neck: number;
  shoulder: number;
  bust: number;
  waist: number;
  hip: number;
  thigh: number;
  knee: number;
  calf: number;
  ankle: number;
  /** arm thickness at the shoulder, elbow and wrist */
  arm: [number, number, number];
  /** head width / height */
  headW: number;
  /** heads tall */
  heads: number;
  /** level (heads from the top of the head) of: shoulder, bust, waist, hip, crotch, knee, ankle */
  y: { shoulder: number; bust: number; waist: number; hip: number; crotch: number; knee: number; ankle: number };
}

const WOMAN: Build = {
  neck: 0.17, shoulder: 0.92, bust: 0.74, waist: 0.5, hip: 0.84, thigh: 0.4, knee: 0.2, calf: 0.24, ankle: 0.1,
  arm: [0.2, 0.15, 0.1], headW: 0.72, heads: 9,
  y: { shoulder: 1.45, bust: 2.1, waist: 3, hip: 3.6, crotch: 4.1, knee: 6.1, ankle: 8.5 },
};
const MAN: Build = {
  neck: 0.24, shoulder: 1.1, bust: 0.92, waist: 0.72, hip: 0.8, thigh: 0.42, knee: 0.22, calf: 0.26, ankle: 0.12,
  arm: [0.26, 0.19, 0.12], headW: 0.7, heads: 9,
  y: { shoulder: 1.45, bust: 2.15, waist: 3.15, hip: 3.75, crotch: 4.15, knee: 6.15, ankle: 8.5 },
};

function fashionFigure(b: Build, cx: number, top: number, H: number): Figure {
  const Y = (h: number) => top + h * H;
  const X = (w: number) => cx + w * H;
  const yv = b.y;
  // the right side of the body, as seen (the figure's left), neck to ankle on the outside of the leg
  const outer: P[] = [
    [X(b.neck), Y(1.12)],
    [X(b.neck * 1.05), Y(1.3)],
    [X(b.shoulder * 0.6), Y(yv.shoulder - 0.04)],
    [X(b.shoulder), Y(yv.shoulder + 0.08)],
    [X(b.bust * 1.02), Y(yv.bust - 0.25)],
    [X(b.bust), Y(yv.bust)],
    [X(b.waist), Y(yv.waist)],
    [X(b.hip), Y(yv.hip)],
    [X(b.hip * 0.93), Y(yv.crotch + 0.3)],
    [X(b.knee + 0.18), Y(yv.knee - 0.4)],
    [X(b.knee + 0.12), Y(yv.knee)],
    [X(b.calf + 0.08), Y(yv.knee + 0.7)],
    [X(b.ankle + 0.07), Y(yv.ankle)],
  ];
  // inside of the right leg, ankle up to the crotch
  const inner: P[] = [
    [X(0.07), Y(yv.ankle)],
    [X(0.05), Y(yv.knee + 0.8)],
    [X(0.06), Y(yv.knee)],
    [X(0.05), Y(yv.crotch + 0.6)],
    [X(0.0), Y(yv.crotch)],
  ];
  const feet: P[] = [
    [X(b.ankle + 0.07), Y(yv.ankle)],
    [X(b.ankle + 0.1), Y(yv.ankle + 0.3)],
    [X(0.14), Y(b.heads - 0.05)],
    [X(0.05), Y(yv.ankle + 0.25)],
    [X(0.07), Y(yv.ankle)],
  ];
  // arm hanging a little away from the body
  const sh: P = [X(b.shoulder), Y(yv.shoulder + 0.08)];
  const elbow: P = [X(b.waist + 0.45), Y(yv.waist - 0.05)];
  const wrist: P = [X(b.hip + 0.32), Y(yv.crotch + 0.05)];
  const armOut: P[] = [sh, [elbow[0] + b.arm[1] * H, elbow[1]], [wrist[0] + b.arm[2] * H, wrist[1]]];
  const armIn: P[] = [[X(b.bust * 0.98), Y(yv.bust - 0.15)], [elbow[0] - b.arm[1] * H * 0.9, elbow[1] + 0.05 * H], [wrist[0] - b.arm[2] * H, wrist[1]]];
  const hand: P[] = [[wrist[0] + b.arm[2] * H, wrist[1]], [wrist[0] + b.arm[2] * H * 1.1, wrist[1] + 0.45 * H], [wrist[0], wrist[1] + 0.7 * H], [wrist[0] - b.arm[2] * H * 1.2, wrist[1] + 0.4 * H], [wrist[0] - b.arm[2] * H, wrist[1]]];
  const head: P[] = [];
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    // an egg: wider at the cranium than at the chin
    const w = (b.headW / 2) * (Math.cos(a) < 0 ? 1 : 0.86);
    head.push([cx + Math.sin(a) * w * H, Y(0.5) - Math.cos(a) * 0.5 * H]);
  }
  const body = [
    smooth(head, true),
    smooth(outer),
    smooth(mirror(outer, cx)),
    smooth(inner),
    smooth(mirror(inner, cx)),
    smooth(feet),
    smooth(mirror(feet, cx)),
    smooth(armOut),
    smooth(mirror(armOut, cx)),
    smooth(armIn),
    smooth(mirror(armIn, cx)),
    smooth(hand),
    smooth(mirror(hand, cx)),
  ];
  const lvl = (h: number, w: number, label: string) => ({ d: line([X(-w - 0.25), Y(h)], [X(w + 0.25), Y(h)]), label, at: [X(w + 0.3), Y(h) + 4] as P });
  const guides = [
    { d: line([cx, Y(1.1)], [cx, Y(yv.crotch)]) },
    lvl(yv.shoulder, b.shoulder, 'shoulder'),
    lvl(yv.bust, b.bust, b === MAN ? 'chest' : 'bust'),
    lvl(yv.waist, b.waist, 'waist'),
    lvl(yv.hip, b.hip, 'hip'),
    lvl(yv.knee, b.knee + 0.2, 'knee'),
  ];
  return { body, guides, labels: [] };
}

/** The client's figure, true to their measurements, from the same body the fitting mirror uses. */
function clientFigure(m: Measurements): Figure {
  const b = buildBody(m, 12);
  const L = b.landmarks;
  const headTop = b.head.c[1] + b.head.r;
  const k = (PAGE_H - 120) / headTop;
  const cx = PAGE_W / 2;
  const at = (X: number, Y: number): P => [cx + X * k, 60 + (headTop - Y) * k];
  const st = [...b.torso].sort((a, c) => a.y - c.y);
  const side = st.map((s): P => at(s.l + s.r, s.y));
  const body: string[] = [smooth(side), smooth(mirror(side, cx))];
  const head: P[] = [];
  for (let i = 0; i < 24; i++) head.push(at(b.head.c[0] + b.head.r * 0.8 * Math.sin((i / 24) * 2 * Math.PI), b.head.c[1] + b.head.r * Math.cos((i / 24) * 2 * Math.PI)));
  body.push(smooth(head, true));
  const top = st[st.length - 1];
  const neck = m.neck / (2 * Math.PI) + 6;
  body.push(smooth([at(top.l + top.r * 0.5, top.y + top.r * 0.7), at(neck, L.hpsY), at(neck * 0.9, b.head.c[1] - b.head.r * 0.8)]));
  body.push(smooth([at(-(top.l + top.r * 0.5), top.y + top.r * 0.7), at(-neck, L.hpsY), at(-neck * 0.9, b.head.c[1] - b.head.r * 0.8)]));
  for (const c of b.limbs) {
    const dx = c.b[0] - c.a[0], dy = c.b[1] - c.a[1];
    const l = Math.hypot(dx, dy) || 1;
    const nx = -dy / l, ny = dx / l;
    body.push(line(at(c.a[0] + nx * c.ra, c.a[1] + ny * c.ra), at(c.b[0] + nx * c.rb, c.b[1] + ny * c.rb)));
    body.push(line(at(c.a[0] - nx * c.ra, c.a[1] - ny * c.ra), at(c.b[0] - nx * c.rb, c.b[1] - ny * c.rb)));
  }
  const half = (Y: number) => {
    let best = st[0];
    for (const s of st) if (Math.abs(s.y - Y) < Math.abs(best.y - Y)) best = s;
    return best.l + best.r;
  };
  const lvl = (Y: number, label: string) => {
    const w = half(Y) + 60;
    return { d: line(at(-w, Y), at(w, Y)), label, at: [at(w, Y)[0] + 6, at(w, Y)[1] + 4] as P };
  };
  return {
    body,
    guides: [{ d: line(at(0, L.hpsY), at(0, st[0].y)) }, lvl(L.chestY, 'chest'), lvl(L.waistY, 'waist'), lvl(L.hipY, 'hip')],
    labels: [],
  };
}

/** Front and back outlines side by side, for drawing a technical flat. */
function flatTemplate(kind: 'top' | 'dress' | 'trousers'): Figure {
  const body: string[] = [];
  const guides: Figure['guides'] = [];
  const labels: Figure['labels'] = [];
  const H = kind === 'top' ? 260 : kind === 'dress' ? 165 : 175;
  for (const [i, name] of [[0, 'FRONT'], [1, 'BACK']] as const) {
    const cx = PAGE_W * (i === 0 ? 0.27 : 0.73);
    const top = kind === 'trousers' ? 180 : 140;
    const X = (w: number) => cx + w * H;
    const Y = (h: number) => top + h * H;
    labels.push({ text: name, at: [cx, top - 60] });
    if (kind === 'trousers') {
      const half: P[] = [[X(0.75), Y(0)], [X(0.85), Y(0.6)], [X(0.8), Y(1.2)], [X(0.55), Y(3.2)], [X(0.45), Y(5.2)], [X(0.06), Y(5.2)], [X(0.12), Y(3.2)], [X(0.0), Y(1.25)]];
      body.push(smooth(half), smooth(mirror(half, cx)), line([X(-0.75), Y(0)], [X(0.75), Y(0)]));
      guides.push({ d: line([cx, Y(0)], [cx, Y(1.25)]) }, { d: line([X(-1), Y(0.6)], [X(1), Y(0.6)]), label: 'hip', at: [X(1.02), Y(0.6) + 4] }, { d: line([X(-1), Y(3.2)], [X(1), Y(3.2)]), label: 'knee', at: [X(1.02), Y(3.2) + 4] });
      continue;
    }
    const s = kind === 'top' ? 1 : 1.25;
    // neck, shoulder, arm held out at 45 degrees, then the side down
    const half: P[] = [
      [X(0.17 * s), Y(0)],
      [X(0.7 * s), Y(0.18)],
      [X(0.9 * s), Y(0.25)],
      [X(0.82 * s), Y(0.62)],
      [X(0.62 * s), Y(1.05)],
      [X(0.66 * s), Y(1.55)],
      [X(0.72 * s), Y(kind === 'top' ? 2.3 : 2.2)],
    ];
    if (kind === 'dress') half.push([X(0.66), Y(3.6)], [X(0.5), Y(5.6)]);
    body.push(smooth(half), smooth(mirror(half, cx)));
    // the neck: lower at the front
    body.push(smooth([[X(-0.17 * s), Y(0)], [cx, Y(i === 0 ? 0.22 : 0.06)], [X(0.17 * s), Y(0)]]));
    guides.push({ d: line([cx, Y(0)], [cx, Y(kind === 'top' ? 2.3 : 5.6)]) });
    guides.push({ d: line([X(-0.95 * s), Y(1.05)], [X(0.95 * s), Y(1.05)]), label: 'waist', at: [X(0.97 * s), Y(1.05) + 4] });
    guides.push({ d: line([X(-0.95 * s), Y(1.55)], [X(0.95 * s), Y(1.55)]), label: 'hip', at: [X(0.97 * s), Y(1.55) + 4] });
  }
  return { body, guides, labels };
}

export function figureFor(id: FigureId, m: Measurements): Figure | null {
  const H = (PAGE_H - 110) / 9;
  if (id === 'woman') return fashionFigure(WOMAN, PAGE_W / 2, 50, H);
  if (id === 'man') return fashionFigure(MAN, PAGE_W / 2, 50, H);
  if (id === 'client') return clientFigure(m);
  if (id === 'flat-top') return flatTemplate('top');
  if (id === 'flat-dress') return flatTemplate('dress');
  if (id === 'flat-trousers') return flatTemplate('trousers');
  return null;
}
