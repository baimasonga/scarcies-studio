// Autosave: unsaved work is copied to a recovery file a few seconds after each
// change, so a power cut or crash loses at most those few seconds. The copy is
// removed once the work is saved, opened over or discarded; if it is still there
// at the next launch, the app offers it back.
//
// This file holds the logic without React or the file system, so it can be tested.

/** what the recovery file holds */
export interface Recovery {
  format: 1;
  /** ISO time of the autosave */
  savedAt: string;
  /** project name, to show in the restore prompt */
  name: string;
  /** the file the work was opened from or last saved to (desktop), so Save goes back there */
  path: string | null;
  /** the project, exactly as a .scarcies save would write it */
  text: string;
}

export function packRecovery(r: Omit<Recovery, 'format'>): string {
  return JSON.stringify({ format: 1, ...r });
}

/** null for anything that is not a usable recovery (missing, empty, damaged, other format) */
export function unpackRecovery(raw: string | null | undefined): Recovery | null {
  if (!raw) return null;
  try {
    const r = JSON.parse(raw);
    if (!r || r.format !== 1 || typeof r.text !== 'string' || !r.text) return null;
    return {
      format: 1,
      savedAt: typeof r.savedAt === 'string' ? r.savedAt : '',
      name: typeof r.name === 'string' && r.name ? r.name : 'Untitled project',
      path: typeof r.path === 'string' && r.path ? r.path : null,
      text: r.text,
    };
  } catch {
    return null;
  }
}

/** "today at 10:42", "yesterday at 18:05" or "3 Dec at 09:10" */
export function describeWhen(iso: string, now = new Date()): string {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return 'earlier';
  const time = t.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(now) - day(t)) / 86400000);
  if (days === 0) return `today at ${time}`;
  if (days === 1) return `yesterday at ${time}`;
  return `${t.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} at ${time}`;
}

export interface AutosaverOptions {
  write(text: string): Promise<void>;
  clear(): Promise<void>;
  /** wait this long after the last change before writing (a drag is many changes) */
  delayMs?: number;
  /** but never let changes go unsaved for longer than this while editing goes on */
  maxWaitMs?: number;
  /** a write or clear failed (reported once until one succeeds again) */
  onError?(e: Error): void;
  /** a write succeeded */
  onSaved?(at: Date): void;
}

export interface Autosaver {
  /** the work changed and is not saved; `snapshot` is called when the write happens */
  changed(snapshot: () => string): void;
  /** the work is saved, opened over or discarded: drop the recovery copy */
  clean(): Promise<void>;
  /** write any pending change now */
  flush(): Promise<void>;
  /** stop the timer (pending changes are not written) */
  dispose(): void;
}

export const AUTOSAVE_DELAY_MS = 2000;
export const AUTOSAVE_MAX_WAIT_MS = 15000;

export function createAutosaver(o: AutosaverOptions): Autosaver {
  const delay = o.delayMs ?? AUTOSAVE_DELAY_MS;
  const maxWait = o.maxWaitMs ?? AUTOSAVE_MAX_WAIT_MS;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let firstPending = 0;
  let pending: (() => string) | null = null;
  let failing = false;
  // writes and clears run one after another, so a slow write can never land after a clear
  let queue: Promise<void> = Promise.resolve();
  const run = (op: () => Promise<void>) =>
    (queue = queue.then(op).then(
      () => void (failing = false),
      (e) => {
        if (!failing) o.onError?.(e instanceof Error ? e : new Error(String(e)));
        failing = true;
      },
    ));
  const stopTimer = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  const flush = () => {
    stopTimer();
    const snap = pending;
    pending = null;
    firstPending = 0;
    if (!snap) return queue;
    return run(async () => {
      await o.write(snap());
      o.onSaved?.(new Date());
    });
  };
  return {
    changed(snapshot) {
      pending = snapshot;
      const now = Date.now();
      if (!firstPending) firstPending = now;
      stopTimer();
      const wait = Math.max(0, Math.min(delay, firstPending + maxWait - now));
      timer = setTimeout(() => void flush(), wait);
    },
    clean() {
      stopTimer();
      pending = null;
      firstPending = 0;
      return run(() => o.clear());
    },
    flush,
    dispose() {
      stopTimer();
      pending = null;
    },
  };
}
