import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BUNDLED_ASSETS } from '../assets/catalog';
import { BUNDLED_TEMPLATES, Project, newProjectFromTemplate, designParams, projectGarment, serializeProject, parseProject, Asset, Motif, partView, writePartView, wornGarments, draftProject, addPart, removePart, PART_CHOICES, convertToParts, newProjectFromOutfit, retargetTrims, projectFitChecks } from '../core/project';
import { OUTFITS, Outfit, GarmentPart, outfitDesign, withPart, partById, GARMENT_PARTS } from '../core/partsLibrary';
import { PartsPanel } from './PartsPanel';
import type { GarmentType } from '../core/garment';
import { MEASUREMENT_INFO, MEASUREMENT_GROUPS, MEASUREMENT_BY_KEY, Unit, fmt, validateMeasurements, isTaken, MeasurementGroup } from '../core/measurements';
import { GarmentParams, resolveAutoParams } from '../core/garment';
import { garmentDef } from '../core/garments';
import { printablePieces } from '../core/kaftan';
import { diagnose } from '../core/pattern';
import { Alteration, History, historyStart, historyPush, historyGo, canUndo, canRedo, newId, mergeIntoBlock, paramLabel, visibleShapes, hasShape } from '../core/layers';
import { ShapeEdits, ShapeOptions, seamPartners, mirrorEdgeId, applyShapes, resolvePiece, trueSleeveToArmholes, moveNode, deleteNode, toggleSmooth, setEdgeLength, setEdgeAngle, edgeAngle, moveEdge, nodeName, selfIntersects, ResolvedNode, shapePiece, combineShapes, shapedEdgeLength } from '../core/shape';
import { edgeLength } from '../core/pattern';
import { v, bounds, polylineLength } from '../core/geometry';
import { addDart, updateDart, removeDart, findDart, dartsOf, defaultDart, dartTowards, bustApexes, newDartId, DART_LIMITS } from '../core/darts';
import { ToolId, TOOLS, toolByKey, basePieceId, EDGE_NAMES } from '../core/tools';
import { buildBody } from '../sim/body';
import { fitFigure, loadMannequins, mannequinBody, MannequinData, resolveFigure, resolveLook } from '../sim/mannequin';
import { MannequinPanel } from './MannequinPanel';
import { POSES, poseById } from '../sim/pose';
import { dressLayers } from '../sim/ensemble';
import { appliedPieces, headwearShapes } from '../render/applied';
import { FABRIC_PRESETS, presetById, SimStats } from '../sim/solver';
import { BakedPiece, bakePiece, loadAssetImages } from '../render/texture';
import { CuttingMat, Selection, AlterDrag, ShapeFn } from './Canvas';
import { ToolRail, LayersPanel, HistoryPanel, ToolOptions, TOOL_ORDER } from './Panels';
import { MenuBar, StageBar, Stage, StageId, useHotkeys, Kbd } from './MenuBar';
import { CommandPalette, ShortcutSheet } from './CommandPalette';
import { NewDialog } from './NewDialog';
import { PopoutWindow } from './Popout';
import { Command, Menu, pushRecent } from './commands';
import { NumField, fmtSigned } from './fields';
import { FittingRoom, FittingRoomHandle } from './FittingRoom';
import { PrintDesk } from './PrintDesk';
import { LearnPanel, LearnTab, TermProvider, CAP_ICON } from './Learn';
import { LESSONS, LearnAction, LearnEvent, LearnProgress, parseProgress } from '../learn/lessons';
import { learnState } from '../learn/state';
import { termById } from '../learn/glossary';
import { Assignment, Exercise, grade as gradeAssignment } from '../learn/assignments';
import { exerciseProject } from '../learn/start';
import { worksheet } from '../export/worksheet';
import { buildPdf } from '../export/pdf';
import { openImageFile, openText, saveBytes, isDesktop } from '../platform';
import { LibraryBrowser, LibTab } from './LibraryBrowser';
import { MATERIALS, materialById, PALETTES, Palette, Material, UserLibrary, findPalette, allPalettes, libraryColourway, allPrints, allMotifs } from '../library';
import { recolourAsset, loadUserLibrary, storeUserLibrary, loadBlocks, storeBlocks } from '../library/browser';
import { BlockLibrary, blockFromProject, projectFromBlock, serializeBlocks, mergeBlocks } from '../core/blocks';

const PROJECT_FILTER = { name: 'Scarcies Studio project', extensions: ['scarcies'] };

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Copy for a history step. Assets (possibly large photos) are shared, never edited in place. */
/** a number remembered on this computer (panel sizes), or the fallback */
function storedNum(key: string, fallback: number): number {
  try {
    const v = Number(localStorage.getItem(key));
    return Number.isFinite(v) && v > 0 ? v : fallback;
  } catch {
    return fallback;
  }
}

function cloneProject(p: Project): Project {
  const { assets, ...rest } = p;
  return { ...structuredClone(rest), assets: { ...assets } } as Project;
}

/** A parameter's value as a drag on it starts: an automatic (0) value counts as what the draft uses. */
function startValue(p: Project, param: string): number {
  const d = projectGarment(p);
  return resolveAutoParams(d, p.client.measurements, designParams(p), [{ visible: true, deltas: { [param]: 1 } }])[param];
}

const PIECE_NAMES: Record<string, string> = { front: 'Front', back: 'Back', sleeve: 'Sleeve', wrapper: 'Wrapper', cuff: 'Cuff', collar: 'Collar stand', placket: 'Placket strip', pocket: 'Chest pocket', legFront: 'Trouser front', legBack: 'Trouser back', skirtFront: 'Skirt front', skirtBack: 'Skirt back', yoke: 'Applied yoke', hipPocket: 'Hip pocket', peplumFront: 'Peplum front', peplumBack: 'Peplum back', ruffleFront: 'Hem ruffle front', ruffleBack: 'Hem ruffle back', sleeveRuffle: 'Sleeve ruffle', gele: 'Gele', filaBand: 'Fila band', filaCrown: 'Fila crown', gobiFront: 'Gobi front', gobiBack: 'Gobi back' };
/** a right and left pair (sleeve#R, sleeve#L) is drawn and edited once, as its right piece */
const isLeftTwin = (id: string) => id.endsWith('#L');
/** Tools a beginner does not see until they ask for more: free point editing, the pen, warping and recolouring. */
const BEGINNER_HIDDEN: ToolId[] = ['point', 'pen', 'warp', 'colourway'];
const BLOCKS_FILTER = { name: 'Scarcies Studio workshop blocks', extensions: ['scarcies-blocks'] };

export function App() {
  const [history, setHistory] = useState<History<Project>>(() => historyStart(newProjectFromTemplate(BUNDLED_TEMPLATES[0], BUNDLED_ASSETS, 'Sample client'), 'New from Classic kaftan'));
  const fullProject = history.entries[history.index].state;
  // in an ensemble, which garment the design table is working on (0 = the main, outer one)
  const [activePart, setActivePart] = useState(0);
  const active = activePart <= (fullProject.parts?.length ?? 0) ? activePart : 0;
  const activeRef = useRef(active);
  activeRef.current = active;
  const project = useMemo(() => partView(fullProject, active), [fullProject, active]);
  const worn = useMemo(() => wornGarments(fullProject), [fullProject]);
  const [path, setPath] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [tab, setTab] = useState<'studio' | 'print'>('studio');
  const [workspace, setWorkspace] = useState<'measure' | 'design' | 'fit'>('design');
  // one panel dock on the right, like a photo editor: Properties (or the docked mirror) above, Layers | History below
  const [dockShown, setDockShown] = useState(true);
  const [mirrorHidden, setMirrorHidden] = useState(false);
  const [topTab, setTopTab] = useState<'props' | 'mirror'>('props');
  const [bottomTab, setBottomTab] = useState<'layers' | 'history'>('layers');
  const [dockW, setDockW] = useState(() => storedNum('scarcies.dockW', typeof window !== 'undefined' && window.innerWidth < 1400 ? 260 : 300));
  const [split, setSplit] = useState(() => storedNum('scarcies.dockSplit', 0.56));
  // the Fit stage keeps its own split, mirror-heavy by default
  const [fitSplit, setFitSplit] = useState(() => storedNum('scarcies.dockSplitFit', 0.72));
  const [focusMode, setFocusMode] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  // learning: the Learn panel, the student's progress (kept on this computer) and what they did this session
  const [learnOpen, setLearnOpen] = useState(false);
  const [learnTab, setLearnTab] = useState<LearnTab>('lessons');
  const [learnTerm, setLearnTerm] = useState<string | null>(null);
  const [lessonId, setLessonId] = useState<string | null>(null);
  const [progress, setProgressState] = useState<LearnProgress>(() => {
    try {
      return parseProgress(localStorage.getItem('scarcies.learn'));
    } catch {
      return parseProgress(null);
    }
  });
  const setProgress = (p: LearnProgress) => {
    setProgressState(p);
    try {
      localStorage.setItem('scarcies.learn', JSON.stringify(p));
    } catch {
      // kept for this session only
    }
  };
  const [learnEvents, setLearnEvents] = useState<Partial<Record<LearnEvent, number>>>({});
  const learned = (e: LearnEvent) => setLearnEvents((x) => ({ ...x, [e]: (x[e] ?? 0) + 1 }));
  const [moreTools, setMoreTools] = useState(false);
  // Photoshop-style panels: the fitting mirror floats, docks or pops out to its own window;
  // the side columns collapse to an icon strip and slide out on demand
  const [mirrorMode, setMirrorMode] = useState<'float' | 'dock' | 'window'>(() => {
    try {
      const m = localStorage.getItem('scarcies.mirror');
      return m === 'dock' ? 'dock' : 'float';
    } catch {
      return 'float';
    }
  });
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [flyout, setFlyout] = useState(false);
  const [mirrorPos, setMirrorPos] = useState<{ x: number; y: number } | null>(null);
  const [notice, setNotice] = useState<{ kind: 'info' | 'warn' | 'error'; text: string; action?: { label: string; run(): void } } | null>(null);
  const [images, setImages] = useState<Map<string, HTMLImageElement>>(new Map());
  const [baked, setBaked] = useState<Map<string, BakedPiece>>(new Map());
  const [bakedUrls, setBakedUrls] = useState<Map<string, string>>(new Map());
  const [bakedAll, setBakedAll] = useState<Map<string, BakedPiece>>(new Map());
  const [selection, setSelection] = useState<Selection>({ kind: 'client' });
  const [tool, setTool] = useState<ToolId>('reshape');
  const [hiddenPieces, setHiddenPieces] = useState<Set<string>>(new Set());
  const [fillAsset, setFillAsset] = useState<string>('fabric:indigo-resist');
  const [stampAsset, setStampAsset] = useState<string>('motif:medallion');
  const [stampWidth, setStampWidth] = useState(140);
  const [showGhost, setShowGhost] = useState(true);
  const [shapeOpts, setShapeOpts] = useState<ShapeOptions>({ mirror: true, link: true });
  const [edgeAnchor, setEdgeAnchor] = useState<'start' | 'end'>('start');
  const [paused, setPaused] = useState(false);
  const [simInfo, setSimInfo] = useState<{ s: SimStats; ms: number } | null>(null);
  const [seamsOpen, setSeamsOpen] = useState(false);
  // design library: the user's own additions, the open browser tab, and designs picked this session
  const [userLib, setUserLib] = useState<UserLibrary>(() => loadUserLibrary());
  const [blocks, setBlocks] = useState<BlockLibrary>(() => loadBlocks());
  const [blockForm, setBlockForm] = useState<{ name: string; note: string; keepClient: boolean } | null>(null);
  const [libTab, setLibTab] = useState<LibTab | null>(null);
  const [partsTab, setPartsTab] = useState<'build' | 'outfits' | null>(null);
  const [picks, setPicks] = useState<Record<string, Asset>>({});
  const [colourPalette, setColourPalette] = useState<string>('kente-gold');
  const fitting = useRef<FittingRoomHandle>(null);
  const unit = project.client.unit;
  const f = (mm: number) => fmt(mm, unit);
  const fs = (mm: number) => fmtSigned(mm, unit);

  /** Every edit goes through here and becomes one History step (a drag with one key is one step). */
  const update = useCallback((fn: (p: Project) => Project, label = 'Edit', key?: string) => {
    setHistory((h) => {
      const cur = cloneProject(h.entries[h.index].state);
      const i = activeRef.current;
      return historyPush(h, writePartView(cur, i, fn(partView(cur, i))), label, key);
    });
    setDirty(true);
  }, []);
  const replaceProject = (p: Project, label: string) => {
    setActivePart(0);
    setHistory(historyStart(p, label));
    setSelection({ kind: 'client' });
  };
  // ensemble: wear another garment with this one, or take one off (both undoable)
  const wearWith = (type: GarmentType) => {
    const cur = history.entries[history.index].state;
    const { project: next, index } = addPart(cloneProject(cur), type);
    const name = next.parts![index - 1].name;
    setHistory((h) => historyPush(h, next, `Added ${name} to the ensemble`));
    setDirty(true);
    setActivePart(index);
    setSelection({ kind: 'block' });
    setNotice({ kind: 'info', text: `${name} added, worn under the ${projectGarment(cur).name.toLowerCase()}. Design it on its own tab; the fitting mirror shows them worn together.` });
  };
  const takeOff = (id: string) => {
    const cur = history.entries[history.index].state;
    const part = cur.parts?.find((x) => x.id === id);
    if (!part) return;
    setHistory((h) => historyPush(h, removePart(cloneProject(cur), id), `Removed ${part.name} from the ensemble`));
    setDirty(true);
    setActivePart(0);
    setSelection({ kind: 'client' });
    setNotice({ kind: 'info', text: `${part.name} removed from the ensemble. Undo (Ctrl+Z) brings it back with its design.` });
  };
  // garment parts: snap a part on, or put a whole outfit together (each one undoable step)
  const withParts = (label: string, fn: (view: Project) => Project, wearWith: GarmentType[] = []) => {
    const cur = cloneProject(history.entries[history.index].state);
    const i = activeRef.current;
    const before = partView(cur, i);
    const switched = before.template.garment !== 'parts';
    const view = fn(convertToParts(before));
    view.trims = retargetTrims(view.trims, draftProject(view));
    let next = writePartView(cur, i, view);
    const added: string[] = [];
    if (i === 0) {
      for (const type of wearWith) {
        if ((next.parts ?? []).some((x) => x.garmentType === type)) continue;
        const r = addPart(next, type);
        next = r.project;
        added.push(next.parts![r.index - 1].name);
      }
    }
    setHistory((h) => historyPush(h, next, label));
    setDirty(true);
    setSelection({ kind: 'block' });
    if (switched || added.length)
      setNotice({
        kind: 'info',
        text: `${switched ? `The ${garmentDef(before.template.garment).name.toLowerCase()} is now a garment from parts, with its lengths and ease. ` : ''}${added.length ? `${added.join(' and ')} added to the ensemble. ` : ''}Undo (Ctrl+Z) goes back.`,
      });
  };
  const snapPart = (x: GarmentPart) => (learned('parts:snap'), withParts(`Part: ${x.name}`, (v) => ((v.garment = withPart(v.garment, x)), v)));
  const snapParts = (ids: string[], label: string) =>
    withParts(label, (v) => {
      for (const id of ids) {
        const x = partById(id);
        if (x) v.garment = withPart(v.garment, x);
      }
      return v;
    });
  const useOutfit = (o: Outfit, mode: 'apply' | 'new') => {
    setPartsTab(null);
    learned('parts:outfit');
    if (mode === 'new') {
      const cur = history.entries[history.index].state;
      const p = newProjectFromOutfit(o, BUNDLED_ASSETS, cur.client.name);
      p.client = structuredClone(cur.client);
      replaceProject(p, `New from outfit ${o.name}`);
      setPath(null);
      setDirty(false);
      setSelection({ kind: 'block' });
      setNotice({ kind: 'info', text: `New ${o.name} for ${cur.client.name}, put together from parts. Change any part with the Parts button; every line stays editable.` });
      return;
    }
    withParts(`Outfit: ${o.name}`, (v) => ((v.garment = outfitDesign(v.garment, o)), v), o.wearWith);
  };
  useEffect(() => void (libTab && learned('library:open')), [libTab]);
  useEffect(() => void (partsTab && learned('parts:open')), [partsTab]);
  useEffect(() => void (seamsOpen && learned('seams:open')), [seamsOpen]);
  const undo = () => canUndo(history) && (setHistory((h) => historyGo(h, h.index - 1)), setDirty(true));
  const redo = () => canRedo(history) && (setHistory((h) => historyGo(h, h.index + 1)), setDirty(true));

  // the drafted pattern is block + visible alterations; drafting is instant
  const garment = projectGarment(project);
  const design = useMemo(() => designParams(project), [project.garment, project.alterations, garment]);
  // free-form point edits of every visible layer, applied on top of the drafted block
  const shapesAll = useMemo(() => visibleShapes(project.alterations), [project.alterations]);
  const basePattern = useMemo(() => garment.draft(project.client.measurements, design), [project.client.measurements, design, garment]);
  const pattern = useMemo(() => applyShapes(basePattern, shapesAll), [basePattern, shapesAll]);
  // the parts library previews a design on this client, with this garment's alterations when it is already built from parts
  const draftWith = useCallback(
    (params: GarmentParams) => draftProject({ ...project, template: { ...project.template, garment: 'parts' }, garment: params, alterations: garment.id === 'parts' ? project.alterations : [] }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [project.client.measurements, project.alterations, garment.id],
  );
  const nodes = useMemo(() => {
    const out: Record<string, ResolvedNode[][]> = {};
    for (const pc of basePattern.pieces) if (!isLeftTwin(pc.id)) out[basePieceId(pc.id)] = resolvePiece(pc, shapesAll[basePieceId(pc.id)]);
    return out;
  }, [basePattern, shapesAll]);
  const shapeProblems = useMemo(() => pattern.pieces.filter((p) => !isLeftTwin(p.id) && selfIntersects(p)).map((p) => `The ${(PIECE_NAMES[basePieceId(p.id)] ?? p.name).toLowerCase()} sewing line crosses itself. Move the points back so the outline does not cross.`), [pattern]);
  const ghost = useMemo(() => (showGhost && project.alterations.some((a) => a.visible) ? garment.draft(project.client.measurements, project.garment) : null), [showGhost, project.client.measurements, project.garment, project.alterations, garment]);
  // where trims can go: every neckline, hem and open edge of the pieces worn
  // in 3D (R and L edges of one opening are one spot), not the drawstring casing
  const trimSpots = useMemo(() => {
    const out: { pid: string; edges: string[]; where: string }[] = [];
    for (const pc of pattern.pieces) {
      if (isLeftTwin(pc.id) || pc.flatOnly) continue;
      const pid = basePieceId(pc.id);
      const groups = new Map<string, string[]>();
      for (const e of pc.edges) {
        if (e.kind === 'seam' || e.id === 'waist' || (pid === 'collar' && e.id !== 'top')) continue;
        const g = /^(slit|opening|end|neckline)[RL]$/.test(e.id) ? e.id.slice(0, -1) : e.id;
        groups.set(g, [...(groups.get(g) ?? []), e.id]);
      }
      const SPOT: Record<string, string> = { neckline: 'neckline', hem: 'hem', cuff: 'end', slit: 'slits', opening: 'arm openings', end: 'ends', top: 'top edge', bottom: 'bottom edge', waistline: 'top' };
      for (const [g, ids] of groups) out.push({ pid, edges: ids, where: `${PIECE_NAMES[pid] ?? pc.name} ${SPOT[g] ?? (EDGE_NAMES[ids[0]] ?? g).toLowerCase()}` });
    }
    return out;
  }, [pattern]);
  const [trimChoice, setTrimChoice] = useState<{ asset: Asset; widthMm: number }>(() => ({ asset: BUNDLED_ASSETS.find((a) => a.id === 'trim:gold-braid')!, widthMm: 25 }));
  const diagnostics = useMemo(() => {
    const d = diagnose(pattern);
    return { ...d, problems: [...shapeProblems, ...d.problems] };
  }, [pattern, shapeProblems]);
  // the 3D re-drape waits for typing or dragging to pause; debounce on a value key, objects are recreated every render
  // every garment worn (an ensemble's undergarments too), innermost first
  const simKey = useDebounced(
    JSON.stringify({
      m: fullProject.client.measurements,
      a: fullProject.avatar.armAngleDeg,
      f: resolveFigure(fullProject.avatar, fullProject.template.garment),
      w: worn.map((x) => ({ prefix: x.prefix, t: projectGarment(x.view).id, g: designParams(x.view), s: visibleShapes(x.view.alterations) })),
    }),
    350,
  );
  const simInputs = useMemo(() => JSON.parse(simKey) as { m: Project['client']['measurements']; a: number; f: string; w: { prefix: string; t: string; g: GarmentParams; s: ShapeEdits }[] }, [simKey]);
  const simLayers = useMemo(() => simInputs.w.map((x) => ({ prefix: x.prefix, pattern: applyShapes(garmentDef(x.t).draft(simInputs.m, x.g), x.s) })), [simInputs]);
  // the realistic mannequins are a separate chunk: until it arrives the simple shape stands in
  const [mannequins, setMannequins] = useState<MannequinData | null>(null);
  useEffect(() => {
    let live = true;
    loadMannequins().then((d) => live && setMannequins(d), (e) => console.warn('mannequins', e));
    return () => {
      live = false;
    };
  }, []);
  const figured = useMemo(() => {
    const b = buildBody(simInputs.m, simInputs.a);
    const fig = mannequins?.figures.find((x) => x.id === simInputs.f);
    if (!mannequins || !fig) return { body: b, fit: null };
    const fit = fitFigure(mannequins, fig, b, simInputs.m);
    return { body: mannequinBody(b, fit, mannequins, simInputs.m), fit };
  }, [simInputs, mannequins]);
  const body = figured.body;
  const poseId = poseById(project.avatar.pose).id;
  const poseDef = poseById(poseId);
  const setPose = (id: string) => {
    if (id === poseId) return;
    update((p) => ((p.avatar = { ...p.avatar, pose: id }), p), `Pose: ${poseById(id).label}`);
  };
  const lookKey = JSON.stringify(resolveLook(fullProject.avatar, simInputs.f));
  const mannequinView = useMemo(
    () => (figured.fit && mannequins ? { fit: figured.fit, data: mannequins, look: JSON.parse(lookKey) } : null),
    [figured, mannequins, lookKey],
  );
  const dressed = useMemo(() => dressLayers(simLayers, body), [simLayers, body]);
  const mesh = dressed.mesh;
  const initial = dressed.initial;
  // pockets, yokes and placket strips sewn flat onto the draped cloth, and caps on the head
  const applied = useMemo(() => appliedPieces(simLayers, mesh), [simLayers, mesh]);
  const headwear = useMemo(() => headwearShapes(simLayers, body), [simLayers, body]);
  // the outer garment's fabric drapes the whole ensemble (one preset per drape)
  const fabricPhysics = useMemo(() => presetById(fullProject.fabric.presetId), [fullProject.fabric.presetId]);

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
      // the 3D view wears every garment: bake the others' pieces too, under their prefixes
      const all = new Map<string, BakedPiece>();
      for (const w of worn) {
        if (w.index === active) {
          for (const [k, bp] of b) all.set(w.prefix + k, bp);
          continue;
        }
        for (const piece of draftProject(w.view).pieces) all.set(w.prefix + piece.id, bakePiece(piece, w.view, images, 1));
      }
      setBakedAll(all);
    }, 120);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pattern, project.fabric, project.pieceFabrics, project.motifs, project.trims, images, worn, active]);

  const projectRef = useRef(project);
  projectRef.current = project;
  const fullRef = useRef(fullProject);
  fullRef.current = fullProject;
  const patternRef = useRef(pattern);
  patternRef.current = pattern;
  const selectionRef = useRef(selection);
  selectionRef.current = selection;

  // ---------- file actions ----------
  const saveProject = async (as: boolean) => {
    try {
      const text = serializeProject(fullProject, BUNDLED_ASSETS);
      const safeName = project.name.replace(/[^\w\- ,]+/g, '').trim() || garment.name.toLowerCase().replace(/\s+/g, '-');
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
    replaceProject(loaded, `Opened ${name}`);
    setPath(p);
    setDirty(false);
    if (loaded.assignment) openLearnRef.current('practice');
    setNotice(warnings.length ? { kind: 'warn', text: `Opened ${name} with warnings: ${warnings.join(' ')}` } : { kind: 'info', text: `Opened ${name}` });
  };

  const openProject = async () => {
    const file = await openText(PROJECT_FILTER);
    if (!file) return;
    try {
      loadText(file.text, file.name, file.path);
    } catch (e) {
      const readBackup = file.readBackup;
      setNotice({
        kind: 'error',
        text: `${(e as Error).message}`,
        action: readBackup
          ? {
              label: 'Open last good save (.bak)',
              run: async () => {
                try {
                  loadText(await readBackup(), `${file.name}.bak`, null);
                } catch (err) {
                  setNotice({ kind: 'error', text: `Backup could not be opened: ${(err as Error).message}` });
                }
              },
            }
          : undefined,
      });
    }
  };

  const changeBlocks = (lib: BlockLibrary) => {
    setBlocks(lib);
    const err = storeBlocks(lib);
    if (err) setNotice({ kind: 'error', text: err });
  };
  const newProject = (templateId: string) => {
    if (templateId.startsWith('block:')) {
      const b = blocks.blocks.find((x) => `block:${x.id}` === templateId);
      if (!b) return;
      replaceProject(projectFromBlock(b, BUNDLED_ASSETS), `New from block ${b.name}`);
      setPath(null);
      setDirty(false);
      setNotice({ kind: 'info', text: `New project from your block "${b.name}"${b.client ? `, on ${b.client.name}'s measurements` : ''}. Change the measurements to draft it for someone else. The block itself is never changed.` });
      return;
    }
    if (templateId.startsWith('outfit:')) {
      const o = OUTFITS.find((x) => `outfit:${x.id}` === templateId);
      if (!o) return;
      replaceProject(newProjectFromOutfit(o, BUNDLED_ASSETS, 'New client'), `New from outfit ${o.name}`);
      setPath(null);
      setDirty(false);
      setSelection({ kind: 'block' });
      setNotice({ kind: 'info', text: `New ${o.name}, put together from parts. Swap any part with the Parts button.` });
      return;
    }
    const t = BUNDLED_TEMPLATES.find((x) => x.id === templateId)!;
    replaceProject(newProjectFromTemplate(t, BUNDLED_ASSETS, 'New client'), `New from ${t.name}`);
    setPath(null);
    setDirty(false);
    if (t.id === 'blank') {
      setSelection({ kind: 'block' });
      setNotice({ kind: 'info', text: 'Blank canvas: start with a top, a bodice, a skirt or a dress on the mat, or open Parts to add one part at a time.' });
    } else setNotice({ kind: 'info', text: `New project from "${t.name}". The template itself is never changed.` });
  };

  const importFabric = async () => {
    const file = await openImageFile();
    if (!file) return;
    const img = new Image();
    img.src = file.dataUrl;
    await img.decode();
    const asset: Asset = {
      id: `fabric:import-${Date.now()}`,
      name: file.name,
      kind: 'fabric',
      mime: file.dataUrl.slice(5, file.dataUrl.indexOf(';')),
      dataUrl: file.dataUrl,
      widthPx: img.naturalWidth,
      heightPx: img.naturalHeight,
      origin: `Imported by user from ${file.name}`,
      license: 'Provided by the user',
    };
    update((p) => {
      p.assets[asset.id] = asset;
      if (tool !== 'fill') p.fabric.assetId = asset.id;
      return p;
    }, `Imported ${file.name}`);
    setFillAsset(asset.id);
    setNotice({ kind: 'info', text: 'Fabric imported. Set "Repeat width" to the real width of one repeat of the photo, measured on the fabric.' });
  };

  // ---------- canvas tool actions ----------
  const dragTarget = useRef<{ dragId: string; layerId: string; base: number; isNew: boolean; startEffective: number } | null>(null);

  const onAlter = (a: AlterDrag) => {
    const cur = projectRef.current;
    let t = dragTarget.current;
    if (!t || t.dragId !== a.dragId) {
      // refine the selected alteration if it already changes this measurement; otherwise start a new layer
      const sel = selectionRef.current;
      const selAlt = sel.kind === 'alteration' ? cur.alterations.find((x) => x.id === sel.id && x.deltas[a.param] !== undefined) : undefined;
      t = dragTarget.current = { dragId: a.dragId, layerId: selAlt?.id ?? newId('alt'), base: selAlt?.deltas[a.param] ?? 0, isNew: !selAlt, startEffective: startValue(cur, a.param) };
    }
    const target = t;
    const delta = a.value !== undefined ? target.base + (a.value - target.startEffective) : target.base + (a.delta ?? 0);
    const exists = cur.alterations.some((x) => x.id === target.layerId);
    if (!exists && Math.abs(delta) < 0.5) return;
    update(
      (p) => {
        let layer = p.alterations.find((x) => x.id === target.layerId);
        if (!layer) {
          layer = { id: target.layerId, name: a.name, visible: true, tool: a.tool, deltas: {} };
          p.alterations.push(layer);
        }
        layer.visible = true;
        layer.deltas[a.param] = delta;
        return p;
      },
      a.name,
      a.dragId,
    );
  };

  const onAlterEnd = (dragId: string) => {
    const t = dragTarget.current;
    if (!t || t.dragId !== dragId) return;
    dragTarget.current = null;
    // the layer may not exist yet in this render; select it on the next tick
    setTimeout(() => {
      const layer = projectRef.current.alterations.find((x) => x.id === t.layerId);
      if (!layer) return;
      if (t.isNew && Object.values(layer.deltas).every((d) => Math.abs(d ?? 0) < 0.5)) {
        update((p) => ((p.alterations = p.alterations.filter((x) => x.id !== t.layerId)), p), 'Removed empty alteration', dragId);
        return;
      }
      setSelection({ kind: 'alteration', id: t.layerId });
    }, 0);
  };

  // ---------- free-form edits: points, curves, exact lengths ----------
  const shapeTarget = useRef<{ dragId: string; layerId: string; snapshot: ShapeEdits | undefined; others: ShapeEdits } | null>(null);
  const onShape = (dragId: string, label: string, fn: ShapeFn, link = shapeOpts.link) => {
    const cur = projectRef.current;
    let t = shapeTarget.current;
    if (!t || t.dragId !== dragId) {
      // work on the selected freehand layer, else the newest visible one, else start one (like painting on a layer)
      const sel = selectionRef.current;
      const selLayer = sel.kind === 'alteration' ? cur.alterations.find((a) => a.id === sel.id && (a.tool === 'freehand' || hasShape(a))) : undefined;
      const layer = selLayer ?? [...cur.alterations].reverse().find((a) => a.visible && a.tool === 'freehand');
      const layerId = layer?.id ?? newId('alt');
      t = shapeTarget.current = { dragId, layerId, snapshot: layer?.shape, others: visibleShapes(cur.alterations.filter((a) => a.id !== layerId)) };
    }
    const target = t;
    let next = fn(target.snapshot, target.others);
    // linked seams: the sleeve head follows the armhole, so the set-in seam still matches
    if (link && !(shapeOpts.unlinked ?? []).some((e) => e.startsWith('armhole'))) next = trueSleeveToArmholes(next, target.others, basePattern) ?? next;
    update(
      (p) => {
        let layer = p.alterations.find((x) => x.id === target.layerId);
        if (!layer) {
          layer = { id: target.layerId, name: 'Freehand drafting', visible: true, tool: 'freehand', deltas: {} };
          p.alterations.push(layer);
        }
        layer.visible = true;
        layer.shape = next;
        return p;
      },
      label,
      dragId,
    );
  };
  const onShapeEnd = (dragId: string, select?: Selection) => {
    if (shapeTarget.current?.dragId === dragId) shapeTarget.current = null;
    if (select) setSelection(select);
  };
  /** One-off exact edit from the inspector or the keyboard. */
  const shapeOnce = (label: string, fn: ShapeFn, key?: string) => {
    const id = key ?? newId('exact');
    onShape(id, label, fn);
    onShapeEnd(id);
  };
  /** Change a dart on the layer that holds it (and its mirrored twin with it). */
  const editDart = (base: string, id: string, label: string, fn: (s: ShapeEdits | undefined) => ShapeEdits, key?: string) =>
    update(
      (p) => {
        const layer = [...p.alterations].reverse().find((a) => a.shape?.[base]?.darts?.some((d) => d.id === id));
        if (layer) {
          layer.shape = fn(layer.shape);
          layer.visible = true;
        }
        return p;
      },
      label,
      key,
    );
  /** Add a dart on a line, centred at `t` of its length, on the layer being drawn on. */
  const addDartOn = (base: string, edgeId: string, t = 0.5) => {
    const id = newDartId();
    shapeOnce(`Dart: added on the ${(EDGE_NAMES[edgeId] ?? edgeId).toLowerCase()}`, (layer, others) => {
      const pc = basePattern.pieces.find((x) => basePieceId(x.id) === base)!;
      const e = shapePiece(pc, combineShapes([others, layer])[base]).edges.find((x) => x.id === edgeId)!;
      const me = mirrorEdgeId(edgeId);
      return addDart(layer, base, { edgeId, t, ...defaultDart(polylineLength(e.points)), ...dartTowards(pc, e.points, t, bustApexes(project.client.measurements)) }, shapeOpts.mirror && pc.edges.some((x) => x.id === me) ? me : null, id).shapes;
    });
    setSelection({ kind: 'dart', piece: base, id });
  };
  const newFreehandLayer = () => {
    const id = newId('alt');
    update((p) => {
      p.alterations.push({ id, name: `Freehand ${p.alterations.filter((a) => a.tool === 'freehand').length + 1}`, visible: true, tool: 'freehand', deltas: {}, shape: {} });
      return p;
    }, 'New freehand layer');
    setSelection({ kind: 'alteration', id });
  };


  const listOf = (kind: Asset['kind']) => {
    const out = new Map<string, Asset>();
    for (const a of [...BUNDLED_ASSETS, ...Object.values(project.assets), ...Object.values(picks)]) if (a.kind === kind && !out.has(a.id)) out.set(a.id, a);
    return [...out.values()];
  };
  const fabricAssets = listOf('fabric');
  const motifAssets = listOf('motif');
  const findAsset = (id: string) => projectRef.current.assets[id] ?? picks[id] ?? BUNDLED_ASSETS.find((a) => a.id === id);
  const keep = (...as: Asset[]) => setPicks((m) => ({ ...m, ...Object.fromEntries(as.map((a) => [a.id, a])) }));
  const changeUserLib = (lib: UserLibrary) => {
    setUserLib(lib);
    const err = storeUserLibrary(lib);
    if (err) setNotice({ kind: 'error', text: err });
  };
  const colourBar: Palette[] = (() => {
    const all = allPalettes(userLib);
    const sel = all.find((x) => x.id === colourPalette);
    const list = [...(sel ? [sel] : []), ...userLib.palettes, ...PALETTES];
    return [...new Map(list.map((x) => [x.id, x])).values()].slice(0, 14);
  })();

  // ---------- design library actions ----------
  const libFillWith = (asset: Asset) => {
    keep(asset);
    setFillAsset(asset.id);
    setTool('fill');
    setLibTab(null);
    setNotice({ kind: 'info', text: `Fabric Fill: click a piece to cut it from "${asset.name}". Alt-click returns it to the main fabric.` });
  };
  const libMainFabric = (asset: Asset, material?: Material) => {
    keep(asset);
    update((p) => {
      p.assets[asset.id] = asset;
      p.fabric.assetId = asset.id;
      if (asset.recipe?.repeatMm) p.fabric.repeatWidthMm = asset.recipe.repeatMm;
      if (material) {
        p.fabric.materialId = material.id;
        p.fabric.presetId = material.drapeId;
      }
      return p;
    }, `Main fabric: ${material ? material.name : asset.name}`);
    setLibTab(null);
    setSelection({ kind: 'fabric' });
  };
  const libStampWith = (asset: Asset, widthMm: number) => {
    keep(asset);
    setStampAsset(asset.id);
    setStampWidth(Math.round(widthMm));
    setTool('stamp');
    setLibTab(null);
    setNotice({ kind: 'info', text: `Motif Stamp: click on a piece to place "${asset.name}".` });
  };
  const libUseTrim = (asset: Asset, widthMm: number) => {
    keep(asset);
    setTrimChoice({ asset, widthMm: Math.round(widthMm) });
    setLibTab(null);
    setSelection({ kind: 'fabric' });
    setNotice({ kind: 'info', text: `Trims: tick an edge under Fabric › Trims to sew "${asset.name}" along it.` });
  };
  /** where one-click embroidery can go on the open garment */
  const embroideryPlaces = useMemo(() => {
    const front = pattern.pieces.find((x) => basePieceId(x.id) === 'front' && !x.flatOnly);
    const neckPts = front?.edges.filter((e) => e.kind === 'neck').flatMap((e) => e.points) ?? [];
    const neck = neckPts.length ? { x: 0, y: Math.max(...neckPts.filter((q) => Math.abs(q.x) < 60).map((q) => q.y), ...(neckPts.some((q) => Math.abs(q.x) < 60) ? [] : neckPts.map((q) => q.y))) } : null;
    const mark = front?.marks?.find((m) => m.kind === 'placement' && /pocket/i.test(m.label ?? 'pocket'));
    const pocket = mark ? (() => {
      const xs = mark.pts.map((q) => q.x), ys = mark.pts.map((q) => q.y);
      return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2, w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
    })() : null;
    return { neck, pocket };
  }, [pattern]);
  const libPlaceEmbroidery = (asset: Asset, widthMm: number, where: 'neck' | 'pocket') => {
    const aspect = asset.heightPx / asset.widthPx;
    let at: { x: number; y: number; w: number } | null = null;
    if (where === 'neck' && embroideryPlaces.neck) at = { x: 0, y: embroideryPlaces.neck.y + 15 + (widthMm * aspect) / 2, w: widthMm };
    if (where === 'pocket' && embroideryPlaces.pocket) {
      const pk = embroideryPlaces.pocket;
      const w = Math.min(widthMm, pk.w - 20, (pk.h - 20) / aspect);
      at = { x: pk.x, y: pk.y, w };
    }
    if (!at) return libStampWith(asset, widthMm);
    const id = newId('m');
    update((p) => {
      p.assets[asset.id] = asset;
      p.motifs.push({ id, assetId: asset.id, pieceId: 'front', x: Math.round(at!.x), y: Math.round(at!.y), widthMm: Math.round(at!.w), rotationDeg: 0 });
      return p;
    }, `Embroidery: ${asset.name} ${where === 'neck' ? 'below the neckline' : 'on the pocket'}`);
    keep(asset);
    setLibTab(null);
    setTool('reshape');
    setSelection({ kind: 'motif', id });
  };
  const libUsePalette = (pal: Palette) => {
    setColourPalette(pal.id);
    setTool('colourway');
    setLibTab(null);
    setNotice({ kind: 'info', text: `Colourway: click a piece to recolour its fabric in "${pal.name}".` });
  };

  /** A colourway of an asset; reset = back to the original (photo) or the design's own colours. */
  const colourwayOf = async (src: Asset, pal: Palette | null): Promise<Asset | null> => {
    if (pal) return recolourAsset(src, pal, findAsset, userLib);
    if (src.recipe?.sourceAssetId) return findAsset(src.recipe.sourceAssetId) ?? null;
    const r = src.recipe;
    const design = r?.library === 'print' ? allPrints(userLib).find((x) => x.id === r.designId) : r?.library === 'motif' ? allMotifs(userLib).find((x) => x.id === r.designId) : undefined;
    const def = design && findPalette(design.defaultPalette, userLib);
    return def ? libraryColourway(src, def, userLib) : null;
  };

  const onColourway = async (pieceId: string, reset: boolean) => {
    const base = basePieceId(pieceId);
    const cur = projectRef.current;
    const fill = cur.pieceFabrics[base];
    const src = cur.assets[fill?.assetId ?? cur.fabric.assetId];
    const pal = reset ? null : findPalette(colourPalette, userLib) ?? null;
    if (!src) return;
    try {
      const next = await colourwayOf(src, pal);
      if (!next || next.id === src.id) {
        if (reset) setNotice({ kind: 'info', text: `${PIECE_NAMES[base]} is already in its original colours.` });
        return;
      }
      keep(src, next);
      update((p) => {
        p.assets[next.id] = next;
        if (p.pieceFabrics[base]) p.pieceFabrics[base].assetId = next.id;
        else p.fabric.assetId = next.id;
        return p;
      }, reset ? `Colourway: ${PIECE_NAMES[base]} back to original colours` : `Colourway: ${fill ? PIECE_NAMES[base] : 'main fabric'} in ${pal!.name}`);
      setSelection(fill ? { kind: 'piece', id: base } : { kind: 'fabric' });
      if (!fill && !reset) setNotice({ kind: 'info', text: `Recoloured the main fabric (every piece cut from it). To recolour one piece only, give it its own fabric with Fabric Fill first.` });
    } catch (e) {
      setNotice({ kind: 'error', text: `Colourway failed: ${(e as Error).message}` });
    }
  };

  const recolourMain = async (palId: string) => {
    const src = projectRef.current.assets[projectRef.current.fabric.assetId];
    if (!src) return;
    const next = await colourwayOf(src, palId ? findPalette(palId, userLib) ?? null : null);
    if (!next || next.id === src.id) return;
    keep(src, next);
    update((p) => ((p.assets[next.id] = next), (p.fabric.assetId = next.id), p), `Main fabric colourway: ${next.recipe?.paletteName ?? 'original'}`);
  };
  const recolourMotif = async (motifId: string, palId: string) => {
    const m = projectRef.current.motifs.find((x) => x.id === motifId);
    const src = m && projectRef.current.assets[m.assetId];
    if (!m || !src) return;
    const next = await colourwayOf(src, palId ? findPalette(palId, userLib) ?? null : null);
    if (!next || next.id === src.id) return;
    keep(src, next);
    update((p) => {
      p.assets[next.id] = next;
      const mm = p.motifs.find((x) => x.id === motifId);
      if (mm) mm.assetId = next.id;
      return p;
    }, `Motif colourway: ${next.recipe?.paletteName ?? 'original'}`);
  };
  const paletteSelect = (value: string, onPick: (id: string) => void, testId?: string) => (
    <select value={value} onChange={(e) => e.target.value !== value && onPick(e.target.value)} data-testid={testId}>
      <option value="">Original colours</option>
      {allPalettes(userLib).map((x) => (
        <option key={x.id} value={x.id}>
          {x.name}
        </option>
      ))}
    </select>
  );

  const onFill = (pieceId: string, reset: boolean) => {
    const base = basePieceId(pieceId);
    const asset = fabricAssets.find((a) => a.id === fillAsset);
    if (!asset && !reset) return;
    update((p) => {
      if (reset || asset!.id === p.fabric.assetId) delete p.pieceFabrics[base];
      else {
        p.assets[asset!.id] = asset!;
        p.pieceFabrics[base] = { assetId: asset!.id, repeatWidthMm: p.pieceFabrics[base]?.repeatWidthMm ?? p.fabric.repeatWidthMm };
      }
      return p;
    }, reset ? `Fabric Fill: ${PIECE_NAMES[base]} back to main fabric` : `Fabric Fill: ${PIECE_NAMES[base]} in ${asset!.name}`);
    setSelection({ kind: 'piece', id: base });
  };

  const onStamp = (pieceId: string, at: { x: number; y: number }) => {
    const asset = motifAssets.find((a) => a.id === stampAsset);
    if (!asset) return;
    const id = newId('m');
    update((p) => {
      p.assets[asset.id] = asset;
      p.motifs.push({ id, assetId: asset.id, pieceId: basePieceId(pieceId), x: at.x, y: at.y, widthMm: stampWidth, rotationDeg: 0 });
      return p;
    }, `Motif Stamp: ${asset.name} on ${PIECE_NAMES[basePieceId(pieceId)]}`);
    setSelection({ kind: 'motif', id });
  };

  const setMotif = (id: string, fn: (m: Motif) => void, label = 'Motif changed', key?: string) =>
    update(
      (p) => {
        const m = p.motifs.find((x) => x.id === id);
        if (m) fn(m);
        return p;
      },
      label,
      key,
    );

  const setAlteration = (id: string, fn: (a: Alteration) => void, label: string, key?: string) =>
    update(
      (p) => {
        const a = p.alterations.find((x) => x.id === id);
        if (a) fn(a);
        return p;
      },
      label,
      key,
    );

  const newAlteration = () => {
    const id = newId('alt');
    update((p) => {
      p.alterations.push({ id, name: `Alteration ${p.alterations.length + 1}`, visible: true, tool: 'manual', deltas: { length: 0 } });
      return p;
    }, 'New alteration layer');
    setSelection({ kind: 'alteration', id });
  };

  const deleteSelected = () => {
    const s = selectionRef.current;
    if (s.kind === 'alteration') {
      update((p) => ((p.alterations = p.alterations.filter((x) => x.id !== s.id)), p), 'Deleted alteration');
      setSelection({ kind: 'block' });
    } else if (s.kind === 'motif') {
      update((p) => ((p.motifs = p.motifs.filter((x) => x.id !== s.id)), p), 'Deleted motif');
      setSelection({ kind: 'fabric' });
    } else if (s.kind === 'trim') {
      update((p) => ((p.trims = p.trims.filter((x) => x.id !== s.id)), p), 'Removed trim');
      setSelection({ kind: 'fabric' });
    } else if (s.kind === 'dart') {
      const d = findDart(visibleShapes(projectRef.current.alterations), s.piece, s.id);
      editDart(s.piece, s.id, 'Dart: deleted', (sh) => removeDart(sh, s.piece, s.id));
      setSelection(d ? { kind: 'edge', piece: s.piece, edge: d.edgeId } : { kind: 'piece', id: s.piece });
    } else if (s.kind === 'node' && !s.key.endsWith('@0')) {
      const pc = basePattern.pieces.find((x) => basePieceId(x.id) === s.piece)!;
      shapeOnce(`Deleted the ${nodeName(pc, s.key)}`, (layer) => deleteNode(layer, basePattern, s.piece, s.key, shapeOpts));
      setSelection({ kind: 'edge', piece: s.piece, edge: s.key.split(/[@~]/)[0] });
    }
  };

  // ---------- keyboard: tools, undo/redo, save ----------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA');
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveProject(e.shiftKey);
        return;
      }
      if (typing || tab !== 'studio' || libTab || partsTab || paletteOpen || newOpen || sheetOpen) return;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        e.shiftKey ? redo() : undo();
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      } else if (!mod && !e.altKey && (e.key === 'Delete' || e.key === 'Backspace')) {
        deleteSelected();
      } else if (!mod && e.key.startsWith('Arrow') && selectionRef.current.kind === 'node') {
        // nudge the selected point like a tailor's 1 mm correction
        e.preventDefault();
        const s = selectionRef.current;
        const step = e.shiftKey ? 10 : 1;
        const d = e.key === 'ArrowLeft' ? v(-step, 0) : e.key === 'ArrowRight' ? v(step, 0) : e.key === 'ArrowUp' ? v(0, -step) : v(0, step);
        const pc = basePattern.pieces.find((x) => basePieceId(x.id) === s.piece)!;
        shapeOnce(`Nudged the ${nodeName(pc, s.key)}`, (layer) => moveNode(layer, basePattern, s.piece, s.key, d, shapeOpts), `nudge-${s.piece}-${s.key}`);
      } else if (!mod && !e.altKey) {
        const tl = toolByKey(e.key);
        if (tl) setTool(tl.id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // test and automation hook (used by the end-to-end checks)
  useEffect(() => {
    (window as any).__scarcies = {
      getProject: () => projectRef.current,
      getPattern: () => patternRef.current,
      setProject: (fn: (p: Project) => Project) => update(fn, 'Scripted edit'),
      loadProjectText: (text: string) => loadText(text, 'test', null),
      serialize: () => serializeProject(fullRef.current, BUNDLED_ASSETS),
      setActivePart: (i: number) => setActivePart(i),
      simStats: () => {
        const s = fitting.current?.stats();
        return s ? { ...s, generation: fitting.current!.generation() } : null;
      },
      garment: () => {
        const r = fitting.current?.positions();
        if (!r) return null;
        const pieces = r.mesh.pieces.map((p) => ({ id: p.id, start: p.start, count: p.count }));
        return { positions: Array.from(r.positions), pieces, rest2D: Array.from(r.mesh.rest2D) };
      },
      body: () => body,
      applied: () => fitting.current?.appliedIds() ?? [],
      pauseSim: (paused: boolean) => fitting.current?.pause(paused),
      renderViews: (w: number, h: number) => {
        const v = fitting.current!.renderViews(w, h);
        return { front: v.front.toDataURL('image/png'), side: v.side.toDataURL('image/png'), back: v.back.toDataURL('image/png') };
      },
      renderAt: (w: number, h: number, at: [number, number, number], from: [number, number, number]) => fitting.current!.renderAt(w, h, at, from).toDataURL('image/png'),
      history: () => ({ index: history.index, labels: history.entries.map((e) => e.label) }),
    };
  });

  useEffect(() => {
    document.title = `${dirty ? '* ' : ''}${project.name} - Scarcies Studio`;
  }, [project.name, dirty]);

  const mProblems = validateMeasurements(project.client.measurements);
  // the optional measurement group opened by hand or by the command palette
  const [openMeasure, setOpenMeasure] = useState<MeasurementGroup | null>(null);
  const fitNotes = useMemo(() => projectFitChecks(project), [project.client, project.garment, project.alterations, project.parts, project.template.garment]);
  const toolInfo = TOOLS.find((t) => t.id === tool)!;

  // ---------- inspector (properties of the selected layer) ----------
  const inspector = () => {
    const s = selection;
    if (s.kind === 'client')
      return (
        <>
          <h2>Client measurements</h2>
          <p className="sub">The body. Design changes never alter these.</p>
          <label className="field">
            <span className="field-label">Client name</span>
            <input value={project.client.name} onChange={(e) => update((p) => ((p.client.name = e.target.value), p), 'Client name', 'client-name')} />
          </label>
          <div className="seg" role="group" aria-label="Units">
            {(['cm', 'in'] as Unit[]).map((u) => (
              <button key={u} className={unit === u ? 'on' : ''} onClick={() => update((p) => ((p.client.unit = u), p), `Units: ${u}`)}>
                {u === 'cm' ? 'Centimetres' : 'Inches'}
              </button>
            ))}
          </div>
          {MEASUREMENT_GROUPS.map((g) => {
            const infos = MEASUREMENT_INFO.filter((i) => i.group === g.id);
            const fields = infos.map((info) => (
              <NumField
                key={info.key}
                label={info.label}
                mm={project.client.measurements[info.key] ?? 0}
                unit={unit}
                min={info.min}
                max={info.max}
                optional={g.id !== 'main'}
                estimate={info.estimate?.(project.client.measurements)}
                help={`${info.how}\n\nPattern: ${info.patternUse}\nAvatar: ${info.avatarUse}${info.book !== info.label ? `\n\nIn a measurement book: "${info.book}".` : ''}`}
                testId={`m-${info.key}`}
                onChange={(mm) =>
                  update(
                    (p) => {
                      if (mm > 0) p.client.measurements[info.key] = mm;
                      else delete p.client.measurements[info.key];
                      return p;
                    },
                    mm > 0 ? `${info.label} ${f(mm)}` : `${info.label} cleared`,
                  )
                }
              />
            ));
            if (g.id === 'main') return <Fragment key={g.id}>{fields}</Fragment>;
            const taken = infos.filter((i) => isTaken(project.client.measurements, i.key)).length;
            return (
              <details key={g.id} className="mgroup" open={taken > 0 || openMeasure === g.id} onToggle={(e) => (e.currentTarget.open ? setOpenMeasure(g.id) : openMeasure === g.id && setOpenMeasure(null))} data-testid={`mgroup-${g.id}`}>
                <summary>
                  {g.label} <span className="count">{taken ? `${taken} of ${infos.length} taken` : 'optional'}</span>
                </summary>
                <p className="sub">{g.note}</p>
                {fields}
              </details>
            );
          })}
          {mProblems.map((x) => (
            <p className="warn" key={x}>
              {x}
            </p>
          ))}
          {fitNotes.length > 0 && (
            <div className="fitnotes" data-testid="fit-notes">
              <h3>Pattern against the body</h3>
              {fitNotes.map((n) => (
                <p className={n.ok ? 'ok' : 'warn'} key={n.text}>
                  {n.ok ? '✓ ' : ''}
                  {n.text}
                </p>
              ))}
            </div>
          )}
          <MannequinPanel
            avatar={project.avatar}
            garment={project.template.garment}
            onChange={(patch, label) => update((p) => ((p.avatar = { ...p.avatar, ...patch }), p), label)}
            onUseSizes={(id) => {
              const fig = mannequins?.figures.find((x) => x.id === id);
              if (fig) update((p) => ((p.client.measurements = { ...p.client.measurements, ...fig.typical }), p), 'Measurements from the body type');
            }}
          />
          <details>
            <summary>How to measure</summary>
            <ul className="howto">
              {MEASUREMENT_INFO.map((i) => (
                <li key={i.key}>
                  <b>{i.label}.</b> {i.how}
                  {i.group !== 'main' && <em> {i.patternUse}</em>}
                </li>
              ))}
            </ul>
          </details>
        </>
      );
    if (s.kind === 'block')
      return (
        <>
          <h2>{garment.name} block</h2>
          <p className="sub">
            The base layer, from template "{project.template.name}". Alteration layers add to it; values with alterations are shown in brackets.
          </p>
          {garment.params.some((i) => i.group === 'style') && (
            <div className="part-picks" data-testid="part-picks">
              <h3>Parts</h3>
              {garment.params.filter((i) => i.group === 'style').map((info) => (
                <label key={info.key} className="field">
                  <span className="field-label">{info.label}</span>
                  <select
                    value={Math.round(project.garment[info.key] ?? 0)}
                    onChange={(e) => update((p) => ((p.garment[info.key] = Number(e.target.value)), (p.trims = retargetTrims(p.trims, draftProject(p))), p), `${info.label}: ${info.choices![Number(e.target.value)]}`)}
                    data-testid={`g-${info.key}`}
                  >
                    {info.choices!.map((c, k) => (
                      <option key={k} value={k}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              <button className="wide" onClick={() => setPartsTab('build')}>
                Open the parts library…
              </button>
            </div>
          )}
          {(['design', 'ease', 'allowance'] as const).map((group) => (
            <div key={group}>
              <h3>{group === 'design' ? 'Design' : group === 'ease' ? 'Ease (added to the body)' : 'Seam allowances (outside sewing line)'}</h3>
              {garment.params.filter((i) => i.group === group && (!garment.paramShown || garment.paramShown(i.key, design))).map((info) => (
                <NumField
                  key={info.key}
                  label={design[info.key] !== project.garment[info.key] ? `${info.label} [${f(design[info.key])}]` : info.label}
                  mm={project.garment[info.key]}
                  unit={unit}
                  min={info.min}
                  max={info.max}
                  help={info.note}
                  testId={`g-${info.key}`}
                  onChange={(mm) => update((p) => ((p.garment[info.key] = mm), p), `Block: ${paramLabel(info.key, garment)} ${f(mm)}`)}
                />
              ))}
            </div>
          ))}
          <Dims />
          <h3>Workshop blocks</h3>
          <p className="sub">Save this design (the block with its visible alterations and shape edits) as your own starting point. It appears under New from template. Fabric and embellishments are not saved with it.</p>
          {blockForm ? (
            <div className="block-form">
              <label className="field">
                <span className="field-label">Block name</span>
                <input value={blockForm.name} onChange={(e) => setBlockForm({ ...blockForm, name: e.target.value })} data-testid="block-name" />
              </label>
              <label className="field">
                <span className="field-label">Note</span>
                <input value={blockForm.note} placeholder="Who it suits, what was changed" onChange={(e) => setBlockForm({ ...blockForm, note: e.target.value })} />
              </label>
              <label className="check">
                <input type="checkbox" checked={blockForm.keepClient} onChange={(e) => setBlockForm({ ...blockForm, keepClient: e.target.checked })} />
                Keep {project.client.name}'s measurements with it (untick for a house block on standard measurements)
              </label>
              <div className="row">
                <button
                  className="primary"
                  data-testid="block-save"
                  onClick={() => {
                    const b = blockFromProject(project, blockForm.name, blockForm.note, blockForm.keepClient);
                    changeBlocks({ version: 1, blocks: [...blocks.blocks, b] });
                    setBlockForm(null);
                    setNotice({ kind: 'info', text: `Saved the workshop block "${b.name}". Start a new project from it under New from template.` });
                  }}
                >
                  Save block
                </button>
                <button onClick={() => setBlockForm(null)}>Cancel</button>
              </div>
            </div>
          ) : (
            <button onClick={() => setBlockForm({ name: `${garment.name}, ${project.client.name}`, note: '', keepClient: true })} data-testid="save-as-block">
              Save as workshop block…
            </button>
          )}
          {blocks.blocks.length > 0 && (
            <ul className="block-list" data-testid="block-list">
              {blocks.blocks.map((b) => (
                <li key={b.id}>
                  <span className="lname">
                    {b.name}
                    <small>
                      {garmentDef(b.garmentType).name} · {b.client ? `fitted on ${b.client.name}` : 'standard measurements'} · {b.savedAt.slice(0, 10)}
                      {b.note ? ` · ${b.note}` : ''}
                    </small>
                  </span>
                  <button onClick={() => newProject(`block:${b.id}`)} title="Start a new project from this block">
                    Start
                  </button>
                  <button className="danger" title="Remove from this computer" onClick={() => changeBlocks({ version: 1, blocks: blocks.blocks.filter((x) => x.id !== b.id) })}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="row">
            <button
              onClick={async () => {
                const f = await openText(BLOCKS_FILTER);
                if (!f) return;
                try {
                  const { library, added } = mergeBlocks(blocks, f.text);
                  changeBlocks(library);
                  setNotice({ kind: 'info', text: `Added ${added} block${added === 1 ? '' : 's'} from ${f.name}.` });
                } catch (e) {
                  setNotice({ kind: 'error', text: (e as Error).message });
                }
              }}
            >
              Import blocks…
            </button>
            <button disabled={!blocks.blocks.length} onClick={() => saveBytes('Workshop blocks.scarcies-blocks', serializeBlocks(blocks), BLOCKS_FILTER, 'application/json')}>
              Export blocks…
            </button>
          </div>
        </>
      );
    if (s.kind === 'fabric') {
      const asset = project.assets[project.fabric.assetId];
      return (
        <>
          <h2>Main fabric</h2>
          <p className="sub">Every piece is cut from this unless Fabric Fill gave it another.</p>
          <label className="field">
            <span className="field-label">Print</span>
            <select
              value={project.fabric.assetId}
              onChange={(e) =>
                update((p) => {
                  const a = fabricAssets.find((x) => x.id === e.target.value)!;
                  p.assets[a.id] = a;
                  p.fabric.assetId = a.id;
                  return p;
                }, 'Main fabric changed')
              }
            >
              {fabricAssets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <div className="row">
            <button onClick={() => setLibTab('material')} data-testid="open-library-main">Fabric library…</button>
            <button onClick={importFabric}>Import fabric photo…</button>
          </div>
          <label className="field">
            <span className="field-label">Colourway</span>
            {paletteSelect(asset?.recipe?.paletteId ?? '', recolourMain, 'main-colourway')}
          </label>
          <label className="field">
            <span className="field-label">Fabric type</span>
            <select
              value={project.fabric.materialId ?? ''}
              data-testid="f-material"
              onChange={(e) =>
                update((p) => {
                  const m = materialById(e.target.value);
                  p.fabric.materialId = m?.id;
                  if (m) p.fabric.presetId = m.drapeId;
                  return p;
                }, `Fabric type: ${materialById(e.target.value)?.name ?? 'not set'}`)
              }
            >
              <option value="">Not set</option>
              {MATERIALS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          {project.fabric.materialId && materialById(project.fabric.materialId) && (
            <p className="sub">
              {materialById(project.fabric.materialId)!.fibre}; usually {materialById(project.fabric.materialId)!.widthCm.join(' to ')} cm wide. {materialById(project.fabric.materialId)!.note}
            </p>
          )}
          <NumField label="Repeat width (real)" mm={project.fabric.repeatWidthMm} unit={unit} min={10} max={2000} help="Measure one full repeat of the print across the fabric. The photo is scaled so one image width equals this." testId="f-repeat" onChange={(mm) => update((p) => ((p.fabric.repeatWidthMm = mm), p), `Repeat width ${f(mm)}`)} />
          <p className="sub">Repeat height {f((project.fabric.repeatWidthMm * (asset?.heightPx ?? 1)) / (asset?.widthPx ?? 1))} (from photo proportions)</p>
          <div className="seg" role="group" aria-label="Print direction">
            {(['warp', 'weft'] as const).map((d) => (
              <button key={d} className={project.fabric.direction === d ? 'on' : ''} onClick={() => update((p) => ((p.fabric.direction = d), p), d === 'warp' ? 'Print along grain' : 'Print across grain')}>
                {d === 'warp' ? 'Along grain' : 'Across grain'}
              </button>
            ))}
          </div>
          <NumField label="Rotation" mm={project.fabric.rotationDeg} unit={unit} raw="deg" min={-180} max={180} onChange={(n) => update((p) => ((p.fabric.rotationDeg = n), p), 'Print rotation')} />
          <NumField label="Offset across" mm={project.fabric.offsetXMm} unit={unit} min={-2000} max={2000} onChange={(n) => update((p) => ((p.fabric.offsetXMm = n), p), 'Print offset')} />
          <NumField label="Offset down" mm={project.fabric.offsetYMm} unit={unit} min={-2000} max={2000} onChange={(n) => update((p) => ((p.fabric.offsetYMm = n), p), 'Print offset')} />
          <label className="field">
            <span className="field-label">Drape (fabric type)</span>
            <select value={project.fabric.presetId} data-testid="f-preset" onChange={(e) => update((p) => ((p.fabric.presetId = e.target.value), p), `Drape: ${e.target.value}`)}>
              {FABRIC_PRESETS.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
          <p className="sub">{fabricPhysics.note} Approximated: weight, bending stiffness, stretch resistance, friction. Not modelled: warp/weft differences, shear, fabric thickness.</p>
          <h3>Trims</h3>
          <div className="trim-choice">
            <span className="trim-swatch" style={{ backgroundImage: `url("${trimChoice.asset.dataUrl}")` }} />
            <span className="lname">
              {trimChoice.asset.name.split(' · ')[0]}
              <small>
                {trimChoice.asset.name.split(' · ')[1] ? `${trimChoice.asset.name.split(' · ')[1]} · ` : ''}
                {f(trimChoice.widthMm)} wide
              </small>
            </span>
            <button onClick={() => setLibTab('trim')} data-testid="choose-trim">Choose trim…</button>
          </div>
          {trimSpots.map(({ pid, edges, where }) => {
            const mine = project.trims.filter((t) => t.pieceId === pid && edges.includes(t.edgeId));
            const on = mine.length > 0;
            const piece = pattern.pieces.find((x) => basePieceId(x.id) === pid);
            const bb = piece ? bounds(piece.edges.flatMap((e) => e.points)) : null;
            const width = Math.round(Math.min(trimChoice.widthMm, bb ? 0.3 * Math.min(bb.maxX - bb.minX, bb.maxY - bb.minY) : trimChoice.widthMm));
            return (
              <label key={`${pid}.${edges.join()}`} className="check" data-testid={`trim-${pid}-${edges[0]}`}>
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() =>
                    update((p) => {
                      if (on) p.trims = p.trims.filter((t) => !(t.pieceId === pid && edges.includes(t.edgeId)));
                      else {
                        p.assets[trimChoice.asset.id] = trimChoice.asset;
                        for (const edgeId of edges) p.trims.push({ id: newId('t'), assetId: trimChoice.asset.id, pieceId: pid, edgeId, widthMm: width });
                      }
                      return p;
                    }, `${on ? 'Removed trim from' : `Added ${trimChoice.asset.name} on`} ${where}`)
                  }
                />
                <span className="trim-spot">
                  {where[0].toUpperCase() + where.slice(1)}
                  {on && <small>{findAsset(mine[0].assetId)?.name ?? 'trim'}</small>}
                </span>
              </label>
            );
          })}
          {project.trims.some((t) => t.assetId !== trimChoice.asset.id) && (
            <button
              onClick={() =>
                update((p) => {
                  p.assets[trimChoice.asset.id] = trimChoice.asset;
                  for (const t of p.trims) t.assetId = trimChoice.asset.id;
                  return p;
                }, `Trims: all in ${trimChoice.asset.name}`)
              }
            >
              Use {trimChoice.asset.name.split(' · ')[0]} on every trimmed edge
            </button>
          )}
        </>
      );
    }
    if (s.kind === 'piece') {
      const piece = pattern.pieces.find((x) => basePieceId(x.id) === s.id)!;
      const fill = project.pieceFabrics[s.id];
      return (
        <>
          <h2>{PIECE_NAMES[s.id]}</h2>
          <p className="sub">
            {(() => {
              const pr = printablePieces(pattern).find((x) => x.id === s.id);
              const n = pr?.cutQuantity ?? 1;
              return `Cut ${n}${pr?.mirror === 'mirror-pair' ? ' (a mirrored pair)' : ''}`;
            })()}{' '}
            {pattern.pieces.filter((x) => basePieceId(x.id) === s.id).length === 1 && piece.name !== PIECE_NAMES[s.id] ? `(${piece.name})` : ''} · {piece.edges.length} edges · {piece.notches.length} notches
          </p>
          <label className="check">
            <input type="checkbox" checked={!hiddenPieces.has(s.id)} onChange={() => togglePiece(s.id)} /> Show on the cutting mat
          </label>
          <h3>Fabric</h3>
          {fill ? (
            <>
              <p>
                Cut from <b>{project.assets[fill.assetId]?.name ?? fill.assetId}</b> (Fabric Fill).
              </p>
              <NumField label="Repeat width (real)" mm={fill.repeatWidthMm} unit={unit} min={10} max={2000} onChange={(mm) => update((p) => ((p.pieceFabrics[s.id].repeatWidthMm = mm), p), `${PIECE_NAMES[s.id]} repeat width ${f(mm)}`)} />
              <button onClick={() => onFill(s.id, true)}>Use the main fabric</button>
            </>
          ) : (
            <p className="sub">Main fabric. Pick Fabric Fill (F) and click this piece to cut it from another fabric.</p>
          )}
          <h3>Seams on this piece</h3>
          <ul className="seams">
            {diagnostics.seams
              .filter((x) => pattern.seams.find((sm) => sm.id === x.seamId && (basePieceId(sm.a.piece) === s.id || basePieceId(sm.b.piece) === s.id)))
              .map((x) => (
                <li key={x.seamId} className={x.ok ? '' : 'bad'}>
                  {x.name}: {f(x.lengthA)} / {f(x.lengthB)}
                </li>
              ))}
          </ul>
        </>
      );
    }
    if (s.kind === 'alteration') {
      const a = project.alterations.find((x) => x.id === s.id);
      if (!a) return <p className="sub">This alteration was removed.</p>;
      const keys = Object.keys(a.deltas);
      const unused = garment.params.filter((i) => !keys.includes(i.key) && i.group !== 'allowance' && i.group !== 'style' && (!garment.paramShown || garment.paramShown(i.key, design)));
      return (
        <>
          <h2>Alteration layer</h2>
          <p className="sub">An adjustment on top of the block. Hide it to compare, merge it into the block to keep it, or delete it.</p>
          <label className="field">
            <span className="field-label">Name</span>
            <input value={a.name} onChange={(e) => setAlteration(a.id, (x) => (x.name = e.target.value), 'Renamed alteration', `name-${a.id}`)} data-testid="alt-name" />
          </label>
          <label className="check">
            <input type="checkbox" checked={a.visible} onChange={() => toggleAlteration(a.id)} /> Visible (applied to the pattern)
          </label>
          <h3>Changes</h3>
          {keys.map((k) => (
            <div key={k} className="delta">
              <NumField
                label={paramLabel(k, garment)}
                mm={a.deltas[k] ?? 0}
                unit={unit}
                signed
                testId={`alt-${k}`}
                onChange={(mm) => setAlteration(a.id, (x) => (x.deltas[k] = mm), `${a.name}: ${paramLabel(k, garment)} ${fs(mm)}`)}
              />
              <span className="sub">
                block {f(project.garment[k])} → {f(design[k])}
              </span>
            </div>
          ))}
          {unused.length > 0 && (
            <select
              value=""
              aria-label="Add a change"
              onChange={(e) => {
                const k = e.target.value;
                if (k) setAlteration(a.id, (x) => (x.deltas[k] = 0), `${a.name}: added ${paramLabel(k, garment)}`);
              }}
            >
              <option value="">Add a change…</option>
              {unused.map((i) => (
                <option key={i.key} value={i.key}>
                  {i.label}
                </option>
              ))}
            </select>
          )}
          <div className="row">
            <button
              onClick={() => {
                update((p) => {
                  const layer = p.alterations.find((x) => x.id === a.id)!;
                  p.garment = mergeIntoBlock(resolveAutoParams(projectGarment(p), p.client.measurements, p.garment, [layer]), layer, projectGarment(p).params);
                  p.alterations = p.alterations.filter((x) => x.id !== a.id);
                  return p;
                }, `Merged "${a.name}" into the block`);
                setSelection({ kind: 'block' });
              }}
              data-testid="merge-alteration"
              disabled={hasShape(a)}
              title={hasShape(a) ? 'Freehand points stay as a layer: the block is drafted from numbers, so it cannot hold them' : 'Like Merge Down: the change becomes part of the block'}
            >
              Merge into block
            </button>
            <button onClick={deleteSelected}>Delete layer</button>
          </div>
          <Dims />
        </>
      );
    }
    if (s.kind === 'motif') {
      const m = project.motifs.find((x) => x.id === s.id);
      if (!m) return <p className="sub">This motif was removed.</p>;
      return (
        <>
          <h2>{project.assets[m.assetId]?.name ?? m.assetId}</h2>
          <p className="sub">Motif on the {m.pieceId}. Drag its dashed circle with Reshape (V) to move it.</p>
          <label className="check">
            <input type="checkbox" checked={!m.hidden} onChange={() => setMotif(m.id, (x) => (x.hidden = !x.hidden), m.hidden ? 'Showed motif' : 'Hid motif')} /> Visible
          </label>
          <NumField label="Across from centre" mm={m.x} unit={unit} min={-600} max={600} testId={`motif-x-${m.id}`} onChange={(n) => setMotif(m.id, (x) => (x.x = n), 'Motif moved')} />
          <NumField label="Down from shoulder" mm={m.y} unit={unit} min={-100} max={1800} testId={`motif-y-${m.id}`} onChange={(n) => setMotif(m.id, (x) => (x.y = n), 'Motif moved')} />
          <NumField label="Width" mm={m.widthMm} unit={unit} min={10} max={800} onChange={(n) => setMotif(m.id, (x) => (x.widthMm = n), 'Motif resized')} />
          <label className="field">
            <span className="field-label">Colourway</span>
            {paletteSelect(project.assets[m.assetId]?.recipe?.paletteId ?? '', (id) => recolourMotif(m.id, id), 'motif-colourway')}
          </label>
          <NumField label="Rotation" mm={m.rotationDeg} unit={unit} raw="deg" min={-180} max={180} onChange={(n) => setMotif(m.id, (x) => (x.rotationDeg = n), 'Motif rotated')} />
          <button onClick={deleteSelected}>Delete motif</button>
        </>
      );
    }
    if (s.kind === 'node') return nodeInspector(s.piece, s.key);
    if (s.kind === 'edge') return edgeInspector(s.piece, s.edge);
    if (s.kind === 'dart') return dartInspector(s.piece, s.id);
    const t = project.trims.find((x) => x.id === s.id);
    if (!t) return <p className="sub">This trim was removed.</p>;
    return (
      <>
        <h2>{project.assets[t.assetId]?.name ?? t.assetId}</h2>
        <p className="sub">
          Trim along the {t.pieceId} {t.edgeId}.
        </p>
        <NumField label="Width" mm={t.widthMm} unit={unit} min={5} max={120} onChange={(n) => update((p) => ((p.trims.find((x) => x.id === t.id)!.widthMm = n), p), 'Trim width')} />
        <button onClick={deleteSelected}>Remove trim</button>
      </>
    );
  };

  const pieceTitle = (base: string) => (PIECE_NAMES[base] ?? base).toLowerCase();
  const edgeLabel = (id: string) => EDGE_NAMES[id] ?? id;
  const shownPieceOf = (base: string) => pattern.pieces.find((x) => basePieceId(x.id) === base && !isLeftTwin(x.id))!;

  function nodeInspector(base: string, key: string) {
    const n = nodes[base]?.flat().find((x) => x.key === key);
    const pc = basePattern.pieces.find((x) => basePieceId(x.id) === base)!;
    if (!n) return <p className="sub">This point was removed.</p>;
    const name = nodeName(pc, key);
    const E = shownPieceOf(base).edges;
    const i = E.findIndex((e) => e.id === n.edgeId);
    const adj = n.kind === 'corner' ? [E[(i - 1 + E.length) % E.length], E[i]] : [E[i]];
    const smooth = !!(n.hin || n.hout);
    return (
      <>
        <h2 style={{ textTransform: 'capitalize' }}>{name}</h2>
        <p className="sub">
          Point on the {pieceTitle(base)}. {shapeOpts.mirror ? 'Mirrored to the other half. ' : ''}
          {shapeOpts.link && seamPartners(basePattern, base).size ? `Seam points move with the matching seam on the ${[...seamPartners(basePattern, base).keys()].map((x) => pieceTitle(x)).join(' and ')} (Alt-drag: this piece only).` : ''}
        </p>
        <NumField key={`x-${base}-${key}`} label="Across from centre line" mm={n.p.x} unit={unit} testId="node-x" onChange={(mm) => shapeOnce(`Moved the ${name}`, (layer) => moveNode(layer, basePattern, base, key, v(mm - n.p.x, 0), shapeOpts))} />
        <NumField key={`y-${base}-${key}`} label="Down from shoulder line" mm={n.p.y} unit={unit} testId="node-y" onChange={(mm) => shapeOnce(`Moved the ${name}`, (layer) => moveNode(layer, basePattern, base, key, v(0, mm - n.p.y), shapeOpts))} />
        <h3>Lines meeting here</h3>
        <ul className="seams">
          {adj.map((e) => (
            <li key={e.id}>
              <a href="#" onClick={(ev) => (ev.preventDefault(), setSelection({ kind: 'edge', piece: base, edge: e.id }))}>
                {edgeLabel(e.id)}
              </a>
              : {f(edgeLength(e))}
            </li>
          ))}
        </ul>
        <div className="row">
          <button onClick={() => shapeOnce(`${name}: made ${smooth ? 'sharp' : 'smooth'}`, (layer) => toggleSmooth(layer, basePattern, base, key, shapeOpts, nodes[base]))} data-testid="toggle-smooth">
            {smooth ? 'Make a sharp corner' : 'Make a smooth curve'}
          </button>
          {n.kind !== 'corner' && <button onClick={deleteSelected}>Delete point</button>}
        </div>
        <p className="sub">Arrow keys nudge this point by 1 mm, Shift + arrow by 10 mm.</p>
      </>
    );
  }

  function dartInspector(base: string, id: string) {
    const d = findDart(shapesAll, base, id);
    if (!d) return <p className="sub">This dart was removed.</p>;
    const pc = basePattern.pieces.find((x) => basePieceId(x.id) === base)!;
    const line = shapePiece(pc, shapesAll[base]).edges.find((x) => x.id === d.edgeId);
    const L = line ? polylineLength(line.points) : 1;
    const nm = edgeLabel(d.edgeId).toLowerCase();
    const twin = findDart(shapesAll, base, id.endsWith('m') ? id.slice(0, -1) : `${id}m`);
    const set = (label: string, patch: Parameters<typeof updateDart>[3]) => editDart(base, id, `Dart: ${label}`, (s) => updateDart(s, base, id, patch));
    const shown = shownPieceOf(base).edges.find((x) => x.id === d.edgeId);
    return (
      <>
        <h2>Dart</h2>
        <p className="sub">
          On the {nm} of the {pieceTitle(base)}
          {twin ? ', with its mirror on the other half' : ''}. Fold it on the centre and stitch from the line to the point; the cutting line goes straight across it.
        </p>
        <NumField key={`dp-${id}`} label="Centre, from the start of the line" mm={Math.round(d.t * L * 10) / 10} unit={unit} min={0} max={L} testId="dart-pos" onChange={(mm) => set('moved along the line', { t: mm / L })} />
        <NumField key={`dw-${id}`} label="Width at the line" mm={d.width} unit={unit} min={DART_LIMITS.width[0]} max={DART_LIMITS.width[1]} testId="dart-width" onChange={(mm) => set(`width ${f(mm)}`, { width: mm })} />
        <NumField key={`dl-${id}`} label="Length to the point" mm={d.length} unit={unit} min={DART_LIMITS.length[0]} max={DART_LIMITS.length[1]} testId="dart-length" onChange={(mm) => set(`length ${f(mm)}`, { length: mm })} />
        <NumField key={`da-${id}`} label="Tilt from square to the line" mm={d.angle} unit={unit} raw="deg" min={DART_LIMITS.angle[0]} max={DART_LIMITS.angle[1]} testId="dart-angle" onChange={(deg) => set(`tilted ${deg}°`, { angle: deg })} />
        {shown && (
          <p className="sub">
            The {nm} now sews to {f(edgeLength(shown))} ({f(L - edgeLength(shown))} taken up by {dartsOf(shapesAll, base).filter((x) => x.edgeId === d.edgeId).length > 1 ? 'its darts' : 'the dart'}). If it sews to another piece, true it up in the line's properties.
          </p>
        )}
        <div className="row">
          <button onClick={() => setSelection({ kind: 'edge', piece: base, edge: d.edgeId })} data-testid="dart-line">
            Line properties
          </button>
          <button onClick={deleteSelected} data-testid="dart-delete">
            Delete dart
          </button>
        </div>
        <p className="sub">With the Dart tool (D), drag the diamond at the point to lengthen or tilt the dart.</p>
      </>
    );
  }

  function edgeInspector(base: string, edgeId: string) {
    const piece = shownPieceOf(base);
    const e = piece.edges.find((x) => x.id === edgeId);
    if (!e) return <p className="sub">This line is not on the pattern now.</p>;
    const lists = nodes[base];
    const bp = basePattern.pieces.find((x) => basePieceId(x.id) === base)!;
    const i = bp.edges.findIndex((x) => x.id === edgeId);
    const startKey = lists[i][0].key;
    const endKey = lists[(i + 1) % lists.length][0].key;
    const straight = lists[i].length === 1 && !lists[i][0].hout && !lists[(i + 1) % lists.length][0].hin;
    const L = edgeLength(e);
    // darts fold away part of the line: exact lengths are set on the sewn length
    const take = Math.max(0, shapedEdgeLength(basePattern, shapesAll, base, edgeId) - L);
    const lineDarts = dartsOf(shapesAll, base).filter((d) => d.edgeId === edgeId);
    const instance = piece.id;
    const seam = pattern.seams.find((sm) => (sm.a.piece === instance && sm.a.edge === edgeId) || (sm.b.piece === instance && sm.b.edge === edgeId));
    const partner = seam && (seam.a.piece === instance && seam.a.edge === edgeId ? seam.b : seam.a);
    const partnerLen = partner ? edgeLength(pattern.pieces.find((x) => x.id === partner.piece)!.edges.find((x) => x.id === partner.edge)!) : null;
    const ch = { x: e.points[e.points.length - 1].x - e.points[0].x, y: e.points[e.points.length - 1].y - e.points[0].y };
    const chL = Math.hypot(ch.x, ch.y) || 1;
    const outward = v(ch.y / chL, -ch.x / chL);
    const nm = edgeLabel(edgeId);
    return (
      <>
        <h2>{nm}</h2>
        <p className="sub">
          Line on the {pieceTitle(base)}, from the {nodeName(bp, startKey)} to the {nodeName(bp, endKey)}. Measured on the sewing line.
        </p>
        <NumField key={`len-${base}-${edgeId}`} label="Sewing length" mm={L} unit={unit} min={5} max={3000} testId="edge-length" onChange={(mm) => shapeOnce(`${nm} set to ${f(mm)}`, (layer, others) => setEdgeLength(layer, others, basePattern, base, edgeId, mm + take, edgeAnchor, shapeOpts))} />
        <div className="seg" role="group" aria-label="Which end stays fixed">
          <button className={edgeAnchor === 'start' ? 'on' : ''} onClick={() => setEdgeAnchor('start')} title="This end stays where it is">
            Keep {nodeName(bp, startKey)}
          </button>
          <button className={edgeAnchor === 'end' ? 'on' : ''} onClick={() => setEdgeAnchor('end')} title="This end stays where it is">
            Keep {nodeName(bp, endKey)}
          </button>
        </div>
        {straight && (
          <NumField key={`ang-${base}-${edgeId}`} label="Angle from horizontal" mm={Math.round(edgeAngle(e.points) * 10) / 10} unit={unit} raw="deg" min={-180} max={180} testId="edge-angle" onChange={(deg) => shapeOnce(`${nm} turned to ${deg}°`, (layer, others) => setEdgeAngle(layer, others, basePattern, base, edgeId, deg, edgeAnchor, shapeOpts))} />
        )}
        <NumField key={`mv-${base}-${edgeId}`} label="Move out (parallel)" mm={0} unit={unit} signed testId="edge-move" help="Positive moves the line outwards (longer or wider), negative inwards. The ends move with it." onChange={(mm) => shapeOnce(`${nm} moved ${fs(mm)}`, (layer) => moveEdge(layer, basePattern, base, edgeId, v(outward.x * mm, outward.y * mm), shapeOpts))} />
        {partner && partnerLen !== null && (
          <>
            <h3>Sews to</h3>
            <p>
              {edgeLabel(partner.edge)} on the {basePieceId(partner.piece)}: <b>{f(partnerLen)}</b>{' '}
              {Math.abs(partnerLen - L) <= 2 ? <span className="ok">lengths match</span> : <span className="warn">differs by {f(Math.abs(partnerLen - L))}</span>}
            </p>
            {Math.abs(partnerLen - L) > 0.05 && (
              <button onClick={() => shapeOnce(`Trued the ${nm.toLowerCase()} to ${f(partnerLen)}`, (layer, others) => setEdgeLength(layer, others, basePattern, base, edgeId, partnerLen + take, edgeAnchor, shapeOpts))} data-testid="true-up">
                True up to {f(partnerLen)}
              </button>
            )}
          </>
        )}
        {(() => {
          // the matching seam on the other piece (front side seam <-> back side seam), and whether it follows
          const partners = [...seamPartners(basePattern, base)].filter(([, edges]) => edges.has(edgeId)).map(([other]) => other);
          const followsSleeve = edgeId.startsWith('armhole') && basePattern.pieces.some((x) => basePieceId(x.id) === 'sleeve');
          if (!partners.length && !followsSleeve) return null;
          const ids = shapeOpts.mirror && mirrorEdgeId(edgeId) !== edgeId ? [edgeId, mirrorEdgeId(edgeId)] : [edgeId];
          const own = (shapeOpts.unlinked ?? []).includes(edgeId);
          const together = shapeOpts.link && !own;
          const what = partners.length ? `the ${partners.map((x) => pieceTitle(x)).join(' and ')} ${nm.toLowerCase()}` : 'the sleeve head';
          return (
            <>
              <h3>Matching seam</h3>
              <div className="seg link-seg" role="group" aria-label="How this seam moves">
                <button
                  className={together ? 'on' : ''}
                  data-testid="seam-together"
                  onClick={() => setShapeOpts({ ...shapeOpts, link: true, unlinked: (shapeOpts.unlinked ?? []).filter((x) => !ids.includes(x)) })}
                  title={`Moving this seam moves ${what} the same way, so they still sew together`}
                >
                  🔗 With {partners.length ? partners.map((x) => pieceTitle(x)).join(' and ') : 'sleeve'}
                </button>
                <button
                  className={together ? '' : 'on'}
                  data-testid="seam-own"
                  onClick={() => setShapeOpts({ ...shapeOpts, unlinked: [...new Set([...(shapeOpts.unlinked ?? []), ...ids])] })}
                  title="Only this seam moves"
                >
                  On its own
                </button>
              </div>
              <p className="sub">
                {together ? `Edits here also move ${what}.` : `Edits here move only this ${nm.toLowerCase()}; ${what} stays.`} Hold Alt while dragging to do the other for one drag.
              </p>
            </>
          );
        })()}
        <h3>Darts</h3>
        {lineDarts.length > 0 && (
          <ul className="seams">
            {lineDarts.map((d) => (
              <li key={d.id}>
                <a href="#" onClick={(ev) => (ev.preventDefault(), setSelection({ kind: 'dart', piece: base, id: d.id }))}>
                  Dart {f(d.width)} wide, {f(d.length)} long
                </a>
              </li>
            ))}
          </ul>
        )}
        <button onClick={() => addDartOn(base, edgeId)} data-testid="add-dart">
          Add a dart here
        </button>
        <p className="sub">Drag the line on the mat to move it parallel; hold Shift to move it freely. Use the Seam Pen to add points and curves, and the Dart tool (D) to click darts in anywhere.</p>
      </>
    );
  }

  function Dims() {
    const D = pattern.dimensions;
    // only the sizes this garment has (a skirt on its own has no chest)
    const rows: [string, number | undefined, string?][] = [
      ['Finished length', D.totalLength ?? D.length, 'dim-length'],
      ['Finished chest', D.finishedChest, 'dim-chest'],
      ['Neck opening', D.neckOpeningPerimeter],
      ['Side slit', D.sideSlit],
      ...(D.skirtLength ? ([['Skirt length', D.skirtLength], ['Skirt hem round', D.skirtHemWidth]] as [string, number][]) : []),
    ];
    const shown = rows.filter(([, val]) => Number.isFinite(val) && (val! > 0 || pattern.pieces.length > 0));
    if (!pattern.pieces.length) return <p className="sub">No pieces yet: finished sizes appear when you add a part.</p>;
    return (
      <div className="dims">
        {shown.map(([label, val, id]) => (
          <div key={label}>
            {label} <b data-testid={id}>{f(val!)}</b>
          </div>
        ))}
      </div>
    );
  }

  // ---------- menu bar, workflow stages and command palette ----------
  const stage: StageId = tab === 'print' ? 'print' : workspace;
  const goStage = (s: StageId) => {
    if (s === 'print') return setTab('print');
    setTab('studio');
    setWorkspace(s);
    if (s === 'measure') setSelection({ kind: 'client' });
    if (s === 'fit' && workspace !== 'fit') setTool('warp');
    // Fit shows the mirror large in the dock; the other stages show Properties there
    setTopTab(s === 'fit' ? 'mirror' : 'props');
    if (s === 'fit') setDockCollapsed(false);
  };
  const seamProblems = diagnostics.problems.length;
  const cutCount = printablePieces(pattern).length;
  const stages: Stage[] = [
    {
      id: 'measure',
      label: 'Measure',
      keys: 'Ctrl+1',
      tone: mProblems.length ? 'warn' : 'ok',
      status: mProblems.length ? `${mProblems.length} to check` : `${project.client.name}`,
      hint: 'Take the client\'s measurements. Everything is drafted from them.',
    },
    {
      id: 'design',
      label: 'Design',
      keys: 'Ctrl+2',
      tone: pattern.pieces.length === 0 ? 'idle' : seamProblems ? 'warn' : 'ok',
      status: pattern.pieces.length === 0 ? 'Blank canvas' : seamProblems ? `${seamProblems} seam problem${seamProblems > 1 ? 's' : ''}` : `${diagnostics.seams.length} seams match`,
      hint: 'Shape the pattern on the cutting mat: parts, lines, darts, fabric and motifs.',
    },
    {
      id: 'fit',
      label: 'Fit',
      keys: 'Ctrl+3',
      tone: mesh.vertexCount === 0 ? 'idle' : paused ? 'idle' : !simInfo || simInfo.s.phase !== 'settled' ? 'busy' : 'ok',
      status: mesh.vertexCount === 0 ? 'Nothing to drape' : paused ? 'Paused' : !simInfo ? 'Starting…' : simInfo.s.phase === 'sewing' ? 'Sewing…' : simInfo.s.posing ? 'Changing pose…' : simInfo.s.phase === 'settled' ? 'Draped on the avatar' : 'Settling…',
      hint: 'A big fitting mirror, with Fit Warp to pin in or let out where it drapes wrong.',
    },
    {
      id: 'print',
      label: 'Cut & print',
      keys: 'Ctrl+4',
      tone: cutCount ? 'ok' : 'idle',
      status: cutCount ? `${cutCount} pieces to cut` : 'Nothing to cut',
      hint: 'Print the pattern at full size, tiled on A4, and the tech sheet for the workroom.',
    },
  ];
  // ---------- panels: floating mirror, pop-out window, collapsible columns ----------
  const mirrorAt: 'float' | 'dock' | 'window' = mirrorMode === 'window' ? 'window' : stage === 'fit' || mirrorMode === 'dock' ? 'dock' : 'float';
  const setMirror = (m: 'float' | 'dock' | 'window') => {
    if (m === 'float' && stage === 'fit') setWorkspace('design');
    setMirrorMode(m);
    setMirrorHidden(false);
    if (m === 'dock') setTopTab('mirror');
    if (m !== 'window') {
      try {
        localStorage.setItem('scarcies.mirror', m);
      } catch {
        // remembered for this session only
      }
    }
  };
  const startMirrorDrag = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const panel = (e.currentTarget as HTMLElement).closest('.float-mirror') as HTMLElement | null;
    const table = panel?.parentElement;
    if (!panel || !table) return;
    const pr = panel.getBoundingClientRect();
    const tr = table.getBoundingClientRect();
    const dx = e.clientX - pr.left;
    const dy = e.clientY - pr.top;
    const move = (ev: PointerEvent) =>
      setMirrorPos({
        x: Math.min(Math.max(ev.clientX - tr.left - dx, -pr.width + 80), tr.width - 80),
        y: Math.min(Math.max(ev.clientY - tr.top - dy, 0), tr.height - 40),
      });
    const up = () => (window.removeEventListener('pointermove', move), window.removeEventListener('pointerup', up));
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    e.preventDefault();
  };
  // the slid-out dock closes when you work somewhere else
  useEffect(() => {
    if (!flyout) return;
    const down = (e: MouseEvent) => !(e.target as HTMLElement).closest?.('.dockcol, .panel-strip, .lib-overlay, .palette-overlay, .menu-pop') && setFlyout(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setFlyout(false);
    window.addEventListener('mousedown', down);
    window.addEventListener('keydown', esc);
    return () => (window.removeEventListener('mousedown', down), window.removeEventListener('keydown', esc));
  }, [flyout]);
  const top: 'props' | 'mirror' = mirrorAt === 'dock' && topTab === 'mirror' ? 'mirror' : 'props';
  type PaneId = 'props' | 'mirror' | 'layers' | 'history';
  const paneOn = (k: PaneId) => dockShown && !focusMode && (k === 'props' || k === 'mirror' ? top === k : bottomTab === k);
  /** bring a panel into view: its tab in the dock, sliding the dock out when it is collapsed */
  const revealPane = (k: PaneId, toggle = false) => {
    setFocusMode(false);
    if (k === 'mirror' && mirrorAt !== 'dock') {
      if (mirrorAt === 'float') setMirrorHidden((h) => (toggle ? !h : false));
      return;
    }
    const wasOn = paneOn(k);
    if (k === 'mirror') setMirrorHidden(false);
    setDockShown(true);
    if (k === 'props' || k === 'mirror') setTopTab(k);
    else setBottomTab(k);
    if (dockCollapsed) setFlyout((f) => !(toggle && f && wasOn));
  };
  const dragSize = (e: React.PointerEvent, kind: 'width' | 'split') => {
    const col = (e.currentTarget as HTMLElement).closest('.dockcol') as HTMLElement | null;
    if (!col) return;
    const r = col.getBoundingClientRect();
    const x0 = e.clientX;
    const w0 = r.width;
    const fitMirror = workspace === 'fit' && top === 'mirror';
    const setS = fitMirror ? setFitSplit : setSplit;
    let last = kind === 'width' ? w0 : fitMirror ? fitSplit : split;
    const move = (ev: PointerEvent) => {
      last = kind === 'width' ? Math.round(Math.min(Math.max(w0 + (x0 - ev.clientX), 220), Math.min(640, window.innerWidth * 0.5))) : Math.min(Math.max((ev.clientY - r.top) / r.height, 0.15), 0.85);
      kind === 'width' ? setDockW(last) : setS(last);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      document.body.classList.remove('resizing');
      try {
        localStorage.setItem(kind === 'width' ? 'scarcies.dockW' : fitMirror ? 'scarcies.dockSplitFit' : 'scarcies.dockSplit', String(last));
      } catch {
        // remembered for this session only
      }
    };
    document.body.classList.add('resizing');
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    e.preventDefault();
  };
  const dockOpen = dockShown && !focusMode;
  const studioClass = [
    'studio',
    `stage-${workspace}`,
    tab === 'print' ? 'hidden' : '',
    dockOpen ? '' : 'no-dock',
    dockCollapsed ? 'dock-collapsed' : '',
    dockCollapsed && flyout ? 'fly' : '',
    (mirrorHidden && mirrorAt !== 'dock') || focusMode ? 'hide-mirror' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const dockWidth = stage === 'fit' ? `max(${dockW}px, 40vw)` : `${dockW}px`;
  const studioStyle = { ['--dock' as string]: !dockOpen || dockCollapsed ? '0px' : dockWidth, ['--dock-w' as string]: dockWidth } as React.CSSProperties;
  const zoomKey = (key: string) => window.dispatchEvent(new KeyboardEvent('keydown', { key }));
  const mainAsset = project.assets[project.fabric.assetId] ?? BUNDLED_ASSETS.find((a) => a.id === project.fabric.assetId);
  const fillFabric = fabricAssets.find((a) => a.id === fillAsset);
  const LIB_NAMES: [LibTab, string, string?][] = [
    ['material', 'Fabrics and materials…', 'Ctrl+L'],
    ['print', 'Prints…'],
    ['motif', 'Motifs…'],
    ['embroidery', 'Embroidery…'],
    ['trim', 'Trims…'],
    ['palette', 'Colour palettes…'],
  ];
  const focusMeasurement = (key: string) => {
    goStage('measure');
    const g = MEASUREMENT_BY_KEY[key as keyof typeof MEASUREMENT_BY_KEY]?.group;
    if (g && g !== 'main') setOpenMeasure(g);
    // the field must be on screen to take the cursor
    revealPane('props');
    // wait for the stage, the panel and (for an optional one) its group to render: a slow machine takes more than a frame
    const t0 = performance.now();
    const tryFocus = () => {
      const el = document.querySelector(`[data-testid="m-${key}"]`);
      const input = (el?.tagName === 'INPUT' ? el : el?.querySelector('input')) as HTMLInputElement | null;
      if (input && input.getClientRects().length) {
        input.focus();
        input.select();
        if (document.activeElement === input) return;
      }
      if (performance.now() - t0 < 1500) setTimeout(tryFocus, 30);
    };
    setTimeout(tryFocus, 30);
  };
  // ---------- learning ----------
  const viewMirror = (vw: 'front' | 'side' | 'back') => {
    fitting.current?.setView(vw);
    if (vw !== 'front') learned('mirror:view');
  };
  const openLearn = (t: LearnTab = learnTab, term: string | null = null) => {
    setLearnTab(t);
    setLearnTerm(term);
    setLearnOpen(true);
    if (term) learned('glossary:open');
    if (!progress.seen) setProgress({ ...progress, seen: true });
  };
  const startLesson = (id: string) => (setLessonId(id), openLearn('lessons'));
  /** a fresh project for a lesson that needs a particular garment, on the same client */
  const practice = (g: GarmentType) => {
    const t = BUNDLED_TEMPLATES.find((x) => x.garmentType === g);
    if (!t) return;
    const p = newProjectFromTemplate(t, BUNDLED_ASSETS, fullProject.client.name);
    p.client = structuredClone(fullProject.client);
    p.name = `Practice ${t.name.toLowerCase()}`;
    replaceProject(p, `Practice ${t.name}`);
    setPath(null);
    setDirty(false);
    goStage('design');
  };
  /** "Show me" in a lesson step */
  const learnAction = (a: LearnAction) => {
    const [kind, arg] = a.split(':') as [string, string];
    if (kind === 'stage') goStage(arg as StageId);
    else if (kind === 'tool') (goStage(stage === 'design' || stage === 'fit' ? stage : 'design'), setTool(arg as ToolId));
    else if (kind === 'select') (goStage(arg === 'client' ? 'measure' : 'design'), revealPane('props'), setSelection({ kind: arg as 'client' | 'block' | 'fabric' }));
    else if (kind === 'open' && arg === 'parts') setPartsTab('build');
    else if (kind === 'open' && arg === 'outfits') setPartsTab('outfits');
    else if (kind === 'open' && arg === 'library') setLibTab('material');
    else if (kind === 'open' && arg === 'seams') (goStage(stage === 'print' ? 'design' : stage), setSeamsOpen(true));
    else if (kind === 'focus') focusMeasurement(arg);
  };
  const learnNow = useMemo(
    () => (learnOpen ? learnState(project, { stage, tool, selection: selection.kind, seams: diagnostics.seams.length, seamProblems: diagnostics.problems.length, events: learnEvents }) : null),
    [learnOpen, project, stage, tool, selection.kind, diagnostics, learnEvents],
  );
  // ---------- practice, assignments and the student worksheet ----------
  /** an edit to the whole project (not one garment of an ensemble), as one History step */
  const updateTop = (fn: (p: Project) => void, label: string, key?: string) => {
    setHistory((h) => {
      const cur = cloneProject(h.entries[h.index].state);
      fn(cur);
      return historyPush(h, cur, label, key);
    });
    setDirty(true);
  };
  const assignment = fullProject.assignment;
  // an assignment is about the main (outer) garment: it is marked on that, not on the garment tab that is open
  const mainView = useMemo(() => (active === 0 ? project : partView(fullProject, 0)), [active, project, fullProject]);
  const mainPattern = useMemo(() => (active === 0 ? pattern : draftProject(mainView)), [active, pattern, mainView]);
  const assignmentState = useMemo(() => {
    if (!assignment || !learnOpen) return null;
    const d = active === 0 ? diagnostics : diagnose(mainPattern);
    return learnState(mainView, { stage, tool, selection: selection.kind, seams: d.seams.length, seamProblems: d.problems.length, events: learnEvents });
  }, [assignment, learnOpen, active, diagnostics, mainPattern, mainView, stage, tool, selection.kind, learnEvents]);
  const studentNow = assignment?.student ?? progress.student ?? { name: '', group: '' };
  const startExercise = (ex: Exercise) => {
    replaceProject(exerciseProject(ex, BUNDLED_ASSETS, progress.student), `Exercise: ${ex.title}`);
    setPath(null);
    setDirty(false);
    goStage(ex.criteria.some((c) => c.kind === 'measurement' || c.kind === 'unit') ? 'measure' : 'design');
    openLearn('practice');
    setNotice({ kind: 'info', text: `Exercise: ${ex.title}. Read the brief in the Learn panel, do the work, then press Check my work.` });
  };
  const setStudent = (st: { name: string; group: string }) => {
    setProgress({ ...progress, student: st });
    if (assignment && !assignment.submittedAt) updateTop((p) => (p.assignment!.student = { ...st }), 'Student name', 'student-name');
  };
  const saveWorksheet = async () => {
    const lessonsDone = LESSONS.filter((l) => (progress.done[l.id]?.length ?? 0) >= l.steps.length).map((l) => l.title);
    // marked on the main garment, whichever garment tab is open
    const g = assignmentState ? gradeAssignment(assignment!, assignmentState) : undefined;
    const sheets = worksheet({ project: mainView, pattern: mainPattern, grade: g, lessonsDone, student: studentNow, date: new Date().toISOString().slice(0, 10) });
    const who = studentNow.name.replace(/[^\w\- ]+/g, '').trim();
    const name = `${(assignment?.title ?? project.name).replace(/[^\w\- ,]+/g, '').trim() || 'worksheet'}${who ? ` - ${who}` : ''} - worksheet.pdf`;
    try {
      const written = await saveBytes(name, buildPdf(sheets, { title: `${assignment?.title ?? project.name}: student worksheet` }), { name: 'PDF', extensions: ['pdf'] }, 'application/pdf');
      if (written) setNotice({ kind: 'info', text: `Saved the worksheet ${written}` });
    } catch (e) {
      setNotice({ kind: 'error', text: `Worksheet failed: ${(e as Error).message}` });
    }
  };
  const handIn = async () => {
    if (!assignment) return;
    if (!studentNow.name.trim()) {
      setNotice({ kind: 'warn', text: 'Type your name in the Learn panel before handing in, so your teacher knows whose work it is.' });
      return;
    }
    const at = new Date().toISOString();
    const next = cloneProject(fullProject);
    next.assignment = { ...structuredClone(assignment), student: { ...studentNow }, submittedAt: at };
    const file = `${assignment.title} - ${studentNow.name}`.replace(/[^\w\- ,]+/g, '').trim();
    try {
      const written = await saveBytes(`${file}.scarcies`, serializeProject(next, BUNDLED_ASSETS), PROJECT_FILTER, 'application/json', null);
      if (!written) return;
      setHistory((h) => historyPush(h, next, 'Handed in'));
      if (isDesktop()) setPath(written);
      setDirty(false);
      setNotice({ kind: 'info', text: `Handed in: saved ${written}. Give this file to your teacher, with the worksheet PDF if they ask for one.`, action: { label: 'Worksheet PDF', run: saveWorksheet } });
    } catch (e) {
      setNotice({ kind: 'error', text: `Hand in failed: ${(e as Error).message}` });
    }
  };
  const makeAssignment = async (a: Assignment, startFrom: 'block' | 'design') => {
    const p = cloneProject(fullProject);
    if (startFrom === 'block') {
      p.garment = { ...garmentDef(p.template.garment).defaults, ...(BUNDLED_TEMPLATES.find((t) => t.id === p.template.id)?.garment ?? {}) };
      p.alterations = [];
      p.pieceFabrics = {};
      for (const part of p.parts ?? []) part.alterations = [];
    }
    p.fittings = [];
    p.assignment = a;
    p.name = a.title;
    const file = a.title.replace(/[^\w\- ,]+/g, '').trim() || 'assignment';
    try {
      const written = await saveBytes(`${file}.scarcies`, serializeProject(p, BUNDLED_ASSETS), PROJECT_FILTER, 'application/json', null);
      if (written) setNotice({ kind: 'info', text: `Saved the assignment ${written}. Give it to your students: it opens with the brief and its ${a.criteria.length} checks in the Learn panel. Your own project is unchanged.` });
    } catch (e) {
      setNotice({ kind: 'error', text: `Saving the assignment failed: ${(e as Error).message}` });
    }
  };
  const beginner = progress.mode === 'beginner';
  const setMode = (mode: 'beginner' | 'pro') => {
    setProgress({ ...progress, mode });
    setNotice({ kind: 'info', text: mode === 'beginner' ? 'Beginner mode: the main tools only, each explained as you pick it. Tailoring words are underlined; hover one for its meaning. Switch to Pro in Help or the Learn panel for every tool.' : 'Pro mode: every tool on the rail.' });
  };
  const termLinks = useMemo(() => ({ openTerm: (id: string) => termById(id) && openLearnRef.current('glossary', id) }), []);
  const openLearnRef = useRef(openLearn);
  openLearnRef.current = openLearn;
  const commandList: Command[] = [
    // File
    { id: 'file.new', group: 'File', label: 'New…', keys: 'Ctrl+N', global: true, hint: 'Start from a template, an outfit or one of your blocks', run: () => setNewOpen(true) },
    { id: 'file.open', group: 'File', label: 'Open…', keys: 'Ctrl+O', global: true, run: openProject },
    { id: 'file.save', group: 'File', label: 'Save', keys: 'Ctrl+S', bind: false, run: () => saveProject(false) },
    { id: 'file.saveAs', group: 'File', label: 'Save as…', keys: 'Ctrl+Shift+S', bind: false, run: () => saveProject(true) },
    { id: 'file.saveBlock', group: 'File', label: 'Save as workshop block…', keywords: 'template house reuse', run: () => (goStage('design'), setSelection({ kind: 'block' }), setBlockForm({ name: `${garment.name}, ${project.client.name}`, note: '', keepClient: true })) },
    { id: 'file.importFabric', group: 'File', label: 'Import fabric photo…', keywords: 'image picture ankara', run: importFabric },
    // Edit
    { id: 'edit.undo', group: 'Edit', label: history.index > 0 ? `Undo ${history.entries[history.index].label}` : 'Undo', keys: 'Ctrl+Z', bind: false, enabled: canUndo(history), run: undo },
    { id: 'edit.redo', group: 'Edit', label: canRedo(history) ? `Redo ${history.entries[history.index + 1].label}` : 'Redo', keys: 'Ctrl+Y', bind: false, enabled: canRedo(history), run: redo },
    { id: 'edit.delete', group: 'Edit', label: 'Delete selected', keys: 'Delete', bind: false, enabled: ['alteration', 'motif', 'trim', 'dart', 'node'].includes(selection.kind), keywords: 'remove', run: deleteSelected },
    { id: 'edit.newAlteration', group: 'Edit', label: 'New alteration layer', keywords: 'layer', run: () => (goStage('design'), newAlteration()) },
    { id: 'edit.newFreehand', group: 'Edit', label: 'New freehand layer', keywords: 'layer shape draw', run: () => (goStage('design'), newFreehandLayer()) },
    { id: 'app.palette', group: 'Edit', label: 'Find a command…', keys: 'Ctrl+K, Ctrl+Shift+P', global: true, palette: false, keywords: 'search palette', run: () => setPaletteOpen(true) },
    // Garment
    { id: 'garment.client', group: 'Garment', label: 'Client measurements', keywords: 'body size', run: () => goStage('measure') },
    { id: 'garment.block', group: 'Garment', label: 'Garment block and design', keywords: 'style length ease', run: () => (goStage('design'), setSelection({ kind: 'block' })) },
    { id: 'garment.fabric', group: 'Garment', label: 'Fabric, motifs and trims', keywords: 'cloth', run: () => (goStage('design'), setSelection({ kind: 'fabric' })) },
    { id: 'garment.parts', group: 'Garment', label: 'Parts library…', keys: 'Ctrl+B', keywords: 'neckline collar sleeve skirt build', run: () => setPartsTab('build') },
    { id: 'garment.outfits', group: 'Garment', label: 'Outfits from parts…', keywords: 'senator kaba boubou', run: () => setPartsTab('outfits') },
    ...PART_CHOICES.map((c) => ({ id: `wear.${c.type}`, group: 'Garment', label: `Wear with ${c.name.toLowerCase()}`, keywords: 'ensemble add layer', run: () => wearWith(c.type) })),
    { id: 'garment.seams', group: 'Garment', label: seamProblems ? `Seam check (${seamProblems} problem${seamProblems > 1 ? 's' : ''})` : 'Seam check', keywords: 'match length', run: () => setSeamsOpen(true) },
    // Library
    ...LIB_NAMES.map(([t, label, keys]) => ({ id: `lib.${t}`, group: 'Library', label, keys, run: () => setLibTab(t) })),
    // Tools
    ...TOOL_ORDER.map((id) => {
      const t = TOOLS.find((x) => x.id === id)!;
      return { id: `tool.${t.id}`, group: 'Tools', label: t.name, keys: t.key, bind: false, checked: tool === t.id, keywords: `${t.like} ${t.workroom}`, hint: t.workroom, run: () => (tab === 'print' && goStage('design'), setTool(t.id)) };
    }),
    // View
    ...stages.map((s) => ({ id: `stage.${s.id}`, group: 'View', label: s.id === 'print' ? 'Cut & print' : `${s.label} workspace`, keys: s.keys, checked: stage === s.id, hint: s.hint, keywords: 'stage workflow', run: () => goStage(s.id) })),
    { id: 'view.zoomIn', group: 'View', label: 'Zoom in', keys: '+', bind: false, enabled: tab === 'studio', run: () => zoomKey('+') },
    { id: 'view.zoomOut', group: 'View', label: 'Zoom out', keys: '-', bind: false, enabled: tab === 'studio', run: () => zoomKey('-') },
    { id: 'view.fit', group: 'View', label: 'Fit pattern to window', keys: '0', bind: false, enabled: tab === 'studio', run: () => zoomKey('0') },
    ...(['front', 'side', 'back'] as const).map((vw) => ({ id: `mirror.${vw}`, group: 'View', label: `Mirror: ${vw} view`, keywords: '3d avatar camera', run: () => viewMirror(vw) })),
    ...POSES.map((ps) => ({ id: `pose.${ps.id}`, group: 'View', label: `Pose: ${ps.label}`, checked: poseId === ps.id, hint: ps.hint, keywords: 'mannequin avatar stance arms hands down walking 3d', run: () => setPose(ps.id) })),
    { id: 'sim.pause', group: 'View', label: 'Pause the drape', checked: paused, keywords: 'simulation cloth 3d', run: () => { const next = !paused; setPaused(next); fitting.current?.pause(next); } },
    { id: 'view.ghost', group: 'View', label: 'Show the original block', checked: showGhost, keywords: 'ghost outline', run: () => setShowGhost((x) => !x) },
    { id: 'mirror.window', group: 'View', label: 'Mirror in its own window', checked: mirrorAt === 'window', keywords: 'pop out second screen 3d', run: () => setMirror(mirrorAt === 'window' ? 'float' : 'window') },
    { id: 'mirror.float', group: 'View', label: 'Mirror floating over the mat', checked: mirrorAt === 'float', keywords: '3d', run: () => setMirror('float') },
    { id: 'mirror.dock', group: 'View', label: 'Mirror docked in the panel column', checked: mirrorAt === 'dock', keywords: '3d', run: () => setMirror('dock') },
    { id: 'panel.dock', group: 'View', label: 'Panel dock', checked: dockOpen, keywords: 'panels sidebar', run: () => (setFocusMode(false), setDockShown((x) => (focusMode ? true : !x))) },
    { id: 'panel.collapse', group: 'View', label: 'Collapse panels to icons', checked: dockCollapsed, keywords: 'slide out compact', run: () => (setDockCollapsed((c) => !c), setFlyout(false)) },
    { id: 'panel.inspector', group: 'View', label: 'Properties', checked: paneOn('props'), keywords: 'inspector panel', run: () => revealPane('props') },
    { id: 'panel.mirror', group: 'View', label: 'Fitting mirror', checked: mirrorAt === 'dock' ? paneOn('mirror') : mirrorAt === 'window' || !mirrorHidden, keywords: '3d panel', run: () => revealPane('mirror', true) },
    { id: 'panel.layers', group: 'View', label: 'Layers', checked: paneOn('layers'), keywords: 'panel', run: () => revealPane('layers') },
    { id: 'panel.history', group: 'View', label: 'History', checked: paneOn('history'), keywords: 'panel undo', run: () => revealPane('history') },
    {
      id: 'view.focus',
      group: 'View',
      label: 'Focus on the cutting mat',
      keys: 'Tab',
      checked: focusMode,
      keywords: 'hide panels fullscreen',
      bindWhen: () => {
        const a = document.activeElement;
        return !a || a === document.body || !!a.closest('.mat-wrap');
      },
      run: () => (goStage(stage === 'print' ? 'design' : stage), setFocusMode((x) => !x)),
    },
    // Help
    { id: 'help.learn', group: 'Help', label: 'Learn: guided lessons…', keys: 'Ctrl+Shift+L', global: true, keywords: 'student lesson tutorial course teach school', hint: 'Short lessons you do in the app; each step checks your work', run: () => (learnOpen ? setLearnOpen(false) : openLearn('lessons')) },
    { id: 'help.glossary', group: 'Help', label: 'Glossary of tailoring terms…', keywords: 'words meaning definition ease dart grain student', run: () => openLearn('glossary') },
    { id: 'help.practice', group: 'Help', label: 'Practice exercises and assignments…', keywords: 'student exercise homework class teacher marking', run: () => openLearn('practice') },
    { id: 'file.worksheet', group: 'File', label: 'Student worksheet PDF…', keywords: 'student class teacher marking hand in', hint: 'One page with your name, the checks, measurements, alterations and lessons done', run: saveWorksheet },
    { id: 'help.beginner', group: 'Help', label: 'Beginner mode', checked: beginner, keywords: 'student simple learning fewer tools', hint: 'The main tools only, each explained as you pick it', run: () => setMode(beginner ? 'pro' : 'beginner') },
    ...LESSONS.map((l, i) => ({ id: `lesson.${l.id}`, group: 'Lessons', label: `Lesson ${i + 1}: ${l.title}`, hint: l.summary, keywords: 'learn student tutorial', browse: false, run: () => startLesson(l.id) })),
    { id: 'help.shortcuts', group: 'Help', label: 'Keyboard shortcuts', keys: 'F1, ?', run: () => setSheetOpen(true) },
    { id: 'help.about', group: 'Help', label: 'About Scarcies Studio', run: () => setNotice({ kind: 'info', text: 'Scarcies Studio: pattern drafting, 3D fitting and full-size printing for West African dressmaking. Works offline; your files stay on this computer.' }) },
    // palette only: start something new, snap on a part, jump to a measurement or a piece
    ...BUNDLED_TEMPLATES.map((t) => ({ id: `new.${t.id}`, group: 'New', label: `New ${t.name.toLowerCase()}`, hint: t.description, keywords: 'template start', browse: false, run: () => newProject(t.id) })),
    ...OUTFITS.map((o) => ({ id: `new.outfit.${o.id}`, group: 'New', label: `New outfit: ${o.name}`, hint: o.note, keywords: `outfit ${o.region} ${o.who}`, browse: false, run: () => newProject(`outfit:${o.id}`) })),
    ...blocks.blocks.map((b) => ({ id: `new.block.${b.id}`, group: 'New', label: `New from block ${b.name}`, hint: b.note, keywords: 'workshop block', browse: false, run: () => newProject(`block:${b.id}`) })),
    ...GARMENT_PARTS.map((x) => ({ id: `part.${x.id}`, group: 'Parts', label: `Add ${x.name.toLowerCase()}`, hint: x.note, keywords: `part ${x.category} ${x.seenIn.join(' ')}`, browse: false, run: () => (goStage('design'), snapPart(x)) })),
    ...MEASUREMENT_INFO.map((m) => ({ id: `measure.${m.key}`, group: 'Measurements', label: `${m.label}: ${isTaken(project.client.measurements, m.key) ? f(project.client.measurements[m.key]!) : 'not taken'}`, hint: m.how, keywords: 'measurement measure body', browse: false, run: () => focusMeasurement(m.key) })),
    ...printablePieces(pattern).map((pc) => ({ id: `piece.${pc.id}`, group: 'Pieces', label: `Select ${pc.name.toLowerCase()}`, keywords: 'piece pattern', browse: false, run: () => (goStage('design'), setSelection({ kind: 'piece', id: pc.id })) })),
    ...project.alterations.map((a) => ({ id: `layer.${a.id}`, group: 'Layers', label: `Select layer ${a.name}`, keywords: 'layer alteration', browse: false, run: () => (goStage('design'), setSelection({ kind: 'alteration', id: a.id })) })),
  ];
  const mirrorPanel = (
          <section className={`dock mirror at-${mirrorAt}`} aria-label="Fitting mirror" data-testid="mirror">
            <header onPointerDown={mirrorAt === 'float' ? startMirrorDrag : undefined}>
              <h2>Fitting mirror</h2>
              <span className="views">
                <button onClick={() => { const next = !paused; setPaused(next); fitting.current?.pause(next); }} title="Pause or resume the cloth simulation">
                  {paused ? '▶' : '❚❚'}
                </button>
                {(['front', 'side', 'back'] as const).map((v) => (
                  <button key={v} onClick={() => viewMirror(v)}>
                    {v[0].toUpperCase() + v.slice(1)}
                  </button>
                ))}
                <select
                  className="pose-pick"
                  value={poseId}
                  onChange={(e) => setPose(e.target.value)}
                  disabled={!figured.fit}
                  title={figured.fit ? poseDef.hint : 'Poses need a realistic mannequin: pick a body type under Measure > Mannequin'}
                  aria-label="Mannequin pose"
                  data-testid="mirror-pose"
                >
                  {POSES.map((ps) => (
                    <option key={ps.id} value={ps.id}>
                      {ps.label}
                    </option>
                  ))}
                </select>
                <span className="mh-sep" />
                {mirrorAt !== 'window' && (
                  <button className="mh-icon" onClick={() => setMirror(mirrorAt === 'float' ? 'dock' : 'float')} title={mirrorAt === 'float' ? 'Dock in the panel column' : 'Float over the cutting mat'} aria-label={mirrorAt === 'float' ? 'Dock the mirror' : 'Float the mirror'} data-testid="mirror-dock">
                    {mirrorAt === 'float' ? '⇥' : '⧉'}
                  </button>
                )}
                <button className="mh-icon" onClick={() => setMirror(mirrorAt === 'window' ? 'float' : 'window')} title={mirrorAt === 'window' ? 'Bring the mirror back into the app' : 'Open the mirror in its own window (put it on a second screen)'} aria-label={mirrorAt === 'window' ? 'Bring the mirror back' : 'Pop the mirror out to its own window'} data-testid="mirror-popout">
                  {mirrorAt === 'window' ? '⤓' : '⤢'}
                </button>
                {mirrorAt === 'float' && (
                  <button className="mh-icon" onClick={() => setMirrorHidden(true)} title="Hide the mirror (View > Fitting mirror brings it back)" aria-label="Hide the mirror">
                    ×
                  </button>
                )}
              </span>
            </header>
            <FittingRoom ref={fitting} mesh={mesh} initial={initial} body={body} mannequin={mannequinView} pose={figured.fit ? poseId : 'fitting'} fabric={fabricPhysics} baked={bakedAll} applied={applied} headwear={headwear} paused={paused} onStats={(st, ms) => setSimInfo({ s: st, ms })} />
            <details className="approx">
              <summary>What the avatar and cloth approximate</summary>
              {figured.fit ? (
                <p>
                  Mannequin: a {figured.fit.figure.sex === 'female' ? 'woman' : 'man'}, {figured.fit.figure.label.toLowerCase()} body type, from MakeHuman's open (CC0) human model with its African features. It is sized to the measurements: height, and a tape round the hip, waist and chest reads the entered girths; shoulder width, neck, arm length and head are matched too. The body type sets the shape (bust, seat, belly, posture); heights in between follow the body type's proportions. The cloth rests on this surface. Not modelled: asymmetry, soft tissue squashing under tight cloth. Garments are sewn on with the arms held out at {project.avatar.armAngleDeg}° so sleeves can settle; the figure then moves into the chosen pose ({poseDef.label.toLowerCase()}) and the cloth goes with it, turning at the shoulders, elbows, wrists, hips, knees and ankles (the spine and head stay upright).
                </p>
              ) : (
                <p>
                  Avatar is generated from height, chest, waist, hip, neck, shoulder width and arm length. Torso sections are rounded rectangles with the entered girths; depth is estimated. Body heights are fixed proportions of height. Not modelled: bust shape, posture, belly, seat, asymmetry. Arms are held out at {project.avatar.armAngleDeg}° so sleeves can settle.
                </p>
              )}
              <p>Cloth: position-based solver with stretch, bending, sewing, gravity, body collisions, friction and cloth-to-cloth contact (point against surface, so very tight creases can still pinch through). An ensemble drapes all its garments together in the outer garment's fabric preset.</p>
            </details>
          </section>
  );
  const commandMap = new Map(commandList.map((c) => [c.id, c]));
  const MENUS: Menu[] = [
    { id: 'file', label: 'File', mnemonic: 'F', items: ['file.new', 'file.open', '-', 'file.save', 'file.saveAs', 'file.saveBlock', '-', 'file.importFabric', '-', 'stage.print', 'file.worksheet'] },
    { id: 'edit', label: 'Edit', mnemonic: 'E', items: ['edit.undo', 'edit.redo', '-', 'edit.delete', '-', 'edit.newAlteration', 'edit.newFreehand', '-', 'app.palette'] },
    { id: 'garment', label: 'Garment', mnemonic: 'G', items: ['garment.client', 'garment.block', 'garment.fabric', '-', 'garment.parts', 'garment.outfits', { label: 'Wear with', items: PART_CHOICES.map((c) => `wear.${c.type}`) }, '-', 'garment.seams'] },
    { id: 'library', label: 'Library', mnemonic: 'L', items: LIB_NAMES.map(([t]) => `lib.${t}`) },
    { id: 'tools', label: 'Tools', mnemonic: 'T', items: TOOL_ORDER.flatMap((id, i) => (i === 4 || i === 7 ? ['-', `tool.${id}`] : [`tool.${id}`])) },
    {
      id: 'view',
      label: 'View',
      mnemonic: 'V',
      items: ['stage.measure', 'stage.design', 'stage.fit', 'stage.print', '-', 'view.zoomIn', 'view.zoomOut', 'view.fit', '-', { label: 'Fitting mirror', items: ['mirror.window', 'mirror.float', 'mirror.dock', '-', 'mirror.front', 'mirror.side', 'mirror.back', '-', 'sim.pause'] }, { label: 'Mannequin pose', items: POSES.map((ps) => `pose.${ps.id}`) }, 'view.ghost', '-', 'panel.inspector', 'panel.mirror', 'panel.layers', 'panel.history', '-', 'panel.dock', 'panel.collapse', 'view.focus'],
    },
    { id: 'help', label: 'Help', mnemonic: 'H', items: ['help.learn', 'help.practice', 'help.glossary', 'help.beginner', '-', 'help.shortcuts', 'app.palette', '-', 'help.about'] },
  ];
  const overlayOpen = paletteOpen || newOpen || sheetOpen || !!libTab || !!partsTab;
  useHotkeys(commandList, overlayOpen, pushRecent);
  const initials = project.client.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';

  const toggleAlteration = (id: string) => {
    const a = project.alterations.find((x) => x.id === id);
    if (a) setAlteration(id, (x) => (x.visible = !x.visible), `${a.visible ? 'Hid' : 'Showed'} "${a.name}"`);
  };
  const togglePiece = (id: string) =>
    setHiddenPieces((h) => {
      const n = new Set(h);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });

  return (
    <TermProvider value={termLinks}>
    <div className={`app ${beginner ? 'mode-beginner' : ''}`}>
      <header className="chrome">
        <div className="titlebar">
          <div className="brand">
            <span className="logo" aria-hidden>
              ◆
            </span>
            Scarcies Studio
          </div>
          <MenuBar menus={MENUS} commands={commandMap} onRan={pushRecent} />
          <div className="doc-title">
            <input className="project-name" value={project.name} onChange={(e) => update((p) => ({ ...p, name: e.target.value }), 'Project name', 'project-name')} aria-label="Project name" />
            {dirty ? (
              <span className="dirty" title="Unsaved changes (Ctrl+S saves)">
                unsaved
              </span>
            ) : (
              path && <span className="saved">saved</span>
            )}
          </div>
          <button className="cmdk" onClick={() => setPaletteOpen(true)} data-testid="open-palette" title="Search every command, garment, part and measurement">
            <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden>
              <path d="M10.5 4a6.5 6.5 0 110 13 6.5 6.5 0 010-13M15.5 15.5L20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
            <span>Search commands, garments, parts…</span>
            <Kbd keys="Ctrl+K" />
          </button>
        </div>
        <div className="appbar">
          <div className="ab-group">
            <button className="icon" onClick={() => setNewOpen(true)} title="New (Ctrl+N)" aria-label="New" data-testid="new-garment">
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
                <path d="M6 3h8l4 4v14H6zM14 3v4h4M12 10v7M8.5 13.5h7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
              </svg>
            </button>
            <button className="icon" onClick={openProject} title="Open (Ctrl+O)" aria-label="Open">
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
                <path d="M3 7V5h6l2 2h9v3M3 7v12h15l3-9H6l-3 9" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
              </svg>
            </button>
            <button className="icon" onClick={() => saveProject(false)} data-testid="save" title="Save (Ctrl+S)" aria-label="Save">
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
                <path d="M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
              </svg>
            </button>
            <span className="ab-sep" />
            <button className="icon" onClick={undo} disabled={!canUndo(history)} title={canUndo(history) ? `Undo ${history.entries[history.index].label} (Ctrl+Z)` : 'Undo (Ctrl+Z)'} aria-label="Undo">
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
                <path d="M9 7L4 12l5 5M4 12h11a5 5 0 010 10h-3" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <button className="icon" onClick={redo} disabled={!canRedo(history)} title={canRedo(history) ? `Redo ${history.entries[history.index + 1].label} (Ctrl+Y)` : 'Redo (Ctrl+Y)'} aria-label="Redo">
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
                <path d="M15 7l5 5-5 5M20 12H9a5 5 0 000 10h3" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </div>
          <StageBar stages={stages} stage={stage} onStage={goStage} />
          <div className="ab-group right">
            <button className="client-chip" onClick={() => goStage('measure')} title={`${project.client.name}: open the measurements (Ctrl+1)`} data-testid="client-chip">
              <span className="avatar" aria-hidden>
                {initials}
              </span>
              <span className="cc-text">
                <b>{project.client.name}</b>
                <small>
                  {garment.name}
                  {worn.length > 1 ? ` + ${worn.length - 1} worn with it` : ''}
                </small>
              </span>
            </button>
            <button onClick={() => setPartsTab('build')} data-testid="open-parts" title="Garment parts: necklines, collars, sleeves, skirts and more to snap on, and outfits made from them (Ctrl+B)">
              Parts
            </button>
            <button onClick={() => setLibTab('material')} data-testid="open-library" title="Fabrics, prints, motifs and colour palettes (Ctrl+L)">
              Library
            </button>
          </div>
        </div>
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
      <main className={studioClass} style={studioStyle} data-testid="studio">
        <ToolRail
          tool={tool}
          onTool={setTool}
          hidden={beginner && !moreTools ? BEGINNER_HIDDEN : undefined}
          onMore={beginner ? () => setMoreTools((x) => !x) : undefined}
          moreShown={moreTools}
          swatches={{
            main: mainAsset?.dataUrl,
            mainName: mainAsset?.name,
            fill: fillFabric?.dataUrl,
            fillName: fillFabric?.name,
            onMain: () => setLibTab('material'),
            onFill: () => setTool('fill'),
          }}
        />
        <section className="table">
          {mirrorAt === 'float' && (
            <div className="float-mirror" style={mirrorPos ? { left: mirrorPos.x, top: mirrorPos.y, right: 'auto', bottom: 'auto' } : undefined} data-testid="float-mirror">
              {mirrorPanel}
            </div>
          )}
          <div className="table-bar">
          <ToolOptions
            tool={tool}
            fabrics={fabricAssets}
            motifs={motifAssets}
            fillAsset={fillAsset}
            stampAsset={stampAsset}
            stampWidth={stampWidth}
            fmt={f}
            onFillAsset={setFillAsset}
            onStampAsset={setStampAsset}
            onStampWidth={setStampWidth}
            onImportFabric={importFabric}
            palettes={colourBar}
            colourPalette={colourPalette}
            onColourPalette={setColourPalette}
            onOpenLibrary={setLibTab}
            showGhost={showGhost}
            onShowGhost={setShowGhost}
            shapeOpts={shapeOpts}
            onShapeOpts={setShapeOpts}
          />
          <nav className="part-tabs" aria-label="Garments in this ensemble">
            {worn.length > 1 &&
              [...worn].reverse().map((w) => (
                <span key={w.index} className={`part-tab-wrap ${w.index === active ? 'on' : ''}`}>
                  <button className={`part-tab ${w.index === active ? 'on' : ''}`} aria-pressed={w.index === active} onClick={() => (setActivePart(w.index), setSelection({ kind: 'client' }))}>
                    {w.index === 0 ? `${w.name} (outer)` : w.name}
                  </button>
                  {w.index > 0 && (
                    <button className="part-x" onClick={() => takeOff(fullProject.parts![w.index - 1].id)} aria-label={`Remove ${w.name} from the ensemble`} title={`Remove ${w.name} from the ensemble (Undo brings it back)`} data-testid={`part-remove-${fullProject.parts![w.index - 1].id}`}>
                      ×
                    </button>
                  )}
                </span>
              ))}
            <select className="part-add" value="" title={worn.length > 1 ? 'Each garment has its own design, layers, fabric and print. The fitting mirror shows them worn together.' : 'Add trousers, a buba or another garment to design an ensemble, fitted and draped together.'} onChange={(e) => e.target.value && wearWith(e.target.value as GarmentType)} aria-label="Wear another garment with this one" data-testid="add-part">
              <option value="">+ Wear with…</option>
              {PART_CHOICES.map((c) => (
                <option key={c.type} value={c.type}>
                  {c.name}
                </option>
              ))}
            </select>
          </nav>
          </div>
          {pattern.pieces.length === 0 && (
            <div className="empty-mat" data-testid="empty-mat">
              <h2>{garment.id === 'parts' ? 'Blank canvas' : 'Nothing to cut yet'}</h2>
              <p>Start your design with one part. Each is drafted from {project.client.name}'s measurements; add a neckline, sleeves, a collar or a skirt next, then shape any line freehand.</p>
              <div className="empty-starts">
                <button onClick={() => snapParts(['body-drop', 'len-hip', 'sl-short', 'hem-closed'], 'Start: loose top')} data-testid="start-top">
                  <b>Loose top</b>
                  <small>drop shoulder, like a buba</small>
                </button>
                <button onClick={() => snapParts(['body-fitted', 'len-hip', 'sl-none', 'hem-closed'], 'Start: fitted bodice')} data-testid="start-bodice">
                  <b>Fitted bodice</b>
                  <small>shaped to chest, waist, hip</small>
                </button>
                <button onClick={() => snapParts(['body-fitted', 'sl-none', 'sk-aline'], 'Start: dress')} data-testid="start-dress">
                  <b>Dress</b>
                  <small>bodice with a skirt sewn on</small>
                </button>
                <button onClick={() => snapParts(['body-none', 'sk-aline'], 'Start: skirt')} data-testid="start-skirt">
                  <b>Skirt</b>
                  <small>on its own, elastic waist</small>
                </button>
              </div>
              <div className="row">
                <button className="primary" onClick={() => setPartsTab('build')}>
                  Open the parts library
                </button>
                <button onClick={() => setPartsTab('outfits')}>Start from an outfit</button>
              </div>
            </div>
          )}
          <CuttingMat
            pattern={pattern}
            ghost={ghost}
            design={design}
            garment={garment}
            baked={baked}
            bakedUrls={bakedUrls}
            motifs={project.motifs}
            hiddenPieces={hiddenPieces}
            tool={tool}
            unit={unit}
            selection={selection}
            fmt={f}
            onSelect={setSelection}
            onMoveMotif={(id, x, y, key) => setMotif(id, (m) => ((m.x = x), (m.y = y)), 'Moved motif', key)}
            onAlter={onAlter}
            onAlterEnd={onAlterEnd}
            onFill={onFill}
            onStamp={onStamp}
            onColourway={onColourway}
            basePattern={basePattern}
            nodes={nodes}
            shapeOpts={shapeOpts}
            bustApexes={bustApexes(project.client.measurements)}
            onShape={onShape}
            onShapeEnd={onShapeEnd}
            onDart={(base, id, label, patch, dragId) => editDart(base, id, label, (s) => updateDart(s, base, id, patch), dragId)}
          />
        </section>
        <aside className="dockcol" aria-label="Panels">
          <div className="dock-resize" onPointerDown={(e) => dragSize(e, 'width')} title="Drag to make the panels wider or narrower" aria-hidden />
          <section className={`pgroup top ${top === 'mirror' ? 'with-mirror' : ''}`} style={{ flexBasis: `${Math.round((workspace === 'fit' && top === 'mirror' ? fitSplit : split) * 100)}%` }}>
            <nav className="ptabs" role="tablist" aria-label="Properties">
              <button role="tab" aria-selected={top === 'props'} className={top === 'props' ? 'on' : ''} onClick={() => setTopTab('props')} data-testid="tab-properties">
                Properties
              </button>
              {mirrorAt === 'dock' && (
                <button role="tab" aria-selected={top === 'mirror'} className={top === 'mirror' ? 'on' : ''} onClick={() => setTopTab('mirror')} data-testid="tab-mirror">
                  Fitting mirror
                </button>
              )}
              <span className="ptabs-fill" />
              <button className="ptabs-x" onClick={() => (dockCollapsed ? setFlyout(false) : setDockCollapsed(true))} title="Collapse the panels to icons" aria-label="Collapse the panels to icons">
                »
              </button>
            </nav>
            <div className={`inspector ${top === 'props' ? '' : 'pane-off'}`} role="tabpanel" aria-label="Properties" data-testid="inspector">
              {inspector()}
            </div>
            {mirrorAt === 'dock' && <div className={`pane-mirror ${top === 'mirror' ? '' : 'pane-off'}`}>{mirrorPanel}</div>}
          </section>
          <div className="psplit" onPointerDown={(e) => dragSize(e, 'split')} title="Drag to share the height between the panels" aria-hidden />
          <section className="pgroup bottom">
            <nav className="ptabs" role="tablist" aria-label="Layers and history">
              <button role="tab" aria-selected={bottomTab === 'layers'} className={bottomTab === 'layers' ? 'on' : ''} onClick={() => setBottomTab('layers')} data-testid="tab-layers">
                Layers
              </button>
              <button role="tab" aria-selected={bottomTab === 'history'} className={bottomTab === 'history' ? 'on' : ''} onClick={() => setBottomTab('history')} data-testid="tab-history">
                History
              </button>
            </nav>
            <div className={`pane ${bottomTab === 'layers' ? '' : 'pane-off'}`}>
              <LayersPanel
                project={project}
                selection={selection}
                hiddenPieces={hiddenPieces}
                fmtSigned={fs}
                onSelect={setSelection}
                onToggleAlteration={toggleAlteration}
                onToggleMotif={(id) => setMotif(id, (m) => (m.hidden = !m.hidden), 'Motif visibility')}
                onTogglePiece={togglePiece}
                onNewAlteration={newAlteration}
                onNewFreehand={newFreehandLayer}
                pieces={printablePieces(pattern).map((pc) => [pc.id, pc.cutQuantity > 1 ? `${pc.name} ×${pc.cutQuantity}` : pc.name])}
                garment={garment}
              />
            </div>
            <div className={`pane ${bottomTab === 'history' ? '' : 'pane-off'}`}>
              <HistoryPanel
                history={history}
                project={project}
                onGo={(i) => (setHistory((h) => historyGo(h, i)), setDirty(true))}
                onUndo={undo}
                onRedo={redo}
                onSaveFitting={(name) =>
                  update((p) => {
                    p.fittings.push({ id: newId('fit'), name, at: new Date().toISOString(), measurements: structuredClone(p.client.measurements), garment: structuredClone(p.garment), alterations: structuredClone(p.alterations) });
                    return p;
                  }, `Saved fitting "${name}"`)
                }
                onRestoreFitting={(id) => {
                  const fit = project.fittings.find((x) => x.id === id);
                  if (!fit) return;
                  update((p) => {
                    p.client.measurements = structuredClone(fit.measurements);
                    p.garment = structuredClone(fit.garment);
                    p.alterations = structuredClone(fit.alterations);
                    return p;
                  }, `Restored fitting "${fit.name}"`);
                }}
                onDeleteFitting={(id) => update((p) => ((p.fittings = p.fittings.filter((x) => x.id !== id)), p), 'Deleted fitting')}
              />
            </div>
          </section>
        </aside>
        <nav className="panel-strip" aria-label="Panels">
          <button className="ps-collapse" onClick={() => (setFocusMode(false), setDockShown(true), setDockCollapsed((c) => !c), setFlyout(false))} title={dockCollapsed ? 'Expand the panels' : 'Collapse the panels to icons'} aria-label={dockCollapsed ? 'Expand panels' : 'Collapse panels to icons'} data-testid="panels-collapse">
            {dockCollapsed ? '«' : '»'}
          </button>
          {(
            [
              ['props', 'Properties', 'M5 4h14v16H5zM8 8h8M8 12h8M8 16h5'],
              ['mirror', 'Fitting mirror', 'M12 3.5a2 2 0 110 4 2 2 0 110-4M7 9.5h10l-1.5 5h-2l.5 6h-4l.5-6h-2z'],
              ['layers', 'Layers', 'M12 4l9 4.5-9 4.5-9-4.5zM3 12.5l9 4.5 9-4.5M3 16.5l9 4.5 9-4.5'],
              ['history', 'History', 'M4 12a8 8 0 108-8 8 8 0 00-6 2.7M4 4v4h4M12 8v4l3 2'],
            ] as const
          ).map(([k, label, d]) => {
            const shown = k === 'mirror' && mirrorAt !== 'dock' ? mirrorAt === 'window' || (!mirrorHidden && !focusMode) : paneOn(k) && (!dockCollapsed || flyout);
            return (
              <button
                key={k}
                className={`${shown ? 'shown' : ''} ${shown && dockCollapsed && flyout && k !== 'mirror' ? 'on' : ''}`}
                onClick={() => revealPane(k, true)}
                title={`${label}${k === 'mirror' && mirrorAt === 'window' ? ' (in its own window)' : ''}`}
                aria-label={label}
                aria-pressed={shown}
                data-testid={`strip-${k === 'props' ? 'inspector' : k}`}
              >
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
                  <path d={d} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            );
          })}
          <button
            className={`ps-learn ${learnOpen ? 'on' : ''} ${!progress.seen ? 'new' : ''}`}
            onClick={() => (learnOpen ? setLearnOpen(false) : openLearn())}
            title={`Learn: guided lessons and a glossary of tailoring terms (Ctrl+Shift+L)${!progress.seen ? '\nNew: for students and anyone learning to cut and sew.' : ''}`}
            aria-label="Learn"
            aria-pressed={learnOpen}
            data-testid="strip-learn"
          >
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
              <path d={CAP_ICON} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </nav>
        <footer className="statusbar">
          <span className="hint" data-testid="tool-hint">
            <b>{toolInfo.name}:</b> {beginner && <i className="workroom">Like the {toolInfo.workroom.toLowerCase()} in a workroom. </i>}
            {toolInfo.hint}
          </span>
          <span className="seamcheck">
            <button className={diagnostics.problems.length ? 'bad' : 'good'} onClick={() => setSeamsOpen((o) => !o)} data-testid="seam-check">
              {diagnostics.problems.length === 0 ? `✓ ${diagnostics.seams.length} seams match` : `⚠ ${diagnostics.problems.length} seam problem${diagnostics.problems.length > 1 ? 's' : ''}`}
            </button>
            {seamsOpen && (
              <div className="popover" role="dialog" aria-label="Seam check">
                {diagnostics.problems.map((x) => (
                  <p className="warn" key={x}>
                    {x}
                  </p>
                ))}
                <ul className="seams">
                  {diagnostics.seams.map((x) => (
                    <li key={x.seamId} className={x.ok ? '' : 'bad'}>
                      {x.name}: {f(x.lengthA)} / {f(x.lengthB)}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </span>
          <span className="sim-status" data-testid="sim-status">
            {mesh.vertexCount === 0 ? (
              'Nothing to drape yet'
            ) : simInfo ? (
              <>
                <b>{simInfo.s.phase === 'sewing' ? 'Sewing panels…' : simInfo.s.posing ? 'Changing pose…' : simInfo.s.phase === 'settling' ? 'Cloth settling…' : 'Settled'}</b> · seam gap {simInfo.s.maxSeamGap.toFixed(1)} mm · body contact {simInfo.s.maxPenetration < 1 ? 'clear' : `${simInfo.s.maxPenetration.toFixed(1)} mm inside`} · stretch {(simInfo.s.meanStretch * 100).toFixed(1)}% · {simInfo.ms.toFixed(0)} ms/step
              </>
            ) : (
              'Starting simulation…'
            )}
          </span>
        </footer>
      </main>
      {libTab && (
        <LibraryBrowser
          initialTab={libTab}
          user={userLib}
          onUserChange={changeUserLib}
          fmt={f}
          onClose={() => setLibTab(null)}
          onMainFabric={libMainFabric}
          onFillWith={libFillWith}
          onStampWith={libStampWith}
          onPlaceEmbroidery={libPlaceEmbroidery}
          onUseTrim={libUseTrim}
          canPlace={{ neck: !!embroideryPlaces.neck, pocket: !!embroideryPlaces.pocket }}
          onUsePalette={libUsePalette}
          onNotice={(text, kind) => setNotice({ kind: kind ?? 'info', text })}
        />
      )}
      {partsTab && (
        <PartsPanel
          initialTab={partsTab}
          isParts={garment.id === 'parts'}
          garmentName={garment.name}
          clientName={project.client.name}
          design={project.garment}
          pattern={pattern}
          draft={draftWith}
          canWearWith={active === 0}
          onSnap={snapPart}
          onOutfit={useOutfit}
          onClose={() => setPartsTab(null)}
        />
      )}
      {mirrorAt === 'window' && (
        <PopoutWindow
          title={`Fitting mirror - ${project.name}`}
          name="scarcies-mirror"
          onClose={(blocked) => {
            setMirrorMode('float');
            if (blocked) setNotice({ kind: 'warn', text: 'The mirror could not open in its own window here, so it floats over the cutting mat instead. Drag its title bar to move it.' });
          }}
        >
          {mirrorPanel}
        </PopoutWindow>
      )}
      {paletteOpen && <CommandPalette commands={commandList} onClose={() => setPaletteOpen(false)} onRan={pushRecent} />}
      {newOpen && <NewDialog blocks={blocks} onNew={newProject} onClose={() => setNewOpen(false)} />}
      {sheetOpen && (
        <ShortcutSheet
          menus={MENUS}
          commands={commandMap}
          extra={[
            { group: 'On the cutting mat', items: [['Pan (hold)', 'Space'], ['Nudge a point 1 mm', '←'], ['Nudge 10 mm', 'Shift+←']] },
          ]}
          onClose={() => setSheetOpen(false)}
        />
      )}
      {tab === 'print' && <PrintDesk project={project} pattern={pattern} fitting={fitting} baked={baked} onNotice={(t, k) => setNotice({ kind: k ?? 'info', text: t })} onExported={(what) => learned(what === 'pattern' ? 'print:pattern' : 'print:techsheet')} />}
      {learnOpen && learnNow && (
        <LearnPanel
          tab={learnTab}
          onTab={(t) => (setLearnTab(t), setLearnTerm(null))}
          term={learnTerm}
          lessonId={lessonId}
          onLesson={setLessonId}
          state={learnNow}
          progress={progress}
          onProgress={(p) => (p.mode !== progress.mode ? setMode(p.mode) : setProgress(p))}
          onAction={learnAction}
          onPractice={practice}
          dirty={dirty}
          onClose={() => setLearnOpen(false)}
          assignment={assignment}
          assignmentState={assignmentState ?? learnNow}
          onStartExercise={startExercise}
          onStudent={setStudent}
          onHandIn={handIn}
          onWorksheet={saveWorksheet}
          onMakeAssignment={makeAssignment}
        />
      )}
    </div>
    </TermProvider>
  );
}
