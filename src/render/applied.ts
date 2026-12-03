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
      const range = mesh.pieces.find((r) => r.id === prefix + piece.appliedTo!.piece);
      if (!range) continue;
      const r = mesh.rest2D;
      const P = (i: number): Vec2 => ({ x: r[2 * i], y: r[2 * i + 1] });
      const tri = (t: number) => [mesh.triangles[3 * t], mesh.triangles[3 * t + 1], mesh.triangles[3 * t + 2]];
      const { pts, tris } = triangulatePiece(piece, spacing);
      piece.appliedTo.places.forEach((pl, k) => {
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
 * A fila sat on the avatar's head, at its pattern size: the band as a ring
 * where the head is as round as the cap, the crown across its top (a gobi
 * leans over to one side). The gele is tied, so it is not shown.
 */
export function headwearShapes(layers: { prefix: string; pattern: Pattern }[], body: BodyModel): HeadwearShape[] {
  const out: HeadwearShape[] = [];
  const hc = body.head.c, hr = body.head.r;
  for (const { prefix, pattern } of layers) {
    const D = pattern.dimensions;
    if (!D.headRound) continue;
    const band = pattern.pieces.find((x) => x.id === 'filaBand');
    const gobi = pattern.pieces.find((x) => x.id === 'gobiFront');
    if (!band && !gobi) continue;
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
    if (band) {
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
