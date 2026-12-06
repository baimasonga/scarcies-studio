/// <reference lib="webworker" />
// Runs the cloth solver off the UI thread so pattern editing stays responsive.

import { ClothSolver, FabricPhysics, SimStats } from './solver';
import { ClothMesh } from './clothMesh';
import { BodyModel } from './body';
import { PoseDriver, PosedBody } from './posing';
import { FitMapKind, vertexEase, vertexStretch } from './fitMap';

export type ToWorker =
  | { type: 'init'; generation: number; mesh: ClothMesh; positions: Float32Array; body: BodyModel; fabric: FabricPhysics; pose: string; substeps?: number }
  | { type: 'fabric'; fabric: FabricPhysics }
  | { type: 'pose'; pose: string }
  | { type: 'pause'; paused: boolean }
  /** the user pressed on the cloth (vertex) and is pulling it towards target (mm, world) */
  | { type: 'grab'; vertex: number; target: [number, number, number] }
  | { type: 'drag'; target: [number, number, number] }
  | { type: 'release' }
  /** sew the garment again from flat (undoes any pulling) */
  | { type: 'resew' }
  /** which per-vertex fit reading to send with each frame (null: none) */
  | { type: 'map'; kind: FitMapKind | null };

export type FromWorker = {
  type: 'frame';
  generation: number;
  positions: Float32Array;
  stats: SimStats;
  msPerStep: number;
  /** the mannequin moved (a pose): its surface now, and how far it dropped */
  body?: PosedBody;
  /** per-vertex fit reading (see fitMap.ts), when a map view is on */
  map?: { kind: FitMapKind; values: Float32Array };
};

let solver: ClothSolver | null = null;
let driver: PoseDriver | null = null;
/** flat starting positions of the current garment, for re-sewing */
let start: Float32Array | null = null;
let generation = 0;
/** solver substeps per frame: 16 at full quality, fewer on phones */
let substeps = 16;
let paused = false;
let pose = 'fitting';
let timer: ReturnType<typeof setTimeout> | null = null;
let bodyOut: PosedBody | undefined;
let mapKind: FitMapKind | null = null;

function loop() {
  timer = null;
  if (!solver || paused) return;
  const t0 = performance.now();
  const moved = driver?.beforeStep(solver);
  if (moved) bodyOut = moved;
  solver.step(1 / 60);
  const ms = performance.now() - t0;
  const stats = solver.stats();
  if (driver?.busy) stats.posing = true;
  const positions = new Float32Array(solver.x);
  const transfer: Transferable[] = [positions.buffer];
  const body = bodyOut;
  if (body) transfer.push(body.positions.buffer);
  bodyOut = undefined;
  let map: FromWorker['map'];
  if (mapKind) {
    const values = mapKind === 'stretch' ? vertexStretch(solver.mesh, solver.x) : vertexEase(solver.body, solver.x, solver.n);
    map = { kind: mapKind, values };
    transfer.push(values.buffer);
  }
  (self as unknown as Worker).postMessage({ type: 'frame', generation, positions, stats, msPerStep: ms, body, map } satisfies FromWorker, transfer);
  // once settled, keep simulating slowly (garment still reacts to fabric changes)
  const delay = stats.phase === 'settled' && !driver?.busy ? 120 : Math.max(0, 16 - ms);
  timer = setTimeout(loop, delay);
}

self.onmessage = (ev: MessageEvent<ToWorker>) => {
  const msg = ev.data;
  if (msg.type === 'init') {
    generation = msg.generation;
    start = new Float32Array(msg.positions);
    pose = msg.pose;
    solver = new ClothSolver(msg.mesh, msg.positions, msg.body, msg.fabric);
    substeps = msg.substeps ?? solver.substeps;
    solver.substeps = substeps;
    driver = new PoseDriver(msg.body);
    driver.setTarget(pose);
    bodyOut = undefined;
  } else if ((msg.type === 'fabric' || msg.type === 'resew') && solver && start && driver) {
    // Re-sew from the flat start with the new fabric. Changing the fabric on a
    // garment already at rest barely moves it (cloth resting on the body and on
    // itself stays put), which hides the real difference between fabrics.
    // Sewing happens in the fitting pose; the figure moves to the pose again after.
    solver = new ClothSolver(solver.mesh, start, driver.restBody, msg.type === 'fabric' ? msg.fabric : solver.fabric);
    solver.substeps = substeps;
    if (driver.rig) bodyOut = { positions: new Float32Array(driver.restBody.surface!.positions), lift: 0 };
    driver.reset();
    driver.setTarget(pose);
  } else if (msg.type === 'pose') {
    pose = msg.pose;
    driver?.setTarget(pose);
  } else if (msg.type === 'grab') {
    solver?.startGrab(msg.vertex, msg.target);
  } else if (msg.type === 'drag') {
    solver?.moveGrab(msg.target);
  } else if (msg.type === 'release') {
    solver?.release();
  } else if (msg.type === 'map') {
    mapKind = msg.kind;
  } else if (msg.type === 'pause') {
    paused = msg.paused;
  }
  if (!timer) timer = setTimeout(loop, 0);
};
