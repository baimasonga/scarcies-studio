// Pieces sewn flat onto another (patch pockets, an applied yoke, placket
// strips) and caps worn on the head are not simulated as cloth: they would
// add stiff, tiny pieces to the solver for no change in the drape. The 3D
// view still shows them. A sewn-on piece is laid onto the draped piece it is
// stitched to: each of its points is tied to the triangle of that piece's
// flat pattern it lies on, and follows that triangle as the cloth moves,
// lifted a little off the surface. A cap is a fixed shape sized from its
// pattern, sat on the avatar's head.

import Delaunator from 'delaunator';
import { Pattern, PatternPiece, sewingLoop } from '../core/pattern';
import { Vec2, bounds, pointInPolygon, distToLoop, resample, polylineLength } from '../core/geometry';
import { ClothMesh } from '../sim/clothMesh';
import { BodyModel } from '../sim/body';

export interface AppliedPiece {
  /** the piece's id in the 3D view (with the garment's prefix), for its baked texture */
  id: string;
  /** piece-local rest coordinates (mm), 2 per vertex: its texture coordinates */
  rest2D: Float32Array;
  triangles: Uint32Array;
  /** per vertex, the three cloth vertices it follows and their weights */
  corners: Uint32Array;
  weights: Float32Array;
}

/** A flat triangulation of one piece's sewing outline, about `spacing` mm apart. */
export function triangulatePiece(piece: PatternPiece, spacing = 15): { pts: Vec2[]; tris: number[] } {
  const loop = sewingLoop(piece);
  const boundary: Vec2[] = [];
  for (const e of piece.edges) boundary.push(...resample(e.points, Math.max(1, Math.ceil(polylineLength(e.points) / spacing))).slice(0, -1));
  const b = bounds(loop);
  const pts = [...boundary];
  const h = spacing * 0.866;
  let row = 0;
  for (let y = b.minY + h / 2; y < b.maxY; y += h, row++)
    for (let x = b.minX + (row % 2 ? spacing / 2 : 0); x < b.maxX; x += spacing) {
      const q = { x, y };
      if (pointInPolygon(q, loop) && distToLoop(q, loop) > spacing * 0.4) pts.push(q);
    }
  const del = new Delaunator(pts.flatMap((q) => [q.x, q.y]));
  const tris: number[] = [];
  for (let k = 0; k < del.triangles.length; k += 3) {
    const [A, B, C] = [pts[del.triangles[k]], pts[del.triangles[k + 1]], pts[del.triangles[k + 2]]];
    if (pointInPolygon({ x: (A.x + B.x + C.x) / 3, y: (A.y + B.y + C.y) / 3 }, loop)) tris.push(del.triangles[k], del.triangles[k + 1], del.triangles[k + 2]);
  }
  return { pts, tris };
}

/** Barycentric weights of q in triangle (a, b, c). */
function bary(q: Vec2, a: Vec2, b: Vec2, c: Vec2): [number, number, number] {
  const d = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
  if (Math.abs(d) < 1e-9) return [1 / 3, 1 / 3, 1 / 3];
  const u = ((b.y - c.y) * (q.x - c.x) + (c.x - b.x) * (q.y - c.y)) / d;
  const w = ((c.y - a.y) * (q.x - c.x) + (a.x - c.x) * (q.y - c.y)) / d;
  return [u, w, 1 - u - w];
}

/**
 * The pieces of each worn garment that are sewn flat onto another, tied to
 * the cloth mesh of the piece they are sewn onto. A piece whose target is
 * not draped is left out.
 */
export function appliedPieces(layers: { prefix: string; pattern: Pattern }[], mesh: ClothMesh, spacing = 15): AppliedPiece[] {
  const out: AppliedPiece[] = [];
  for (const { prefix, pattern } of layers) {
    for (const piece of pattern.pieces) {
      if (!piece.appliedTo) continue;
      const r = mesh.rest2D;
      const P = (i: number): Vec2 => ({ x: r[2 * i], y: r[2 * i + 1] });
      const tri = (t: number) => [mesh.triangles[3 * t], mesh.triangles[3 * t + 1], mesh.triangles[3 * t + 2]];
      const { pts, tris } = triangulatePiece(piece, spacing);
      piece.appliedTo.places.forEach((pl, k) => {
        const range = mesh.pieces.find((r) => r.id === prefix + (pl.piece ?? piece.appliedTo!.piece));
        if (!range) return;
        const n = pts.length;
        const corners = new Uint32Array(3 * n);
        const weights = new Float32Array(3 * n);
        pts.forEach((q, i) => {
          const at = { x: q.x * (pl.sx ?? 1) + pl.dx, y: q.y + pl.dy };
          // the target triangle that holds the point, or failing that the one whose weights are least negative
          let best = -1, bestScore = -Infinity, bw: [number, number, number] = [1, 0, 0];
          for (let t = range.triStart; t < range.triStart + range.triCount; t++) {
            const [a, b, c] = tri(t);
            const w = bary(at, P(a), P(b), P(c));
            const score = Math.min(...w);
            if (score > bestScore) (bestScore = score), (best = t), (bw = w);
            if (score >= 0) break;
          }
          const [a, b, c] = tri(best);
          // outside the triangle (beyond the piece's edge), clamp onto it
          const cw = bw.map((x) => Math.max(0, x));
          const sum = cw[0] + cw[1] + cw[2] || 1;
          corners.set([a, b, c], 3 * i);
          weights.set([cw[0] / sum, cw[1] / sum, cw[2] / sum], 3 * i);
        });
        out.push({
          id: prefix + piece.id + (piece.appliedTo!.places.length > 1 ? `@${k}` : ''),
          rest2D: new Float32Array(pts.flatMap((q) => [q.x, q.y])),
          triangles: new Uint32Array(tris),
          corners,
          weights,
        });
      });
    }
  }
  return out;
}

/**
 * Where an applied piece's vertices are, given the cloth positions: on the
 * surface it is sewn to, lifted `lift` mm away from the body.
 */
export function appliedPositions(a: AppliedPiece, x: Float32Array, lift = 2.5, out = new Float32Array(a.weights.length)): Float32Array {
  const n = a.weights.length / 3;
  for (let i = 0; i < n; i++) {
    const ia = 3 * a.corners[3 * i], ib = 3 * a.corners[3 * i + 1], ic = 3 * a.corners[3 * i + 2];
    const wa = a.weights[3 * i], wb = a.weights[3 * i + 1], wc = a.weights[3 * i + 2];
    const px = wa * x[ia] + wb * x[ib] + wc * x[ic];
    const py = wa * x[ia + 1] + wb * x[ib + 1] + wc * x[ic + 1];
    const pz = wa * x[ia + 2] + wb * x[ib + 2] + wc * x[ic + 2];
    // the triangle's normal, turned away from the body's centre line
    const e1x = x[ib] - x[ia], e1y = x[ib + 1] - x[ia + 1], e1z = x[ib + 2] - x[ia + 2];
    const e2x = x[ic] - x[ia], e2y = x[ic + 1] - x[ia + 1], e2z = x[ic + 2] - x[ia + 2];
    let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    const nl = Math.hypot(nx, ny, nz) || 1;
    const s = (nx * px + nz * pz >= 0 ? 1 : -1) / nl;
    nx *= s;
    ny *= s;
    nz *= s;
    out[3 * i] = px + nx * lift;
    out[3 * i + 1] = py + ny * lift;
    out[3 * i + 2] = pz + nz * lift;
  }
  return out;
}

export interface HeadwearShape {
  id: string;
  /** mesh positions (mm, world) and texture coordinates into the piece's baked image (its rest coordinates) */
  positions: Float32Array;
  rest2D: Float32Array;
  triangles: Uint32Array;
}

/**
 * The head's radius in each direction from its centre (lat 0 = up, lon 0 =
 * front, toward +x positive): from a realistic mannequin's surface, or the
 * simple avatar's sphere.
 */
export function headRadius(body: BodyModel): (lat: number, lon: number) => number {
  const { c, r } = body.head;
  const S = body.surface;
  if (!S) return () => r;
  const NLAT = 24, NLON = 48;
  const R = new Float32Array(NLAT * NLON);
  const P = S.positions;
  for (let i = 0; i < P.length; i += 3) {
    const dx = P[i] - c[0], dy = P[i + 1] - c[1], dz = P[i + 2] - c[2];
    // the head only: not the neck, shoulders or anything far from the skull
    if (dy < -0.75 * r) continue;
    const d = Math.hypot(dx, dy, dz);
    if (d > 1.9 * r || d < 1e-6) continue;
    const a = Math.min(NLAT - 1, Math.floor((Math.acos(Math.max(-1, Math.min(1, dy / d))) / Math.PI) * NLAT));
    const b = Math.floor(((Math.atan2(dx, dz) + Math.PI) / (2 * Math.PI)) * NLON) % NLON;
    R[a * NLON + b] = Math.max(R[a * NLON + b], d);
  }
  const at = (a: number, b: number) => Math.min(NLAT - 1, Math.max(0, a)) * NLON + ((b + NLON) % NLON);
  // cells with no vertex (below the chin, inside the neck) take their neighbours' radius
  for (let it = 0; it < 30; it++) {
    const src = R.slice();
    let empty = false;
    for (let a = 0; a < NLAT; a++)
      for (let b = 0; b < NLON; b++) {
        if (src[a * NLON + b] > 0) continue;
        let sum = 0, n = 0;
        for (const [da, db] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const v = src[at(a + da, b + db)];
          if (v > 0) (sum += v), n++;
        }
        if (n) R[a * NLON + b] = sum / n;
        else empty = true;
      }
    if (!empty) break;
  }
  for (let i = 0; i < R.length; i++) if (!(R[i] > 0)) R[i] = r;
  // smooth the ears and nose away: cloth spans them
  for (let pass = 0; pass < 2; pass++) {
    const src = R.slice();
    for (let a = 0; a < NLAT; a++)
      for (let b = 0; b < NLON; b++) {
        const m = Math.max(src[at(a + 1, b)], src[at(a - 1, b)], src[at(a, b + 1)], src[at(a, b - 1)]);
        R[a * NLON + b] = Math.max(src[a * NLON + b], (src[a * NLON + b] + m) / 2);
      }
  }
  return (lat, lon) => {
    // bilinear between cell centres
    const fa = Math.min(NLAT - 1, Math.max(0, (lat / Math.PI) * NLAT - 0.5));
    const fb = ((lon + Math.PI) / (2 * Math.PI)) * NLON - 0.5;
    const a0 = Math.floor(fa), b0 = Math.floor(fb);
    const ta = fa - a0, tb = fb - b0;
    const v = (a: number, b: number) => R[at(a, b)];
    return (v(a0, b0) * (1 - tb) + v(a0, b0 + 1) * tb) * (1 - ta) + (v(a0 + 1, b0) * (1 - tb) + v(a0 + 1, b0 + 1) * tb) * ta;
  };
}

/**
 * A gele tied on the avatar's head, sized from its pattern: the middle of the
 * cloth wraps the head from the forehead (where the cloth's centre goes) down
 * over the nape, and the two ends are pleated and fanned into a crown standing
 * up and back across the top. A fixed shape: a gele is tied and set by hand,
 * not hung by its weight, so it is not simulated.
 */
export function geleShape(id: string, length: number, width: number, body: BodyModel): HeadwearShape {
  const hc = body.head.c, hr = body.head.r;
  const radius = headRadius(body);
  const pos: number[] = [], uv: number[] = [], tris: number[] = [];
  const dir = (lat: number, lon: number): [number, number, number] => [Math.sin(lat) * Math.sin(lon), Math.cos(lat), Math.sin(lat) * Math.cos(lon)];
  // 1. the wrap: from its lower edge (low on the forehead, over the tops of the ears, down at the nape) up over the crown
  const NW = 64, MW = 12;
  const deg = Math.PI / 180;
  const lowLat = (lon: number) => (84 + 36 * (1 - Math.cos(lon)) * 0.5) * deg;
  const round = 2 * Math.PI * hr;
  const wrapLen = Math.min(round, length * 0.45);
  for (let j = 0; j <= MW; j++) {
    const v = j / MW;
    for (let i = 0; i <= NW; i++) {
      const lon = -Math.PI + (2 * Math.PI * i) / NW;
      const lat = lowLat(lon) * (1 - v);
      // folded cloth: a crisp lower edge, padded thicker toward the top where the ends are tucked
      const off = 5 + 14 * v + 9 * Math.sin(Math.PI * v);
      const R = radius(lat, lon) + off;
      const d = dir(lat, lon);
      pos.push(hc[0] + R * d[0], hc[1] + R * d[1], hc[2] + R * d[2]);
      // the cloth's centre on the forehead; round the head along its length, up the head across its width
      uv.push((lon / (2 * Math.PI)) * wrapLen, width * 0.5 * (1 - v));
      if (i < NW && j < MW) {
        const a = j * (NW + 1) + i, b = a + NW + 1;
        tris.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }
  // 2. the fan: the ends pleated and set standing round the crown, from one
  // temple round the back to the other, flaring out like a halo, tallest at the back
  const base = pos.length / 3;
  const reach = 118 * deg; // from the back round to each temple
  const rootLat = 42 * deg;
  const flare = 30 * deg;
  const H0 = width * 0.4;
  const pleats = Math.max(7, Math.round(length / 200));
  const NF = pleats * 6, MF = 8;
  const ends = (length - wrapLen) / 2;
  for (let j = 0; j <= MF; j++) {
    const t = j / MF;
    for (let i = 0; i <= NF; i++) {
      const s = -1 + (2 * i) / NF;
      const lon = Math.PI + s * reach;
      const out: [number, number, number] = [Math.sin(lon), 0, Math.cos(lon)];
      // the root sits on the wrap, rising toward the front so the fan frames the face
      const lat = rootLat + 14 * deg * s * s;
      const d0 = dir(lat, lon);
      const R0 = radius(lat, lon) + 20;
      // soft folds round the fan: -1..1 over each pleat
      const zig = Math.cos((s + 1) * pleats * Math.PI);
      const H = H0 * (0.45 + 0.55 * Math.cos(s * Math.PI * 0.5));
      // it flares out as it rises, and more toward the top
      const f = flare * (0.6 + 0.8 * t);
      const along = t * H;
      const pleat = 10 * zig * (0.3 + 0.7 * t);
      pos.push(
        hc[0] + R0 * d0[0] + along * Math.sin(f) * out[0] + pleat * out[0],
        hc[1] + R0 * d0[1] + along * Math.cos(f),
        hc[2] + R0 * d0[2] + along * Math.sin(f) * out[2] + pleat * out[2],
      );
      // each half of the fan is one end of the cloth, folded in pleats along it
      uv.push(Math.sign(s || 1) * (wrapLen / 2 + Math.abs(s) * ends), width * t);
      if (i < NF && j < MF) {
        const a = base + j * (NF + 1) + i, b = a + NF + 1;
        tris.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }
  return { id, positions: new Float32Array(pos), rest2D: new Float32Array(uv), triangles: new Uint32Array(tris) };
}

/**
 * A fila sat on the avatar's head, at its pattern size: the band as a ring
 * where the head is as round as the cap, the crown across its top (a gobi
 * leans over to one side). A gele is shown tied (geleShape).
 */
export function headwearShapes(layers: { prefix: string; pattern: Pattern }[], body: BodyModel): HeadwearShape[] {
  const out: HeadwearShape[] = [];
  const hc = body.head.c, hr = body.head.r;
  for (const { prefix, pattern } of layers) {
    const D = pattern.dimensions;
    if (D.geleLength && D.geleWidth && pattern.pieces.some((x) => x.id === 'gele')) out.push(geleShape(prefix + 'gele', D.geleLength, D.geleWidth, body));
    if (!D.headRound) continue;
    const band = pattern.pieces.find((x) => x.id === 'filaBand');
    const gobi = pattern.pieces.find((x) => x.id === 'gobiFront');
    const abeti = pattern.pieces.find((x) => x.id === 'abetiR');
    if (!band && !gobi && !abeti) continue;
    const C = D.headRound;
    const R = C / (2 * Math.PI);
    // the cap's lower edge sits where the head's section is as round as the cap
    const y0 = hc[1] + Math.sqrt(Math.max(0, hr * hr - R * R)) - 8;
    const H = D.filaHeight ?? 100;
    const N = 48;
    const ring = (lean: number, height: number) => {
      const pos: number[] = [], uv: number[] = [], tris: number[] = [];
      for (let i = 0; i <= N; i++) {
        const a = (2 * Math.PI * i) / N;
        const x = R * Math.sin(a), z = R * Math.cos(a);
        // a gobi is folded over toward the wearer's right: its top drops on that side
        const top = height - lean * (1 + Math.sin(a)) * 0.5;
        pos.push(hc[0] + x, y0, hc[2] + z, hc[0] + x, y0 + top, hc[2] + z);
        const u = -C / 2 + (C * i) / N;
        uv.push(u, height, u, 0);
        if (i < N) tris.push(2 * i, 2 * i + 2, 2 * i + 1, 2 * i + 1, 2 * i + 2, 2 * i + 3);
      }
      return { pos, uv, tris };
    };
    if (abeti) {
      // abeti aja: the two sides rise to a ridge running front to back over the top,
      // highest in the middle; the ear flaps stand turned up against the sides
      const ends = H * 0.42;
      const M = 16;
      for (const side of [1, -1]) {
        const pos: number[] = [], uv: number[] = [], tris: number[] = [];
        for (let i = 0; i <= N / 2; i++) {
          const a = (Math.PI * i) / (N / 2); // 0 front to PI back, on this side
          const x = side * R * Math.sin(a), z = R * Math.cos(a);
          const t = i / (N / 2);
          const ridgeY = H - ends * (2 * t - 1) ** 2;
          const u = -C / 4 + (C / 2) * t;
          for (let j = 0; j <= M; j++) {
            const f = j / M; // headline to ridge
            const k = Math.sin((f * Math.PI) / 2); // the sides lean in to meet at the ridge
            pos.push(hc[0] + x * (1 - k * 0.97), y0 + f * ridgeY, hc[2] + z * (1 - 0.15 * k));
            uv.push(side > 0 ? -u : u, H - f * ridgeY);
            if (i < N / 2 && j < M) {
              const a0 = i * (M + 1) + j, b0 = a0 + M + 1;
              tris.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1);
            }
          }
        }
        // the ear flap, turned up against the side
        const ear = D.abetiEar ?? 70;
        const base = pos.length / 3;
        const E = 8;
        for (let i = 0; i <= E; i++) {
          const a = Math.PI / 2 + ((i / E) - 0.5) * 0.9;
          const x = side * (R + 4) * Math.sin(a), z = (R + 4) * Math.cos(a);
          const w = Math.sin((i / E) * Math.PI);
          pos.push(hc[0] + x, y0, hc[2] + z, hc[0] + x * 1.02, y0 + ear * (0.55 + 0.45 * w), hc[2] + z * 1.02);
          const u = -C / 4 + (C / 2) * (0.35 + 0.3 * (i / E));
          uv.push(side > 0 ? -u : u, H, side > 0 ? -u : u, H + ear * (0.55 + 0.45 * w));
          if (i < E) tris.push(base + 2 * i, base + 2 * i + 2, base + 2 * i + 1, base + 2 * i + 1, base + 2 * i + 2, base + 2 * i + 3);
        }
        out.push({ id: prefix + (side > 0 ? 'abetiR' : 'abetiL'), positions: new Float32Array(pos), rest2D: new Float32Array(uv), triangles: new Uint32Array(tris) });
      }
    } else if (band) {
      const r = ring(0, H);
      out.push({ id: prefix + 'filaBand', positions: new Float32Array(r.pos), rest2D: new Float32Array(r.uv), triangles: new Uint32Array(r.tris) });
      // the crown: a disc across the top, textured from the crown piece (centred on 0, 0)
      const pos: number[] = [hc[0], y0 + H, hc[2]], uv: number[] = [0, 0], tris: number[] = [];
      for (let i = 0; i <= N; i++) {
        const a = (2 * Math.PI * i) / N;
        pos.push(hc[0] + R * Math.sin(a), y0 + H, hc[2] + R * Math.cos(a));
        uv.push(R * Math.sin(a), R * Math.cos(a));
        if (i < N) tris.push(0, i + 1, i + 2);
      }
      out.push({ id: prefix + 'filaCrown', positions: new Float32Array(pos), rest2D: new Float32Array(uv), triangles: new Uint32Array(tris) });
    } else {
      // a gobi worn folded: about half its height stands up, the rest lies over
      const stand = H * 0.5;
      const r = ring(stand * 0.5, stand);
      out.push({ id: prefix + 'gobiFront', positions: new Float32Array(r.pos), rest2D: new Float32Array(r.uv.map((u, i) => (i % 2 ? u : u / 2))), triangles: new Uint32Array(r.tris) });
      const pos: number[] = [], uv: number[] = [], tris: number[] = [];
      // the folded top: a slanted lid over the ring
      pos.push(hc[0], y0 + stand * 0.75, hc[2]);
      uv.push(0, 0);
      for (let i = 0; i <= N; i++) {
        const a = (2 * Math.PI * i) / N;
        pos.push(hc[0] + R * Math.sin(a), y0 + stand - stand * 0.5 * (1 + Math.sin(a)) * 0.5, hc[2] + R * Math.cos(a));
        uv.push((R * Math.sin(a)) / 2, R * Math.cos(a) + stand / 2);
        if (i < N) tris.push(0, i + 1, i + 2);
      }
      out.push({ id: prefix + 'gobiBack', positions: new Float32Array(pos), rest2D: new Float32Array(uv), triangles: new Uint32Array(tris) });
    }
  }
  return out;
}
