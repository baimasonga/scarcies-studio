import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ClothMesh } from '../sim/clothMesh';
import { BodyModel } from '../sim/body';
import { FabricPhysics, SimStats } from '../sim/solver';
import { buildAvatarObject, buildMannequinObject, disposeObject, MannequinLook } from '../render/avatarMesh';
import type { FittedMannequin, MannequinData } from '../sim/mannequin';
import { BakedPiece } from '../render/texture';
import type { FromWorker, ToWorker } from '../sim/worker';
import { AppliedPiece, HeadwearShape, appliedPositions } from '../render/applied';
import type { PosedBody } from '../sim/posing';
import { poseAvatar } from '../render/avatarMesh';
import { FitMapKind, MAP_LEGEND, mapColor } from '../sim/fitMap';
import { checkerCanvas, CHECK_TILE_MM } from '../render/checker';

/** how the cloth is shown: its print, a test check, or a fit reading as colours */
export type ClothView = 'print' | 'check' | FitMapKind;

export type ViewName = 'front' | 'side' | 'back';

export interface FittingRoomHandle {
  setView(v: ViewName | 'reset'): void;
  /** renders front, side, back at the given pixel size; transparent background */
  renderViews(w: number, h: number): Record<ViewName, HTMLCanvasElement>;
  /** renders one close view, looking from `from` at `at` (mm, world), on the mirror's background */
  renderAt(w: number, h: number, at: [number, number, number], from: [number, number, number]): HTMLCanvasElement;
  stats(): SimStats | null;
  /** counts the drapes so far: it goes up each time the garment is sewn again (new pattern, body or fabric) */
  generation(): number;
  /** latest simulated vertex positions (mm, world), with the mesh they belong to */
  positions(): { positions: Float32Array; mesh: ClothMesh } | null;
  pause(paused: boolean): void;
  /** ids of the sewn-on pieces and headwear shown (not simulated) */
  appliedIds(): string[];
  /** sew the garment again from flat, undoing any pulling of the cloth */
  resew(): void;
  /** pull the cloth: press at screen point (px, relative to the mirror), drag to, release (tests and tools) */
  pullCloth(from: [number, number], to: [number, number], holdMs?: number): Promise<boolean>;
}

interface Props {
  mesh: ClothMesh;
  initial: Float32Array;
  body: BodyModel;
  fabric: FabricPhysics;
  baked: Map<string, BakedPiece>;
  /** pieces sewn flat onto the cloth (pockets, yokes, placket strips): they follow it */
  applied?: AppliedPiece[];
  /** caps on the head: fixed shapes */
  headwear?: HeadwearShape[];
  onStats?: (s: SimStats, msPerStep: number) => void;
  /** start the drape paused (the mirror was moved to another place while paused) */
  paused?: boolean;
  /** a realistic figure fitted to the client, shown instead of the simple avatar */
  mannequin?: { fit: FittedMannequin; data: MannequinData; look: MannequinLook } | null;
  /** the realistic mannequin's pose (src/sim/pose.ts); the garment is sewn in the fitting pose, then the figure moves */
  pose?: string;
  /** print, test check, stretch map or ease map */
  view?: ClothView;
  /** pressing on the cloth takes hold of it (drag to refine the drape); elsewhere still turns the view */
  pull?: boolean;
  /** solver substeps per frame (fewer on phones, see src/device/quality.ts) */
  substeps?: number;
  /** a click (not a drag) on the garment: the baked key of the piece under the pointer */
  onPickPiece?: (key: string) => void;
}

const TARGET = new THREE.Vector3(0, 1050, 0);
/** how strongly the relief channel bends the light (three.js bump scale) */
const RELIEF_SCALE = 3;

function viewPosition(v: ViewName, d = 4300) {
  if (v === 'front') return new THREE.Vector3(0, 1100, d);
  if (v === 'back') return new THREE.Vector3(0, 1100, -d);
  return new THREE.Vector3(d, 1100, 0);
}

export const FittingRoom = forwardRef<FittingRoomHandle, Props>(function FittingRoom({ mesh, initial, body, fabric, baked, applied = [], headwear = [], onStats, paused = false, mannequin = null, pose = 'fitting', view = 'print', pull = false, substeps, onPickPiece }, ref) {
  const host = useRef<HTMLDivElement>(null);
  const three = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    garment: THREE.Group;
    avatar: THREE.Group | null;
    floor: THREE.Mesh;
    /** render on demand: only when something changed (keeps CPU free for the solver) */
    invalidate: () => void;
  } | null>(null);
  const worker = useRef<Worker | null>(null);
  const gen = useRef(0);
  const latest = useRef<SimStats | null>(null);
  const latestGen = useRef(0);
  const frameGen = useRef(-1);
  const latestPos = useRef<{ positions: Float32Array; mesh: ClothMesh } | null>(null);
  const meshRef = useRef(mesh);
  meshRef.current = mesh;
  const pieceMeshes = useRef<{ mesh: THREE.Mesh; start: number; count: number }[]>([]);
  /** sewn-on pieces and headwear: their texture comes from `key`, their UVs from `rest2D` */
  const extraMeshes = useRef<{ mesh: THREE.Mesh; key: string; rest2D: Float32Array; applied?: AppliedPiece }[]>([]);
  const lastX = useRef<Float32Array | null>(null);
  const onStatsRef = useRef(onStats);
  const pausedRef = useRef(paused);
  const poseRef = useRef(pose);
  poseRef.current = pose;
  /** the mannequin as the simulation last posed it (null: the fitting pose) */
  const bodyPose = useRef<PosedBody | null>(null);
  pausedRef.current = paused;
  onStatsRef.current = onStats;
  const viewRef = useRef(view);
  viewRef.current = view;
  const pullRef = useRef(pull);
  pullRef.current = pull;
  const pickRef = useRef(onPickPiece);
  pickRef.current = onPickPiece;
  const pressAt = useRef<{ x: number; y: number; at: number } | null>(null);
  /** the cloth held by the pointer: the drag plane goes through `point`, facing the camera */
  const held = useRef<{ pointerId: number; plane: THREE.Plane } | null>(null);
  const [holding, setHolding] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);

  // renderer setup once
  useEffect(() => {
    const el = host.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    } catch (e) {
      setWebglError('3D view needs WebGL, which is not available on this computer.');
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xefe9df);
    const camera = new THREE.PerspectiveCamera(30, 1, 50, 30000);
    camera.position.copy(viewPosition('front'));
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(TARGET);
    controls.enableDamping = true;
    controls.minDistance = 800;
    controls.maxDistance = 9000;
    controls.update();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8d7b68, 1.4));
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(1500, 3000, 2500);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xffffff, 0.7);
    rim.position.set(-2000, 1500, -2500);
    scene.add(rim);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(900, 64), new THREE.MeshStandardMaterial({ color: 0xd8cfc2, roughness: 1 }));
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);
    const garment = new THREE.Group();
    scene.add(garment);
    let dirty = true;
    const invalidate = () => {
      dirty = true;
    };
    controls.addEventListener('change', invalidate);
    three.current = { renderer, scene, camera, controls, garment, avatar: null, floor, invalidate };

    const resize = () => {
      const w = el.clientWidth || 1;
      const h = el.clientHeight || 1;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      invalidate();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();
    let raf = 0;
    const tick = () => {
      // controls.update() returns true while damping is still moving the camera
      if (controls.update() || dirty) {
        dirty = false;
        renderer.render(scene, camera);
      }
      raf = requestAnimationFrame(tick);
    };
    tick();

    let lastSimDraw = 0;
    const w = new Worker(new URL('../sim/worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (ev: MessageEvent<FromWorker>) => {
      const m = ev.data;
      if (m.type !== 'frame' || m.generation !== gen.current) return;
      // a new drape: a new garment, or the same one re-sewn in another fabric (its time starts again)
      if (m.generation !== frameGen.current || !latest.current || m.stats.time < latest.current.time) latestGen.current += 1;
      frameGen.current = m.generation;
      latest.current = m.stats;
      latestPos.current = { positions: m.positions, mesh: meshRef.current };
      lastX.current = m.positions;
      if (m.body) {
        bodyPose.current = m.body;
        if (three.current?.avatar) poseAvatar(three.current.avatar, m.body);
        for (const em of extraMeshes.current) if (!em.applied) em.mesh.position.y = m.body.lift;
        invalidate();
      }
      for (const em of extraMeshes.current) {
        if (!em.applied) continue;
        const attr = em.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
        appliedPositions(em.applied, m.positions, 2.5, attr.array as Float32Array);
        attr.needsUpdate = true;
        em.mesh.geometry.computeVertexNormals();
        em.mesh.geometry.computeBoundingSphere();
      }
      const map = m.map && m.map.kind === viewRef.current ? m.map : null;
      for (const pm of pieceMeshes.current) {
        if (map) {
          const col = pm.mesh.geometry.getAttribute('color') as THREE.BufferAttribute;
          const arr = col.array as Float32Array;
          for (let i = 0; i < pm.count; i++) mapColor(map.kind, map.values[pm.start + i], arr, 3 * i);
          col.needsUpdate = true;
        }
        const attr = pm.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
        (attr.array as Float32Array).set(m.positions.subarray(pm.start * 3, (pm.start + pm.count) * 3));
        attr.needsUpdate = true;
        pm.mesh.geometry.computeVertexNormals();
        pm.mesh.geometry.computeBoundingSphere();
      }
      // cap simulation-driven redraws at ~20 per second; slow (software) GPUs otherwise starve the solver
      const now = performance.now();
      if (now - lastSimDraw > 50 || m.stats.phase === 'settled') {
        lastSimDraw = now;
        invalidate();
      }
      onStatsRef.current?.(m.stats, m.msPerStep);
    };
    worker.current = w;
    if (pausedRef.current) w.postMessage({ type: 'pause', paused: true } satisfies ToWorker);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      w.terminate();
      controls.dispose();
      renderer.dispose();
      el.removeChild(renderer.domElement);
    };
  }, []);

  // avatar
  useEffect(() => {
    const t = three.current;
    if (!t) return;
    if (t.avatar) {
      t.scene.remove(t.avatar);
      disposeObject(t.avatar);
    }
    t.avatar = mannequin ? buildMannequinObject(mannequin.fit, mannequin.data, mannequin.look, { hideHair: headwear.length > 0 }) : buildAvatarObject(body);
    if (mannequin && bodyPose.current && bodyPose.current.positions.length === mannequin.fit.positions.length) poseAvatar(t.avatar, bodyPose.current);
    t.scene.add(t.avatar);
    t.invalidate();
  }, [body, mannequin, headwear.length > 0]);

  // garment meshes + (re)start the simulation whenever pattern or body changes
  useEffect(() => {
    const t = three.current;
    if (!t || !worker.current) return;
    for (const pm of pieceMeshes.current) {
      t.garment.remove(pm.mesh);
      pm.mesh.geometry.dispose();
      (pm.mesh.material as THREE.Material).dispose();
    }
    pieceMeshes.current = [];
    for (const pr of mesh.pieces) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(initial.slice(pr.start * 3, (pr.start + pr.count) * 3), 3));
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pr.count * 2), 2));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pr.count * 3).fill(0.8), 3));
      const idx: number[] = [];
      for (let k = pr.triStart * 3; k < (pr.triStart + pr.triCount) * 3; k++) idx.push(mesh.triangles[k] - pr.start);
      g.setIndex(idx);
      g.computeVertexNormals();
      const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, side: THREE.DoubleSide });
      const m = new THREE.Mesh(g, mat);
      m.name = pr.id;
      t.garment.add(m);
      pieceMeshes.current.push({ mesh: m, start: pr.start, count: pr.count });
    }
    gen.current += 1;
    // a new drape is sewn in the fitting pose
    bodyPose.current = null;
    if (t.avatar && mannequin) poseAvatar(t.avatar, { positions: mannequin.fit.positions, lift: 0 });
    const msg: ToWorker = { type: 'init', generation: gen.current, mesh, positions: initial, body, fabric, pose: poseRef.current, substeps };
    worker.current.postMessage(msg);
    t.invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mesh, initial]);

  useEffect(() => {
    worker.current?.postMessage({ type: 'fabric', fabric } satisfies ToWorker);
  }, [fabric]);

  useEffect(() => {
    worker.current?.postMessage({ type: 'pose', pose } satisfies ToWorker);
  }, [pose]);

  useEffect(() => {
    worker.current?.postMessage({ type: 'map', kind: view === 'stretch' || view === 'ease' ? view : null } satisfies ToWorker);
  }, [view]);

  // sewn-on pieces and headwear: rebuilt with the garment
  useEffect(() => {
    const t = three.current;
    if (!t) return;
    for (const em of extraMeshes.current) {
      t.garment.remove(em.mesh);
      em.mesh.geometry.dispose();
      (em.mesh.material as THREE.Material).dispose();
    }
    extraMeshes.current = [];
    const add = (name: string, key: string, positions: Float32Array, rest2D: Float32Array, tris: Uint32Array, a?: AppliedPiece) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((rest2D.length / 2) * 2), 2));
      g.setIndex(Array.from(tris));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      m.name = name;
      t.garment.add(m);
      extraMeshes.current.push({ mesh: m, key, rest2D, applied: a });
    };
    for (const a of applied) add(a.id, a.id.split('@')[0], appliedPositions(a, lastX.current && lastX.current.length === mesh.vertexCount * 3 ? lastX.current : initial), a.rest2D, a.triangles, a);
    for (const h of headwear) add(h.id, h.id, new Float32Array(h.positions), h.rest2D, h.triangles);
    // caps ride on the head as the figure drops into a stance
    for (const em of extraMeshes.current) if (!em.applied) em.mesh.position.y = bodyPose.current?.lift ?? 0;
    t.invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applied, headwear]);

  // textures and UVs: the baked print, the test check, or plain colours for a map
  useEffect(() => {
    const mapView = view === 'stretch' || view === 'ease';
    const check = view === 'check' ? checkerCanvas() : null;
    const texture = (c: HTMLCanvasElement, repeat: boolean) => {
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      return tex;
    };
    // the texture layers' relief (raised embroidery, braid, topstitching) and shine (satin thread)
    const channels = (mat: THREE.MeshStandardMaterial, b: BakedPiece | null) => {
      mat.bumpMap?.dispose();
      mat.roughnessMap?.dispose();
      mat.bumpMap = b?.relief ? texture(b.relief, false) : null;
      if (mat.bumpMap) mat.bumpMap.colorSpace = THREE.NoColorSpace;
      mat.bumpScale = RELIEF_SCALE;
      mat.roughnessMap = b?.rough ? texture(b.rough, false) : null;
      if (mat.roughnessMap) mat.roughnessMap.colorSpace = THREE.NoColorSpace;
      // the map holds the roughness itself; without one the cloth is plain matt
      mat.roughness = mat.roughnessMap ? 1 : 0.85;
    };
    for (const pm of pieceMeshes.current) {
      const b = baked.get(pm.mesh.name);
      const mat = pm.mesh.material as THREE.MeshStandardMaterial;
      const uv = pm.mesh.geometry.getAttribute('uv') as THREE.BufferAttribute;
      mat.map?.dispose();
      mat.map = null;
      channels(mat, null);
      mat.vertexColors = mapView;
      if (check) {
        // the check is laid on the cut piece at its real size, along the grain
        for (let i = 0; i < pm.count; i++) uv.setXY(i, mesh.rest2D[2 * (pm.start + i)] / CHECK_TILE_MM, -mesh.rest2D[2 * (pm.start + i) + 1] / CHECK_TILE_MM);
        mat.map = texture(check, true);
      } else if (b && !mapView) {
        for (let i = 0; i < pm.count; i++) {
          const x = mesh.rest2D[2 * (pm.start + i)];
          const y = mesh.rest2D[2 * (pm.start + i) + 1];
          uv.setXY(i, (x - b.minX) / b.widthMm, 1 - (y - b.minY) / b.heightMm);
        }
        mat.map = texture(b.canvas, false);
        channels(mat, b);
      }
      uv.needsUpdate = true;
      mat.needsUpdate = true;
    }
    for (const em of extraMeshes.current) {
      // pockets and caps would hide the reading under them
      em.mesh.visible = !mapView;
      const b = baked.get(em.key);
      if (!b) continue;
      const mat = em.mesh.material as THREE.MeshStandardMaterial;
      const uv = em.mesh.geometry.getAttribute('uv') as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (em.rest2D[2 * i] - b.minX) / b.widthMm, 1 - (em.rest2D[2 * i + 1] - b.minY) / b.heightMm);
      uv.needsUpdate = true;
      mat.map?.dispose();
      mat.map = texture(b.canvas, false);
      channels(mat, mapView ? null : b);
      mat.needsUpdate = true;
    }
    three.current?.invalidate();
  }, [baked, mesh, applied, headwear, view]);

  // pulling the cloth: press on the fabric, drag, let go
  useEffect(() => {
    const t = three.current;
    const el = host.current;
    if (!t || !el) return;
    const ray = new THREE.Raycaster();
    const ndc = (ev: { clientX: number; clientY: number }) => {
      const r = t.renderer.domElement.getBoundingClientRect();
      return new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    };
    const onPoint = (ev: { clientX: number; clientY: number }) => {
      ray.setFromCamera(ndc(ev), t.camera);
      return ray.ray;
    };
    // a click on the garment picks its piece (for its texture layers); a drag still turns the view
    const pick = (ev: PointerEvent) => {
      const at = pressAt.current;
      pressAt.current = null;
      if (!at || !pickRef.current || Math.hypot(ev.clientX - at.x, ev.clientY - at.y) > 5 || performance.now() - at.at > 600) return;
      ray.setFromCamera(ndc(ev), t.camera);
      const shown = [...pieceMeshes.current.map((pm) => pm.mesh), ...extraMeshes.current.filter((em) => em.mesh.visible).map((em) => em.mesh)];
      const hit = ray.intersectObjects(shown, false)[0];
      if (!hit) return;
      const em = extraMeshes.current.find((x) => x.mesh === hit.object);
      pickRef.current(em ? em.key : hit.object.name);
    };
    const down = (ev: PointerEvent) => {
      if (ev.button === 0 && !pullRef.current) pressAt.current = { x: ev.clientX, y: ev.clientY, at: performance.now() };
      if (!pullRef.current || ev.button !== 0 || held.current) return;
      const st = latest.current;
      if (!st || st.phase === 'sewing' || pausedRef.current) return;
      ray.setFromCamera(ndc(ev), t.camera);
      const hit = ray.intersectObjects(pieceMeshes.current.map((pm) => pm.mesh), false)[0];
      if (!hit || !hit.face) return;
      const pm = pieceMeshes.current.find((p) => p.mesh === hit.object)!;
      const pos = pm.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      // the corner of the hit triangle nearest the hand
      let best = hit.face.a, bd = Infinity;
      for (const k of [hit.face.a, hit.face.b, hit.face.c]) {
        const d = hit.point.distanceToSquared(new THREE.Vector3().fromBufferAttribute(pos, k));
        if (d < bd) (bd = d), (best = k);
      }
      // the cloth is held at the hit point, so it does not jump to the hand
      ev.stopPropagation();
      ev.preventDefault();
      const normal = t.camera.getWorldDirection(new THREE.Vector3()).negate();
      held.current = { pointerId: ev.pointerId, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(normal, hit.point) };
      setHolding(true);
      t.controls.enabled = false;
      worker.current?.postMessage({ type: 'grab', vertex: pm.start + best, target: [hit.point.x, hit.point.y, hit.point.z] } satisfies ToWorker);
    };
    const move = (ev: PointerEvent) => {
      const h = held.current;
      if (!h || ev.pointerId !== h.pointerId) return;
      const p = onPoint(ev).intersectPlane(h.plane, new THREE.Vector3());
      if (p) worker.current?.postMessage({ type: 'drag', target: [p.x, p.y, p.z] } satisfies ToWorker);
    };
    const up = (ev: PointerEvent) => {
      if (pressAt.current) pick(ev);
      const h = held.current;
      if (!h || ev.pointerId !== h.pointerId) return;
      held.current = null;
      setHolding(false);
      t.controls.enabled = true;
      worker.current?.postMessage({ type: 'release' } satisfies ToWorker);
    };
    // capture: seen before the orbit controls on the canvas, so a press on cloth does not turn the view
    el.addEventListener('pointerdown', down, { capture: true });
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      el.removeEventListener('pointerdown', down, { capture: true });
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, []);

  useImperativeHandle(ref, () => ({
    setView(v) {
      const t = three.current;
      if (!t) return;
      t.camera.position.copy(viewPosition(v === 'reset' ? 'front' : v));
      t.controls.target.copy(TARGET);
      t.controls.update();
      t.invalidate();
    },
    stats: () => latest.current,
    generation: () => latestGen.current,
    positions: () => latestPos.current,
    pause: (paused) => worker.current?.postMessage({ type: 'pause', paused } satisfies ToWorker),
    appliedIds: () => extraMeshes.current.map((em) => em.mesh.name),
    resew: () => worker.current?.postMessage({ type: 'resew' } satisfies ToWorker),
    async pullCloth(from, to, holdMs = 600) {
      const el = host.current?.querySelector('canvas');
      if (!el) return false;
      const r = el.getBoundingClientRect();
      const ev = (type: string, [x, y]: [number, number]) => new PointerEvent(type, { clientX: r.left + x, clientY: r.top + y, pointerId: 7, button: 0, bubbles: true });
      const wait = (ms: number) => new Promise((res) => setTimeout(res, ms));
      el.dispatchEvent(ev('pointerdown', from));
      if (!held.current) return false;
      for (let k = 1; k <= 10; k++) {
        window.dispatchEvent(ev('pointermove', [from[0] + ((to[0] - from[0]) * k) / 10, from[1] + ((to[1] - from[1]) * k) / 10]));
        await wait(60);
      }
      await wait(holdMs);
      window.dispatchEvent(ev('pointerup', to));
      return true;
    },
    renderViews(w, h) {
      const t = three.current!;
      const { renderer, scene, camera, floor } = t;
      const prevSize = renderer.getSize(new THREE.Vector2());
      const prevRatio = renderer.getPixelRatio();
      const prevPos = camera.position.clone();
      const prevBg = scene.background;
      const prevAspect = camera.aspect;
      scene.background = null;
      floor.visible = false;
      renderer.setPixelRatio(1);
      renderer.setSize(w, h, false);
      renderer.setClearColor(0x000000, 0);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      const out = {} as Record<ViewName, HTMLCanvasElement>;
      // pull back far enough that the outstretched sleeves fit the frame
      const tanHalf = Math.tan((camera.fov * Math.PI) / 360);
      const dist = Math.max(1100 / tanHalf, 1050 / (tanHalf * (w / h)));
      for (const v of ['front', 'side', 'back'] as ViewName[]) {
        camera.position.copy(viewPosition(v, dist));
        camera.lookAt(TARGET);
        renderer.render(scene, camera);
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        c.getContext('2d')!.drawImage(renderer.domElement, 0, 0, w, h);
        out[v] = c;
      }
      scene.background = prevBg;
      floor.visible = true;
      renderer.setPixelRatio(prevRatio);
      renderer.setSize(prevSize.x, prevSize.y);
      camera.aspect = prevAspect;
      camera.updateProjectionMatrix();
      camera.position.copy(prevPos);
      t.controls.update();
      t.invalidate();
      return out;
    },
    renderAt(w, h, at, from) {
      const t = three.current!;
      const { renderer, scene, camera } = t;
      const prevSize = renderer.getSize(new THREE.Vector2());
      const prevRatio = renderer.getPixelRatio();
      const prevPos = camera.position.clone();
      const prevAspect = camera.aspect;
      renderer.setPixelRatio(1);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      camera.position.set(...from);
      camera.lookAt(new THREE.Vector3(...at));
      renderer.render(scene, camera);
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      c.getContext('2d')!.drawImage(renderer.domElement, 0, 0, w, h);
      renderer.setPixelRatio(prevRatio);
      renderer.setSize(prevSize.x, prevSize.y);
      camera.aspect = prevAspect;
      camera.updateProjectionMatrix();
      camera.position.copy(prevPos);
      t.controls.update();
      t.invalidate();
      return c;
    },
  }));

  return (
    <div className={`fitting-host${pull ? ' pulling' : ''}${holding ? ' holding' : ''}`} ref={host}>
      {webglError && <div className="webgl-error">{webglError}</div>}
      {(view === 'stretch' || view === 'ease') && <MapLegend kind={view} />}
      {view === 'check' && <div className="map-legend check-note">Test check: squares are 2.5 cm, bold lines every 10 cm. Stretched cloth shows longer squares, sheared cloth leaning ones.</div>}
    </div>
  );
});

function MapLegend({ kind }: { kind: FitMapKind }) {
  const L = MAP_LEGEND[kind];
  const max = L.stops[L.stops.length - 1].at;
  const rgb = (v: number) => {
    const c = [0, 0, 0];
    mapColor(kind, v, c);
    return `rgb(${c.map((x) => Math.round(x * 255)).join(',')})`;
  };
  const grad = L.stops.map((s) => `${rgb(s.at)} ${(s.at / max) * 100}%`).join(', ');
  return (
    <div className="map-legend" data-testid="map-legend">
      <b>{L.title}</b>
      <div className="map-bar" style={{ background: `linear-gradient(to right, ${grad})` }} />
      <div className="map-ticks">
        {L.stops.map((s) => (
          <span key={s.at} style={{ left: `${(s.at / max) * 100}%` }}>
            {s.label}
          </span>
        ))}
      </div>
      <div className="map-ends">
        <span>{L.low}</span>
        <span>{L.high}</span>
      </div>
    </div>
  );
}
