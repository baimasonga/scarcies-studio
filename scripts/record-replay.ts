// Records the drape replays the online tutorials play back (src/tutorial/data/*.json).
//   npx tsx scripts/record-replay.ts            (all of them)
//   npx tsx scripts/record-replay.ts iro-buba   (one)
// Runs the real cloth solver once, at phone detail, and keeps frames: often while the
// seams are sewn and the cloth drops, less often while it settles.
import { writeFileSync } from 'node:fs';
import { draftKaftan, DEFAULT_KAFTAN } from '../src/core/kaftan';
import { draftIroBuba, DEFAULT_IRO_BUBA } from '../src/core/iroBuba';
import { draftAgbada, DEFAULT_AGBADA } from '../src/core/agbada';
import { Pattern, sewingLoop } from '../src/core/pattern';
import { draftParts, DEFAULT_PARTS } from '../src/core/parts';
import { OUTFITS, outfitDesign } from '../src/core/partsLibrary';
import { applyShapes } from '../src/core/shape';
import { addFishEye } from '../src/core/darts';
import { bounds } from '../src/core/geometry';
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

type Recording = { id: string; title: string; fabric: string; draft: () => Pattern };

/**
 * A knee-length princess-line kaba dress (sweetheart neck, short sleeves, no waist
 * seam), with a fish-eye dart each side of the back panel, widest at the waist.
 */
export function princessKaba(): Pattern {
  const m = DEFAULT_MEASUREMENTS;
  const design = { ...outfitDesign(DEFAULT_PARTS, OUTFITS.find((o) => o.id === 'kaba-slit')!), princess: 1, skirt: 0, length: 1050, sideSlit: 0, waistEase: 100, hipEase: 120, sleeve: 1, sleeveLength: 250, cuffWidth: 380 };
  const pat = draftParts(m, design);
  const back = pat.pieces.find((p) => p.id === 'back')!;
  const b = bounds(sewingLoop(back));
  const v = (Number(pat.dimensions.waistDepth) - b.minY) / (b.maxY - b.minY);
  const { shapes } = addFishEye({}, 'back', { u: 0.35, v }, { width: 26, length: 120, down: 120 }, true);
  return applyShapes(pat, shapes);
}

const RECORDINGS: Recording[] = [
  { id: 'kaftan', title: 'Classic kaftan', fabric: 'ankara', draft: () => draftKaftan(DEFAULT_MEASUREMENTS, DEFAULT_KAFTAN) },
  { id: 'iro-buba', title: 'Iro and buba', fabric: 'ankara', draft: () => draftIroBuba(DEFAULT_MEASUREMENTS, DEFAULT_IRO_BUBA) },
  { id: 'kaba', title: 'Princess-line kaba dress', fabric: 'ankara', draft: princessKaba },
  { id: 'agbada', title: 'Agbada', fabric: 'bazin', draft: () => draftAgbada(DEFAULT_MEASUREMENTS, DEFAULT_AGBADA) },
];

function record(rec: Recording): Replay {
  const pat = rec.draft();
  const mesh = buildClothMesh(pat, DRAPE_SETTINGS.phone.spacing);
  const body = buildBody(DEFAULT_MEASUREMENTS);
  const placed = initialPlacement(pat, mesh, body);
  const s = new ClothSolver(mesh, placed, body, presetById(rec.fabric));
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
    garment: rec.id,
    title: rec.title,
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

const wanted = process.argv.slice(2);
if (process.argv[1]?.endsWith('record-replay.ts')) for (const rec of RECORDINGS.filter((x) => !wanted.length || wanted.includes(x.id))) {
  const r = record(rec);
  const text = JSON.stringify(r);
  writeFileSync(new URL(`../src/tutorial/data/${rec.id}.replay.json`, import.meta.url), text);
  console.log(`${rec.id}: ${r.frames.length} frames, ${r.vertexCount} points, ${(text.length / 1024).toFixed(0)} KB, seam gap ${r.result.maxSeamGap} mm, penetration ${r.result.maxPenetration} mm, last phase ${r.frames[r.frames.length - 1].phase}`);
}
