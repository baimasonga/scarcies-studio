import { describe, expect, it } from 'vitest';
import { draftKaftan, DEFAULT_KAFTAN } from '../src/core/kaftan';
import { DEFAULT_MEASUREMENTS } from '../src/core/measurements';
import { buildClothMesh } from '../src/sim/clothMesh';
import { buildBody } from '../src/sim/body';
import { ClothSolver, initialPlacement, presetById } from '../src/sim/solver';
import { DRAPE_SETTINGS, DrapeQuality } from '../src/device/quality';

function drape(q: DrapeQuality) {
  const { spacing, substeps } = DRAPE_SETTINGS[q];
  const pat = draftKaftan(DEFAULT_MEASUREMENTS, DEFAULT_KAFTAN);
  const mesh = buildClothMesh(pat, spacing);
  const body = buildBody(DEFAULT_MEASUREMENTS);
  const s = new ClothSolver(mesh, initialPlacement(pat, mesh, body), body, presetById('ankara'));
  s.substeps = substeps;
  const t = performance.now();
  for (let f = 0; f < 5.5 * 60; f++) s.step();
  return { stats: s.stats(), verts: mesh.vertexCount, ms: performance.now() - t };
}

describe('phone drape quality', () => {
  it('a kaftan still sews closed and rests on the body, with far fewer cloth points', () => {
    const phone = drape('phone');
    const full = drape('full');
    expect(phone.stats.phase).toBe('settled');
    expect(phone.stats.maxSeamGap).toBeLessThan(3);
    expect(phone.stats.maxPenetration).toBeLessThan(2);
    expect(phone.stats.meanStretch).toBeLessThan(0.02);
    expect(phone.verts).toBeLessThan(full.verts * 0.6);
    console.log('phone', phone.verts, 'points', phone.ms.toFixed(0), 'ms; full', full.verts, 'points', full.ms.toFixed(0), 'ms');
  });
}, 120000);
