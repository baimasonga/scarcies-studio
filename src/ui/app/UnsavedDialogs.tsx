// The two prompts that keep work from being lost:
// "Save changes?" before closing, opening or starting another project with unsaved work,
// and "Restore your unsaved work?" at launch when the last session ended before a save.

import { useEffect, useState } from 'react';
import { Recovery, describeWhen } from './autosave';

export function SaveChangesDialog({ name, doing, onSave, onDiscard, onCancel }: { name: string; doing: string; onSave(): Promise<void>; onDiscard(): void; onCancel(): void }) {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const down = (e: KeyboardEvent) => e.key === 'Escape' && !busy && (e.preventDefault(), onCancel());
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [busy, onCancel]);
  return (
    <div className="palette-overlay unsaved-overlay">
      <div className="unsaved-dlg" role="alertdialog" aria-modal="true" aria-labelledby="unsaved-title" data-testid="save-changes">
        <h2 id="unsaved-title">Save changes to "{name}"?</h2>
        <p>Your changes will be lost if you don't save them before {doing}.</p>
        <div className="unsaved-actions">
          <button
            className="primary"
            autoFocus
            disabled={busy}
            data-testid="save-changes-save"
            onClick={async () => {
              setBusy(true);
              try {
                await onSave();
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? 'Saving…' : 'Save'}
          </button>
          <button disabled={busy} onClick={onDiscard} data-testid="save-changes-discard">
            Don't save
          </button>
          <button disabled={busy} onClick={onCancel} data-testid="save-changes-cancel">
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

export function RecoveryDialog({ recovery, onRestore, onDiscard }: { recovery: Recovery; onRestore(): void; onDiscard(): void }) {
  const file = recovery.path ? recovery.path.split(/[\\/]/).pop() : null;
  return (
    <div className="palette-overlay unsaved-overlay">
      <div className="unsaved-dlg" role="alertdialog" aria-modal="true" aria-labelledby="recover-title" data-testid="recovery">
        <h2 id="recover-title">Restore your unsaved work?</h2>
        <p>
          Scarcies Studio closed before <b>{recovery.name}</b> was saved, perhaps because of a power cut. It was saved automatically {describeWhen(recovery.savedAt)}
          {file ? (
            <>
              , with changes made since <b>{file}</b> was last saved
            </>
          ) : null}
          .
        </p>
        <p className="sub">Restore it, then press Save to keep it. If you discard it, it can't be brought back.</p>
        <div className="unsaved-actions">
          <button className="primary" autoFocus onClick={onRestore} data-testid="recovery-restore">
            Restore my work
          </button>
          <button onClick={onDiscard} data-testid="recovery-discard">
            Discard it
          </button>
        </div>
      </div>
    </div>
  );
}
