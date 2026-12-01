import { draftKaftan, DEFAULT_KAFTAN } from '../src/core/kaftan';
import { DEFAULT_MEASUREMENTS } from '../src/core/measurements';
import { buildClothMesh } from '../src/sim/clothMesh';
import { buildBody } from '../src/sim/body';
import { ClothSolver, initialPlacement, presetById } from '../src/sim/solver';
const pat = draftKaftan(DEFAULT_MEASUREMENTS, DEFAULT_KAFTAN);
const mesh = buildClothMesh(pat, 30);
const body = buildBody(DEFAULT_MEASUREMENTS);
console.log('verts', mesh.vertexCount, 'tris', mesh.triangles.length/3, 'edges', mesh.edges.length/2, 'seams', mesh.seamPairs.length/2);
const s = new ClothSolver(mesh, initialPlacement(pat, mesh, body), body, presetById(process.argv[2] ?? 'ankara'));
const t0 = performance.now();
for (let f = 0; f < 60*5; f++) { s.step(); if (f % 30 === 29) { const st = s.stats(); console.log(st.time.toFixed(2), st.phase, 'gap', st.maxSeamGap.toFixed(1), 'pen', st.maxPenetration.toFixed(1), 'str', (st.meanStretch*100).toFixed(2)+'%', 'v', st.kineticPerVertex.toFixed(1)); } }
console.log('ms/frame', ((performance.now()-t0)/300).toFixed(2));
let minY=1e9; for (let i=0;i<mesh.vertexCount;i++) minY=Math.min(minY,s.x[3*i+1]);
console.log('lowest garment point Y', minY.toFixed(0), 'hps', body.landmarks.hpsY.toFixed(0), 'expected ~', (body.landmarks.hpsY+15-pat.dimensions.length).toFixed(0));
