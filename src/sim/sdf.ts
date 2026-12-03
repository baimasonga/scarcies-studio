// Signed distance field of a triangle mesh on a regular grid, for cloth to
// collide with a realistic mannequin's actual surface.
//
// Near the surface (within 1.5 cells) distances are exact (point to triangle);
// further out they are spread with a chamfer transform, so a point deep inside
// the body still knows which way is out. Inside or outside comes from a
// winding number along rays through the grid.
// Queries interpolate the 8 surrounding grid values (trilinear).

export interface Sdf {
  origin: [number, number, number];
  /** cell size (mm) */
  h: number;
  nx: number;
  ny: number;
  nz: number;
  /** signed distance (mm) at grid nodes, x fastest; negative inside */
  data: Float32Array;
}

function closestOnTriangle(px: number, py: number, pz: number, a: number[], b: number[], c: number[], out: number[]) {
  // Ericson, Real-Time Collision Detection 5.1.5; out = closest point, out[3..5] = barycentric weights
  const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
  const acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2];
  const apx = px - a[0], apy = py - a[1], apz = pz - a[2];
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  let u = 1, v = 0, w = 0;
  if (d1 <= 0 && d2 <= 0) { u = 1; v = 0; w = 0; } else {
    const bpx = px - b[0], bpy = py - b[1], bpz = pz - b[2];
    const d3 = abx * bpx + aby * bpy + abz * bpz;
    const d4 = acx * bpx + acy * bpy + acz * bpz;
    if (d3 >= 0 && d4 <= d3) { u = 0; v = 1; w = 0; } else {
      const vc = d1 * d4 - d3 * d2;
      if (vc <= 0 && d1 >= 0 && d3 <= 0) { const t = d1 / (d1 - d3); u = 1 - t; v = t; w = 0; } else {
        const cpx = px - c[0], cpy = py - c[1], cpz = pz - c[2];
        const d5 = abx * cpx + aby * cpy + abz * cpz;
        const d6 = acx * cpx + acy * cpy + acz * cpz;
        if (d6 >= 0 && d5 <= d6) { u = 0; v = 0; w = 1; } else {
          const vb = d5 * d2 - d1 * d6;
          if (vb <= 0 && d2 >= 0 && d6 <= 0) { const t = d2 / (d2 - d6); u = 1 - t; v = 0; w = t; } else {
            const va = d3 * d6 - d5 * d4;
            if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const t = (d4 - d3) / (d4 - d3 + (d5 - d6)); u = 0; v = 1 - t; w = t; } else {
              const den = 1 / (va + vb + vc);
              v = vb * den; w = vc * den; u = 1 - v - w;
            }
          }
        }
      }
    }
  }
  out[0] = u * a[0] + v * b[0] + w * c[0];
  out[1] = u * a[1] + v * b[1] + w * c[1];
  out[2] = u * a[2] + v * b[2] + w * c[2];
  out[3] = u; out[4] = v; out[5] = w;
}

export function buildSdf(pos: Float32Array, tris: ArrayLike<number>, h = 10): Sdf {
  const nv = pos.length / 3;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < nv; i++) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], pos[3 * i + k]); hi[k] = Math.max(hi[k], pos[3 * i + k]); }
  const pad = 3 * h;
  const origin: [number, number, number] = [lo[0] - pad, lo[1] - pad, lo[2] - pad];
  const nx = Math.ceil((hi[0] - lo[0] + 2 * pad) / h) + 1;
  const ny = Math.ceil((hi[1] - lo[1] + 2 * pad) / h) + 1;
  const nz = Math.ceil((hi[2] - lo[2] + 2 * pad) / h) + 1;
  const N = nx * ny * nz;
  const nxy = nx * ny;
  const dist = new Float32Array(N).fill(Infinity);

  const band = 1.5 * h;
  const A = [0, 0, 0], Bv = [0, 0, 0], C = [0, 0, 0], q = [0, 0, 0, 0, 0, 0];
  for (let t = 0; t < tris.length; t += 3) {
    const ia = tris[t], ib = tris[t + 1], ic = tris[t + 2];
    for (let k = 0; k < 3; k++) { A[k] = pos[3 * ia + k]; Bv[k] = pos[3 * ib + k]; C[k] = pos[3 * ic + k]; }
    const i0 = Math.max(0, Math.floor((Math.min(A[0], Bv[0], C[0]) - band - origin[0]) / h));
    const i1 = Math.min(nx - 1, Math.ceil((Math.max(A[0], Bv[0], C[0]) + band - origin[0]) / h));
    const j0 = Math.max(0, Math.floor((Math.min(A[1], Bv[1], C[1]) - band - origin[1]) / h));
    const j1 = Math.min(ny - 1, Math.ceil((Math.max(A[1], Bv[1], C[1]) + band - origin[1]) / h));
    const k0 = Math.max(0, Math.floor((Math.min(A[2], Bv[2], C[2]) - band - origin[2]) / h));
    const k1 = Math.min(nz - 1, Math.ceil((Math.max(A[2], Bv[2], C[2]) + band - origin[2]) / h));
    for (let k = k0; k <= k1; k++)
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const px = origin[0] + i * h, py = origin[1] + j * h, pz = origin[2] + k * h;
          closestOnTriangle(px, py, pz, A, Bv, C, q);
          const dx = px - q[0], dy = py - q[1], dz = pz - q[2];
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
          const id = i + nx * (j + ny * k);
          if (d < dist[id]) dist[id] = d;
        }
  }

  // Inside or outside: cast a ray along X through each row of grid nodes and
  // add up the surface crossings by direction (a winding number); non-zero is
  // inside. This stays right where the fitted surface folds into itself (an
  // armpit, between the thighs), where nearest normals or a flood fill go wrong.
  const rows: number[][] = new Array(ny * nz);
  const e1 = 0.0137 * h, e2 = 0.0291 * h; // nudge the rays off vertices and edges
  for (let t = 0; t < tris.length; t += 3) {
    const ia = tris[t], ib = tris[t + 1], ic = tris[t + 2];
    const ay = pos[3 * ia + 1], az = pos[3 * ia + 2], by = pos[3 * ib + 1], bz = pos[3 * ib + 2], cy = pos[3 * ic + 1], cz = pos[3 * ic + 2];
    const det = (by - ay) * (cz - az) - (cy - ay) * (bz - az); // X of the triangle's normal
    if (det === 0) continue;
    const dir = det > 0 ? 1 : -1;
    const j0 = Math.max(0, Math.ceil((Math.min(ay, by, cy) - e1 - origin[1]) / h));
    const j1 = Math.min(ny - 1, Math.floor((Math.max(ay, by, cy) - e1 - origin[1]) / h));
    const k0 = Math.max(0, Math.ceil((Math.min(az, bz, cz) - e2 - origin[2]) / h));
    const k1 = Math.min(nz - 1, Math.floor((Math.max(az, bz, cz) - e2 - origin[2]) / h));
    for (let k = k0; k <= k1; k++)
      for (let j = j0; j <= j1; j++) {
        const py = origin[1] + j * h + e1, pz = origin[2] + k * h + e2;
        const u = ((py - ay) * (cz - az) - (cy - ay) * (pz - az)) / det;
        const v = ((by - ay) * (pz - az) - (py - ay) * (bz - az)) / det;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const x = pos[3 * ia] + u * (pos[3 * ib] - pos[3 * ia]) + v * (pos[3 * ic] - pos[3 * ia]);
        (rows[j + ny * k] ??= []).push(x, dir);
      }
  }
  const sign = new Int8Array(N).fill(1);
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++) {
      const list = rows[j + ny * k];
      if (!list) continue;
      const order = Array.from({ length: list.length / 2 }, (_, n) => n).sort((a, b) => list[2 * a] - list[2 * b]);
      let w = 0, n = 0;
      for (let i = 0; i < nx; i++) {
        const x = origin[0] + i * h;
        while (n < order.length && list[2 * order[n]] < x) w += list[2 * order[n++] + 1];
        if (w !== 0) sign[i + nx * (j + ny * k)] = -1;
      }
    }

  // spread distances beyond the band (two-pass chamfer over the 13 earlier / 13 later neighbours).
  // The grid's outer layer is padding, far from the body: it is left out.
  const s2 = Math.SQRT2 * h, s3 = Math.sqrt(3) * h;
  const fo: number[] = [], fw: number[] = [];
  for (let dk = -1; dk <= 1; dk++)
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        const c = Math.abs(di) + Math.abs(dj) + Math.abs(dk);
        if (c === 0) continue;
        if (dk < 0 || (dk === 0 && (dj < 0 || (dj === 0 && di < 0)))) {
          fo.push(di + nx * dj + nxy * dk);
          fw.push(c === 1 ? h : c === 2 ? s2 : s3);
        }
      }
  const F = Int32Array.from(fo), FW = Float32Array.from(fw);
  const nb = F.length;
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++) {
      let id = 1 + nx * j + nxy * k;
      for (let i = 1; i < nx - 1; i++, id++) {
        let d = dist[id];
        for (let q = 0; q < nb; q++) {
          const v = dist[id + F[q]] + FW[q];
          if (v < d) d = v;
        }
        dist[id] = d;
      }
    }
  for (let k = nz - 2; k >= 1; k--)
    for (let j = ny - 2; j >= 1; j--) {
      let id = nx - 2 + nx * j + nxy * k;
      for (let i = nx - 2; i >= 1; i--, id--) {
        let d = dist[id];
        for (let q = 0; q < nb; q++) {
          const v = dist[id - F[q]] + FW[q];
          if (v < d) d = v;
        }
        dist[id] = d;
      }
    }
  for (let id = 0; id < N; id++) dist[id] = Number.isFinite(dist[id]) ? dist[id] * sign[id] : 1000;
  return { origin, h, nx, ny, nz, data: dist };
}

/**
 * Signed distance at (x, y, z) and its gradient (written to g). Points
 * outside the grid are reported far away.
 */
export function sampleSdf(s: Sdf, x: number, y: number, z: number, g?: number[]): number {
  const fx = (x - s.origin[0]) / s.h, fy = (y - s.origin[1]) / s.h, fz = (z - s.origin[2]) / s.h;
  if (fx < 0 || fy < 0 || fz < 0 || fx >= s.nx - 1 || fy >= s.ny - 1 || fz >= s.nz - 1) return 1000;
  const i = fx | 0, j = fy | 0, k = fz | 0;
  const tx = fx - i, ty = fy - j, tz = fz - k;
  const d = s.data;
  const sx = 1, sy = s.nx, sz = s.nx * s.ny;
  const o = i + sy * j + sz * k;
  const c000 = d[o], c100 = d[o + sx], c010 = d[o + sy], c110 = d[o + sx + sy];
  const c001 = d[o + sz], c101 = d[o + sx + sz], c011 = d[o + sy + sz], c111 = d[o + sx + sy + sz];
  const c00 = c000 + (c100 - c000) * tx, c10 = c010 + (c110 - c010) * tx;
  const c01 = c001 + (c101 - c001) * tx, c11 = c011 + (c111 - c011) * tx;
  const c0 = c00 + (c10 - c00) * ty, c1 = c01 + (c11 - c01) * ty;
  const v = c0 + (c1 - c0) * tz;
  if (g) {
    const gx = ((c100 - c000) * (1 - ty) + (c110 - c010) * ty) * (1 - tz) + ((c101 - c001) * (1 - ty) + (c111 - c011) * ty) * tz;
    const gy = (c10 - c00) * (1 - tz) + (c11 - c01) * tz;
    const gz = c1 - c0;
    g[0] = gx; g[1] = gy; g[2] = gz;
  }
  return v;
}
