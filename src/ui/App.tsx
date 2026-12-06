import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BUNDLED_ASSETS } from '../assets/catalog';
import { BUNDLED_TEMPLATES, Project, newProjectFromTemplate, designParams, projectGarment, serializeProject, parseProject, Asset, Motif, partView, writePartView, wornGarments, draftProject, addPart, removePart, PART_CHOICES, convertToParts, newProjectFromOutfit, retargetTrims, projectFitChecks } from '../core/project';
import { OUTFITS, Outfit, GarmentPart, outfitDesign, withPart, partById, GARMENT_PARTS } from '../core/partsLibrary';
import { PartsPanel } from './PartsPanel';
import type { GarmentType } from '../core/garment';
import { MEASUREMENT_BY_KEY, isTaken, MeasurementGroup, MEASUREMENT_INFO, fmt, validateMeasurements } from '../core/measurements';
import { GarmentParams } from '../core/garment';
import { garmentDef } from '../core/garments';
import { printablePieces } from '../core/kaftan';
import { diagnose } from '../core/pattern';
import { Alteration, History, historyStart, historyPush, historyGo, canUndo, canRedo, newId, visibleShapes, hasShape } from '../core/layers';
import { withDrawn, DrawnPattern, emptyDrawn, isDrawnId, removeDrawnPiece, rectanglePiece } from '../core/drawn';
import { DrawMode } from './DrawTools';
import { Sketchbook } from './sketch/Sketchbook';
import type { SketchBook } from '../core/sketch';
import { bodyGuide } from './app/bodyGuide';
import { ShapeEdits, ShapeOptions, mirrorEdgeId, applyShapes, resolvePiece, trueSleeveToArmholes, moveNode, deleteNode, nodeName, selfIntersects, ResolvedNode, shapePiece, combineShapes } from '../core/shape';
import { v, polylineLength } from '../core/geometry';
import { addDart, updateDart, removeDart, findDart, defaultDart, dartTowards, bustApexes, newDartId } from '../core/darts';
import { ToolId, TOOLS, toolByKey, basePieceId, EDGE_NAMES } from '../core/tools';
import { SimStats } from '../sim/solver';
import { CuttingMat, Selection, AlterDrag, ShapeFn } from './Canvas';
import { ToolRail, LayersPanel, HistoryPanel, ToolOptions, TOOL_ORDER } from './Panels';
import { Stage, StageId, useHotkeys } from './MenuBar';
import { CommandPalette, ShortcutSheet } from './CommandPalette';
import { NewDialog } from './NewDialog';
import { PopoutWindow } from './Popout';
import { Command, pushRecent } from './commands';
import { fmtSigned } from './fields';
import type { FittingRoomHandle } from './FittingRoom';
import { appStore } from '../storage/store';
import { DRAPE_SETTINGS, DrapeQualitySetting, loadQualitySetting, resolveQuality, storeQualitySetting } from '../device/quality';
import { PrintDesk } from './PrintDesk';
import { LearnPanel, LearnTab, TermProvider } from './Learn';
import { LESSONS, LearnAction, LearnEvent, LearnProgress, parseProgress } from '../learn/lessons';
import { learnState } from '../learn/state';
import { termById } from '../learn/glossary';
import { Assignment, EXERCISES, Exercise, grade as gradeAssignment } from '../learn/assignments';
import { exerciseProject } from '../learn/start';
import { worksheet } from '../export/worksheet';
import { buildPdf } from '../export/pdf';
import { openImageFile, openText, saveBytes, isDesktop, autosaveRead, onCloseRequested, closeWindowNow } from '../platform';
import { LibraryBrowser, LibTab } from './LibraryBrowser';
import { PALETTES, Palette, Material, UserLibrary, findPalette, allPalettes, libraryColourway, allPrints, allMotifs } from '../library';
import { recolourAsset, loadUserLibrary, storeUserLibrary, loadBlocks, storeBlocks } from '../library/browser';
import { BlockLibrary, projectFromBlock } from '../core/blocks';
import { useDrape } from './app/useDrape';
import { useClientBook } from './app/useClientBook';
import { useGrading } from './app/useGrading';
import { useCuttingRoom } from './app/useCuttingRoom';
import { useWorkshop } from './app/useWorkshop';
import { useCollections } from './app/useCollections';
import { useCourses } from './app/useCourses';
import { recordScore } from '../learn/courses';
import { MirrorPanel, CLOTH_VIEWS } from './app/MirrorPanel';
import type { ClothView } from './FittingRoom';
import { POSES, poseById } from '../sim/pose';
import { AppHeader } from './app/AppHeader';
import { LIB_NAMES, MENUS } from './app/menus';
import { StatusBar } from './app/StatusBar';
import { PanelStrip, PaneId } from './app/PanelStrip';
import { EmptyMat } from './app/EmptyMat';
import { renderInspector, InspectorCtx } from './inspector';
import { useBakedPieces } from './app/useBakedPieces';
import { textureActions } from './app/textureActions';
import { MirrorTextures } from './app/MirrorTextures';
import { useAutosave } from './app/useAutosave';
import { Recovery, unpackRecovery } from './app/autosave';
import { SaveChangesDialog, RecoveryDialog } from './app/UnsavedDialogs';
import { PROJECT_FILTER, storedNum, cloneProject, startValue, PIECE_NAMES, isLeftTwin, BEGINNER_HIDDEN, trimSpotsOf, embroideryPlacesOf } from './app/helpers';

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
  const [tab, setTab] = useState<'studio' | 'print' | 'sketch'>('studio');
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
  const [selection, setSelection] = useState<Selection>({ kind: 'client' });
  const [tool, setTool] = useState<ToolId>('reshape');
  const [hiddenPieces, setHiddenPieces] = useState<Set<string>>(new Set());
  const [fillAsset, setFillAsset] = useState<string>('fabric:indigo-resist');
  const [stampAsset, setStampAsset] = useState<string>('motif:medallion');
  const [stampWidth, setStampWidth] = useState(140);
  const [showGhost, setShowGhost] = useState(true);
  /** how the mirror shows the cloth, whether pressing on it pulls it, and seam lengths on the mat */
  const [clothView, setClothView] = useState<ClothView>('print');
  const [pullCloth, setPullCloth] = useState(false);
  // the mirror's texture layer drawer, and the piece it shows when nothing on a piece is selected
  const [texDrawer, setTexDrawer] = useState(false);
  const [texPieceState, setTexPiece] = useState('front');
  const [seamLengths, setSeamLengths] = useState(false);
  const [shapeOpts, setShapeOpts] = useState<ShapeOptions>({ mirror: true, link: true });
  // own pieces: how Draw Piece draws, and the client's body chalked on the mat to draw over
  const [drawMode, setDrawMode] = useState<DrawMode>('pen');
  const [showGuide, setShowGuide] = useState(true);
  const [edgeAnchor, setEdgeAnchor] = useState<'start' | 'end'>('start');
  const [paused, setPaused] = useState(false);
  // cloth detail for this device: automatic (phones get a coarser, faster drape), or chosen in View > Fitting mirror
  const [drapeSetting, setDrapeSetting] = useState<DrapeQualitySetting>(loadQualitySetting);
  const drapeQuality = useMemo(() => resolveQuality(drapeSetting), [drapeSetting]);
  const chooseDrape = (v: DrapeQualitySetting) => (setDrapeSetting(v), storeQualitySetting(v));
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
  // the client book and the fabric and price calculator (Clients menu)
  const cbook = useClientBook({ project: fullProject, update, setNotice });
  // grade sizes (Garment menu)
  const grading = useGrading({ project: fullProject, setNotice });
  // the cutting room: marker, spread, bundle tickets (Garment menu)
  const cutroom = useCuttingRoom({ project: fullProject, setNotice });
  // the workshop: job board, people, stock (Clients menu), linked to the client book
  const workshop = useWorkshop({ project: fullProject, book: cbook.book, setBook: cbook.setBook, setNotice });
  // collections: mood boards and seasonal lines, with this design added as a look
  const collections = useCollections({
    project: fullProject,
    currency: cbook.book.currency,
    clientNames: cbook.book.clients.map((c) => c.name),
    snapshot: () => {
      try {
        return fitting.current ? fitting.current.renderViews(480, 640).front.toDataURL('image/png') : null;
      } catch {
        return null;
      }
    },
    setNotice,
  });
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
  const chooseOutfit = (o: Outfit, mode: 'apply' | 'new') => {
    setPartsTab(null);
    learned('parts:outfit');
    if (mode === 'new') {
      if (dirtyRef.current) return guardUnsaved('starting a new project', () => chooseOutfit(o, mode));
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
  /** Draw Piece, Scissors and Sew: the tailor's own pieces belong to the main (outer) garment */
  const onDrawn = (fn: (d: DrawnPattern) => DrawnPattern, label: string, key?: string, select?: Selection) => {
    if (activeRef.current !== 0) {
      setNotice({ kind: 'warn', text: 'Pieces you draw belong to the outer garment. Switch to its tab to draw, cut and sew them.' });
      return;
    }
    learned('drawn:edit');
    update((p) => ({ ...p, drawn: fn(p.drawn ?? emptyDrawn()) }), label, key);
    if (select) setSelection(select);
  };
  /** a length of fabric (115 cm wide, 2 m long) beside the body guide, to cut pieces from with the Scissors */
  const layFabric = () => {
    const g = bodyGuide(project.client.measurements);
    const x0 = g.origin.x + g.halfWidth + 250;
    const others = (projectRef.current.drawn?.pieces ?? []).filter((x) => x.name.startsWith('Fabric')).length;
    const pc = rectanglePiece(others ? `Fabric ${others + 1}` : 'Fabric', v(x0 + others * 1300, 0), v(x0 + others * 1300 + 1150, 2000));
    onDrawn((d) => ({ ...d, pieces: [...d.pieces, { ...pc, dx: -(x0 + others * 1300 + 575), dy: 0 }] }), 'Laid out a length of fabric', undefined, { kind: 'piece', id: pc.id });
    setTool('scissors');
    setNotice({ kind: 'info', text: 'A 115 cm by 2 m length of fabric is on the mat. Cut your pieces from it with the Scissors (X), then delete what is left over.' });
  };
  const shapesAll = useMemo(() => visibleShapes(project.alterations), [project.alterations]);
  const basePattern = useMemo(() => withDrawn(garment.draft(project.client.measurements, design), project.drawn), [project.client.measurements, design, garment, project.drawn]);
  const pattern = useMemo(() => applyShapes(basePattern, shapesAll), [basePattern, shapesAll]);
  // the body chalked on the mat: while drawing your own pieces, and on a mat with only drawn pieces (or none)
  const ownPiecesOnly = pattern.pieces.every((x) => x.drawn);
  const guide = useMemo(
    () => (showGuide && (tool === 'draw' || tool === 'scissors' || tool === 'sew' || ownPiecesOnly) ? bodyGuide(project.client.measurements) : null),
    [showGuide, tool, ownPiecesOnly, project.client.measurements],
  );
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
  const trimSpots = useMemo(() => trimSpotsOf(pattern), [pattern]);
  const [trimChoice, setTrimChoice] = useState<{ asset: Asset; widthMm: number }>(() => ({ asset: BUNDLED_ASSETS.find((a) => a.id === 'trim:gold-braid')!, widthMm: 25 }));
  const diagnostics = useMemo(() => {
    const d = diagnose(pattern);
    return { ...d, problems: [...shapeProblems, ...d.problems] };
  }, [pattern, shapeProblems]);
  const { mannequins, figured, body, mannequinView, mesh, initial, applied, headwear, fabricPhysics } = useDrape(fullProject, worn, DRAPE_SETTINGS[drapeQuality].spacing);
  const poseId = poseById(project.avatar.pose).id;
  const setPose = (id: string) => {
    if (id === poseId) return;
    update((p) => ((p.avatar = { ...p.avatar, pose: id }), p), `Pose: ${poseById(id).label}`);
  };

  const { baked, bakedUrls, bakedAll } = useBakedPieces(project, pattern, worn, active);

  const projectRef = useRef(project);
  projectRef.current = project;
  const fullRef = useRef(fullProject);
  fullRef.current = fullProject;
  const patternRef = useRef(pattern);
  patternRef.current = pattern;
  const selectionRef = useRef(selection);
  selectionRef.current = selection;

  // ---------- file actions ----------
  /** true once the work is on disk (false if the person cancelled the Save dialog or it failed) */
  const sketchFlush = useRef<(() => SketchBook | undefined) | null>(null);
  const saveProject = async (as: boolean): Promise<boolean> => {
    try {
      // strokes from the last half second are still only on the sketch canvases
      const sketches = sketchFlush.current?.();
      const text = serializeProject(sketches ? { ...fullProject, sketches } : fullProject, BUNDLED_ASSETS);
      const safeName = project.name.replace(/[^\w\- ,]+/g, '').trim() || garment.name.toLowerCase().replace(/\s+/g, '-');
      const written = await saveBytes(`${safeName}.scarcies`, text, PROJECT_FILTER, 'application/json', as ? null : path);
      if (written) {
        if (isDesktop()) setPath(written);
        setDirty(false);
        setNotice({ kind: 'info', text: `Saved ${written}` });
        return true;
      }
      return false;
    } catch (e) {
      setNotice({ kind: 'error', text: `Save failed: ${(e as Error).message}. The previous saved version on disk is unchanged.` });
      return false;
    }
  };

  // ---------- unsaved work: autosave, restore after a power cut, Save changes? ----------
  const { saver: autosaver, savedAt: autosavedAt } = useAutosave({
    dirty,
    version: fullProject,
    name: fullProject.name,
    path,
    serialize: () => serializeProject(fullRef.current, BUNDLED_ASSETS),
    onError: (e) => setNotice({ kind: 'warn', text: `Autosave could not keep a recovery copy (${e.message}). Save with Ctrl+S to be safe.` }),
  });
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  /** work left from a session that ended before a save, offered back once at launch */
  const [recovery, setRecovery] = useState<Recovery | null>(null);
  useEffect(() => {
    let alive = true;
    autosaveRead().then(
      (raw) => alive && setRecovery(unpackRecovery(raw)),
      () => {},
    );
    return () => void (alive = false);
  }, []);
  const restoreRecovery = (r: Recovery) => {
    setRecovery(null);
    try {
      loadText(r.text, r.name, r.path);
      setDirty(true);
      setNotice({ kind: 'info', text: `Restored your unsaved work on ${r.name}. Press Ctrl+S to save it${r.path ? ` to ${r.path.split(/[\\/]/).pop()}` : ''}.` });
    } catch (e) {
      setNotice({ kind: 'error', text: `The unsaved work could not be restored: ${(e as Error).message}` });
    }
  };
  const discardRecovery = () => {
    setRecovery(null);
    void autosaver.clean();
  };
  /** Save changes? before something replaces or closes unsaved work */
  const [askSave, setAskSave] = useState<{ doing: string; then(): void } | null>(null);
  const guardUnsaved = (doing: string, then: () => void) => (dirtyRef.current ? setAskSave({ doing, then }) : then());
  const closeApp = async () => {
    await autosaver.clean();
    await closeWindowNow();
  };
  useEffect(
    () =>
      onCloseRequested(() => {
        if (!dirtyRef.current) return false;
        // desktop: keep the window open and ask; browser: the page's own leave prompt
        if (isDesktop()) setAskSave({ doing: 'closing Scarcies Studio', then: () => void closeApp() });
        return true;
      }),
    // closeApp only uses the autosaver, which never changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const loadText = (text: string, name: string, p: string | null) => {
    const { project: loaded, warnings } = parseProject(text);
    replaceProject(loaded, `Opened ${name}`);
    setPath(p);
    setDirty(false);
    if (loaded.assignment) openLearnRef.current('practice');
    setNotice(warnings.length ? { kind: 'warn', text: `Opened ${name} with warnings: ${warnings.join(' ')}` } : { kind: 'info', text: `Opened ${name}` });
  };

  const openGuarded = () => guardUnsaved('opening another project', () => void openProject());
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
  const embroideryPlaces = useMemo(() => embroideryPlacesOf(pattern), [pattern]);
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

  const tex = textureActions(update, setSelection, projectRef, findAsset, () => fabricAssets.find((a) => a.id !== projectRef.current.fabric.assetId) ?? fabricAssets[0]);

  const deleteSelected = () => {
    const s = selectionRef.current;
    if (s.kind === 'texture') tex.remove(s.id);
    else if (s.kind === 'piece' && isDrawnId(s.id)) {
      const pc = projectRef.current.drawn?.pieces.find((x) => x.id === s.id);
      if (pc) update((p) => ({ ...p, drawn: removeDrawnPiece(p.drawn ?? emptyDrawn(), s.id) }), `Deleted ${pc.name}`);
      setSelection({ kind: 'block' });
    } else if (s.kind === 'alteration') {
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
      if (typing || tab !== 'studio' || libTab || partsTab || paletteOpen || newOpen || sheetOpen || cbook.open || grading.open || cutroom.open || workshop.open || collections.open || courses.open) return;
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
      stored: (key: string) => appStore().get(key),
      applied: () => fitting.current?.appliedIds() ?? [],
      pauseSim: (paused: boolean) => fitting.current?.pause(paused),
      pullCloth: (from: [number, number], to: [number, number], holdMs?: number) => fitting.current?.pullCloth(from, to, holdMs) ?? Promise.resolve(false),
      renderViews: (w: number, h: number) => {
        const v = fitting.current!.renderViews(w, h);
        return { front: v.front.toDataURL('image/png'), side: v.side.toDataURL('image/png'), back: v.back.toDataURL('image/png') };
      },
      renderAt: (w: number, h: number, at: [number, number, number], from: [number, number, number]) => fitting.current!.renderAt(w, h, at, from).toDataURL('image/png'),
      history: () => ({ index: history.index, labels: history.entries.map((e) => e.label) }),
      baked: (key: string) => {
        const b = bakedAll.get(key);
        return b ? { relief: !!b.relief, rough: !!b.rough, w: b.canvas.width, h: b.canvas.height } : null;
      },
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

  // ---------- inspector (properties of the selected layer) ----------
  const inspectorCtx: InspectorCtx = {
    project,
    garment,
    design,
    pattern,
    basePattern,
    shapesAll,
    nodes,
    diagnostics,
    mProblems,
    fitNotes,
    openMeasure,
    setOpenMeasure,
    mannequins,
    fabricPhysics,
    fabricAssets,
    trimSpots,
    trimChoice,
    hiddenPieces,
    blocks,
    blockForm,
    shapeOpts,
    edgeAnchor,
    unit,
    f,
    fs,
    update,
    setSelection,
    setNotice,
    setLibTab,
    setPartsTab,
    setBlockForm,
    setShapeOpts,
    setEdgeAnchor,
    changeBlocks,
    clientBook: { linkedName: cbook.linked?.name, open: cbook.openBook, save: cbook.saveToBook, quote: cbook.openQuote },
    newProject,
    importFabric,
    findAsset,
    paletteSelect,
    recolourMain,
    recolourMotif,
    onFill,
    togglePiece,
    toggleAlteration,
    setAlteration,
    setMotif,
    deleteSelected,
    tex,
    shapeOnce,
    editDart,
    addDartOn,
  };
  const inspector = () => renderInspector(inspectorCtx, selection);

  // ---------- menu bar, workflow stages and command palette ----------
  const stage: StageId = tab === 'print' ? 'print' : tab === 'sketch' ? 'sketch' : workspace;
  const goStage = (s: StageId) => {
    if (s === 'print') return setTab('print');
    if (s === 'sketch') return setTab('sketch');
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
  const sketchPages = fullProject.sketches?.pages.length ?? 0;
  const stages: Stage[] = [
    {
      id: 'sketch',
      label: 'Sketch',
      keys: 'Ctrl+0',
      tone: sketchPages ? 'ok' : 'idle',
      status: sketchPages ? `${sketchPages} page${sketchPages > 1 ? 's' : ''}` : 'Blank sketchbook',
      hint: 'Sketch the design first: fashion figures, flats, pencil, marker, fabric prints, layers.',
    },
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
    tab !== 'studio' ? 'hidden' : '',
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
  // a tutorial's "Try it" link opens the studio at a lesson: ./#lesson=<id>
  useEffect(() => {
    const open = () => {
      const m = /^#lesson=([\w-]+)$/.exec(location.hash);
      if (!m || !LESSONS.some((l) => l.id === m[1])) return;
      startLesson(m[1]);
      window.history.replaceState(null, '', location.pathname + location.search);
    };
    open();
    window.addEventListener('hashchange', open);
    return () => window.removeEventListener('hashchange', open);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /** a fresh project for a lesson that needs a particular garment, on the same client */
  const practice = (g: GarmentType) => {
    if (dirtyRef.current) return guardUnsaved('starting the practice garment', () => practice(g));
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
    () => (learnOpen ? learnState(project, { stage: stage === 'sketch' ? 'design' : stage, tool, selection: selection.kind, seams: diagnostics.seams.length, seamProblems: diagnostics.problems.length, events: learnEvents }) : null),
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
    return learnState(mainView, { stage: stage === 'sketch' ? 'design' : stage, tool, selection: selection.kind, seams: d.seams.length, seamProblems: d.problems.length, events: learnEvents });
  }, [assignment, learnOpen, active, diagnostics, mainPattern, mainView, stage, tool, selection.kind, learnEvents]);
  const studentNow = assignment?.student ?? progress.student ?? { name: '', group: '' };
  const startExercise = (ex: Exercise) => {
    if (dirtyRef.current) return guardUnsaved('starting the exercise', () => startExercise(ex));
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
  // courses: lessons and exercises in units, marks kept from Check my work, certificates and the class register
  const courses = useCourses({
    progress,
    onStudent: setStudent,
    onLesson: startLesson,
    onExercise: (id) => {
      const ex = EXERCISES.find((x) => x.id === id);
      if (ex) startExercise(ex);
    },
    setNotice,
  });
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
    { id: 'file.open', group: 'File', label: 'Open…', keys: 'Ctrl+O', global: true, run: openGuarded },
    { id: 'file.save', group: 'File', label: 'Save', keys: 'Ctrl+S', bind: false, run: () => saveProject(false) },
    { id: 'file.saveAs', group: 'File', label: 'Save as…', keys: 'Ctrl+Shift+S', bind: false, run: () => saveProject(true) },
    { id: 'file.saveBlock', group: 'File', label: 'Save as workshop block…', keywords: 'template house reuse', run: () => (goStage('design'), setSelection({ kind: 'block' }), setBlockForm({ name: `${garment.name}, ${project.client.name}`, note: '', keepClient: true })) },
    { id: 'file.importFabric', group: 'File', label: 'Import fabric photo…', keywords: 'image picture ankara', run: importFabric },
    // Edit
    { id: 'edit.undo', group: 'Edit', label: history.index > 0 ? `Undo ${history.entries[history.index].label}` : 'Undo', keys: 'Ctrl+Z', bind: false, enabled: canUndo(history), run: undo },
    { id: 'edit.redo', group: 'Edit', label: canRedo(history) ? `Redo ${history.entries[history.index + 1].label}` : 'Redo', keys: 'Ctrl+Y', bind: false, enabled: canRedo(history), run: redo },
    { id: 'edit.delete', group: 'Edit', label: 'Delete selected', keys: 'Delete', bind: false, enabled: ['alteration', 'motif', 'trim', 'texture', 'dart', 'node'].includes(selection.kind), keywords: 'remove', run: deleteSelected },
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
    ...grading.commands,
    ...cutroom.commands,
    // Clients
    ...cbook.commands,
    ...workshop.commands,
    ...collections.commands,
    ...courses.commands,
    // Library
    ...LIB_NAMES.map(([t, label, keys]) => ({ id: `lib.${t}`, group: 'Library', label, keys, run: () => setLibTab(t) })),
    // Tools
    ...TOOL_ORDER.map((id) => {
      const t = TOOLS.find((x) => x.id === id)!;
      return { id: `tool.${t.id}`, group: 'Tools', label: t.name, keys: t.key, bind: false, checked: tool === t.id, keywords: `${t.like} ${t.workroom}`, hint: t.workroom, run: () => (tab !== 'studio' && goStage('design'), setTool(t.id)) };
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
    { id: 'view.seamLengths', group: 'View', label: 'Seam lengths on the pattern', checked: seamLengths, keywords: 'measure edge length walk seams match', hint: 'Every edge shows its length; seams turn green when they match the piece they are sewn to, red when not', run: () => setSeamLengths((x) => !x) },
    { id: 'mirror.pull', group: 'Fitting mirror', label: 'Pull the cloth', checked: pullCloth, keywords: 'drag fabric drape hand grab adjust', hint: 'Press on the garment in the mirror and drag to move the cloth; let go and it settles', run: () => setPullCloth((x) => !x) },
    { id: 'mirror.layers', group: 'Fitting mirror', label: 'Texture layers in the mirror', checked: texDrawer, keywords: 'texture layer print dye colour topstitch stitching embroidery trim opacity blend relief shine', hint: 'Edit the prints, dyes, topstitching, motifs and trims of each piece beside the 3D garment', run: () => (revealPane('mirror'), setTexDrawer((x) => !x)) },
    { id: 'drape.auto', group: 'Fitting mirror', label: `Drape detail: automatic (${drapeQuality === 'phone' ? 'phone' : 'full'} on this device)`, checked: drapeSetting === 'auto', keywords: 'quality speed slow phone mobile cloth detail', run: () => chooseDrape('auto') },
    { id: 'drape.full', group: 'Fitting mirror', label: 'Drape detail: full', checked: drapeSetting === 'full', keywords: 'quality fine cloth detail', hint: 'Finest cloth; needs a laptop or desktop', run: () => chooseDrape('full') },
    { id: 'drape.phone', group: 'Fitting mirror', label: 'Drape detail: phone (faster)', checked: drapeSetting === 'phone', keywords: 'quality speed slow phone mobile fast', hint: 'Coarser cloth, about 3 times faster; patterns and prints are not affected', run: () => chooseDrape('phone') },
    { id: 'mirror.resew', group: 'Fitting mirror', label: 'Drape again from flat', keywords: 'reset resew simulation', hint: 'Sews the garment on again, undoing any pulling', run: () => fitting.current?.resew() },
    ...CLOTH_VIEWS.map((cv) => ({ id: `cloth.${cv.id}`, group: 'Fitting mirror', label: `Show cloth: ${cv.label.toLowerCase()}`, checked: clothView === cv.id, keywords: `cloth view ${cv.keywords}`, hint: cv.hint, run: () => setClothView(cv.id) })),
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
    ...(isDesktop() ? [] : [{ id: 'help.tutorials', group: 'Help', label: 'Tutorials in 3D…', keywords: 'student lesson tutorial video watch learn sew drape', hint: 'Watch a garment sewn and draped, step by step; opens in a new tab', run: () => void window.open('./tutorial.html', '_blank') }]),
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
  const cutPieces: [string, string][] = printablePieces(pattern).map((pc) => [pc.id, pc.name]);
  const selPiece =
    selection.kind === 'piece'
      ? selection.id
      : selection.kind === 'texture'
        ? project.textureLayers?.find((x) => x.id === selection.id)?.pieceId
        : selection.kind === 'motif'
          ? project.motifs.find((x) => x.id === selection.id)?.pieceId
          : selection.kind === 'trim'
            ? project.trims.find((x) => x.id === selection.id)?.pieceId
            : undefined;
  const texPiece = [selPiece, texPieceState].map((x) => x && basePieceId(x)).find((x) => x && cutPieces.some(([id]) => id === x)) ?? cutPieces[0]?.[0] ?? 'front';
  const showTexPiece = (id: string) => (setTexPiece(id), setSelection({ kind: 'piece', id }));
  // a click on the garment in the mirror: that piece's layers (switching to its garment in an ensemble)
  const pickInMirror = (key: string) => {
    const at = key.indexOf(':');
    const w = at > 0 ? worn.find((x) => x.prefix === key.slice(0, at + 1)) : worn.find((x) => x.index === 0);
    const id = basePieceId(at > 0 ? key.slice(at + 1) : key);
    if (w && w.index !== active) setActivePart(w.index);
    setTexPiece(id);
    setSelection({ kind: 'piece', id });
    setTexDrawer(true);
  };
  const mirrorPanel = (
    <MirrorPanel
      mirrorAt={mirrorAt}
      paused={paused}
      fitting={fitting}
      room={{ mesh, initial, body, mannequin: mannequinView, pose: figured.fit ? poseId : 'fitting', fabric: fabricPhysics, baked: bakedAll, applied, headwear, paused, view: clothView, pull: pullCloth, substeps: DRAPE_SETTINGS[drapeQuality].substeps, onPickPiece: pickInMirror, onStats: (st, ms) => setSimInfo({ s: st, ms }) }}
      fit={figured.fit}
      armAngleDeg={project.avatar.armAngleDeg}
      poseId={poseId}
      onPose={setPose}
      onTogglePause={() => { const next = !paused; setPaused(next); fitting.current?.pause(next); }}
      onView={viewMirror}
      onSetMirror={setMirror}
      onHide={() => setMirrorHidden(true)}
      onHeaderPointerDown={startMirrorDrag}
      clothView={clothView}
      onClothView={setClothView}
      pull={pullCloth}
      onPull={setPullCloth}
      onResew={() => fitting.current?.resew()}
      textures={texDrawer ? <MirrorTextures ctx={inspectorCtx} selection={selection} pieceId={texPiece} pieces={cutPieces} onPiece={showTexPiece} onClose={() => setTexDrawer(false)} /> : null}
      onTextures={(open) => (setTexDrawer(open), open && setSelection({ kind: 'piece', id: texPiece }))}
    />
  );
  const commandMap = new Map(commandList.map((c) => [c.id, c]));
  const overlayOpen = paletteOpen || newOpen || sheetOpen || !!libTab || !!partsTab || cbook.open || grading.open || cutroom.open || workshop.open || collections.open || courses.open;
  useHotkeys(commandList, overlayOpen, pushRecent);
  const initials = project.client.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';

  return (
    <TermProvider value={termLinks}>
    <div className={`app ${beginner ? 'mode-beginner' : ''}`}>
      <AppHeader
        menus={MENUS}
        commands={commandMap}
        onRan={pushRecent}
        projectName={project.name}
        onRename={(name) => update((p) => ({ ...p, name }), 'Project name', 'project-name')}
        dirty={dirty}
        path={path}
        undoLabel={canUndo(history) ? history.entries[history.index].label : null}
        redoLabel={canRedo(history) ? history.entries[history.index + 1].label : null}
        stages={stages}
        stage={stage}
        onStage={goStage}
        initials={initials}
        clientName={project.client.name}
        garmentName={garment.name}
        wornCount={worn.length}
        onPalette={() => setPaletteOpen(true)}
        onNew={() => setNewOpen(true)}
        onOpen={openGuarded}
        onSave={() => saveProject(false)}
        onUndo={undo}
        onRedo={redo}
        onParts={() => setPartsTab('build')}
        onLibrary={() => setLibTab('material')}
      />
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
            drawMode={drawMode}
            onDrawMode={setDrawMode}
            showGuide={showGuide}
            onShowGuide={setShowGuide}
            onLayFabric={layFabric}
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
{pattern.pieces.length === 0 && tool !== 'draw' && tool !== 'scissors' && tool !== 'sew' && <EmptyMat blankCanvas={garment.id === 'parts'} clientName={project.client.name} snapParts={snapParts} onOpenParts={setPartsTab} onDraw={() => (setTool('draw'), setDrawMode('pen'), setShowGuide(true))} onLayFabric={layFabric} />}
          <CuttingMat
            seamLengths={seamLengths}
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
            drawn={project.drawn}
            drawMode={drawMode}
            guide={guide}
            onDrawn={onDrawn}
            onNotice={(text, kind) => setNotice({ kind: kind ?? 'info', text })}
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
                onToggleEntry={(kind, id, hidden) => tex.look({ kind, id }, { hidden }, hidden ? 'Hid a layer' : 'Showed a layer')}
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
<PanelStrip
          dockCollapsed={dockCollapsed}
          flyout={flyout}
          focusMode={focusMode}
          mirrorAt={mirrorAt}
          mirrorHidden={mirrorHidden}
          paneOn={paneOn}
          learnOpen={learnOpen}
          learnSeen={!!progress.seen}
          onCollapse={() => (setFocusMode(false), setDockShown(true), setDockCollapsed((c) => !c), setFlyout(false))}
          onReveal={(k) => revealPane(k, true)}
          onLearn={() => (learnOpen ? setLearnOpen(false) : openLearn())}
        />
<StatusBar toolInfo={toolInfo} beginner={beginner} diagnostics={diagnostics} seamsOpen={seamsOpen} setSeamsOpen={setSeamsOpen} f={f} draping={mesh.vertexCount > 0} simInfo={simInfo} saveState={dirty ? (autosavedAt ? `Unsaved · autosaved ${autosavedAt.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}` : 'Unsaved changes') : null} />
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
          onOutfit={chooseOutfit}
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
      {newOpen && <NewDialog blocks={blocks} onNew={(v) => guardUnsaved('starting a new project', () => newProject(v))} onClose={() => setNewOpen(false)} />}
      {askSave && (
        <SaveChangesDialog
          name={fullProject.name}
          doing={askSave.doing}
          onSave={async () => {
            if (await saveProject(false)) {
              const next = askSave.then;
              setAskSave(null);
              dirtyRef.current = false;
              next();
            }
          }}
          onDiscard={() => {
            const next = askSave.then;
            setAskSave(null);
            dirtyRef.current = false;
            next();
          }}
          onCancel={() => setAskSave(null)}
        />
      )}
      {recovery && <RecoveryDialog recovery={recovery} onRestore={() => restoreRecovery(recovery)} onDiscard={discardRecovery} />}
      {cbook.dialogs}
      {grading.dialogs}
      {cutroom.dialogs}
      {workshop.dialogs}
      {collections.dialogs}
      {courses.dialogs}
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
      {tab === 'sketch' && (
        <Sketchbook
          book={fullProject.sketches}
          measurements={fullProject.client.measurements}
          fabrics={fabricAssets}
          projectName={fullProject.name}
          onChange={(b, label, key) => updateTop((p) => void (p.sketches = b), label, key)}
          onNotice={(text, kind) => setNotice({ kind: kind ?? 'info', text })}
          onDrew={() => learned('sketch:draw')}
          flushRef={sketchFlush}
        />
      )}
      {tab === 'print' && <PrintDesk project={project} pattern={pattern} fitting={fitting} baked={baked} onNotice={(t, k) => setNotice({ kind: k ?? 'info', text: t })} onExported={(what) => learned(what === 'pattern' ? 'print:pattern' : 'print:techsheet')} onQuote={cbook.openQuote} onGrade={grading.openGrade} onCut={cutroom.openCut} />}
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
          onScored={(id, percent) => EXERCISES.some((x) => x.id === id) && setProgress(recordScore(progress, id, percent, new Date().toISOString().slice(0, 10)))}
        />
      )}
    </div>
    </TermProvider>
  );
}
