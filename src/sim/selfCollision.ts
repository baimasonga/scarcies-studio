// Cloth self-collision: stops folds, sleeves and the front and back panels
// from passing through each other.
//
// Method (position-based, run every substep after the stretch and bend
// constraints and before the body collisions):
// - Broad phase, about once per frame: a spatial hash of vertices finds pairs
//   of vertices that are close in 3D but not close in the cloth itself; the
//   triangles around one become candidates for the other. Vertices sewn
//   together count as one point, so pieces meeting at a seam are not contacts.
// - Narrow phase, every substep: a vertex within `thickness` of a candidate
//   triangle, or one that has just crossed it, goes back to the side it came
//   from, sharing the correction with the triangle corners by inverse mass.
//   Corrections are averaged per vertex and capped, and the contact is
//   inelastic (the push adds no bounce).
// - A vertex held by the body does not give way to cloth; the other layer
//   does. Otherwise the two contacts fight and the cloth jitters. Likewise,
//   between garments worn one over another, the inner garment holds.
//
// Limits: vertex against triangle only (no edge against edge), so very tight
// creases at the mesh's own scale (about 30 mm) can still pinch through.

import { ClothMesh } from './clothMesh';

export interface ContactTopology {
  /** per vertex: one id shared by all vertices sewn together */
  weld: Uint32Array;
  /** CSR adjacency over weld ids: ringStart[w]..ringStart[w+1] in ring */
  ringStart: Uint32Array;
  ring: Uint32Array;
  /** CSR, per weld id: sorted weld ids within NEAR_HOPS edges (sewn seams count as joined) */
  nearStart: Uint32Array;
  near: Uint32Array;
}

/** Vertices this many edges apart or fewer are neighbours in the cloth, never a contact. */
const NEAR_HOPS = 3;

export function contactTopology(mesh: ClothMesh): ContactTopology {
  const n = mesh.vertexCount;
  const parent = new Uint32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  const sp = mesh.seamPairs;
  for (let k = 0; k < sp.length; k += 2) {
    const a = find(sp[k]);
    const b = find(sp[k + 1]);
    if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
  }
  const weld = new Uint32Array(n);
  for (let i = 0; i < n; i++) weld[i] = find(i);
  const sets = new Map<number, Set<number>>();
  const add = (a: number, b: number) => {
    if (a === b) return;
    let s = sets.get(a);
    if (!s) sets.set(a, (s = new Set()));
    s.add(b);
  };
  const e = mesh.edges;
  for (let k = 0; k < e.length; k += 2) {
    const a = weld[e[k]];
    const b = weld[e[k + 1]];
    add(a, b);
    add(b, a);
  }
  const ringStart = new Uint32Array(n + 1);
  for (let w = 0; w < n; w++) ringStart[w + 1] = ringStart[w] + (sets.get(w)?.size ?? 0);
  const ring = new Uint32Array(ringStart[n]);
  for (let w = 0; w < n; w++) {
    let k = ringStart[w];
    for (const v of sets.get(w) ?? []) ring[k++] = v;
  }
  // breadth-first neighbourhoods
  const nearStart = new Uint32Array(n + 1);
  const lists: Uint32Array[] = new Array(n);
  const seen = new Int32Array(n).fill(-1);
  let total = 0;
  for (let w = 0; w < n; w++) {
    if (weld[w] !== w) {
      lists[w] = new Uint32Array(0);
      continue;
    }
    let frontier = [w];
    const out: number[] = [w];
    seen[w] = w;
    for (let hop = 0; hop < NEAR_HOPS; hop++) {
      const next: number[] = [];
      for (const a of frontier)
        for (let k = ringStart[a]; k < ringStart[a + 1]; k++) {
          const b = ring[k];
          if (seen[b] === w) continue;
          seen[b] = w;
          next.push(b);
          out.push(b);
        }
      frontier = next;
    }
    out.sort((x, y) => x - y);
    lists[w] = Uint32Array.from(out);
    total += out.length;
  }
  const near = new Uint32Array(total);
  for (let w = 0, k = 0; w < n; w++) {
    nearStart[w] = k;
    near.set(lists[w], k);
    k += lists[w].length;
    nearStart[w + 1] = k;
  }
  return { weld, ringStart, ring, nearStart, near };
}

/** True when the two vertices are within a few edges of each other in the sewn cloth. */
export function nearInCloth(t: ContactTopology, v: number, u: number) {
  const a = t.weld[v];
  const b = t.weld[u];
  let lo = t.nearStart[a];
  let hi = t.nearStart[a + 1] - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const m = t.near[mid];
    if (m === b) return true;
    if (m < b) lo = mid + 1;
    else hi = mid - 1;
  }
  return false;
}

function inRing(t: ContactTopology, w: number, v: number) {
  for (let k = t.ringStart[w]; k < t.ringStart[w + 1]; k++) if (t.ring[k] === v) return true;
  return false;
}

/** True when vertex v touches triangle (a, b, c) through the mesh, so contact is expected. */
function adjacent(t: ContactTopology, v: number, a: number, b: number, c: number) {
  const W = t.weld;
  const wv = W[v],
    wa = W[a],
    wb = W[b],
    wc = W[c];
  if (wv === wa || wv === wb || wv === wc) return true;
  return inRing(t, wa, wv) || inRing(t, wb, wv) || inRing(t, wc, wv);
}

/** Spatial hash of triangle bounding boxes, rebuilt each pass with a counting sort. */
class TriangleGrid {
  cell: number;
  size: number;
  start: Uint32Array;
  items: Uint32Array;
  constructor(
    readonly tris: Uint32Array,
    cell: number,
  ) {
    this.cell = cell;
    let size = 1;
    while (size < (tris.length / 3) * 2) size <<= 1;
    this.size = size;
    this.start = new Uint32Array(size + 1);
    this.items = new Uint32Array(0);
  }
  key(ix: number, iy: number, iz: number) {
    return (Math.imul(ix, 73856093) ^ Math.imul(iy, 19349663) ^ Math.imul(iz, 83492791)) & (this.size - 1);
  }
  private eachCell(x: Float32Array, t: number, pad: number, fn: (key: number) => void) {
    const tr = this.tris;
    const a = 3 * tr[3 * t],
      b = 3 * tr[3 * t + 1],
      c = 3 * tr[3 * t + 2];
    const inv = 1 / this.cell;
    const lo = (k: number) => Math.floor((Math.min(x[a + k], x[b + k], x[c + k]) - pad) * inv);
    const hi = (k: number) => Math.floor((Math.max(x[a + k], x[b + k], x[c + k]) + pad) * inv);
    const x0 = lo(0),
      x1 = hi(0),
      y0 = lo(1),
      y1 = hi(1),
      z0 = lo(2),
      z1 = hi(2);
    for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) for (let k = z0; k <= z1; k++) fn(this.key(i, j, k));
  }
  build(x: Float32Array, pad: number) {
    const nt = this.tris.length / 3;
    const count = this.start;
    count.fill(0);
    let total = 0;
    for (let t = 0; t < nt; t++)
      this.eachCell(x, t, pad, (k) => {
        count[k + 1]++;
        total++;
      });
    for (let k = 0; k < this.size; k++) count[k + 1] += count[k];
    if (this.items.length < total) this.items = new Uint32Array(total * 2);
    const fill = new Uint32Array(this.size);
    for (let t = 0; t < nt; t++)
      this.eachCell(x, t, pad, (k) => {
        this.items[count[k] + fill[k]++] = t;
      });
  }
  query(px: number, py: number, pz: number) {
    const inv = 1 / this.cell;
    return this.key(Math.floor(px * inv), Math.floor(py * inv), Math.floor(pz * inv));
  }
}

const EPS = 1e-12;

/** Spatial hash of vertices (one cell each), rebuilt each pass with a counting sort. */
class VertexGrid {
  size: number;
  start: Uint32Array;
  items: Uint32Array;
  private keys: Uint32Array;
  constructor(
    n: number,
    readonly cell: number,
  ) {
    let size = 1;
    while (size < n * 2) size <<= 1;
    this.size = size;
    this.start = new Uint32Array(size + 1);
    this.items = new Uint32Array(n);
    this.keys = new Uint32Array(n);
  }
  key(ix: number, iy: number, iz: number) {
    return (Math.imul(ix, 73856093) ^ Math.imul(iy, 19349663) ^ Math.imul(iz, 83492791)) & (this.size - 1);
  }
  build(x: Float32Array) {
    const n = this.items.length;
    const inv = 1 / this.cell;
    const start = this.start;
    start.fill(0);
    for (let v = 0; v < n; v++) {
      const k = this.key(Math.floor(x[3 * v] * inv), Math.floor(x[3 * v + 1] * inv), Math.floor(x[3 * v + 2] * inv));
      this.keys[v] = k;
      start[k + 1]++;
    }
    for (let k = 0; k < this.size; k++) start[k + 1] += start[k];
    const fill = new Uint32Array(this.size);
    for (let v = 0; v < n; v++) {
      const k = this.keys[v];
      this.items[start[k] + fill[k]++] = v;
    }
  }
}

export class SelfCollider {
  readonly topo: ContactTopology;
  /** positions at the previous pass, used to tell which side a vertex came from */
  last: Float32Array;
  private grid: VertexGrid;
  private visited: Int32Array;
  private dx: Float32Array;
  private cnt: Uint16Array;
  private pairs = new Uint32Array(1 << 14);
  private vtStart: Uint32Array;
  private vtList: Uint32Array;
  private stamp: Int32Array;
  private maxEdge: number;
  private pairCount = 0;
  private pass = 0;
  /** positions at the last collection, to see how fast the cloth is moving */
  private collectedAt: Float32Array | null = null;
  /** per vertex, how far it moved between the last two collections */
  private moved: Float32Array;
  /** per triangle, the most any of its corners moved */
  private triMoved: Float32Array;
  /** rebuild the candidate pairs every this many passes */
  rebuildEvery = 16;
  /** extra reach of the broad phase, mm: covers motion between rebuilds */
  margin = 25;
  contacts = 0;

  constructor(
    readonly mesh: ClothMesh,
    x: Float32Array,
    public thickness = 5,
  ) {
    this.topo = contactTopology(mesh);
    this.last = new Float32Array(x);
    // vertex to triangle lookup, and the longest rest edge (a vertex touching
    // a triangle is within this of one of its corners)
    const nt = mesh.triangles.length / 3;
    this.vtStart = new Uint32Array(mesh.vertexCount + 1);
    for (let k = 0; k < 3 * nt; k++) this.vtStart[mesh.triangles[k] + 1]++;
    for (let v = 0; v < mesh.vertexCount; v++) this.vtStart[v + 1] += this.vtStart[v];
    this.vtList = new Uint32Array(3 * nt);
    const fill = new Uint32Array(mesh.vertexCount);
    for (let k = 0; k < 3 * nt; k++) {
      const v = mesh.triangles[k];
      this.vtList[this.vtStart[v] + fill[v]++] = (k / 3) | 0;
    }
    let maxEdge = 0;
    const r = mesh.rest2D;
    for (let k = 0; k < mesh.edges.length; k += 2) {
      const i = mesh.edges[k],
        j = mesh.edges[k + 1];
      maxEdge = Math.max(maxEdge, Math.hypot(r[2 * i] - r[2 * j], r[2 * i + 1] - r[2 * j + 1]));
    }
    this.maxEdge = maxEdge * 1.1;
    this.stamp = new Int32Array(nt);
    this.moved = new Float32Array(mesh.vertexCount);
    this.triMoved = new Float32Array(nt);
    // cells as large as the search reach, so each vertex looks at its 27 neighbouring cells
    this.grid = new VertexGrid(mesh.vertexCount, this.thickness + this.margin + this.maxEdge);
    this.visited = new Int32Array(this.grid.size).fill(-1);
    this.dx = new Float32Array(3 * mesh.vertexCount);
    this.cnt = new Uint16Array(mesh.vertexCount);
  }

  /**
   * Push apart vertices that are too close to, or have crossed, a non-adjacent
   * triangle. `prev` (positions at the start of the substep) is adjusted so a
   * contact stops the approach instead of bouncing: the push itself adds no
   * velocity, and motion into the contact is removed (inelastic contact).
   */
  solve(x: Float32Array, invMass: Float32Array, prev?: Float32Array, onBody?: Uint8Array) {
    // a vertex held against the body does not move for cloth contact: the
    // other layer gives way instead, so the two contacts never fight
    const mass = (i: number) => (onBody && onBody[i] ? 0 : invMass[i]);
    const h = this.thickness;
    const L = this.last;
    const tr = this.mesh.triangles;
    if (this.pass++ % this.rebuildEvery === 0) this.collect();
    const reach2 = (this.maxEdge + h) * (this.maxEdge + h);
    const pairs = this.pairs;
    let contacts = 0;
    for (let q = 0; q < this.pairCount; q++) {
      const v = pairs[2 * q];
      const t = pairs[2 * q + 1];
      const a = tr[3 * t],
        b = tr[3 * t + 1],
        c = tr[3 * t + 2];
      const A = 3 * a,
        B = 3 * b,
        C = 3 * c;
      let wa = mass(a),
        wb = mass(b),
        wc = mass(c);
      const pv = 3 * v;
      // cheap reject: too far from corner a to be within the thickness of the triangle
      const qx = x[pv] - x[A],
        qy = x[pv + 1] - x[A + 1],
        qz = x[pv + 2] - x[A + 2];
      if (qx * qx + qy * qy + qz * qz > reach2) continue;
      let wv = mass(v);
      // between garments worn one over another, the inner one holds and the outer gives way
      const layer = this.mesh.layerOf;
      if (layer && layer[v] !== layer[a]) {
        if (layer[v] < layer[a]) wv = 0;
        else wa = wb = wc = 0;
      }
      if (wv + wa + wb + wc === 0) continue;
      // current geometry
      const e1x = x[B] - x[A],
        e1y = x[B + 1] - x[A + 1],
        e1z = x[B + 2] - x[A + 2];
      const e2x = x[C] - x[A],
        e2y = x[C + 1] - x[A + 1],
        e2z = x[C + 2] - x[A + 2];
      let nx = e1y * e2z - e1z * e2y,
        ny = e1z * e2x - e1x * e2z,
        nz = e1x * e2y - e1y * e2x;
      const nl = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (nl < EPS) continue;
      nx /= nl;
      ny /= nl;
      nz /= nl;
      const rx = x[pv] - x[A],
        ry = x[pv + 1] - x[A + 1],
        rz = x[pv + 2] - x[A + 2];
      const dn = rx * nx + ry * ny + rz * nz;
      // too far from the plane on either side to touch, or to have crossed in this pass
      if (dn > 2 * h || dn < -2 * h) continue;
      // signed distance on the side the vertex came from (or is on now)
      const lastSide = this.side(L, pv, A, B, C);
      const side0 = lastSide !== 0 ? lastSide : dn >= 0 ? 1 : -1;
      const ds = dn * side0;
      if (ds >= h) continue;
      // a vertex far through the sheet did not cross it in this pass
      if (ds < -2 * h) continue;
      // only when the vertex lies over the triangle, not beside it
      const d11 = e1x * e1x + e1y * e1y + e1z * e1z;
      const d12 = e1x * e2x + e1y * e2y + e1z * e2z;
      const d22 = e2x * e2x + e2y * e2y + e2z * e2z;
      const r1 = rx * e1x + ry * e1y + rz * e1z;
      const r2 = rx * e2x + ry * e2y + rz * e2z;
      const den = d11 * d22 - d12 * d12;
      if (den < EPS) continue;
      const u = (d22 * r1 - d12 * r2) / den;
      const w = (d11 * r2 - d12 * r1) / den;
      const b0 = 1 - u - w;
      if (u < -0.05 || w < -0.05 || b0 < -0.05) continue;
      const ba = Math.max(0, b0),
        bb = Math.max(0, u),
        bc = Math.max(0, w);
      const W = wv + ba * ba * wa + bb * bb * wb + bc * bc * wc;
      if (W < EPS) continue;
      const lam = (h - ds) / W;
      const sx = nx * side0 * lam,
        sy = ny * side0 * lam,
        sz = nz * side0 * lam;
      const dv = this.dx,
        cnt = this.cnt;
      dv[pv] += sx * wv;
      dv[pv + 1] += sy * wv;
      dv[pv + 2] += sz * wv;
      cnt[v]++;
      dv[A] -= sx * ba * wa;
      dv[A + 1] -= sy * ba * wa;
      dv[A + 2] -= sz * ba * wa;
      cnt[a]++;
      dv[B] -= sx * bb * wb;
      dv[B + 1] -= sy * bb * wb;
      dv[B + 2] -= sz * bb * wb;
      cnt[b]++;
      dv[C] -= sx * bc * wc;
      dv[C + 1] -= sy * bc * wc;
      dv[C + 2] -= sz * bc * wc;
      cnt[c]++;
      contacts++;
    }
    // Jacobi average: a vertex touched by several contacts moves by their
    // mean, capped at one thickness per pass, so stacked folds cannot blow up
    const dv = this.dx,
      cnt = this.cnt;
    for (let i = 0; i < cnt.length; i++) {
      if (cnt[i] === 0) continue;
      const k = 3 * i;
      let mx = dv[k] / cnt[i],
        my = dv[k + 1] / cnt[i],
        mz = dv[k + 2] / cnt[i];
      const len = Math.sqrt(mx * mx + my * my + mz * mz);
      if (len > h) {
        mx *= h / len;
        my *= h / len;
        mz *= h / len;
      }
      x[k] += mx;
      x[k + 1] += my;
      x[k + 2] += mz;
      if (prev) {
        const l2 = mx * mx + my * my + mz * mz;
        if (l2 > EPS) {
          const il = 1 / Math.sqrt(l2);
          const cx = mx * il,
            cy = my * il,
            cz = mz * il;
          prev[k] += mx;
          prev[k + 1] += my;
          prev[k + 2] += mz;
          // remove this substep's motion into the contact
          const dn = (x[k] - prev[k]) * cx + (x[k + 1] - prev[k + 1]) * cy + (x[k + 2] - prev[k + 2]) * cz;
          if (dn < 0) {
            prev[k] += cx * dn;
            prev[k + 1] += cy * dn;
            prev[k + 2] += cz * dn;
          }
        }
      }
      dv[k] = dv[k + 1] = dv[k + 2] = 0;
      cnt[i] = 0;
    }
    this.contacts = contacts;
    L.set(x);
  }

  /**
   * Broad phase: every (vertex, triangle) pair that is near enough to touch
   * before the next rebuild. Pairs joined through the mesh are left out.
   */
  private collect() {
    const L = this.last;
    const grid = this.grid;
    grid.build(L);
    const inv = 1 / grid.cell;
    const R = this.thickness + this.margin + this.maxEdge;
    const R2 = R * R;
    // a triangle is kept when its box comes within the contact reach of the
    // vertex, grown by how far the vertex and the triangle's corners moved
    // since the last collection (twice over): cloth being sewn or swinging
    // keeps a wide reach, cloth at rest a narrow one
    const P = this.collectedAt;
    const mv = this.moved;
    if (P) for (let i = 0, k = 0; i < mv.length; i++, k += 3) mv[i] = Math.sqrt((L[k] - P[k]) ** 2 + (L[k + 1] - P[k + 1]) ** 2 + (L[k + 2] - P[k + 2]) ** 2);
    else mv.fill(R);
    const tm = this.triMoved;
    const T = this.mesh.triangles;
    for (let t = 0; t < tm.length; t++) tm[t] = Math.max(mv[T[3 * t]], mv[T[3 * t + 1]], mv[T[3 * t + 2]]);
    if (!this.collectedAt) this.collectedAt = new Float32Array(L.length);
    this.collectedAt.set(L);
    const base = this.thickness + this.margin;
    // same-piece pairs closer than this on the flat are mesh neighbours
    const ring2 = 1.4 * this.maxEdge * (1.4 * this.maxEdge);
    const rest = this.mesh.rest2D;
    const pieceOf = this.mesh.pieceOf;
    const n = this.mesh.vertexCount;
    const stamp = this.stamp;
    stamp.fill(-1);
    const visited = this.visited;
    visited.fill(-1);
    let count = 0;
    for (let v = 0; v < n; v++) {
      const pv = 3 * v;
      const px = L[pv],
        py = L[pv + 1],
        pz = L[pv + 2];
      const cx = Math.floor(px * inv),
        cy = Math.floor(py * inv),
        cz = Math.floor(pz * inv);
      for (let ci = cx - 1; ci <= cx + 1; ci++)
        for (let cj = cy - 1; cj <= cy + 1; cj++)
          for (let ck = cz - 1; ck <= cz + 1; ck++) {
            const key = grid.key(ci, cj, ck);
            if (visited[key] === v) continue; // two cells hashed to one bucket
            visited[key] = v;
            for (let q = grid.start[key]; q < grid.start[key + 1]; q++) {
              const u = grid.items[q];
              if (u === v) continue;
              const pu = 3 * u;
              const dx = L[pu] - px,
                dy = L[pu + 1] - py,
                dz = L[pu + 2] - pz;
              const d2 = dx * dx + dy * dy + dz * dz;
              if (d2 > R2) continue;
              if (pieceOf[u] === pieceOf[v]) {
                // same piece: close in 3D only because they are close on the
                // flat, unless the cloth has folded back on itself (3D much
                // shorter than the flat distance). Tight folds are kept.
                const ex = rest[2 * u] - rest[2 * v],
                  ey = rest[2 * u + 1] - rest[2 * v + 1];
                const r2 = ex * ex + ey * ey;
                if (r2 < ring2 || d2 > 0.36 * r2) continue;
              } else if (nearInCloth(this.topo, v, u)) continue; // across a seam
              // the triangles around u are candidates for v
              for (let k = this.vtStart[u]; k < this.vtStart[u + 1]; k++) {
                const t = this.vtList[k];
                if (stamp[t] === v) continue;
                stamp[t] = v;
                const tr = this.mesh.triangles;
                const A = 3 * tr[3 * t],
                  B = 3 * tr[3 * t + 1],
                  C = 3 * tr[3 * t + 2];
                // only triangles whose box comes within reach: a vertex near one
                // corner of a triangle can still be far from the triangle itself,
                // and between layered garments those pairs are most of the candidates
                const gx = Math.max(Math.min(L[A], L[B], L[C]) - px, 0, px - Math.max(L[A], L[B], L[C]));
                const gy = Math.max(Math.min(L[A + 1], L[B + 1], L[C + 1]) - py, 0, py - Math.max(L[A + 1], L[B + 1], L[C + 1]));
                const gz = Math.max(Math.min(L[A + 2], L[B + 2], L[C + 2]) - pz, 0, pz - Math.max(L[A + 2], L[B + 2], L[C + 2]));
                const nearR = base + 2 * (mv[v] + tm[t]);
                if (gx * gx + gy * gy + gz * gz > nearR * nearR) continue;
                if (adjacent(this.topo, v, tr[3 * t], tr[3 * t + 1], tr[3 * t + 2])) continue;
                if (2 * count + 2 > this.pairs.length) {
                  const grown = new Uint32Array(this.pairs.length * 2);
                  grown.set(this.pairs);
                  this.pairs = grown;
                }
                this.pairs[2 * count] = v;
                this.pairs[2 * count + 1] = t;
                count++;
              }
            }
          }
    }
    this.pairCount = count;
  }

  /**
   * Which side of the triangle the vertex was on at the last pass, but only
   * when that is trustworthy: the vertex lay over the triangle and close to
   * it. Beside a triangle the side of its plane means nothing, and using it
   * would push vertices through the cloth instead of away. Returns 0 if unknown.
   */
  private side(P: Float32Array, pv: number, A: number, B: number, C: number) {
    const e1x = P[B] - P[A],
      e1y = P[B + 1] - P[A + 1],
      e1z = P[B + 2] - P[A + 2];
    const e2x = P[C] - P[A],
      e2y = P[C + 1] - P[A + 1],
      e2z = P[C + 2] - P[A + 2];
    let nx = e1y * e2z - e1z * e2y,
      ny = e1z * e2x - e1x * e2z,
      nz = e1x * e2y - e1y * e2x;
    const nl = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (nl < EPS) return 0;
    nx /= nl;
    ny /= nl;
    nz /= nl;
    const rx = P[pv] - P[A],
      ry = P[pv + 1] - P[A + 1],
      rz = P[pv + 2] - P[A + 2];
    const d = rx * nx + ry * ny + rz * nz;
    if (Math.abs(d) > 3 * this.thickness) return 0;
    const d11 = e1x * e1x + e1y * e1y + e1z * e1z;
    const d12 = e1x * e2x + e1y * e2y + e1z * e2z;
    const d22 = e2x * e2x + e2y * e2y + e2z * e2z;
    const r1 = rx * e1x + ry * e1y + rz * e1z;
    const r2 = rx * e2x + ry * e2y + rz * e2z;
    const den = d11 * d22 - d12 * d12;
    if (den < EPS) return 0;
    const u = (d22 * r1 - d12 * r2) / den;
    const w = (d11 * r2 - d12 * r1) / den;
    if (u < 0 || w < 0 || u + w > 1) return 0;
    return d > 0 ? 1 : d < 0 ? -1 : 0;
  }
}

/**
 * Diagnostic: how many mesh edges pass through a triangle they are not
 * attached to. A garment with no self-intersection scores 0.
 */
export function countCrossings(mesh: ClothMesh, x: Float32Array, topo = contactTopology(mesh), byPieces?: Map<string, number>, onHit?: (p: number, a: number) => void) {
  const tr = mesh.triangles;
  const grid = new TriangleGrid(tr, 30);
  grid.build(x, 1);
  const W = topo.weld;
  const e = mesh.edges;
  let crossings = 0;
  const seen = new Set<number>();
  for (let k = 0; k < e.length; k += 2) {
    const p = e[k],
      q = e[k + 1];
    const P = 3 * p,
      Q = 3 * q;
    // sample the edge through the grid
    const len = Math.hypot(x[Q] - x[P], x[Q + 1] - x[P + 1], x[Q + 2] - x[P + 2]);
    const steps = Math.max(1, Math.ceil(len / 15));
    seen.clear();
    for (let s = 0; s <= steps; s++) {
      const f = s / steps;
      const key = grid.query(x[P] + (x[Q] - x[P]) * f, x[P + 1] + (x[Q + 1] - x[P + 1]) * f, x[P + 2] + (x[Q + 2] - x[P + 2]) * f);
      for (let i = grid.start[key]; i < grid.start[key + 1]; i++) {
        const t = grid.items[i];
        if (seen.has(t)) continue;
        seen.add(t);
        const a = tr[3 * t],
          b = tr[3 * t + 1],
          c = tr[3 * t + 2];
        const wp = W[p],
          wq = W[q];
        if (wp === W[a] || wp === W[b] || wp === W[c] || wq === W[a] || wq === W[b] || wq === W[c]) continue;
        if (segmentHitsTriangle(x, P, Q, 3 * a, 3 * b, 3 * c)) {
          crossings++;
          onHit?.(p, a);
          if (byPieces) {
            const k = [mesh.pieces[mesh.pieceOf[p]].id, mesh.pieces[mesh.pieceOf[a]].id].sort().join(' / ');
            byPieces.set(k, (byPieces.get(k) ?? 0) + 1);
          }
        }
      }
    }
  }
  return crossings;
}

function segmentHitsTriangle(x: Float32Array, P: number, Q: number, A: number, B: number, C: number) {
  // Möller–Trumbore on the segment P→Q
  const dx = x[Q] - x[P],
    dy = x[Q + 1] - x[P + 1],
    dz = x[Q + 2] - x[P + 2];
  const e1x = x[B] - x[A],
    e1y = x[B + 1] - x[A + 1],
    e1z = x[B + 2] - x[A + 2];
  const e2x = x[C] - x[A],
    e2y = x[C + 1] - x[A + 1],
    e2z = x[C + 2] - x[A + 2];
  const px = dy * e2z - dz * e2y,
    py = dz * e2x - dx * e2z,
    pz = dx * e2y - dy * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (Math.abs(det) < 1e-9) return false;
  const inv = 1 / det;
  const tx = x[P] - x[A],
    ty = x[P + 1] - x[A + 1],
    tz = x[P + 2] - x[A + 2];
  const u = (tx * px + ty * py + tz * pz) * inv;
  if (u < 0 || u > 1) return false;
  const qx = ty * e1z - tz * e1y,
    qy = tz * e1x - tx * e1z,
    qz = tx * e1y - ty * e1x;
  const v = (dx * qx + dy * qy + dz * qz) * inv;
  if (v < 0 || u + v > 1) return false;
  const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
  return t > 0 && t < 1;
}
