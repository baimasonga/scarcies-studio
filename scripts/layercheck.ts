// Headless check of two sleeved garments worn one over the other (a shirt with
// a buba) on a realistic mannequin: do the sleeves stay in their layers?
//   npx tsx scripts/layercheck.ts [order: shirt-under|shirt-over] [figure]
import { readFileSync, writeFileSync } from 'fs';
import { DEFAULT_MEASUREMENTS } from '../src/core/measurements';
import { garmentDef } from '../src/core/garments';
import { DEFAULT_KAFTAN } from '../src/core/kaftan';
import { buildBody } from '../src/sim/body';
import { decodeMannequins, fitFigure, mannequinBody } from '../src/sim/mannequin';
import { dressLayers } from '../src/sim/ensemble';
import { ClothSolver, presetById } from '../src/sim/solver';

const order = process.argv[2] ?? 'shirt-over';
const figId = process.argv[3] ?? 'm-average';
const m = DEFAULT_MEASUREMENTS;
const data = decodeMannequins(JSON.parse(readFileSync(new URL('../src/assets/mannequins/mannequins.json', import.meta.url), 'utf8')));
const b0 = buildBody(m);
const fig = data.figures.find((f) => f.id === figId)!;
const fit = fitFigure(data, fig, b0, m);
const body = mannequinBody(b0, fit, data, m);
const buba = { prefix: 'buba:', pattern: garmentDef('kaftan').draft(m, { ...DEFAULT_KAFTAN, length: 800, chestEase: 160, hemFlare: 20, sleeveLength: 560, cuffWidth: 300, sideSlit: 120, neckWidth: 190, frontNeckDepth: 90 } as any) };
const shirt = { prefix: 'shirt:', pattern: garmentDef('shirt').draft(m, garmentDef('shirt').defaults) };
const sokoto = { prefix: 'sokoto:', pattern: garmentDef('sokoto').draft(m, garmentDef('sokoto').defaults) };
const layers = order === 'shirt-under' ? [sokoto, shirt, buba] : [sokoto, buba, shirt];
const { mesh, initial } = dressLayers(layers, body);
const s = new ClothSolver(mesh, initial, body, presetById('soft-cotton'));
const garmentOf = (i: number) => mesh.pieces[mesh.pieceOf[i]].id.split(':')[0];
const isSleeve = (i: number) => /sleeve|cuff/.test(mesh.pieces[mesh.pieceOf[i]].id);
const L = body.landmarks;
/** sleeve layering: per (side, along the arm, angle round it) cell, the inner sleeve's mean radius vs the outer's */
let final = false;
const badKeys: string[] = [];
function layering() {
  const inner = layers[1].prefix.slice(0, -1), outer = layers[2].prefix.slice(0, -1);
  const cells = new Map<string, { ri: number[]; ro: number[] }>();
  for (let i = 0; i < mesh.vertexCount; i++) {
    if (!isSleeve(i)) continue;
    const g = garmentOf(i);
    const x = s.x[3 * i], y = s.x[3 * i + 1], z = s.x[3 * i + 2];
    const right = x > 0;
    const J = right ? L.armJointR : L.armJointL, d = right ? L.armDirR : L.armDirL;
    const px = x - J[0], py = y - J[1], pz = z - J[2];
    const t = px * d[0] + py * d[1] + pz * d[2];
    const qx = px - t * d[0], qy = py - t * d[1], qz = pz - t * d[2];
    const r = Math.hypot(qx, qy, qz);
    const ang = Math.atan2(qz, qx * Math.abs(d[1]) + qy * Math.abs(d[0]));
    const key = `${right}|${Math.floor(t / 40)}|${Math.floor(((ang + Math.PI) / (2 * Math.PI)) * 12)}`;
    const c = cells.get(key) ?? { ri: [], ro: [] };
    (g === inner ? c.ri : g === outer ? c.ro : []).push(r);
    cells.set(key, c);
  }
  let both = 0, bad = 0, worst = 0;
  const avg = (a: number[]) => a.reduce((p, q) => p + q, 0) / a.length;
  for (const [k, c] of cells) {
    if (!c.ri.length || !c.ro.length) continue;
    both++;
    const d = avg(c.ri) - avg(c.ro);
    if (d > 3) { bad++; if (process.env.V && final) badKeys.push(k + ' ' + d.toFixed(0)); }
    worst = Math.max(worst, d);
  }
  return { cells: both, innerOutside: bad, pct: ((100 * bad) / Math.max(1, both)).toFixed(1) + '%', worstMm: worst.toFixed(0) };
}
const t0 = performance.now();
for (let f = 0; f < 60 * 6; f++) {
  s.step();
  if (f % 60 === 59) {
    const st = s.stats();
    console.log(st.time.toFixed(1), st.phase, 'gap', st.maxSeamGap.toFixed(1), 'pen', st.maxPenetration.toFixed(1), JSON.stringify(layering()));
  }
}
final = true; layering(); if (process.env.V) console.log(badKeys.join('\n'));
{ const sp = mesh.seamPairs; let w = 0, wk = 0; for (let k = 0; k < sp.length; k += 2) { const d = Math.hypot(s.x[3*sp[k]]-s.x[3*sp[k+1]], s.x[3*sp[k]+1]-s.x[3*sp[k+1]+1], s.x[3*sp[k]+2]-s.x[3*sp[k+1]+2]); if (d > w) { w = d; wk = k; } }
  console.log('worst seam', w.toFixed(1), mesh.pieces[mesh.pieceOf[sp[wk]]].id, mesh.pieces[mesh.pieceOf[sp[wk+1]]].id, 'at y', s.x[3*sp[wk]+1].toFixed(0)); }
console.log('order', order, 'figure', figId, 'verts', mesh.vertexCount, 's/frame', ((performance.now() - t0) / 360000).toFixed(3));
if (process.env.DUMP) {
  const out = { x: Array.from(s.x), tris: Array.from(mesh.triangles), garment: Array.from({ length: mesh.vertexCount }, (_, i) => garmentOf(i)), body: { p: Array.from(fit.positions), t: Array.from(data.triangles) } };
  writeFileSync(process.env.DUMP, JSON.stringify(out));
}
