import { afterEach, describe, expect, it } from 'vitest';
import { appStore, memoryStore, observedStore, setAppStore, StoreChange } from '../src/storage/store';
import { accountSnapshot, recordFor, STORED_RECORDS } from '../src/storage/catalog';
import { loadBook, storeBook } from '../src/ui/app/clientStore';
import { loadBlocks, storeBlocks } from '../src/library/browser';
import { EMPTY_BOOK } from '../src/core/clients';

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
