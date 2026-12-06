// Records the drape replays the online tutorials play back (src/tutorial/data/*.json).
//   npx tsx scripts/record-replay.ts
// Runs the real cloth solver once, at phone detail, and keeps frames: often while the
// seams are sewn and the cloth drops, less often while it settles.
import { writeFileSync } from 'node:fs';
import { draftKaftan, DEFAULT_KAFTAN } from '../src/core/kaftan';
import { DEFAULT_MEASUREMENTS } from '../src/core/measurements';
import { buildClothMesh, ClothMesh } from '../src/sim/clothMesh';
import { buildBody } from '../src/sim/body';
import { ClothSolver, initialPlacement, presetById } from '../src/sim/solver';
import { DRAPE_SETTINGS } from '../src/device/quality';
import { encodeFrames, Replay, ReplayFrame } from '../src/tutorial/replay';

/** The pieces laid flat side by side in front of the figure, as on a cutting table stood upright. */
function flatLayout(mesh: ClothMesh, gap = 120, z = 700): Float32Array {
  const out = new Float32Array(mesh.vertexCount * 3);
  const boxes = mesh.pieces.map((p) => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = p.start; i < p.start + p.count; i++) {
      x0 = Math.min(x0, mesh.rest2D[2 * i]); x1 = Math.max(x1, mesh.rest2D[2 * i]);
      y0 = Math.min(y0, mesh.rest2D[2 * i + 1]); y1 = Math.max(y1, mesh.rest2D[2 * i + 1]);
    }
    return { x0, x1, y0, y1 };
  });
  const total = boxes.reduce((s, b) => s + (b.x1 - b.x0), 0) + gap * (boxes.length - 1);
  const scale = Math.min(1, 2200 / total);
  let x = -(total * scale) / 2;
  mesh.pieces.forEach((p, k) => {
    const b = boxes[k];
    for (let i = p.start; i < p.start + p.count; i++) {
      out[3 * i] = x + (mesh.rest2D[2 * i] - b.x0) * scale;
      out[3 * i + 1] = 1750 - (mesh.rest2D[2 * i + 1] - b.y0) * scale;
      out[3 * i + 2] = z;
    }
    x += ((b.x1 - b.x0) + gap) * scale;
  });
  return out;
}

function recordKaftan(): Replay {
  const pat = draftKaftan(DEFAULT_MEASUREMENTS, DEFAULT_KAFTAN);
  const mesh = buildClothMesh(pat, DRAPE_SETTINGS.phone.spacing);
  const body = buildBody(DEFAULT_MEASUREMENTS);
  const placed = initialPlacement(pat, mesh, body);
  const s = new ClothSolver(mesh, placed, body, presetById('ankara'));
  s.substeps = DRAPE_SETTINGS.phone.substeps;
  const frames: ReplayFrame[] = [
    { t: -2, phase: 'flat' },
    { t: -0.6, phase: 'placed' },
    { t: 0, phase: 'placed' },
  ];
  const data: Float32Array[] = [flatLayout(mesh), new Float32Array(placed), new Float32Array(placed)];
  let next = 1 / 15;
  while (s.time < 6) {
    s.step();
    if (s.time + 1e-9 >= next) {
      frames.push({ t: Math.round(s.time * 1000) / 1000, phase: s.phase });
      data.push(new Float32Array(s.x.subarray(0, mesh.vertexCount * 3)));
      next += s.time < 2.4 ? 1 / 15 : 0.25;
    }
  }
  const st = s.stats();
  return {
    format: 'scarcies-replay',
    version: 1,
    garment: 'kaftan',
    title: 'Classic kaftan',
    vertexCount: mesh.vertexCount,
    triangles: Array.from(mesh.triangles),
    uv: Array.from(mesh.rest2D, (v) => Math.round(v)),
    pieces: mesh.pieces.map((p) => ({ id: p.id, start: p.start, count: p.count })),
    body,
    frames,
    data: encodeFrames(data),
    result: { maxSeamGap: +st.maxSeamGap.toFixed(2), maxPenetration: +st.maxPenetration.toFixed(2), meanStretch: +st.meanStretch.toFixed(4) },
  };
}

const r = recordKaftan();
const text = JSON.stringify(r);
writeFileSync(new URL('../src/tutorial/data/kaftan.replay.json', import.meta.url), text);
console.log(`kaftan: ${r.frames.length} frames, ${r.vertexCount} points, ${(text.length / 1024).toFixed(0)} KB, seam gap ${r.result.maxSeamGap} mm`);
