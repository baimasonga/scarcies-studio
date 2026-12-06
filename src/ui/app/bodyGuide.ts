// The client's body drawn faintly on the cutting mat at full size, front view,
// so a tailor drawing their own pieces can chalk them over the figure: a
// bodice front over the chest, a skirt from the waist line down.
import { Measurements } from '../../core/measurements';
import { Vec2, v } from '../../core/geometry';
import { buildBody } from '../../sim/body';

/** Where the body's centre line meets the high point of shoulder on the mat (mm). */
export const GUIDE_ORIGIN = v(650, 160);

export interface BodyGuide {
  /** outlines, mat coordinates */
  lines: Vec2[][];
  /** tape levels, mat y */
  levels: { name: string; y: number; half: number }[];
  /** body frame (x from the centre line, y down from the shoulder) to mat */
  origin: Vec2;
  /** lowest point of the figure on the mat */
  bottom: number;
  halfWidth: number;
}

export function bodyGuide(m: Measurements): BodyGuide {
  const b = buildBody(m, 22);
  const L = b.landmarks;
  const O = GUIDE_ORIGIN;
  const at = (X: number, Y: number) => v(O.x + X, O.y + (L.hpsY - Y));
  const lines: Vec2[][] = [];
  // torso: both sides of every station, crotch to shoulder bar
  const st = [...b.torso].sort((a, c) => a.y - c.y);
  lines.push(st.map((s) => at(s.l + s.r, s.y)));
  lines.push(st.map((s) => at(-(s.l + s.r), s.y)));
  // neck and head
  const top = st[st.length - 1];
  const neckHalf = m.neck / (2 * Math.PI) + 8;
  lines.push([at(top.l * 0.6, top.y + top.r * 0.6), at(neckHalf, L.hpsY), at(neckHalf * 0.9, L.hpsY + 60)]);
  lines.push([at(-top.l * 0.6, top.y + top.r * 0.6), at(-neckHalf, L.hpsY), at(-neckHalf * 0.9, L.hpsY + 60)]);
  const hc = b.head.c;
  const head: Vec2[] = [];
  for (let k = 0; k <= 40; k++) head.push(at(hc[0] + b.head.r * 0.82 * Math.sin((k / 40) * 2 * Math.PI), hc[1] + b.head.r * Math.cos((k / 40) * 2 * Math.PI)));
  lines.push(head);
  // shoulders round into the arms
  lines.push([at(-(top.l + top.r * 0.4), top.y + top.r * 0.75), at(-neckHalf, L.hpsY)]);
  lines.push([at(top.l + top.r * 0.4, top.y + top.r * 0.75), at(neckHalf, L.hpsY)]);
  // limbs: the two sides of each capsule
  for (const c of b.limbs) {
    const dx = c.b[0] - c.a[0], dy = c.b[1] - c.a[1];
    const l = Math.hypot(dx, dy) || 1;
    const nx = -dy / l, ny = dx / l;
    lines.push([at(c.a[0] + nx * c.ra, c.a[1] + ny * c.ra), at(c.b[0] + nx * c.rb, c.b[1] + ny * c.rb)]);
    lines.push([at(c.a[0] - nx * c.ra, c.a[1] - ny * c.ra), at(c.b[0] - nx * c.rb, c.b[1] - ny * c.rb)]);
  }
  const half = (Y: number) => {
    let best = st[0];
    for (const s of st) if (Math.abs(s.y - Y) < Math.abs(best.y - Y)) best = s;
    return best.l + best.r;
  };
  const levels = [
    { name: 'Shoulder', y: O.y, half: m.shoulderWidth / 2 },
    { name: 'Chest', y: O.y + (L.hpsY - L.chestY), half: half(L.chestY) },
    { name: 'Waist', y: O.y + (L.hpsY - L.waistY), half: half(L.waistY) },
    { name: 'Hip', y: O.y + (L.hpsY - L.hipY), half: half(L.hipY) },
  ];
  let bottom = 0;
  for (const ln of lines) for (const q of ln) bottom = Math.max(bottom, q.y);
  return { lines, levels, origin: O, bottom, halfWidth: Math.max(...st.map((s) => s.l + s.r)) };
}
