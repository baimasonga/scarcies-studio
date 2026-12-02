import { describe, it, expect } from 'vitest';
import { draftKaftan, DEFAULT_KAFTAN, KaftanParams } from '../src/core/kaftan';
import { DEFAULT_MEASUREMENTS } from '../src/core/measurements';
import { buildClothMesh, ClothMesh } from '../src/sim/clothMesh';
import { buildBody } from '../src/sim/body';
import { ClothSolver, initialPlacement, presetById } from '../src/sim/solver';
import { SelfCollider, contactTopology, countCrossings } from '../src/sim/selfCollision';

/** Two flat 2x2-quad sheets, not sewn together: one fixed, one free. */
function twoSheets(): ClothMesh {
  const rest: number[] = [];
  const pieceOf: number[] = [];
  const tris: number[] = [];
  const edges = new Set<string>();
  const sheet = (piece: number) => {
    const base = rest.length / 2;
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 3; i++) {
        rest.push(i * 30, j * 30);
        pieceOf.push(piece);
      }
    const id = (i: number, j: number) => base + j * 3 + i;
    for (let j = 0; j < 2; j++)
      for (let i = 0; i < 2; i++) {
        const a = id(i, j), b = id(i + 1, j), c = id(i, j + 1), d = id(i + 1, j + 1);
        tris.push(a, b, d, a, d, c);
        for (const [p, q] of [[a, b], [b, d], [d, a], [d, c], [c, a]]) edges.add(`${Math.min(p, q)},${Math.max(p, q)}`);
      }
  };
  sheet(0);
  sheet(1);
  const e = [...edges].flatMap((s) => s.split(',').map(Number));
  return {
    vertexCount: rest.length / 2,
    rest2D: new Float32Array(rest),
    pieceOf: new Uint16Array(pieceOf),
    pieces: [
      { id: 'a', start: 0, count: 9, triStart: 0, triCount: 8 },
      { id: 'b', start: 9, count: 9, triStart: 8, triCount: 8 },
    ],
    triangles: new Uint32Array(tris),
    edges: new Uint32Array(e),
    bends: new Uint32Array(0),
    seamPairs: new Uint32Array(0),
    seamOf: new Uint16Array(0),
    edgeVerts: {},
  };
}

describe('cloth self-collision', () => {
  it('stops a falling sheet at the cloth thickness instead of passing through', () => {
    const mesh = twoSheets();
    const x = new Float32Array(mesh.vertexCount * 3);
    // sheet a flat at z = 0 (spread wider than its rest size; it is held),
    // sheet b 12 mm above it and entirely over it
    for (let v = 0; v < mesh.vertexCount; v++) {
      const k = v >= 9 ? 1 : 1.5;
      x[3 * v] = mesh.rest2D[2 * v] * k + (v >= 9 ? 5 : -15);
      x[3 * v + 1] = mesh.rest2D[2 * v + 1] * k + (v >= 9 ? 5 : -15);
      x[3 * v + 2] = v >= 9 ? 12 : 0;
    }
    const invMass = new Float32Array(mesh.vertexCount).fill(1);
    for (let v = 0; v < 9; v++) invMass[v] = 0; // sheet a is held
    const col = new SelfCollider(mesh, x, 5);
    const prev = new Float32Array(x);
    // move sheet b down 2 mm per step, 20 steps: it would end 28 mm below
    for (let s = 0; s < 20; s++) {
      prev.set(x);
      for (let v = 9; v < 18; v++) x[3 * v + 2] -= 2;
      col.solve(x, invMass, prev);
    }
    const centre = 9 + 4;
    for (let v = 9; v < 18; v++) expect(x[3 * v + 2]).toBeGreaterThan(0);
    // it may sink into the thickness by at most one step of motion, never through
    expect(x[3 * centre + 2]).toBeGreaterThan(5 - 2 - 0.01);
    expect(countCrossings(mesh, x)).toBe(0);
    // and the contact did not bounce: velocity into the sheet was removed
    expect(x[3 * centre + 2] - prev[3 * centre + 2]).toBeGreaterThan(-0.01);
  });

  it('treats sewn vertices as one point, so a seam is not a contact', () => {
    const pat = draftKaftan(DEFAULT_MEASUREMENTS, DEFAULT_KAFTAN);
    const mesh = buildClothMesh(pat, 30);
    const topo = contactTopology(mesh);
    const sp = mesh.seamPairs;
    for (let k = 0; k < sp.length; k += 2) expect(topo.weld[sp[k]]).toBe(topo.weld[sp[k + 1]]);
  });

  it('places front and back unstretched before sewing', () => {
    const pat = draftKaftan(DEFAULT_MEASUREMENTS, { ...DEFAULT_KAFTAN, chestEase: 500, hemFlare: 250 });
    const mesh = buildClothMesh(pat, 30);
    const x = initialPlacement(pat, mesh, buildBody(DEFAULT_MEASUREMENTS));
    const e = mesh.edges;
    let worst = 0;
    for (let k = 0; k < e.length; k += 2) {
      const i = e[k], j = e[k + 1];
      const id = mesh.pieces[mesh.pieceOf[i]].id;
      if (id !== 'front' && id !== 'back') continue;
      const rest = Math.hypot(mesh.rest2D[2 * i] - mesh.rest2D[2 * j], mesh.rest2D[2 * i + 1] - mesh.rest2D[2 * j + 1]);
      const now = Math.hypot(x[3 * i] - x[3 * j], x[3 * i + 1] - x[3 * j + 1], x[3 * i + 2] - x[3 * j + 2]);
      worst = Math.max(worst, Math.abs(now / rest - 1));
    }
    expect(worst).toBeLessThan(0.01);
  });

  const drape = (g: KaftanParams, fabric: string, frames: number) => {
    const pat = draftKaftan(DEFAULT_MEASUREMENTS, g);
    const mesh = buildClothMesh(pat, 30);
    const body = buildBody(DEFAULT_MEASUREMENTS);
    const s = new ClothSolver(mesh, initialPlacement(pat, mesh, body), body, presetById(fabric));
    let peak = 0;
    for (let f = 0; f < frames; f++) {
      s.step();
      if (f % 30 === 29) peak = Math.max(peak, countCrossings(mesh, s.x, s.self!.topo));
    }
    return { s, mesh, peak, final: countCrossings(mesh, s.x, s.self!.topo) };
  };

  it('a wide, flared chiffon kaftan sews without folding through itself', () => {
    // before the fix this garment sewed into about 1,000 cloth-through-cloth
    // crossings in the first second and kept about 350 after settling
    const { peak } = drape({ ...DEFAULT_KAFTAN, chestEase: 500, hemFlare: 250, cuffWidth: 600 }, 'chiffon', 90);
    expect(peak).toBeLessThan(40);
  });

  it('the default kaftan settles with no cloth passing through cloth', () => {
    const { s, final } = drape(DEFAULT_KAFTAN, 'ankara', 330);
    expect(s.stats().phase).toBe('settled');
    expect(final).toBe(0);
  });
}, 180000);
