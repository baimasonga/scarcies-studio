// Turns versioned pattern data into a sewing mesh. The same Pattern object
// drives the actual-size exports, so the 3D garment and the printed pattern
// cannot drift apart.

import Delaunator from 'delaunator';
import { Pattern, sewingLoop, sidePoints } from '../core/pattern';
import { splitDarts, closeFishEyes } from '../core/darts';
import { Vec2, polylineLength, resample, pointInPolygon, distToLoop, bounds } from '../core/geometry';

export interface PieceRange {
  id: string;
  start: number; // first vertex
  count: number;
  triStart: number; // first triangle
  triCount: number;
}

export interface ClothMesh {
  vertexCount: number;
  /** piece-local rest coordinates (mm, y down), 2 per vertex */
  rest2D: Float32Array;
  /** per vertex, its piece's index in `pieces` */
  pieceOf: Uint16Array;
  pieces: PieceRange[];
  triangles: Uint32Array;
  /** unique triangle edges (i, j) */
  edges: Uint32Array;
  /** bending pairs: opposite vertices across each interior edge */
  bends: Uint32Array;
  /** seam vertex pairs to be pulled together */
  seamPairs: Uint32Array;
  /** per seam pair, which seam id (index into pattern.seams) */
  seamOf: Uint16Array;
  /** vertex indices along every edge, keyed "piece.edge", in edge direction */
  edgeVerts: Record<string, number[]>;
  /** vertices held in place in 3D (anchored edges, e.g. a wrapper tied at the waist) */
  pinned?: Uint32Array;
  /** per vertex, which garment it belongs to when several are worn (0 = innermost) */
  layerOf?: Uint8Array;
}

export function buildClothMesh(drafted: Pattern, spacing = 30): ClothMesh {
  // darts: split the edge at each dart and sew its two legs together
  // fish-eye darts: the piece drawn in round the waist as the dart closes it
  const split = closeFishEyes(splitDarts(drafted));
  // pieces sewn flat or worn off the body (a placket strip, a cap) are not draped, nor their seams
  const flat = new Set(split.pieces.filter((x) => x.flatOnly).map((x) => x.id));
  const draped = (sd: { piece: string }) => !flat.has(sd.piece);
  const pattern = split;
  // 1. sample counts: paired edges share a count so vertices pair one-to-one
  const counts = new Map<string, number>();
  for (const s of pattern.seams) {
    if (!draped(s.a) || !draped(s.b)) continue;
    const la = polylineLength(sidePoints(pattern, s.a));
    const lb = polylineLength(sidePoints(pattern, s.b));
    const n = Math.max(1, Math.ceil(Math.max(la, lb) / spacing));
    counts.set(`${s.a.piece}.${s.a.edge}`, n);
    counts.set(`${s.b.piece}.${s.b.edge}`, n);
  }

  const rest: number[] = [];
  const pieceOf: number[] = [];
  const tris: number[] = [];
  const pieces: PieceRange[] = [];
  const edgeVerts: Record<string, number[]> = {};

  pattern.pieces.forEach((piece) => {
    if (piece.flatOnly) return; // sewn flat onto another piece, not draped
    const pi = pieces.length; // index into the draped pieces
    const start = rest.length / 2;
    const triStart = tris.length / 3;
    const boundary: Vec2[] = [];
    const edgeLocal: { id: string; idx: number[] }[] = [];
    for (const e of piece.edges) {
      const key = `${piece.id}.${e.id}`;
      const n = counts.get(key) ?? Math.max(1, Math.ceil(polylineLength(e.points) / spacing));
      const pts = resample(e.points, n);
      const idx: number[] = [];
      for (let k = 0; k < n; k++) {
        idx.push(boundary.length);
        boundary.push(pts[k]);
      }
      idx.push(-1); // closes onto next edge's first point; fixed below
      edgeLocal.push({ id: e.id, idx });
    }
    edgeLocal.forEach((el, k) => {
      const next = edgeLocal[(k + 1) % edgeLocal.length];
      el.idx[el.idx.length - 1] = next.idx[0];
      edgeVerts[`${piece.id}.${el.id}`] = el.idx.map((i) => start + i);
    });

    const loop = sewingLoop(piece);
    const b = bounds(loop);
    const interior: Vec2[] = [];
    const h = spacing * 0.866; // triangular lattice rows
    let row = 0;
    for (let y = b.minY + h / 2; y < b.maxY; y += h, row++) {
      for (let x = b.minX + (row % 2 ? spacing / 2 : 0); x < b.maxX; x += spacing) {
        const p = { x, y };
        if (pointInPolygon(p, loop) && distToLoop(p, loop) > spacing * 0.5) interior.push(p);
      }
    }
    const all = [...boundary, ...interior];
    for (const p of all) {
      rest.push(p.x, p.y);
      pieceOf.push(pi);
    }
    const coords = new Float64Array(all.length * 2);
    all.forEach((p, i) => {
      coords[2 * i] = p.x;
      coords[2 * i + 1] = p.y;
    });
    const del = new Delaunator(coords);
    const t = del.triangles;
    for (let k = 0; k < t.length; k += 3) {
      const A = all[t[k]];
      const B = all[t[k + 1]];
      const C = all[t[k + 2]];
      const c = { x: (A.x + B.x + C.x) / 3, y: (A.y + B.y + C.y) / 3 };
      if (!pointInPolygon(c, loop)) continue;
      const mids = [
        { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 },
        { x: (B.x + C.x) / 2, y: (B.y + C.y) / 2 },
        { x: (C.x + A.x) / 2, y: (C.y + A.y) / 2 },
      ];
      if (mids.some((m) => !pointInPolygon(m, loop) && distToLoop(m, loop) > spacing * 0.2)) continue;
      const area = Math.abs((B.x - A.x) * (C.y - A.y) - (C.x - A.x) * (B.y - A.y)) / 2;
      if (area < spacing * spacing * 0.01) continue;
      tris.push(start + t[k], start + t[k + 1], start + t[k + 2]);
    }
    pieces.push({ id: piece.id, start, count: all.length, triStart, triCount: tris.length / 3 - triStart });
  });

  // 2. unique edges and bending pairs
  const edgeMap = new Map<string, number[]>();
  for (let k = 0; k < tris.length; k += 3) {
    for (let e = 0; e < 3; e++) {
      const i = tris[k + e];
      const j = tris[k + ((e + 1) % 3)];
      const o = tris[k + ((e + 2) % 3)];
      const key = i < j ? `${i},${j}` : `${j},${i}`;
      const list = edgeMap.get(key);
      if (list) list.push(o);
      else edgeMap.set(key, [o]);
    }
  }
  const edges: number[] = [];
  const bends: number[] = [];
  for (const [key, opp] of edgeMap) {
    const [i, j] = key.split(',').map(Number);
    edges.push(i, j);
    if (opp.length === 2) bends.push(opp[0], opp[1]);
  }

  // 3. seam pairs
  const seamPairs: number[] = [];
  const seamOf: number[] = [];
  const seen = new Set<string>();
  pattern.seams.forEach((s, si) => {
    if (!draped(s.a) || !draped(s.b)) return;
    const ia = edgeVerts[`${s.a.piece}.${s.a.edge}`];
    const ib = edgeVerts[`${s.b.piece}.${s.b.edge}`];
    const A = s.a.reversed ? [...ia].reverse() : ia;
    const B = s.b.reversed ? [...ib].reverse() : ib;
    if (A.length !== B.length) throw new Error(`Seam ${s.id}: vertex counts differ`);
    for (let k = 0; k < A.length; k++) {
      if (A[k] === B[k]) continue;
      const key = A[k] < B[k] ? `${A[k]},${B[k]}` : `${B[k]},${A[k]}`;
      if (seen.has(key)) continue;
      seen.add(key);
      seamPairs.push(A[k], B[k]);
      seamOf.push(si);
    }
  });

  return {
    vertexCount: rest.length / 2,
    rest2D: new Float32Array(rest),
    pieceOf: new Uint16Array(pieceOf),
    pieces,
    triangles: new Uint32Array(tris),
    edges: new Uint32Array(edges),
    bends: new Uint32Array(bends),
    seamPairs: new Uint32Array(seamPairs),
    seamOf: new Uint16Array(seamOf),
    edgeVerts,
    pinned: new Uint32Array([...new Set((pattern.anchors ?? []).flatMap((a) => edgeVerts[`${a.piece}.${a.edge}`] ?? []))]),
  };
}

/**
 * Several garments worn together as one cloth mesh, innermost first. Piece
 * and edge keys get each garment's prefix (none for the main garment) so they
 * stay unique; cloth contact then works between garments as within one.
 */
export function mergeMeshes(parts: { prefix: string; mesh: ClothMesh }[]): ClothMesh {
  let vOff = 0, pOff = 0, sOff = 0;
  const layerOf: number[] = [];
  const rest: number[] = [], pieceOf: number[] = [], tris: number[] = [], edges: number[] = [], bends: number[] = [], seamPairs: number[] = [], seamOf: number[] = [], pinned: number[] = [];
  const pieces: PieceRange[] = [];
  const edgeVerts: Record<string, number[]> = {};
  parts.forEach(({ prefix, mesh }, layer) => {
    const triBase = tris.length / 3;
    for (let i = 0; i < mesh.vertexCount; i++) layerOf.push(layer);
    rest.push(...mesh.rest2D);
    for (const k of mesh.pieceOf) pieceOf.push(k + pOff);
    for (const pr of mesh.pieces) pieces.push({ id: prefix + pr.id, start: pr.start + vOff, count: pr.count, triStart: pr.triStart + triBase, triCount: pr.triCount });
    for (const t of mesh.triangles) tris.push(t + vOff);
    for (const e of mesh.edges) edges.push(e + vOff);
    for (const b of mesh.bends) bends.push(b + vOff);
    for (const s of mesh.seamPairs) seamPairs.push(s + vOff);
    let maxSeam = -1;
    for (const s of mesh.seamOf) {
      seamOf.push(s + sOff);
      maxSeam = Math.max(maxSeam, s);
    }
    for (const [k, list] of Object.entries(mesh.edgeVerts)) edgeVerts[prefix + k] = list.map((i) => i + vOff);
    for (const i of mesh.pinned ?? []) pinned.push(i + vOff);
    vOff += mesh.vertexCount;
    pOff += mesh.pieces.length;
    sOff += maxSeam + 1;
  });
  return {
    vertexCount: vOff,
    rest2D: new Float32Array(rest),
    pieceOf: new Uint16Array(pieceOf),
    pieces,
    triangles: new Uint32Array(tris),
    edges: new Uint32Array(edges),
    bends: new Uint32Array(bends),
    seamPairs: new Uint32Array(seamPairs),
    seamOf: new Uint16Array(seamOf),
    edgeVerts,
    pinned: new Uint32Array(pinned),
    layerOf: new Uint8Array(layerOf),
  };
}
