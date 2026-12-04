// The bar along the bottom: what the current tool does, the seam check and how the drape is going.
import type { Dispatch, SetStateAction } from 'react';
import type { Diagnostics } from '../../core/pattern';
import type { ToolInfo } from '../../core/tools';
import type { SimStats } from '../../sim/solver';

export interface StatusBarProps {
  toolInfo: ToolInfo;
  beginner: boolean;
  diagnostics: Diagnostics;
  seamsOpen: boolean;
  setSeamsOpen: Dispatch<SetStateAction<boolean>>;
  f: (mm: number) => string;
  /** whether there is any cloth to drape */
  draping: boolean;
  simInfo: { s: SimStats; ms: number } | null;
  /** "Unsaved · autosaved 10:42" while there is unsaved work */
  saveState?: string | null;
}

export function StatusBar({ toolInfo, beginner, diagnostics, seamsOpen, setSeamsOpen, f, draping, simInfo, saveState }: StatusBarProps) {
  return (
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
      {saveState && (
        <span className="save-state" data-testid="save-state" title="Unsaved work is copied every few seconds, so a power cut loses almost nothing. Save to keep it in your project file.">
          {saveState}
        </span>
      )}
      <span className="sim-status" data-testid="sim-status">
        {!draping ? (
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
  );
}
