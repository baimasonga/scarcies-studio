// The web version's store: IndexedDB, which holds hundreds of MB where local storage
// stops at about 5 to 10 MB (photos in the library and collections fill that fast).
//
// The app reads its records synchronously, so everything is read into memory once at
// start-up; each change updates memory at once and is written to IndexedDB in the
// background. A record still in local storage from before (or from the desktop build's
// webview) is read from there and moved across on first use. If IndexedDB cannot be
// opened the app stays on local storage, exactly as before.

import { KeyValueStore } from './store';

/** What the store needs from IndexedDB; tests supply an in-memory one. */
export interface AsyncBackend {
  readAll(): Promise<[string, string][]>;
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface CachedStoreOptions {
  /** where records lived before (local storage) */
  legacy?: KeyValueStore;
  /** a background write failed; the change was kept in local storage instead if it fitted */
  onWriteError?: (key: string, e: unknown) => void;
}

export interface CachedStore extends KeyValueStore {
  /** resolves when every write so far has reached the backend */
  flushed(): Promise<void>;
}

export async function cachedStore(backend: AsyncBackend, opts: CachedStoreOptions = {}): Promise<CachedStore> {
  const mem = new Map(await backend.readAll());
  const { legacy, onWriteError } = opts;
  let chain: Promise<void> = Promise.resolve();
  const queue = (key: string, job: () => Promise<void>, fallback?: () => void) => {
    chain = chain.then(job).catch((e) => {
      try {
        fallback?.();
      } catch {
        /* local storage full too: the change lives in memory until the app closes */
      }
      onWriteError?.(key, e);
    });
  };
  const moveAcross = (key: string, value: string) => {
    mem.set(key, value);
    queue(key, async () => {
      await backend.put(key, value);
      if (mem.get(key) === value) legacy?.remove(key);
    });
  };
  return {
    get(key) {
      const v = mem.get(key);
      if (v !== undefined) return v;
      const old = legacy?.get(key) ?? null;
      if (old !== null) moveAcross(key, old);
      return old;
    },
    set(key, value) {
      mem.set(key, value);
      queue(
        key,
        async () => {
          await backend.put(key, value);
          legacy?.remove(key);
        },
        () => legacy?.set(key, value),
      );
    },
    remove(key) {
      mem.delete(key);
      legacy?.remove(key);
      queue(key, () => backend.delete(key));
    },
    keys() {
      return [...new Set([...mem.keys(), ...(legacy?.keys() ?? [])])];
    },
    flushed: () => chain,
  };
}

const DB = 'scarcies-studio';
const STORE = 'records';

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => {
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

/** IndexedDB in the browser. Writes ask for strict durability: on disk before they count as done. */
export async function indexedDbBackend(timeoutMs = 4000): Promise<AsyncBackend> {
  const open = indexedDB.open(DB, 1);
  open.onupgradeneeded = () => open.result.createObjectStore(STORE);
  const db = await Promise.race([req(open), new Promise<never>((_, rej) => setTimeout(() => rej(new Error('IndexedDB did not open')), timeoutMs))]);
  const tx = (mode: IDBTransactionMode) => db.transaction(STORE, mode, mode === 'readwrite' ? { durability: 'strict' } : undefined);
  const done = (t: IDBTransaction) =>
    new Promise<void>((res, rej) => {
      t.oncomplete = () => res();
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error ?? new Error('write aborted'));
    });
  return {
    async readAll() {
      const s = tx('readonly').objectStore(STORE);
      const [keys, values] = await Promise.all([req(s.getAllKeys()), req(s.getAll())]);
      return keys.map((k, i) => [String(k), String(values[i])]);
    },
    async put(key, value) {
      const t = tx('readwrite');
      t.objectStore(STORE).put(value, key);
      await done(t);
    },
    async delete(key) {
      const t = tx('readwrite');
      t.objectStore(STORE).delete(key);
      await done(t);
    },
  };
}
