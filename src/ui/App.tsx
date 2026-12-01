import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BUNDLED_ASSETS } from '../assets/catalog';
import { BUNDLED_TEMPLATES, Project, newProjectFromTemplate, draftProject, serializeProject, parseProject, Asset, Motif } from '../core/project';
import { MEASUREMENT_INFO, Unit, toDisplay, fromDisplay, fmt, validateMeasurements, MeasurementKey } from '../core/measurements';
import { KAFTAN_PARAM_INFO, KaftanParams } from '../core/kaftan';
import { diagnose } from '../core/pattern';
import { buildBody } from '../sim/body';
import { buildClothMesh } from '../sim/clothMesh';
import { FABRIC_PRESETS, initialPlacement, presetById, SimStats } from '../sim/solver';
import { BakedPiece, bakePiece, loadAssetImages } from '../render/texture';
import { PatternView } from './PatternView';
import { FittingRoom, FittingRoomHandle } from './FittingRoom';
import { PrintDesk } from './PrintDesk';
import { openImageFile, openText, saveBytes, isDesktop } from '../platform';

const PROJECT_FILTER = { name: 'Scarcies Studio project', extensions: ['scarcies'] };

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function NumField({ label, mm, unit, onChange, min, max, step, help, testId, raw }: { label: string; mm: number; unit: Unit; onChange(mm: number): void; min?: number; max?: number; step?: number; help?: string; testId?: string; raw?: string }) {
  const display = raw ? mm : toDisplay(mm, unit);
  const [text, setText] = useState(display.toFixed(raw ? 0 : unit === 'cm' ? 1 : 2));
  useEffect(() => setText(display.toFixed(raw ? 0 : unit === 'cm' ? 1 : 2)), [mm, unit]);
  const commit = (s: string) => {
    const val = Number(s);
    if (!Number.isFinite(val)) return;
    let out = raw ? val : fromDisplay(val, unit);
    if (min !== undefined) out = Math.max(min, out);
    if (max !== undefined) out = Math.min(max, out);
    onChange(Math.round(out * 10) / 10);
  };
  return (
    <label className="field">
      <span className="field-label">
        {label}
        {help && (
          <span className="help" title={help} aria-label={help}>
            ?
          </span>
        )}
      </span>
      <span className="field-input">
        <input
          type="number"
          value={text}
          step={raw ? step ?? 1 : unit === 'cm' ? 0.5 : 0.25}
          data-testid={testId}
          onChange={(e) => setText(e.target.value)}
          onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && commit((e.target as HTMLInputElement).value)}
        />
        <em>{raw ?? unit}</em>
      </span>
    </label>
  );
}

export function App() {
  const [project, setProject] = useState<Project>(() => newProjectFromTemplate(BUNDLED_TEMPLATES[0], BUNDLED_ASSETS, 'Sample client'));
  const [path, setPath] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [tab, setTab] = useState<'studio' | 'print'>('studio');
  const [notice, setNotice] = useState<{ kind: 'info' | 'warn' | 'error'; text: string; action?: { label: string; run(): void } } | null>(null);
  const [images, setImages] = useState<Map<string, HTMLImageElement>>(new Map());
  const [baked, setBaked] = useState<Map<string, BakedPiece>>(new Map());
  const [bakedUrls, setBakedUrls] = useState<Map<string, string>>(new Map());
  const [selectedMotif, setSelectedMotif] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [simInfo, setSimInfo] = useState<{ s: SimStats; ms: number } | null>(null);
  const fitting = useRef<FittingRoomHandle>(null);
  const unit = project.client.unit;

  const update = useCallback((fn: (p: Project) => Project) => {
    setProject((p) => fn(structuredClone(p)));
    setDirty(true);
  }, []);

  // drafting is instant; the 3D re-drape waits for typing to pause
  const pattern = useMemo(() => draftProject(project), [project.client.measurements, project.garment]);
  const diagnostics = useMemo(() => diagnose(pattern), [pattern]);
  // debounce on a value key: objects are recreated every render
  const simKey = useDebounced(JSON.stringify({ m: project.client.measurements, g: project.garment, a: project.avatar.armAngleDeg }), 350);
  const simInputs = useMemo(() => JSON.parse(simKey) as { m: Project['client']['measurements']; g: Project['garment']; a: number }, [simKey]);
  const simPattern = useMemo(() => draftProject({ ...project, client: { ...project.client, measurements: simInputs.m }, garment: simInputs.g }), [simInputs]);
  const body = useMemo(() => buildBody(simInputs.m, simInputs.a), [simInputs]);
  const mesh = useMemo(() => buildClothMesh(simPattern, 30), [simPattern]);
  const initial = useMemo(() => initialPlacement(simPattern, mesh, body), [mesh, body]);
  const fabricPhysics = useMemo(() => presetById(project.fabric.presetId), [project.fabric.presetId]);

  useEffect(() => {
    let live = true;
    loadAssetImages(project.assets).then((m) => live && setImages(m));
    return () => {
      live = false;
    };
  }, [project.assets]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const b = new Map<string, BakedPiece>();
      const urls = new Map<string, string>();
      for (const piece of pattern.pieces) {
        const bp = bakePiece(piece, project, images, 1);
        b.set(piece.id, bp);
        urls.set(piece.id, bp.canvas.toDataURL('image/jpeg', 0.85));
      }
      setBaked(b);
      setBakedUrls(urls);
    }, 120);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pattern, project.fabric, project.motifs, project.trims, images]);

  const projectRef = useRef(project);
  projectRef.current = project;
  const patternRef = useRef(pattern);
  patternRef.current = pattern;

  // ---------- file actions ----------
  const saveProject = async (as: boolean) => {
    try {
      const text = serializeProject(project, BUNDLED_ASSETS);
      const safeName = project.name.replace(/[^\w\- ,]+/g, '').trim() || 'kaftan';
      const written = await saveBytes(`${safeName}.scarcies`, text, PROJECT_FILTER, 'application/json', as ? null : path);
      if (written) {
        if (isDesktop()) setPath(written);
        setDirty(false);
        setNotice({ kind: 'info', text: `Saved ${written}` });
      }
    } catch (e) {
      setNotice({ kind: 'error', text: `Save failed: ${(e as Error).message}. The previous saved version on disk is unchanged.` });
    }
  };

  const loadText = (text: string, name: string, p: string | null) => {
    const { project: loaded, warnings } = parseProject(text);
    setProject(loaded);
    setPath(p);
    setDirty(false);
    setNotice(warnings.length ? { kind: 'warn', text: `Opened ${name} with warnings: ${warnings.join(' ')}` } : { kind: 'info', text: `Opened ${name}` });
  };

  const openProject = async () => {
    const f = await openText(PROJECT_FILTER);
    if (!f) return;
    try {
      loadText(f.text, f.name, f.path);
    } catch (e) {
      const readBackup = f.readBackup;
      setNotice({
        kind: 'error',
        text: `${(e as Error).message}`,
        action: readBackup
          ? {
              label: 'Open last good save (.bak)',
              run: async () => {
                try {
                  loadText(await readBackup(), `${f.name}.bak`, null);
                } catch (err) {
                  setNotice({ kind: 'error', text: `Backup could not be opened: ${(err as Error).message}` });
                }
              },
            }
          : undefined,
      });
    }
  };

  const newProject = (templateId: string) => {
    const t = BUNDLED_TEMPLATES.find((x) => x.id === templateId)!;
    setProject(newProjectFromTemplate(t, BUNDLED_ASSETS, 'New client'));
    setPath(null);
    setDirty(false);
    setNotice({ kind: 'info', text: `New project from "${t.name}". The template itself is never changed.` });
  };

  const importFabric = async () => {
    const f = await openImageFile();
    if (!f) return;
    const img = new Image();
    img.src = f.dataUrl;
    await img.decode();
    const asset: Asset = {
      id: `fabric:import-${Date.now()}`,
      name: f.name,
      kind: 'fabric',
      mime: f.dataUrl.slice(5, f.dataUrl.indexOf(';')),
      dataUrl: f.dataUrl,
      widthPx: img.naturalWidth,
      heightPx: img.naturalHeight,
      origin: `Imported by user from ${f.name}`,
      license: 'Provided by the user',
    };
    update((p) => {
      p.assets[asset.id] = asset;
      p.fabric.assetId = asset.id;
      return p;
    });
    setNotice({ kind: 'info', text: 'Fabric imported. Set "Repeat width" to the real width of one repeat of the photo, measured on the fabric.' });
  };

  // test and automation hook (used by the end-to-end checks)
  useEffect(() => {
    (window as any).__scarcies = {
      getProject: () => projectRef.current,
      getPattern: () => patternRef.current,
      setProject: (fn: (p: Project) => Project) => update(fn),
      loadProjectText: (text: string) => loadText(text, 'test', null),
      serialize: () => serializeProject(projectRef.current, BUNDLED_ASSETS),
      simStats: () => fitting.current?.stats() ?? null,
      garment: () => {
        const r = fitting.current?.positions();
        if (!r) return null;
        const pieces = r.mesh.pieces.map((p) => ({ id: p.id, start: p.start, count: p.count }));
        return { positions: Array.from(r.positions), pieces, rest2D: Array.from(r.mesh.rest2D) };
      },
      body: () => body,
      pauseSim: (paused: boolean) => fitting.current?.pause(paused),
      renderViews: (w: number, h: number) => {
        const v = fitting.current!.renderViews(w, h);
        return { front: v.front.toDataURL('image/png'), side: v.side.toDataURL('image/png'), back: v.back.toDataURL('image/png') };
      },
    };
  });

  useEffect(() => {
    document.title = `${dirty ? '* ' : ''}${project.name} - Scarcies Studio`;
  }, [project.name, dirty]);

  const motifAssets = BUNDLED_ASSETS.filter((a) => a.kind === 'motif');
  const fabricAssets = [...BUNDLED_ASSETS.filter((a) => a.kind === 'fabric'), ...Object.values(project.assets).filter((a) => a.kind === 'fabric' && !BUNDLED_ASSETS.some((b) => b.id === a.id))];
  const mProblems = validateMeasurements(project.client.measurements);
  const setMotif = (id: string, fn: (m: Motif) => void) =>
    update((p) => {
      const m = p.motifs.find((x) => x.id === id);
      if (m) fn(m);
      return p;
    });

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo" aria-hidden>
            ◆
          </span>
          Scarcies Studio
        </div>
        <input className="project-name" value={project.name} onChange={(e) => update((p) => ({ ...p, name: e.target.value }))} aria-label="Project name" />
        {dirty && <span className="dirty">unsaved</span>}
        <div className="spacer" />
        <select aria-label="New from template" value="" onChange={(e) => e.target.value && newProject(e.target.value)}>
          <option value="">New from template…</option>
          {BUNDLED_TEMPLATES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <button onClick={openProject}>Open…</button>
        <button onClick={() => saveProject(false)} data-testid="save">
          Save
        </button>
        <button onClick={() => saveProject(true)}>Save as…</button>
        <nav className="tabs">
          <button className={tab === 'studio' ? 'on' : ''} onClick={() => setTab('studio')}>
            Design &amp; fitting
          </button>
          <button className={tab === 'print' ? 'on' : ''} onClick={() => setTab('print')} data-testid="tab-print">
            Print desk
          </button>
        </nav>
      </header>
      {notice && (
        <div className={`notice ${notice.kind}`} role="status">
          <span>{notice.text}</span>
          {notice.action && <button onClick={notice.action.run}>{notice.action.label}</button>}
          <button className="x" onClick={() => setNotice(null)} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}
      <main className={`workspace ${tab === 'print' ? 'hidden' : ''}`}>
        <aside className="panel">
          <section>
            <h2>Client</h2>
            <label className="field">
              <span className="field-label">Name</span>
              <input value={project.client.name} onChange={(e) => update((p) => ((p.client.name = e.target.value), p))} />
            </label>
            <div className="seg" role="group" aria-label="Units">
              {(['cm', 'in'] as Unit[]).map((u) => (
                <button key={u} className={unit === u ? 'on' : ''} onClick={() => update((p) => ((p.client.unit = u), p))}>
                  {u === 'cm' ? 'Centimetres' : 'Inches'}
                </button>
              ))}
            </div>
            <h3>Body measurements</h3>
            {MEASUREMENT_INFO.map((info) => (
              <NumField
                key={info.key}
                label={info.label}
                mm={project.client.measurements[info.key]}
                unit={unit}
                min={info.min}
                max={info.max}
                help={`${info.how}\n\nAvatar: ${info.avatarUse}`}
                testId={`m-${info.key}`}
                onChange={(mm) => update((p) => ((p.client.measurements[info.key as MeasurementKey] = mm), p))}
              />
            ))}
            {mProblems.map((x) => (
              <p className="warn" key={x}>
                {x}
              </p>
            ))}
            <details>
              <summary>How to measure</summary>
              <ul className="howto">
                {MEASUREMENT_INFO.map((i) => (
                  <li key={i.key}>
                    <b>{i.label}.</b> {i.how}
                  </li>
                ))}
              </ul>
            </details>
          </section>
          <section>
            <h2>Kaftan</h2>
            <p className="sub">
              Template: {project.template.name}. Body measurements, ease and allowances are kept separate.
            </p>
            {(['design', 'ease', 'allowance'] as const).map((group) => (
              <div key={group}>
                <h3>{group === 'design' ? 'Design' : group === 'ease' ? 'Ease (added to the body)' : 'Seam allowances (outside sewing line)'}</h3>
                {KAFTAN_PARAM_INFO.filter((i) => i.group === group).map((info) => (
                  <NumField
                    key={info.key}
                    label={info.label}
                    mm={project.garment[info.key]}
                    unit={unit}
                    min={info.min}
                    max={info.max}
                    help={info.note}
                    testId={`g-${info.key}`}
                    onChange={(mm) => update((p) => ((p.garment[info.key as keyof KaftanParams] = mm), p))}
                  />
                ))}
              </div>
            ))}
            <div className="dims">
              <div>
                Finished length <b data-testid="dim-length">{fmt(pattern.dimensions.length, unit)}</b>
              </div>
              <div>
                Finished chest <b data-testid="dim-chest">{fmt(pattern.dimensions.finishedChest, unit)}</b>
              </div>
              <div>
                Neck opening <b>{fmt(pattern.dimensions.neckOpeningPerimeter, unit)}</b>
              </div>
              <div>
                Armhole depth <b>{fmt(pattern.dimensions.armholeDepth, unit)}</b>
              </div>
            </div>
          </section>
          <section>
            <h2>Fabric</h2>
            <label className="field">
              <span className="field-label">Print</span>
              <select value={project.fabric.assetId} onChange={(e) => update((p) => {
                const a = fabricAssets.find((x) => x.id === e.target.value)!;
                p.assets[a.id] = a;
                p.fabric.assetId = a.id;
                return p;
              })}>
                {fabricAssets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            <button className="wide" onClick={importFabric}>
              Import fabric photo…
            </button>
            <NumField label="Repeat width (real)" mm={project.fabric.repeatWidthMm} unit={unit} min={10} max={2000} help="Measure one full repeat of the print across the fabric. The photo is scaled so one image width equals this." testId="f-repeat" onChange={(mm) => update((p) => ((p.fabric.repeatWidthMm = mm), p))} />
            <p className="sub">
              Repeat height {fmt((project.fabric.repeatWidthMm * (project.assets[project.fabric.assetId]?.heightPx ?? 1)) / (project.assets[project.fabric.assetId]?.widthPx ?? 1), unit)} (from photo proportions)
            </p>
            <div className="seg" role="group" aria-label="Print direction">
              {(['warp', 'weft'] as const).map((d) => (
                <button key={d} className={project.fabric.direction === d ? 'on' : ''} onClick={() => update((p) => ((p.fabric.direction = d), p))}>
                  {d === 'warp' ? 'Along grain' : 'Across grain'}
                </button>
              ))}
            </div>
            <NumField label="Rotation" mm={project.fabric.rotationDeg} unit={unit} raw="deg" min={-180} max={180} onChange={(n) => update((p) => ((p.fabric.rotationDeg = n), p))} />
            <NumField label="Offset across" mm={project.fabric.offsetXMm} unit={unit} min={-2000} max={2000} onChange={(n) => update((p) => ((p.fabric.offsetXMm = n), p))} />
            <NumField label="Offset down" mm={project.fabric.offsetYMm} unit={unit} min={-2000} max={2000} onChange={(n) => update((p) => ((p.fabric.offsetYMm = n), p))} />
            <label className="field">
              <span className="field-label">Drape (fabric type)</span>
              <select value={project.fabric.presetId} data-testid="f-preset" onChange={(e) => update((p) => ((p.fabric.presetId = e.target.value), p))}>
                {FABRIC_PRESETS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </label>
            <p className="sub">{fabricPhysics.note} Approximated: weight, bending stiffness, stretch resistance, friction. Not modelled: warp/weft differences, shear, fabric thickness.</p>
          </section>
          <section>
            <h2>Motifs &amp; trims</h2>
            {project.motifs.map((m) => (
              <div key={m.id} className={`motif ${selectedMotif === m.id ? 'sel' : ''}`} onClick={() => setSelectedMotif(m.id)}>
                <div className="motif-head">
                  <b>{project.assets[m.assetId]?.name ?? m.assetId}</b> on {m.pieceId}
                  <button className="x" onClick={() => update((p) => ((p.motifs = p.motifs.filter((x) => x.id !== m.id)), p))} aria-label="Remove motif">
                    ×
                  </button>
                </div>
                <NumField label="Across from centre" mm={m.x} unit={unit} min={-600} max={600} testId={`motif-x-${m.id}`} onChange={(n) => setMotif(m.id, (x) => (x.x = n))} />
                <NumField label="Down from shoulder" mm={m.y} unit={unit} min={-100} max={1800} testId={`motif-y-${m.id}`} onChange={(n) => setMotif(m.id, (x) => (x.y = n))} />
                <NumField label="Width" mm={m.widthMm} unit={unit} min={10} max={800} onChange={(n) => setMotif(m.id, (x) => (x.widthMm = n))} />
                <NumField label="Rotation" mm={m.rotationDeg} unit={unit} raw="deg" min={-180} max={180} onChange={(n) => setMotif(m.id, (x) => (x.rotationDeg = n))} />
              </div>
            ))}
            <div className="row">
              {motifAssets.map((a) => (
                <button
                  key={a.id}
                  onClick={() =>
                    update((p) => {
                      p.assets[a.id] = a;
                      p.motifs.push({ id: `m${Date.now()}`, assetId: a.id, pieceId: 'front', x: 0, y: 450, widthMm: 140, rotationDeg: 0 });
                      return p;
                    })
                  }
                >
                  + {a.name}
                </button>
              ))}
            </div>
            <p className="sub">Drag a motif's dashed circle on the flat pattern to move it.</p>
            {['front', 'back'].map((pid) => {
              const on = project.trims.some((t) => t.pieceId === pid && t.edgeId === 'neckline');
              return (
                <label key={pid} className="check">
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() =>
                      update((p) => {
                        const braid = BUNDLED_ASSETS.find((a) => a.id === 'trim:gold-braid')!;
                        if (on) p.trims = p.trims.filter((t) => !(t.pieceId === pid && t.edgeId === 'neckline'));
                        else {
                          p.assets[braid.id] = braid;
                          p.trims.push({ id: `t${Date.now()}`, assetId: braid.id, pieceId: pid, edgeId: 'neckline', widthMm: 25 });
                        }
                        return p;
                      })
                    }
                  />
                  Gold braid on {pid} neckline
                </label>
              );
            })}
          </section>
          <section>
            <h2>Seam check</h2>
            {diagnostics.problems.length === 0 ? <p className="ok">All {diagnostics.seams.length} seams are paired and lengths agree.</p> : diagnostics.problems.map((x) => <p className="warn" key={x}>{x}</p>)}
            <details>
              <summary>Seam lengths</summary>
              <ul className="seams">
                {diagnostics.seams.map((s) => (
                  <li key={s.seamId} className={s.ok ? '' : 'bad'}>
                    {s.name}: {fmt(s.lengthA, unit)} / {fmt(s.lengthB, unit)}
                  </li>
                ))}
              </ul>
            </details>
          </section>
        </aside>
        <section className="pattern-pane">
          <div className="pane-title">
            Design table <span className="sub">flat pattern; solid = cutting line, dashed = sewing line, red = notches</span>
          </div>
          <PatternView
            pattern={pattern}
            baked={baked}
            bakedUrls={bakedUrls}
            motifs={project.motifs}
            selectedMotif={selectedMotif}
            onSelectMotif={setSelectedMotif}
            onMoveMotif={(id, x, y) => setMotif(id, (m) => ((m.x = x), (m.y = y)))}
            unitLabel={(mm) => fmt(mm, unit)}
          />
        </section>
        <section className="fitting-pane">
          <div className="pane-title">
            Fitting room
            <span className="views">
              <button onClick={() => { const next = !paused; setPaused(next); fitting.current?.pause(next); }}>{paused ? 'Resume cloth' : 'Pause cloth'}</button>
              {(['front', 'side', 'back', 'reset'] as const).map((v) => (
                <button key={v} onClick={() => fitting.current?.setView(v)}>
                  {v[0].toUpperCase() + v.slice(1)}
                </button>
              ))}
            </span>
          </div>
          <FittingRoom ref={fitting} mesh={mesh} initial={initial} body={body} fabric={fabricPhysics} baked={baked} onStats={(s, ms) => setSimInfo({ s, ms })} />
          <div className="sim-status" data-testid="sim-status">
            {simInfo ? (
              <>
                <b>{simInfo.s.phase === 'sewing' ? 'Sewing panels…' : simInfo.s.phase === 'settling' ? 'Cloth settling…' : 'Settled'}</b> · seam gap {simInfo.s.maxSeamGap.toFixed(1)} mm · body contact {simInfo.s.maxPenetration < 1 ? 'clear' : `${simInfo.s.maxPenetration.toFixed(1)} mm inside`} · stretch {(simInfo.s.meanStretch * 100).toFixed(1)}% · {simInfo.ms.toFixed(0)} ms/step
              </>
            ) : (
              'Starting simulation…'
            )}
          </div>
          <details className="approx">
            <summary>What the avatar and cloth approximate</summary>
            <p>
              Avatar is generated from height, chest, waist, hip, neck, shoulder width and arm length. Torso sections are rounded rectangles with the entered girths; depth is estimated. Body heights are fixed proportions of height.
              Not modelled: bust shape, posture, belly, seat, asymmetry. Arms are held out at {project.avatar.armAngleDeg}° so sleeves can settle.
            </p>
            <p>Cloth: position-based solver with stretch, bending, sewing, gravity, body collisions and friction. Cloth self-collision is not modelled yet, so folds can pass through each other.</p>
          </details>
        </section>
      </main>
      {tab === 'print' && <PrintDesk project={project} pattern={pattern} fitting={fitting} baked={baked} onNotice={(t, k) => setNotice({ kind: k ?? 'info', text: t })} />}
    </div>
  );
}
