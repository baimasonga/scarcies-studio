import { afterEach, describe, expect, it } from 'vitest';
import { appStore, memoryStore, observedStore, setAppStore, StoreChange } from '../src/storage/store';
import { accountSnapshot, recordFor, STORED_RECORDS } from '../src/storage/catalog';
import { loadBook, storeBook } from '../src/ui/app/clientStore';
import { loadBlocks, storeBlocks } from '../src/library/browser';
import { EMPTY_BOOK } from '../src/core/clients';
import { cachedStore } from '../src/storage/idb';
import { autoQuality, DRAPE_SETTINGS, resolveQuality } from '../src/device/quality';

afterEach(() => setAppStore(null));

const SOURCES = import.meta.glob('../src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('storage', () => {
  it('memory store gets, sets, removes and lists keys', () => {
    const s = memoryStore({ a: '1' });
    expect(s.get('a')).toBe('1');
    s.set('b', '2');
    expect(s.keys().sort()).toEqual(['a', 'b']);
    s.remove('a');
    expect(s.get('a')).toBeNull();
  });

  it('a full store throws QuotaExceededError and keeps the old value', () => {
    const s = memoryStore({}, 20);
    s.set('k', 'small');
    expect(() => s.set('k', 'x'.repeat(50))).toThrow(/full/);
    expect(s.get('k')).toBe('small');
  });

  it('observed store reports only successful changes', () => {
    const seen: StoreChange[] = [];
    const s = observedStore(memoryStore({}, 30), (c) => seen.push(c));
    s.set('a', 'b');
    s.remove('a');
    expect(() => s.set('a', 'x'.repeat(100))).toThrow();
    expect(seen).toEqual([
      { key: 'a', value: 'b' },
      { key: 'a', value: null },
    ]);
  });

  it('the client book and workshop blocks go through the app store', () => {
    const mem = memoryStore();
    setAppStore(mem);
    expect(storeBook({ ...EMPTY_BOOK, clients: [] })).toBeNull();
    expect(mem.get('scarcies-studio.clients.v1')).not.toBeNull();
    expect(loadBook().clients).toEqual([]);
    expect(storeBlocks({ version: 1, blocks: [] })).toBeNull();
    expect(loadBlocks().blocks).toEqual([]);
    expect(appStore()).toBe(mem);
  });

  it('a full store gives the same friendly message as before', () => {
    setAppStore(memoryStore({}, 5));
    expect(storeBook({ ...EMPTY_BOOK, clients: [] })).toMatch(/could not be saved on this computer \(QuotaExceededError\)/);
  });

  it('every stored key in the source is listed in the catalog', () => {
    const used = new Set<string>();
    for (const text of Object.values(SOURCES)) {
      for (const m of text.matchAll(/'(scarcies(?:-studio)?\.[A-Za-z0-9.-]+)'/g)) used.add(m[1]);
    }
    expect(used.size).toBeGreaterThan(5);
    for (const k of used) expect(recordFor(k), `${k} missing from src/storage/catalog.ts`).toBeTruthy();
    expect(new Set(STORED_RECORDS.map((r) => r.key)).size).toBe(STORED_RECORDS.length);
  });

  it('account snapshot holds only account records', () => {
    const s = memoryStore({ 'scarcies-studio.clients.v1': '{}', 'scarcies.dockW': '300' });
    expect(accountSnapshot(s.get)).toEqual({ 'scarcies-studio.clients.v1': '{}' });
  });
});

describe('IndexedDB-backed store (web build)', () => {
  const backend = (initial: [string, string][] = [], fail = false) => {
    const data = new Map(initial);
    return {
      data,
      readAll: async () => [...data],
      put: async (k: string, v: string) => {
        if (fail) throw new Error('disk full');
        data.set(k, v);
      },
      delete: async (k: string) => void data.delete(k),
    };
  };

  it('reads what was saved before, and writes reach the backend', async () => {
    const b = backend([['a', '1']]);
    const s = await cachedStore(b);
    expect(s.get('a')).toBe('1');
    s.set('b', '2');
    expect(s.get('b')).toBe('2');
    await s.flushed();
    expect(b.data.get('b')).toBe('2');
    s.remove('a');
    await s.flushed();
    expect(b.data.has('a')).toBe(false);
  });

  it('moves a record from local storage across on first use', async () => {
    const b = backend();
    const legacy = memoryStore({ 'scarcies-studio.clients.v1': '{"x":1}' });
    const s = await cachedStore(b, { legacy });
    expect(s.keys()).toContain('scarcies-studio.clients.v1');
    expect(s.get('scarcies-studio.clients.v1')).toBe('{"x":1}');
    await s.flushed();
    expect(b.data.get('scarcies-studio.clients.v1')).toBe('{"x":1}');
    expect(legacy.get('scarcies-studio.clients.v1')).toBeNull();
  });

  it('a failed write keeps the change in local storage and reports it', async () => {
    const legacy = memoryStore();
    const failed: string[] = [];
    const s = await cachedStore(backend([], true), { legacy, onWriteError: (k) => failed.push(k) });
    s.set('k', 'v');
    await s.flushed();
    expect(failed).toEqual(['k']);
    expect(legacy.get('k')).toBe('v');
    expect(s.get('k')).toBe('v');
  });

  it('the client book saves through it', async () => {
    const b = backend();
    const s = await cachedStore(b);
    setAppStore(s);
    expect(storeBook({ ...EMPTY_BOOK, clients: [] })).toBeNull();
    await s.flushed();
    expect(b.data.has('scarcies-studio.clients.v1')).toBe(true);
  });
});

describe('drape quality', () => {
  it('phones and small machines get the faster drape', () => {
    expect(autoQuality({ memoryGb: 2, cores: 8 })).toBe('phone');
    expect(autoQuality({ memoryGb: 8, cores: 2 })).toBe('phone');
    expect(autoQuality({ memoryGb: 4, cores: 4 })).toBe('full');
    expect(autoQuality({ coarsePointer: true, screenShort: 412, memoryGb: 8, cores: 8 })).toBe('phone');
    expect(autoQuality({ memoryGb: 8, cores: 8 })).toBe('full');
    expect(autoQuality({})).toBe('full');
    expect(resolveQuality('full', { memoryGb: 1 })).toBe('full');
    expect(DRAPE_SETTINGS.phone.spacing).toBeGreaterThan(DRAPE_SETTINGS.full.spacing);
  });
});
