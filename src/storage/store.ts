// Where the app keeps its own records (client book, rates, user library, workshop
// blocks, size charts, ...). Today every build keeps them in the webview's local
// storage on this computer, exactly as before this module existed.
//
// This is groundwork for an online version: callers go through `appStore()` instead
// of touching `localStorage` directly, so a later build can swap in a store that also
// queues changes for sync (IndexedDB + server) without touching each feature.
// Nothing here talks to a network.

export interface KeyValueStore {
  /** The saved text, or null if nothing is saved under this key. */
  get(key: string): string | null;
  /** Saves text. Throws (like localStorage) if it cannot be stored, e.g. the store is full. */
  set(key: string, value: string): void;
  remove(key: string): void;
  /** Every key that has a value. */
  keys(): string[];
}

/** The webview's local storage: what every build uses today. */
export const localStore: KeyValueStore = {
  get: (key) => localStorage.getItem(key),
  set: (key, value) => localStorage.setItem(key, value),
  remove: (key) => localStorage.removeItem(key),
  keys: () => {
    const out: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k !== null) out.push(k);
    }
    return out;
  },
};

/** A store held in memory only: for tests, and for a future "try it without saving" mode. */
export function memoryStore(initial: Record<string, string> = {}, quotaChars = Infinity): KeyValueStore {
  const m = new Map(Object.entries(initial));
  const size = () => [...m].reduce((n, [k, v]) => n + k.length + v.length, 0);
  return {
    get: (key) => m.get(key) ?? null,
    set: (key, value) => {
      const before = m.get(key);
      m.set(key, value);
      if (size() > quotaChars) {
        if (before === undefined) m.delete(key);
        else m.set(key, before);
        const e = new Error('The store is full');
        e.name = 'QuotaExceededError';
        throw e;
      }
    },
    remove: (key) => void m.delete(key),
    keys: () => [...m.keys()],
  };
}

export type StoreChange = { key: string; value: string | null };

/**
 * Wraps a store so every successful change is reported. A sync engine would listen
 * here and queue the change for upload; a failed `set` is not reported.
 */
export function observedStore(inner: KeyValueStore, listener: (c: StoreChange) => void): KeyValueStore {
  return {
    get: (key) => inner.get(key),
    set: (key, value) => {
      inner.set(key, value);
      listener({ key, value });
    },
    remove: (key) => {
      inner.remove(key);
      listener({ key, value: null });
    },
    keys: () => inner.keys(),
  };
}

let current: KeyValueStore | null = null;

/** The store the app's records go to. Defaults to the webview's local storage. */
export function appStore(): KeyValueStore {
  return current ?? localStore;
}

/** Use another store from now on (tests, or a future online build). Pass null to go back to local storage. */
export function setAppStore(s: KeyValueStore | null) {
  current = s;
}

/**
 * Web build: keep records in IndexedDB (moving any from local storage across).
 * The Windows app keeps local storage, unchanged. Falls back to local storage if
 * IndexedDB is missing or refuses to open (some private-browsing modes).
 */
export async function startIndexedDbIfWeb(isDesktop: boolean): Promise<'indexeddb' | 'localstorage'> {
  if (isDesktop || typeof indexedDB === 'undefined') return 'localstorage';
  try {
    const { cachedStore, indexedDbBackend } = await import('./idb');
    const s = await cachedStore(await indexedDbBackend(), { legacy: localStore, onWriteError: (key, e) => console.error(`could not save ${key} on this device`, e) });
    setAppStore(s);
    return 'indexeddb';
  } catch (e) {
    console.warn('IndexedDB unavailable, keeping records in local storage', e);
    return 'localstorage';
  }
}
