import { describe, it, expect, vi, afterEach } from 'vitest';
import { createAutosaver, packRecovery, unpackRecovery, describeWhen } from '../src/ui/app/autosave';
import { newProjectFromTemplate, BUNDLED_TEMPLATES, serializeProject, parseProject } from '../src/core/project';
import { BUNDLED_ASSETS } from '../src/assets/catalog';

afterEach(() => void vi.useRealTimers());

function store() {
  const s = { text: null as string | null, writes: 0, clears: 0 };
  return {
    s,
    write: async (t: string) => void ((s.text = t), s.writes++),
    clear: async () => void ((s.text = null), s.clears++),
  };
}

describe('recovery file', () => {
  it('round-trips a project exactly as a save would write it', () => {
    const p = newProjectFromTemplate(BUNDLED_TEMPLATES[0], BUNDLED_ASSETS, 'Aminata');
    p.garment.length += 37;
    const text = serializeProject(p, BUNDLED_ASSETS);
    const r = unpackRecovery(packRecovery({ savedAt: '2026-12-04T10:42:00Z', name: p.name, path: 'C:\\Work\\aminata.scarcies', text }));
    expect(r).not.toBeNull();
    expect(r!.path).toBe('C:\\Work\\aminata.scarcies');
    expect(parseProject(r!.text).project.garment.length).toBe(p.garment.length);
  });
  it('ignores anything that is not a usable recovery', () => {
    for (const raw of [null, '', 'not json', '{}', '{"format":2,"text":"x"}', '{"format":1,"text":""}']) expect(unpackRecovery(raw)).toBeNull();
    expect(unpackRecovery('{"format":1,"text":"{}"}')!.name).toBe('Untitled project');
  });
  it('says when in plain words', () => {
    const now = new Date(2026, 11, 4, 12, 0);
    expect(describeWhen(new Date(2026, 11, 4, 10, 42).toISOString(), now)).toMatch(/^today at/);
    expect(describeWhen(new Date(2026, 11, 3, 18, 5).toISOString(), now)).toMatch(/^yesterday at/);
    expect(describeWhen('nonsense', now)).toBe('earlier');
  });
});

describe('autosaver', () => {
  it('writes once, a moment after a burst of changes (a drag), with the latest state', async () => {
    vi.useFakeTimers();
    const st = store();
    const a = createAutosaver({ ...st, delayMs: 2000, maxWaitMs: 15000 });
    for (let i = 1; i <= 10; i++) (a.changed(() => `v${i}`), vi.advanceTimersByTime(100));
    expect(st.s.writes).toBe(0);
    await vi.advanceTimersByTimeAsync(2000);
    expect(st.s.writes).toBe(1);
    expect(st.s.text).toBe('v10');
  });
  it('still writes during non-stop editing, at most maxWait after the first unsaved change', async () => {
    vi.useFakeTimers();
    const st = store();
    const a = createAutosaver({ ...st, delayMs: 2000, maxWaitMs: 5000 });
    for (let i = 0; i < 60; i++) (a.changed(() => `v${i}`), await vi.advanceTimersByTimeAsync(500));
    expect(st.s.writes).toBeGreaterThanOrEqual(5);
  });
  it('a save drops the recovery copy and a pending write never lands after it', async () => {
    vi.useFakeTimers();
    const st = store();
    const a = createAutosaver({ ...st });
    a.changed(() => 'unsaved');
    await vi.advanceTimersByTimeAsync(3000);
    expect(st.s.text).toBe('unsaved');
    a.changed(() => 'more');
    await a.clean();
    await vi.advanceTimersByTimeAsync(20000);
    expect(st.s.text).toBeNull();
    expect(st.s.clears).toBe(1);
  });
  it('reports a failing disk once, and again only after it recovered', async () => {
    vi.useFakeTimers();
    let fail = true;
    const errors: string[] = [];
    const a = createAutosaver({ write: async () => { if (fail) throw new Error('disk full'); }, clear: async () => {}, onError: (e) => errors.push(e.message) });
    for (let i = 0; i < 3; i++) (a.changed(() => 'x'), await vi.advanceTimersByTimeAsync(3000));
    expect(errors).toEqual(['disk full']);
    fail = false;
    a.changed(() => 'x');
    await vi.advanceTimersByTimeAsync(3000);
    fail = true;
    a.changed(() => 'x');
    await vi.advanceTimersByTimeAsync(3000);
    expect(errors).toHaveLength(2);
  });
  it('flush writes a pending change at once', async () => {
    const st = store();
    const a = createAutosaver({ ...st });
    a.changed(() => 'now');
    await a.flush();
    expect(st.s.text).toBe('now');
    a.dispose();
  });
});
