// The top of the window: title bar with the menus and the project name, and the
// app bar with file buttons, the workflow stages and the client.
import { MenuBar, StageBar, Stage, StageId, Kbd } from '../MenuBar';
import type { Command, Menu } from '../commands';

export interface AppHeaderProps {
  menus: Menu[];
  commands: Map<string, Command>;
  onRan(id: string): void;
  projectName: string;
  onRename(name: string): void;
  dirty: boolean;
  /** where the project was last saved on disk, if anywhere */
  path: string | null;
  /** the step Undo would take back, or null when there is none */
  undoLabel: string | null;
  redoLabel: string | null;
  stages: Stage[];
  stage: StageId;
  onStage(s: StageId): void;
  initials: string;
  clientName: string;
  garmentName: string;
  /** garments worn in this ensemble, the main one included */
  wornCount: number;
  onPalette(): void;
  onNew(): void;
  onOpen(): void;
  onSave(): void;
  onUndo(): void;
  onRedo(): void;
  onParts(): void;
  onLibrary(): void;
}

export function AppHeader({ menus, commands, onRan, projectName, onRename, dirty, path, undoLabel, redoLabel, stages, stage, onStage, initials, clientName, garmentName, wornCount, onPalette, onNew, onOpen, onSave, onUndo, onRedo, onParts, onLibrary }: AppHeaderProps) {
  return (
    <header className="chrome">
      <div className="titlebar">
        <div className="brand">
          <span className="logo" aria-hidden>
            ◆
          </span>
          Scarcies Studio
        </div>
        <MenuBar menus={menus} commands={commands} onRan={onRan} />
        <div className="doc-title">
          <input className="project-name" value={projectName} onChange={(e) => onRename(e.target.value)} aria-label="Project name" />
          {dirty ? (
            <span className="dirty" title="Unsaved changes (Ctrl+S saves)">
              unsaved
            </span>
          ) : (
            path && <span className="saved">saved</span>
          )}
        </div>
        <button className="cmdk" onClick={onPalette} data-testid="open-palette" title="Search every command, garment, part and measurement">
          <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden>
            <path d="M10.5 4a6.5 6.5 0 110 13 6.5 6.5 0 010-13M15.5 15.5L20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          <span>Search commands, garments, parts…</span>
          <Kbd keys="Ctrl+K" />
        </button>
      </div>
      <div className="appbar">
        <div className="ab-group">
          <button className="icon" onClick={onNew} title="New (Ctrl+N)" aria-label="New" data-testid="new-garment">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
              <path d="M6 3h8l4 4v14H6zM14 3v4h4M12 10v7M8.5 13.5h7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
            </svg>
          </button>
          <button className="icon" onClick={onOpen} title="Open (Ctrl+O)" aria-label="Open">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
              <path d="M3 7V5h6l2 2h9v3M3 7v12h15l3-9H6l-3 9" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
            </svg>
          </button>
          <button className="icon" onClick={onSave} data-testid="save" title="Save (Ctrl+S)" aria-label="Save">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
              <path d="M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
            </svg>
          </button>
          <span className="ab-sep" />
          <button className="icon" onClick={onUndo} disabled={undoLabel === null} title={undoLabel !== null ? `Undo ${undoLabel} (Ctrl+Z)` : 'Undo (Ctrl+Z)'} aria-label="Undo">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
              <path d="M9 7L4 12l5 5M4 12h11a5 5 0 010 10h-3" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button className="icon" onClick={onRedo} disabled={redoLabel === null} title={redoLabel !== null ? `Redo ${redoLabel} (Ctrl+Y)` : 'Redo (Ctrl+Y)'} aria-label="Redo">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
              <path d="M15 7l5 5-5 5M20 12H9a5 5 0 000 10h3" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
        <StageBar stages={stages} stage={stage} onStage={onStage} />
        <div className="ab-group right">
          <button className="client-chip" onClick={() => onStage('measure')} title={`${clientName}: open the measurements (Ctrl+1)`} data-testid="client-chip">
            <span className="avatar" aria-hidden>
              {initials}
            </span>
            <span className="cc-text">
              <b>{clientName}</b>
              <small>
                {garmentName}
                {wornCount > 1 ? ` + ${wornCount - 1} worn with it` : ''}
              </small>
            </span>
          </button>
          <button onClick={onParts} data-testid="open-parts" title="Garment parts: necklines, collars, sleeves, skirts and more to snap on, and outfits made from them (Ctrl+B)">
            Parts
          </button>
          <button onClick={onLibrary} data-testid="open-library" title="Fabrics, prints, motifs and colour palettes (Ctrl+L)">
            Library
          </button>
        </div>
      </div>
    </header>
  );
}
