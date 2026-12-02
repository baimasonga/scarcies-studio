/// <reference lib="webworker" />
// Runs the cloth solver off the UI thread so pattern editing stays responsive.

import { ClothSolver, FabricPhysics, SimStats } from './solver';
import { ClothMesh } from './clothMesh';
import { BodyModel } from './body';

export type ToWorker =
  | { type: 'init'; generation: number; mesh: ClothMesh; positions: Float32Array; body: BodyModel; fabric: FabricPhysics }
  | { type: 'fabric'; fabric: FabricPhysics }
  | { type: 'pause'; paused: boolean };

export type FromWorker = { type: 'frame'; generation: number; positions: Float32Array; stats: SimStats; msPerStep: number };

let solver: ClothSolver | null = null;
/** flat starting positions of the current garment, for re-sewing */
let start: Float32Array | null = null;
let generation = 0;
let paused = false;
let timer: ReturnType<typeof setTimeout> | null = null;

function loop() {
  timer = null;
  if (!solver || paused) return;
  const t0 = performance.now();
  solver.step(1 / 60);
  const ms = performance.now() - t0;
  const stats = solver.stats();
  const positions = new Float32Array(solver.x);
  (self as unknown as Worker).postMessage({ type: 'frame', generation, positions, stats, msPerStep: ms } satisfies FromWorker, [positions.buffer]);
  // once settled, keep simulating slowly (garment still reacts to fabric changes)
  const delay = stats.phase === 'settled' ? 120 : Math.max(0, 16 - ms);
  timer = setTimeout(loop, delay);
}

self.onmessage = (ev: MessageEvent<ToWorker>) => {
  const msg = ev.data;
  if (msg.type === 'init') {
    generation = msg.generation;
    start = new Float32Array(msg.positions);
    solver = new ClothSolver(msg.mesh, msg.positions, msg.body, msg.fabric);
  } else if (msg.type === 'fabric' && solver && start) {
    // Re-sew from the flat start with the new fabric. Changing the fabric on a
    // garment already at rest barely moves it (cloth resting on the body and on
    // itself stays put), which hides the real difference between fabrics.
    solver = new ClothSolver(solver.mesh, start, solver.body, msg.fabric);
  } else if (msg.type === 'pause') {
    paused = msg.paused;
  }
  if (!timer) timer = setTimeout(loop, 0);
};
