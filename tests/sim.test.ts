import { describe, it, expect } from 'vitest';
import { draftKaftan, DEFAULT_KAFTAN, KaftanParams } from '../src/core/kaftan';
import { DEFAULT_MEASUREMENTS, Measurements } from '../src/core/measurements';
import { buildClothMesh } from '../src/sim/clothMesh';
import { buildBody, collide } from '../src/sim/body';
import { ClothSolver, initialPlacement, presetById } from '../src/sim/solver';

function drape(m: Measurements, g: KaftanParams, fabric = 'ankara', seconds = 5.5) {
  const pat = draftKaftan(m, g);
  const mesh = buildClothMesh(pat, 30);
  const body = buildBody(m);
  const s = new ClothSolver(mesh, initialPlacement(pat, mesh, body), body, presetById(fabric));
  for (let f = 0; f < seconds * 60; f++) s.step();
  let minY = Infinity;
  for (let i = 0; i < mesh.vertexCount; i++) minY = Math.min(minY, s.x[3 * i + 1]);
  const front = mesh.pieces.find((p) => p.id === 'front')!;
  const back = mesh.pieces.find((p) => p.id === 'back')!;
  let hemMin = Infinity, hemMax = -Infinity;
  for (const pc of [front, back])
    for (let i = pc.start; i < pc.start + pc.count; i++)
      if (s.x[3 * i + 1] < minY + 40) {
        hemMin = Math.min(hemMin, s.x[3 * i]);
        hemMax = Math.max(hemMax, s.x[3 * i]);
      }
  return { s, mesh, body, minY, hemWidth: hemMax - hemMin, stats: s.stats() };
}

describe('cloth simulation (headless)', () => {
  const base = drape(DEFAULT_MEASUREMENTS, DEFAULT_KAFTAN);

  it('sews all seams closed and rests on the body without penetrating', () => {
    expect(base.stats.phase).toBe('settled');
    expect(base.stats.maxSeamGap).toBeLessThan(3);
    expect(base.stats.maxPenetration).toBeLessThan(2);
    expect(base.stats.meanStretch).toBeLessThan(0.02);
    // the garment hangs from the shoulders: the neckline stays near the neck base
    const tmp = new Float32Array(3);
    let inside = 0;
    for (let i = 0; i < base.mesh.vertexCount; i++) {
      tmp.set(base.s.x.subarray(3 * i, 3 * i + 3));
      if (collide(base.body, tmp, 0, 0) > 2) inside++;
    }
    expect(inside).toBe(0);
  });

  it('hem drops about 50 mm when the garment is drafted 50 mm longer', () => {
    const longer = drape(DEFAULT_MEASUREMENTS, { ...DEFAULT_KAFTAN, length: DEFAULT_KAFTAN.length + 50 });
    expect(base.minY - longer.minY).toBeGreaterThan(35);
    expect(base.minY - longer.minY).toBeLessThan(65);
  });

  it('stiff and drapey fabric presets settle differently', () => {
    const bazin = drape(DEFAULT_MEASUREMENTS, DEFAULT_KAFTAN, 'bazin');
    const chiffon = drape(DEFAULT_MEASUREMENTS, DEFAULT_KAFTAN, 'chiffon');
    console.log('hem width bazin', bazin.hemWidth.toFixed(0), 'chiffon', chiffon.hemWidth.toFixed(0));
    expect(Math.abs(bazin.hemWidth - chiffon.hemWidth)).toBeGreaterThan(10);
  });
}, 120000);
