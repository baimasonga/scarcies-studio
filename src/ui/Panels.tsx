import { useEffect, useRef, useState } from 'react';
import { Project, Asset, projectGarment } from '../core/project';
import type { Palette } from '../library/types';
import { Alteration, History, describeDeltas, canUndo, canRedo } from '../core/layers';
import { GarmentDef } from '../core/garment';
import { TOOLS, ToolId, EDGE_NAMES } from '../core/tools';
import { ShapeOptions } from '../core/shape';
import { Selection } from './Canvas';
import { TEXTURE_KINDS } from '../core/textureLayers';
import { PIECE_NAMES } from './app/helpers';
import type { DrawMode } from './DrawTools';

// ---------- tool rail ----------

const ICONS: Record<ToolId, string> = {
  reshape: 'M6 3l12 7.5-5.5 1.3L10 18z',
  point: 'M5 3l11 7-5 1.2L8.5 16zM14.5 14.5h6v6h-6z',
  hand: 'M8 13V6a1.5 1.5 0 013 0v5M11 11V4.5a1.5 1.5 0 013 0V11M14 11V6a1.5 1.5 0 013 0v8c0 4-2.5 7-6 7-3 0-4.5-1.7-6-4.5L3.3 13a1.5 1.5 0 012.6-1.4L8 14.5',
  tape: 'M3.5 12a7 7 0 1014 0 7 7 0 10-14 0M10.5 12h11v4h-11M10.5 9.5a2.5 2.5 0 110 5',
  fill: 'M4.5 11.5l6.5-6.5 7.5 7.5-6.5 6.5zM4.5 11.5h14M19.5 15c1 1.6 1.8 2.9 1.8 3.8a1.8 1.8 0 01-3.6 0c0-.9.8-2.2 1.8-3.8',
  stamp: 'M9.5 3.5h5v5.5l3.5 3H6l3.5-3zM5 15.5h14v3H5z',
  pen: 'M4 20l3.5-11L15 4.5 19.5 9 15 16.5zM4 20l6.5-6.5M11.5 11.5a1.5 1.5 0 102 2',
  dart: 'M4 5h16M8 5l4 14 4-14M12 19v1.5',
  warp: 'M12 4v16M3 12h6M15 12h6M6 9l-3 3 3 3M18 9l3 3-3 3',
  draw: 'M4 18c3-6 6-9 9-9s4 3 7 1M4 18l2.5-.5M14.5 4.5l5 5L9 20H4v-5z',
  scissors: 'M6.5 8.5a2.5 2.5 0 100-.1M6.5 18.5a2.5 2.5 0 100-.1M8.5 9.8L20 17M8.5 17.2L20 7',
  sew: 'M3 20L20 3M14 4l6 6M6 13l1.5 1.5M9 10l1.5 1.5M12 7l1.5 1.5',
  colourway: 'M12 3a9 9 0 100 18c1.2 0 1.8-.8 1.8-1.7 0-1.3-1-1.6-1-2.6 0-.9.7-1.5 1.7-1.5H17a4 4 0 004-4c0-4.5-4-8.2-9-8.2zM7.5 11.5a1 1 0 100-.1M10 7.5a1 1 0 100-.1M14.5 7.5a1 1 0 100-.1',
};

const SHORT: Record<ToolId, string> = { reshape: 'Reshape', point: 'Point', hand: 'Pan', tape: 'Tape', fill: 'Fill', stamp: 'Stamp', pen: 'Pen', dart: 'Dart', warp: 'Warp', colourway: 'Colour', draw: 'Draw', scissors: 'Cut', sew: 'Sew' };

/** The rail groups tools the way a tailor works: handle the paper, draft lines, then dress the cloth. */
const TOOL_GROUPS: { name: string; tools: ToolId[] }[] = [
  { name: 'Select and measure', tools: ['reshape', 'point', 'hand', 'tape'] },
  { name: 'Draft', tools: ['pen', 'dart', 'warp'] },
  { name: 'Your own pieces', tools: ['draw', 'scissors', 'sew'] },
  { name: 'Cloth', tools: ['fill', 'colourway', 'stamp'] },
];

export const TOOL_ORDER: ToolId[] = TOOL_GROUPS.flatMap((g) => g.tools);

export interface RailSwatches {
  /** the main fabric and the Fabric Fill fabric, as image URLs */
  main?: string;
  fill?: string;
  mainName?: string;
  fillName?: string;
  onMain(): void;
  onFill(): void;
}

export interface ToolRailProps {
  tool: ToolId;
  onTool(t: ToolId): void;
  swatches?: RailSwatches;
  /** tools kept off the rail (Beginner mode); the tool in use is always shown */
  hidden?: ToolId[];
  /** Beginner mode: show or hide the rest of the tools */
  onMore?(): void;
  moreShown?: boolean;
}

export function ToolRail({ tool, onTool, swatches, hidden, onMore, moreShown }: ToolRailProps) {
  const shown = (id: ToolId) => id === tool || !hidden?.includes(id);
  return (
    <nav className="rail" aria-label="Tools">
      {TOOL_GROUPS.filter((g) => g.tools.some(shown)).map((g, gi) => (
        <div className="rail-group" role="group" aria-label={g.name} key={g.name}>
          {gi > 0 && <hr aria-hidden />}
          {g.tools.filter(shown).map((id) => {
            const t = TOOLS.find((x) => x.id === id)!;
            return (
              <button
                key={t.id}
                className={tool === t.id ? 'on' : ''}
                onClick={() => onTool(t.id)}
                title={`${t.name} (${t.key})\nLike the ${t.like} tool in a photo editor; in the workroom: ${t.workroom}.\n\n${t.hint}`}
                aria-label={`${t.name} (${t.key})`}
                aria-pressed={tool === t.id}
                data-testid={`tool-${t.id}`}
              >
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
                  <path d={ICONS[t.id]} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span>{SHORT[t.id]}</span>
                <kbd>{t.key}</kbd>
              </button>
            );
          })}
        </div>
      ))}
      {onMore && (
        <button className="rail-more" onClick={onMore} title={moreShown ? 'Show only the main tools (Beginner mode)' : 'Show every tool: Direct Select, Seam Pen, Fit Warp and Colourway'} data-testid="rail-more">
          {moreShown ? 'Fewer' : 'More…'}
        </button>
      )}
      {swatches && (
        // like a photo editor's foreground and background colours: the main fabric, and the fabric Fill lays on a piece
        <div className="rail-swatches" role="group" aria-label="Fabrics">
          <button className="rs main" onClick={swatches.onMain} title={`Main fabric: ${swatches.mainName ?? ''}\nClick to change it in the library.`} aria-label={`Main fabric: ${swatches.mainName ?? ''}`} data-testid="rail-main-fabric">
            <span style={{ backgroundImage: swatches.main ? `url("${swatches.main}")` : undefined }} />
          </button>
          <button className="rs fill" onClick={swatches.onFill} title={`Fill fabric: ${swatches.fillName ?? ''}\nClick to pick it up with the Fabric Fill tool.`} aria-label={`Fill fabric: ${swatches.fillName ?? ''}`} data-testid="rail-fill-fabric">
            <span style={{ backgroundImage: swatches.fill ? `url("${swatches.fill}")` : undefined }} />
          </button>
        </div>
      )}
    </nav>
  );
}

// ---------- layers ----------

export const Eye = ({ on, onClick, label }: { on: boolean; onClick(): void; label: string }) => (
  <button
    className={`eye ${on ? '' : 'off'}`}
    onClick={(e) => {
      e.stopPropagation();
      onClick();
    }}
    aria-label={`${on ? 'Hide' : 'Show'} ${label}`}
    aria-pressed={on}
    title={on ? 'Hide' : 'Show'}
  >
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
      {on ? (
        <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 100-6" fill="none" stroke="currentColor" strokeWidth="1.6" />
      ) : (
        <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12zM4 20L20 4" fill="none" stroke="currentColor" strokeWidth="1.6" />
      )}
    </svg>
  </button>
);

const TOOL_TAG: Record<Alteration['tool'], string> = { reshape: 'Reshape', warp: 'Fit Warp', pen: 'Seam Pen', manual: 'Typed', freehand: 'Freehand' };

interface LayersProps {
  project: Project;
  selection: Selection;
  hiddenPieces: Set<string>;
  fmtSigned(mm: number): string;
  onSelect(s: Selection): void;
  onToggleAlteration(id: string): void;
  onToggleMotif(id: string): void;
  /** show or hide a trim or texture layer */
  onToggleEntry(kind: 'trim' | 'layer', id: string, hidden: boolean): void;
  onTogglePiece(id: string): void;
  onNewAlteration(): void;
  onNewFreehand(): void;
  /** pattern pieces as cut: base id and name */
  pieces: [string, string][];
  garment: GarmentDef;
}

export function LayersPanel(p: LayersProps) {
  const { project, selection } = p;
  const is = (s: Selection) => JSON.stringify(s) === JSON.stringify(selection);
  const row = (s: Selection, content: React.ReactNode, testId?: string, extraClass = '') => (
    <li className={`layer ${is(s) ? 'sel' : ''} ${extraClass}`} onClick={() => p.onSelect(s)} data-testid={testId} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && p.onSelect(s)}>
      {content}
    </li>
  );
  const assetName = (id: string) => project.assets[id]?.name ?? id;
  const pieces = p.pieces;
  return (
    <section className="dock layers" aria-label="Layers">
      <header>
        <h2>Layers</h2>
        <button onClick={p.onNewAlteration} title="Add an empty alteration layer and type its changes" data-testid="new-alteration">
          + Alteration
        </button>
        <button onClick={p.onNewFreehand} title="Add a layer for Direct Select and Seam Pen edits" data-testid="new-freehand">
          + Freehand
        </button>
      </header>
      <ul>
        <li className="group">Alterations (adjustment layers)</li>
        {project.alterations.length === 0 && <li className="empty">None yet. Drag a handle with Reshape, or use Fit Warp or Seam Pen.</li>}
        {[...project.alterations].reverse().map((a) =>
          row(
            { kind: 'alteration', id: a.id },
            <>
              <Eye on={a.visible} onClick={() => p.onToggleAlteration(a.id)} label={a.name} />
              <span className="lname">
                {a.name}
                <small>{describeDeltas(a, p.fmtSigned, p.garment)}</small>
              </span>
              <span className="tag">{TOOL_TAG[a.tool]}</span>
            </>,
            `layer-alt-${a.id}`,
            a.visible ? '' : 'hidden',
          ),
        )}
        <li className="group">Embellishments</li>
        {project.motifs.map((m) =>
          row(
            { kind: 'motif', id: m.id },
            <>
              <Eye on={!m.hidden} onClick={() => p.onToggleMotif(m.id)} label={assetName(m.assetId)} />
              <span className="lname">
                {assetName(m.assetId)}
                <small>motif on {m.pieceId}</small>
              </span>
            </>,
            `layer-motif-${m.id}`,
            m.hidden ? 'hidden' : '',
          ),
        )}
        {project.trims.map((t) =>
          row(
            { kind: 'trim', id: t.id },
            <>
              <Eye on={!t.hidden} onClick={() => p.onToggleEntry('trim', t.id, !t.hidden)} label={assetName(t.assetId)} />
              <span className="lname">
                {assetName(t.assetId)}
                <small>
                  trim on {t.pieceId} {(EDGE_NAMES[t.edgeId] ?? t.edgeId).toLowerCase()}
                </small>
              </span>
            </>,
          ),
        )}
        {(project.textureLayers ?? []).map((l) =>
          row(
            { kind: 'texture', id: l.id },
            <>
              <Eye on={l.visible} onClick={() => p.onToggleEntry('layer', l.id, l.visible)} label={l.name} />
              <span className="lname">
                {l.name}
                <small>
                  {TEXTURE_KINDS.find((k) => k.id === l.kind)?.label.toLowerCase()} on {(PIECE_NAMES[l.pieceId] ?? l.pieceId).toLowerCase()}
                </small>
              </span>
            </>,
            `layer-tex-${l.id}`,
            l.visible ? '' : 'hidden',
          ),
        )}
        {project.motifs.length + project.trims.length + (project.textureLayers?.length ?? 0) === 0 && <li className="empty">Use Motif Stamp to place a motif, or select a piece to add texture layers.</li>}
        <li className="group">Fabric</li>
        {row(
          { kind: 'fabric' },
          <>
            <span className="swatch" style={{ backgroundImage: `url("${project.assets[project.fabric.assetId]?.dataUrl ?? ''}")` }} />
            <span className="lname">
              {assetName(project.fabric.assetId)}
              <small>main fabric</small>
            </span>
          </>,
          'layer-fabric',
        )}
        {Object.entries(project.pieceFabrics).map(([pid, f]) =>
          row(
            { kind: 'piece', id: pid },
            <>
              <span className="swatch" style={{ backgroundImage: `url("${project.assets[f.assetId]?.dataUrl ?? ''}")` }} />
              <span className="lname">
                {assetName(f.assetId)}
                <small>Fabric Fill on {pid}</small>
              </span>
            </>,
            `layer-fill-${pid}`,
          ),
        )}
        <li className="group">Pattern pieces</li>
        {pieces.map(([id, name]) =>
          row(
            { kind: 'piece', id },
            <>
              <Eye on={!p.hiddenPieces.has(id)} onClick={() => p.onTogglePiece(id)} label={name} />
              <span className="lname">{name}</span>
            </>,
            `layer-piece-${id}`,
          ),
        )}
        {row(
          { kind: 'block' },
          <>
            <span className="eye-space lock" title="The block is the base layer">
              ▣
            </span>
            <span className="lname">
              {projectGarment(project).name} block
              <small>{project.template.name}</small>
            </span>
          </>,
          'layer-block',
        )}
        {row(
          { kind: 'client' },
          <>
            <span className="eye-space lock">◉</span>
            <span className="lname">
              Measurements
              <small>{project.client.name}</small>
            </span>
          </>,
          'layer-client',
        )}
      </ul>
    </section>
  );
}

// ---------- history ----------

interface HistoryProps {
  history: History<Project>;
  project: Project;
  onGo(index: number): void;
  onUndo(): void;
  onRedo(): void;
  onSaveFitting(name: string): void;
  onRestoreFitting(id: string): void;
  onDeleteFitting(id: string): void;
}

export function HistoryPanel(p: HistoryProps) {
  const list = useRef<HTMLOListElement>(null);
  const [name, setName] = useState('');
  useEffect(() => {
    list.current?.querySelector('.cur')?.scrollIntoView({ block: 'nearest' });
  }, [p.history.index, p.history.entries.length]);
  const fittings = p.project.fittings;
  return (
    <section className="dock history" aria-label="History">
      <header>
        <h2>History</h2>
        <button onClick={p.onUndo} disabled={!canUndo(p.history)} title="Undo (Ctrl+Z)" data-testid="undo">
          ↶ Undo
        </button>
        <button onClick={p.onRedo} disabled={!canRedo(p.history)} title="Redo (Ctrl+Y)" data-testid="redo">
          ↷ Redo
        </button>
      </header>
      <ol ref={list} data-testid="history-list">
        {p.history.entries.map((e, i) => (
          <li key={i} className={i === p.history.index ? 'cur' : i > p.history.index ? 'future' : ''} onClick={() => p.onGo(i)}>
            {e.label}
          </li>
        ))}
      </ol>
      <div className="fittings">
        <h3>Client fittings</h3>
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            p.onSaveFitting(name.trim() || `Fitting ${fittings.length + 1}`);
            setName('');
          }}
        >
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={`Fitting ${fittings.length + 1}`} aria-label="Fitting name" />
          <button type="submit" data-testid="save-fitting">
            Save fitting
          </button>
        </form>
        <ul>
          {fittings.map((f) => (
            <li key={f.id}>
              <span>
                {f.name} <small>{f.at.slice(0, 10)}</small>
              </span>
              <button onClick={() => p.onRestoreFitting(f.id)}>Restore</button>
              <button className="x" onClick={() => p.onDeleteFitting(f.id)} aria-label={`Delete ${f.name}`}>
                ×
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

// ---------- tool options bar ----------

interface OptionsProps {
  tool: ToolId;
  fabrics: Asset[];
  motifs: Asset[];
  fillAsset: string;
  stampAsset: string;
  stampWidth: number;
  fmt(mm: number): string;
  onFillAsset(id: string): void;
  onStampAsset(id: string): void;
  onStampWidth(mm: number): void;
  onImportFabric(): void;
  /** design library: palettes for the Colourway tool, and opening the library browser */
  palettes?: Palette[];
  colourPalette?: string;
  onColourPalette?(id: string): void;
  onOpenLibrary?(tab: 'material' | 'print' | 'motif' | 'palette'): void;
  showGhost: boolean;
  onShowGhost(on: boolean): void;
  shapeOpts: ShapeOptions;
  onShapeOpts(o: ShapeOptions): void;
  drawMode?: DrawMode;
  onDrawMode?(m: DrawMode): void;
  showGuide?: boolean;
  onShowGuide?(on: boolean): void;
  /** lay a length of fabric on the mat to cut pieces from */
  onLayFabric?(): void;
}

const DRAW_MODES: { id: DrawMode; label: string; hint: string }[] = [
  { id: 'pen', label: 'Pen', hint: 'Click point by point; drag as you click to pull a curve; click the first point (or press Enter) to close' },
  { id: 'free', label: 'Freehand', hint: 'Draw the outline in one stroke, like chalk; it is smoothed and closed for you' },
  { id: 'rect', label: 'Rectangle', hint: 'Drag a rectangle: a panel, a band, a length of fabric (Shift: square)' },
  { id: 'ellipse', label: 'Ellipse', hint: 'Drag an ellipse: a circle skirt, a round yoke (Shift: circle)' },
];

export function ToolOptions(p: OptionsProps) {
  const t = TOOLS.find((x) => x.id === p.tool)!;
  return (
    <div className="options" data-testid="tool-options">
      <b>{t.name}</b>
      <span className="like">
        like {t.like} · {t.workroom}
      </span>
      {p.tool === 'fill' && (
        <span className="swatches" role="radiogroup" aria-label="Fill fabric">
          {p.fabrics.map((a) => (
            <button key={a.id} role="radio" aria-checked={p.fillAsset === a.id} className={`sw ${p.fillAsset === a.id ? 'on' : ''}`} onClick={() => p.onFillAsset(a.id)} title={a.name} data-testid={`fill-${a.id}`}>
              <span style={{ backgroundImage: `url("${a.dataUrl}")` }} />
            </button>
          ))}
          <button onClick={p.onImportFabric}>Import photo…</button>
          {p.onOpenLibrary && (
            <button onClick={() => p.onOpenLibrary!('material')} data-testid="open-library-fill">
              Fabric library…
            </button>
          )}
        </span>
      )}
      {p.tool === 'colourway' && p.palettes && (
        <span className="swatches" role="radiogroup" aria-label="Colourway palette">
          {p.palettes.map((pal) => (
            <button key={pal.id} role="radio" aria-checked={p.colourPalette === pal.id} className={`sw pal ${p.colourPalette === pal.id ? 'on' : ''}`} onClick={() => p.onColourPalette?.(pal.id)} title={`${pal.name}: ${pal.note}`} data-testid={`cw-${pal.id}`}>
              <span>
                {pal.colors.slice(0, 5).map((c, i) => (
                  <i key={i} style={{ background: c }} />
                ))}
              </span>
            </button>
          ))}
          {p.onOpenLibrary && <button onClick={() => p.onOpenLibrary!('palette')}>More colours…</button>}
        </span>
      )}
      {p.tool === 'stamp' && (
        <span className="swatches" role="radiogroup" aria-label="Motif">
          {p.motifs.map((a) => (
            <button key={a.id} role="radio" aria-checked={p.stampAsset === a.id} className={`sw ${p.stampAsset === a.id ? 'on' : ''}`} onClick={() => p.onStampAsset(a.id)} title={a.name}>
              <span style={{ backgroundImage: `url("${a.dataUrl}")`, backgroundSize: 'contain' }} />
            </button>
          ))}
          <label>
            Width{' '}
            <select value={p.stampWidth} onChange={(e) => p.onStampWidth(Number(e.target.value))}>
              {[...new Set([60, 80, 100, 120, 140, 160, 180, 200, 250, 300, p.stampWidth])].sort((a, b) => a - b).map((w) => (
                <option key={w} value={w}>
                  {p.fmt(w)}
                </option>
              ))}
            </select>
          </label>
          {p.onOpenLibrary && <button onClick={() => p.onOpenLibrary!('motif')} data-testid="open-library-stamp">Motif library…</button>}
        </span>
      )}
      {(p.tool === 'point' || p.tool === 'pen') && (
        <span className="swatches">
          <label className="check" title="An edit on one half is copied to the other half">
            <input type="checkbox" checked={p.shapeOpts.mirror} onChange={(e) => p.onShapeOpts({ ...p.shapeOpts, mirror: e.target.checked })} data-testid="opt-mirror" /> Mirror left and right
          </label>
          <span className="seg link-seg" role="group" aria-label="Matching seams" title="Seams that sew together (front and back side seams, trouser inseams) can move together or one at a time. Hold Alt while dragging to do the other for one drag. Set single seams in the line's properties.">
            <button className={p.shapeOpts.link ? 'on' : ''} aria-pressed={p.shapeOpts.link} onClick={() => p.onShapeOpts({ ...p.shapeOpts, link: true })} data-testid="opt-link">
              🔗 Seams together
            </button>
            <button className={p.shapeOpts.link ? '' : 'on'} aria-pressed={!p.shapeOpts.link} onClick={() => p.onShapeOpts({ ...p.shapeOpts, link: false })} data-testid="opt-unlink">
              One seam
            </button>
          </span>
          {p.shapeOpts.link && (p.shapeOpts.unlinked?.length ?? 0) > 0 && (
            <button className="link-reset" onClick={() => p.onShapeOpts({ ...p.shapeOpts, unlinked: [] })} title="Seams set to move on their own will follow their matching seam again">
              {p.shapeOpts.unlinked!.length} on their own · relink all
            </button>
          )}
        </span>
      )}
      {p.tool === 'dart' && (
        <span className="swatches">
          <label className="check" title="A dart on one half gets a matching dart on the other half">
            <input type="checkbox" checked={p.shapeOpts.mirror} onChange={(e) => p.onShapeOpts({ ...p.shapeOpts, mirror: e.target.checked })} data-testid="opt-mirror-dart" /> Mirror left and right
          </label>
          <span className="hint-inline">Click a line to add a dart, or inside a piece for a fish-eye dart; drag a dart to change it.</span>
        </span>
      )}
      {p.tool === 'draw' && p.onDrawMode && (
        <span className="swatches">
          <span className="seg" role="radiogroup" aria-label="How to draw">
            {DRAW_MODES.map((m) => (
              <button key={m.id} role="radio" aria-checked={p.drawMode === m.id} className={p.drawMode === m.id ? 'on' : ''} onClick={() => p.onDrawMode!(m.id)} title={m.hint} data-testid={`draw-${m.id}`}>
                {m.label}
              </button>
            ))}
          </span>
          {p.onLayFabric && (
            <button onClick={p.onLayFabric} title="Lay a 115 cm wide, 2 m long length of fabric on the mat; cut your pieces from it with the Scissors" data-testid="lay-fabric">
              Lay out fabric
            </button>
          )}
        </span>
      )}
      {p.tool === 'scissors' && <span className="hint-inline">Drag across a piece you drew, in one side and out the other, to cut it in two. Curved cuts follow your hand.</span>}
      {p.tool === 'sew' && <span className="hint-inline">Click a line, then the line it sews to. Matching numbers show what is sewn to what.</span>}
      {(p.tool === 'draw' || p.tool === 'scissors' || p.tool === 'sew') && p.onShowGuide && (
        <label className="check" title="The client's body at full size, front view, to draw your pieces over">
          <input type="checkbox" checked={!!p.showGuide} onChange={(e) => p.onShowGuide!(e.target.checked)} data-testid="opt-guide" /> Body guide
        </label>
      )}
      <span className="spacer" />
      <label className="check" title="Show the block without alterations as a blue dotted line">
        <input type="checkbox" checked={p.showGhost} onChange={(e) => p.onShowGhost(e.target.checked)} /> Show block outline
      </label>
    </div>
  );
}
