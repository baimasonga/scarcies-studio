// One tutorial: a three.js view of the recorded drape, a time slider, and the steps.
// No cloth physics runs here; the replay was recorded once (scripts/record-replay.ts).
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { buildAvatarObject, disposeObject } from '../render/avatarMesh';
import { decodeFrames, positionsAt, Replay, replayEnd, replayStart } from './replay';
import type { Tutorial } from './tutorials';
import { printTexture } from './print';

const PHASE_LABEL: Record<string, string> = { flat: 'Flat pieces', placed: 'Placed around the body', sewing: 'Sewing the seams', settling: 'Cloth settling', settled: 'At rest' };
const TARGET = new THREE.Vector3(0, 1050, 0);

export function Player({ tutorial, replay }: { tutorial: Tutorial; replay: Replay }) {
  const frames = useMemo(() => decodeFrames(replay), [replay]);
  const [step, setStep] = useState(0);
  const [t, setT] = useState(tutorial.steps[0].from);
  const [playing, setPlaying] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<{ setTime(t: number): void; spin(on: boolean): void } | null>(null);
  const tRef = useRef(t);
  const stopAt = useRef(tutorial.steps[0].to);
  const [webgl, setWebgl] = useState(true);

  // the 3D scene, built once per replay
  useEffect(() => {
    const el = host.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      setWebgl(false);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xefe9df);
    const camera = new THREE.PerspectiveCamera(30, 1, 50, 40000);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(TARGET);
    controls.enableDamping = true;
    controls.enablePan = false;
    controls.minDistance = 1200;
    controls.maxDistance = 12000;
    controls.autoRotateSpeed = 1.6;
    controls.addEventListener('start', () => (controls.autoRotate = false));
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
    const avatar = buildAvatarObject(replay.body);
    scene.add(avatar);

    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(replay.vertexCount * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(replay.uv.map((v) => v / 220)), 2));
    geo.setIndex(replay.triangles);
    const tex = printTexture();
    const cloth = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, side: THREE.DoubleSide }));
    scene.add(cloth);

    // far enough back that the flat pieces (about 2.3 m across) fit a narrow phone screen
    const place = () => {
      const w = el.clientWidth || 1;
      const h = el.clientHeight || 1;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      const tan = Math.tan(THREE.MathUtils.degToRad(15));
      // the flat pieces stand 0.7 m in front of the figure, so nearer the camera
      const d = Math.max(4300, 1250 / (tan * camera.aspect) + 800);
      const dir = camera.position.clone().sub(TARGET);
      if (dir.lengthSq() < 1) dir.set(0, 120, 1);
      camera.position.copy(TARGET).add(dir.setLength(d));
      controls.update();
    };
    camera.position.set(0, 1150, 4300);
    const ro = new ResizeObserver(place);
    ro.observe(el);
    place();

    const setTime = (time: number) => {
      positionsAt(replay.frames, frames, time, pos);
      geo.attributes.position.needsUpdate = true;
      geo.computeVertexNormals();
      geo.computeBoundingSphere();
    };
    setTime(tRef.current);
    let raf = 0;
    const tick = () => {
      controls.update();
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    tick();
    view.current = { setTime, spin: (on) => (controls.autoRotate = on) };
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      disposeObject(scene);
      tex.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      view.current = null;
    };
  }, [replay, frames]);

  useEffect(() => {
    tRef.current = t;
    view.current?.setTime(t);
  }, [t]);

  // playing: time runs at real speed until the step's end
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const run = (now: number) => {
      const next = Math.min(stopAt.current, tRef.current + (now - last) / 1000);
      last = now;
      setT(next);
      if (next >= stopAt.current) setPlaying(false);
      else raf = requestAnimationFrame(run);
    };
    raf = requestAnimationFrame(run);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const go = (k: number) => {
    const s = tutorial.steps[k];
    setStep(k);
    stopAt.current = s.to;
    setT(s.from);
    setPlaying(s.to > s.from);
    view.current?.spin(!!s.spin);
  };
  useEffect(() => {
    go(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replay]);

  // test hook for the browser checks
  useEffect(() => {
    (window as unknown as { __tutorial: unknown }).__tutorial = { t, step, playing, steps: tutorial.steps.length };
  }, [t, step, playing, tutorial.steps.length]);

  const s = tutorial.steps[step];
  const start = replayStart(replay);
  const end = replayEnd(replay);
  const phase = [...replay.frames].reverse().find((f) => f.t <= t + 1e-6)?.phase ?? 'flat';
  const lastStep = step === tutorial.steps.length - 1;

  return (
    <div className="tut">
      <header className="tut-head">
        <a href="./tutorial.html" className="tut-back">All tutorials</a>
        <h1>{tutorial.title}</h1>
      </header>
      <div className="tut-stage">
        <div className="tut-view" ref={host} data-testid="tutorial-view">
          {!webgl && <p className="tut-nogl">This 3D view needs WebGL, which this browser does not offer. The steps still read on their own.</p>}
        </div>
        <div className="tut-time">
          <button
            className="tut-play"
            aria-label={playing ? 'Pause' : 'Play'}
            onClick={() => {
              if (playing) return setPlaying(false);
              if (t >= end - 1e-3) setT(start);
              stopAt.current = end;
              setPlaying(true);
            }}
          >
            {playing ? '❚❚' : '▶'}
          </button>
          <input
            type="range"
            aria-label="Time"
            data-testid="tutorial-slider"
            min={start}
            max={end}
            step={0.01}
            value={t}
            onChange={(e) => (setPlaying(false), setT(Number(e.target.value)))}
          />
          <span className="tut-phase">{PHASE_LABEL[phase]}</span>
        </div>
      </div>
      <section className="tut-steps">
        <ol className="tut-dots" aria-label="Steps">
          {tutorial.steps.map((x, k) => (
            <li key={k}>
              <button className={k === step ? 'on' : ''} onClick={() => go(k)} aria-label={`Step ${k + 1}: ${x.title}`}>
                {k + 1}
              </button>
            </li>
          ))}
        </ol>
        <h2 data-testid="tutorial-step-title">
          {step + 1}. {s.title}
        </h2>
        <p>{s.text}</p>
        {lastStep && (
          <p className="tut-result">
            In this recording the seams closed to within {replay.result.maxSeamGap < 1 ? '1' : replay.result.maxSeamGap} mm and the cloth rests on the body without passing into it.
          </p>
        )}
        <div className="tut-nav">
          <button disabled={step === 0} onClick={() => go(step - 1)}>
            Back
          </button>
          {!lastStep && (
            <button className="primary" data-testid="tutorial-next" onClick={() => go(step + 1)}>
              Next
            </button>
          )}
        </div>
        {lastStep && (
          <div className="tut-try" data-testid="tutorial-try">
            <h3>Try it yourself in the studio</h3>
            <ul>
              {tutorial.tryIt.map((x) => (
                <li key={x.lesson}>
                  <a href={`./#lesson=${x.lesson}`}>{x.label}</a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
