// Plain 2D geometry in millimetres. Nothing here knows about screen pixels.

export interface Vec2 {
  x: number;
  y: number;
}

export const v = (x: number, y: number): Vec2 => ({ x, y });
export const add = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y });
export const scale = (a: Vec2, s: number): Vec2 => ({ x: a.x * s, y: a.y * s });
export const dot = (a: Vec2, b: Vec2) => a.x * b.x + a.y * b.y;
export const cross = (a: Vec2, b: Vec2) => a.x * b.y - a.y * b.x;
export const len = (a: Vec2) => Math.hypot(a.x, a.y);
export const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);
export const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
export const norm = (a: Vec2): Vec2 => {
  const l = len(a) || 1;
  return { x: a.x / l, y: a.y / l };
};

export function polylineLength(pts: Vec2[]): number {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += dist(pts[i - 1], pts[i]);
  return s;
}

/** Point at arc-length fraction t (0..1) along a polyline, plus the unit tangent there. */
export function pointAt(pts: Vec2[], t: number): { p: Vec2; tangent: Vec2 } {
  const total = polylineLength(pts);
  let target = Math.min(Math.max(t, 0), 1) * total;
  for (let i = 1; i < pts.length; i++) {
    const seg = dist(pts[i - 1], pts[i]);
    if (target <= seg || i === pts.length - 1) {
      const f = seg > 0 ? Math.min(target / seg, 1) : 0;
      return { p: lerp(pts[i - 1], pts[i], f), tangent: norm(sub(pts[i], pts[i - 1])) };
    }
    target -= seg;
  }
  return { p: pts[0], tangent: v(1, 0) };
}

/** Resample a polyline into n equal arc-length segments (n+1 points, ends preserved). */
export function resample(pts: Vec2[], n: number): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i <= n; i++) out.push(pointAt(pts, i / n).p);
  out[0] = { ...pts[0] };
  out[n] = { ...pts[pts.length - 1] };
  return out;
}

/** Signed area; positive when the loop is clockwise in a y-down (paper) frame. */
export function signedArea(loop: Vec2[]): number {
  let a = 0;
  for (let i = 0; i < loop.length; i++) {
    const p = loop[i];
    const q = loop[(i + 1) % loop.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

export function pointInPolygon(p: Vec2, loop: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const a = loop[i];
    const b = loop[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

export function distToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  const t = l2 > 0 ? Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2)) : 0;
  return dist(p, add(a, scale(ab, t)));
}

export function distToLoop(p: Vec2, loop: Vec2[]): number {
  let d = Infinity;
  for (let i = 0; i < loop.length; i++) d = Math.min(d, distToSegment(p, loop[i], loop[(i + 1) % loop.length]));
  return d;
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function bounds(pts: Vec2[]): Bounds {
  const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const p of pts) {
    b.minX = Math.min(b.minX, p.x);
    b.minY = Math.min(b.minY, p.y);
    b.maxX = Math.max(b.maxX, p.x);
    b.maxY = Math.max(b.maxY, p.y);
  }
  return b;
}

/**
 * Offset a closed loop outward with a distance per segment (segment i runs from
 * loop[i] to loop[i+1]). Corners are mitred, with the mitre clamped so that
 * sharp corners do not spike. Used to add seam allowance outside the sewing line.
 */
export function offsetLoop(loop: Vec2[], distances: number[]): Vec2[] {
  const n = loop.length;
  const cw = signedArea(loop) > 0; // clockwise in y-down frame
  const normals: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const d = norm(sub(loop[(i + 1) % n], loop[i]));
    // outward normal: for a clockwise (y-down) loop, outward is to the left of travel
    normals.push(cw ? v(d.y, -d.x) : v(-d.y, d.x));
  }
  const out: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const prev = (i - 1 + n) % n;
    const n0 = normals[prev];
    const n1 = normals[i];
    const d0 = distances[prev];
    const d1 = distances[i];
    // intersect line (p + n0*d0, dir t0) with (p + n1*d1, dir t1)
    const p = loop[i];
    const a = add(p, scale(n0, d0));
    const b = add(p, scale(n1, d1));
    const t0 = v(-n0.y, n0.x);
    const t1 = v(-n1.y, n1.x);
    const den = cross(t0, t1);
    let q: Vec2;
    if (Math.abs(den) < 1e-6) {
      q = scale(add(a, b), 0.5);
    } else {
      const s = cross(sub(b, a), t1) / den;
      q = add(a, scale(t0, s));
      const limit = 3 * Math.max(Math.abs(d0), Math.abs(d1));
      if (dist(q, p) > limit) q = add(p, scale(norm(sub(q, p)), limit));
    }
    out.push(q);
  }
  return out;
}

/** Elliptical arc sampled from angle a0 to a1 (radians), centre c, radii rx, ry. */
export function ellipseArc(c: Vec2, rx: number, ry: number, a0: number, a1: number, steps: number): Vec2[] {
  const pts: Vec2[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    pts.push(v(c.x + rx * Math.cos(a), c.y + ry * Math.sin(a)));
  }
  return pts;
}

export const round = (x: number, d = 1) => Math.round(x * 10 ** d) / 10 ** d;

/** Cut a polyline into consecutive parts of the given arc lengths (the last part takes the rest). */
export function splitAtLengths(pts: Vec2[], lengths: number[]): Vec2[][] {
  const parts: Vec2[][] = [];
  let cur: Vec2[] = [pts[0]];
  let k = 0;
  let left = lengths[0] ?? Infinity;
  for (let i = 1; i < pts.length; i++) {
    let a = pts[i - 1];
    const b = pts[i];
    let seg = dist(a, b);
    while (k < lengths.length && seg >= left && left > 1e-9) {
      const p = lerp(a, b, left / seg);
      cur.push(p);
      parts.push(cur);
      cur = [p];
      seg -= left;
      a = p;
      k++;
      left = lengths[k] ?? Infinity;
    }
    left -= seg;
    cur.push(b);
  }
  parts.push(cur);
  return parts;
}
