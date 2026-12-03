// The thin strip of panel icons on the right edge: Properties, mirror, Layers, History and Learn.
import { CAP_ICON } from '../Learn';
import type { MirrorAt } from './MirrorPanel';

export type PaneId = 'props' | 'mirror' | 'layers' | 'history';

export interface PanelStripProps {
  dockCollapsed: boolean;
  flyout: boolean;
  focusMode: boolean;
  mirrorAt: MirrorAt;
  mirrorHidden: boolean;
  paneOn(k: PaneId): boolean;
  learnOpen: boolean;
  /** the Learn button stops saying "new" once the panel has been opened */
  learnSeen: boolean;
  onCollapse(): void;
  onReveal(k: PaneId): void;
  onLearn(): void;
}

export function PanelStrip({ dockCollapsed, flyout, focusMode, mirrorAt, mirrorHidden, paneOn, learnOpen, learnSeen, onCollapse, onReveal, onLearn }: PanelStripProps) {
  return (
    <nav className="panel-strip" aria-label="Panels">
      <button className="ps-collapse" onClick={onCollapse} title={dockCollapsed ? 'Expand the panels' : 'Collapse the panels to icons'} aria-label={dockCollapsed ? 'Expand panels' : 'Collapse panels to icons'} data-testid="panels-collapse">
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
            onClick={() => onReveal(k)}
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
        className={`ps-learn ${learnOpen ? 'on' : ''} ${!learnSeen ? 'new' : ''}`}
        onClick={onLearn}
        title={`Learn: guided lessons and a glossary of tailoring terms (Ctrl+Shift+L)${!learnSeen ? '\nNew: for students and anyone learning to cut and sew.' : ''}`}
        aria-label="Learn"
        aria-pressed={learnOpen}
        data-testid="strip-learn"
      >
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
          <path d={CAP_ICON} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
    </nav>
  );
}
