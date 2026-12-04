import { useEffect, useRef, useState } from 'react';
import { autosaveClear, autosaveWrite } from '../../platform';
import { Autosaver, createAutosaver, packRecovery } from './autosave';

/**
 * Keeps a recovery copy of unsaved work (see autosave.ts). While `dirty`, every
 * change is written a couple of seconds later; when the work becomes clean
 * (saved, opened over, new project) the copy is removed.
 */
export function useAutosave(opts: { dirty: boolean; version: unknown; name: string; path: string | null; serialize(): string; onError(e: Error): void }): { saver: Autosaver; savedAt: Date | null } {
  const latest = useRef(opts);
  latest.current = opts;
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const saver = useRef<Autosaver | null>(null);
  if (!saver.current)
    saver.current = createAutosaver({
      write: autosaveWrite,
      clear: autosaveClear,
      onError: (e) => latest.current.onError(e),
      onSaved: setSavedAt,
    });
  useEffect(() => () => saver.current?.dispose(), []);

  const { dirty, version, path, name } = opts;
  useEffect(() => {
    if (!dirty) return;
    saver.current!.changed(() => packRecovery({ savedAt: new Date().toISOString(), name: latest.current.name, path: latest.current.path, text: latest.current.serialize() }));
  }, [dirty, version, path, name]);

  const wasDirty = useRef(dirty);
  useEffect(() => {
    if (wasDirty.current && !dirty) {
      void saver.current!.clean();
      setSavedAt(null);
    }
    wasDirty.current = dirty;
  }, [dirty]);

  return { saver: saver.current, savedAt };
}
